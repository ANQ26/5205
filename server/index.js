const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const ServerConfig = require('./config/server-config');
const { logger } = require('./core/logger');
const ErrorHandler = require('./core/error-handler');
const { rateLimiter } = require('./core/rate-limiter');
const { authService } = require('./core/auth-service');
const { riskAssessmentService } = require('./core/risk-assessment');

const app = express();
const PORT = ServerConfig.server.port;
const ENV = ServerConfig.server.env;

if (!fs.existsSync(ServerConfig.upload.dest)) {
    fs.mkdirSync(ServerConfig.upload.dest, { recursive: true });
    logger.info('Uploads directory created', { path: ServerConfig.upload.dest });
}

app.use(logger.request.bind(logger));

if (ServerConfig.cors.enabled) {
    app.use(cors({
        origin: ServerConfig.cors.origin,
        credentials: ServerConfig.cors.credentials,
        methods: ServerConfig.cors.methods,
        allowedHeaders: ServerConfig.cors.allowedHeaders
    }));
    logger.info('CORS middleware configured');
}

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use(express.static(path.join(__dirname, '../public')));

if (ServerConfig.rateLimit.enabled) {
    app.use(rateLimiter.middleware());
    logger.info('Rate limiting enabled', {
        windowMs: ServerConfig.rateLimit.windowMs,
        maxRequests: ServerConfig.rateLimit.maxRequests
    });
}

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, ServerConfig.upload.dest);
        },
        filename: (req, file, cb) => {
            const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
            const ext = path.extname(file.originalname);
            cb(null, `frame-${uniqueSuffix}${ext}`);
        }
    }),
    limits: {
        fileSize: ServerConfig.upload.maxSize
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ServerConfig.upload.allowedTypes;
        const allowedExtensions = ServerConfig.upload.allowedExtensions;
        
        const mimetypeAllowed = allowedTypes.includes(file.mimetype);
        const extnameAllowed = allowedExtensions.includes(
            path.extname(file.originalname).toLowerCase()
        );
        
        if (mimetypeAllowed || extnameAllowed) {
            cb(null, true);
        } else {
            cb(ErrorHandler.createUploadError(
                '不支持的文件格式。只允许上传: JPG, PNG, GIF',
                400,
                {
                    allowedTypes,
                    allowedExtensions,
                    receivedType: file.mimetype,
                    receivedExtension: path.extname(file.originalname)
                }
            ));
        }
    }
});

const apiRouter = express.Router();

apiRouter.get('/health', ErrorHandler.wrapAsync(async (req, res) => {
    res.json({
        success: true,
        data: {
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            environment: ENV,
            version: '1.0.0'
        }
    });
}));

apiRouter.get('/risk-categories', ErrorHandler.wrapAsync(async (req, res) => {
    const categories = riskAssessmentService.getRiskCategories();
    const definitions = riskAssessmentService.getRiskLevelDefinitions();
    
    res.json({
        success: true,
        data: {
            categories,
            definitions
        }
    });
}));

apiRouter.post('/upload', 
    authService.optional(),
    upload.single('image'),
    ErrorHandler.wrapAsync(async (req, res) => {
        logger.info('处理上传请求', {
            requestId: req.requestId,
            user: req.user?.username,
            hasFile: !!req.file,
            hasMetadata: !!req.body.metadata
        });
        
        if (!req.file) {
            throw ErrorHandler.createUploadError('缺少上传文件', 400);
        }
        
        let metadata = {};
        try {
            if (req.body.metadata) {
                metadata = typeof req.body.metadata === 'string' ? 
                    JSON.parse(req.body.metadata) : req.body.metadata;
            }
        } catch (error) {
            throw ErrorHandler.createValidationError(
                '元数据格式无效',
                { parseError: error.message }
            );
        }
        
        const validation = riskAssessmentService.validateUpload(req.file, metadata);
        if (!validation.valid) {
            throw ErrorHandler.createValidationError(
                validation.errors.join('; '),
                { errors: validation.errors }
            );
        }
        
        await riskAssessmentService.simulateDelay();
        
        const cloudAnalysis = riskAssessmentService.performCloudAnalysis(metadata);
        
        const uploadInfo = {
            id: Date.now().toString(),
            requestId: req.requestId,
            filename: req.file.filename,
            originalName: req.file.originalname,
            size: req.file.size,
            mimetype: req.file.mimetype,
            metadata: metadata,
            cloudAnalysis: cloudAnalysis,
            uploadedBy: req.user?.username || 'anonymous',
            uploadTime: new Date().toISOString()
        };
        
        logger.info('上传处理完成', {
            requestId: req.requestId,
            uploadId: uploadInfo.id,
            confirmedSuspicious: cloudAnalysis.confirmedSuspicious,
            riskLevel: cloudAnalysis.riskLevel
        });
        
        res.json({
            success: true,
            message: '内容已接收并完成二次审核',
            uploadInfo: {
                id: uploadInfo.id,
                filename: uploadInfo.filename,
                cloudAnalysis: {
                    analysisId: cloudAnalysis.analysisId,
                    reviewId: cloudAnalysis.reviewId,
                    confirmedSuspicious: cloudAnalysis.confirmedSuspicious,
                    confidence: cloudAnalysis.confidence,
                    riskLevel: cloudAnalysis.riskLevel,
                    recommendedAction: cloudAnalysis.recommendedAction,
                    matchedCategories: cloudAnalysis.matchedCategories,
                    autoEscalate: cloudAnalysis.autoEscalate,
                    reviewTimestamp: cloudAnalysis.reviewTimestamp
                }
            }
        });
    })
);

apiRouter.get('/history', 
    authService.middleware({ required: false }),
    ErrorHandler.wrapAsync(async (req, res) => {
        const { startDate, endDate, days = '7' } = req.query;
        
        logger.info('获取历史记录', {
            requestId: req.requestId,
            user: req.user?.username,
            startDate,
            endDate,
            days
        });
        
        await riskAssessmentService.simulateDelay();
        
        const historyData = riskAssessmentService.generateHistoryData(parseInt(days, 10));
        
        res.json({
            success: true,
            data: historyData.data,
            query: {
                startDate: startDate || '未指定',
                endDate: endDate || '未指定',
                days: parseInt(days, 10)
            },
            summary: historyData.summary
        });
    })
);

apiRouter.get('/statistics', 
    authService.middleware({ required: false }),
    ErrorHandler.wrapAsync(async (req, res) => {
        logger.info('获取统计数据', {
            requestId: req.requestId,
            user: req.user?.username
        });
        
        await riskAssessmentService.simulateDelay();
        
        const statistics = riskAssessmentService.generateStatistics();
        
        res.json({
            success: true,
            data: {
                totalVideosProcessed: statistics.totalVideosProcessed,
                totalFramesAnalyzed: statistics.totalFramesAnalyzed,
                suspiciousFramesDetected: statistics.suspiciousFramesDetected,
                confirmedByCloud: statistics.confirmedByCloud,
                falsePositives: statistics.falsePositives,
                averageProcessingTime: statistics.averageProcessingTime,
                bandwidthSaved: statistics.bandwidthSaved,
                cloudUploads: statistics.cloudUploads
            },
            performanceMetrics: statistics.performanceMetrics
        });
    })
);

apiRouter.post('/review', 
    authService.middleware({ required: true, permissions: ['write'] }),
    ErrorHandler.wrapAsync(async (req, res) => {
        const { reviewId, decision, reviewerNotes } = req.body;
        
        logger.info('提交审核结果', {
            requestId: req.requestId,
            user: req.user?.username,
            reviewId,
            decision
        });
        
        const validation = riskAssessmentService.validateReviewSubmission({
            reviewId,
            decision
        });
        
        if (!validation.valid) {
            throw ErrorHandler.createValidationError(
                validation.errors.join('; '),
                { errors: validation.errors }
            );
        }
        
        await riskAssessmentService.simulateDelay();
        
        const reviewResult = {
            reviewId,
            decision,
            reviewerNotes: reviewerNotes || '',
            reviewedBy: req.user.username,
            reviewerRole: req.user.role,
            timestamp: new Date().toISOString(),
            status: 'processed'
        };
        
        logger.info('审核结果已提交', {
            requestId: req.requestId,
            reviewId,
            decision,
            reviewedBy: req.user.username
        });
        
        res.json({
            success: true,
            message: '审核结果已成功提交',
            reviewResult: {
                reviewId: reviewResult.reviewId,
                decision: reviewResult.decision,
                reviewedBy: reviewResult.reviewedBy,
                timestamp: reviewResult.timestamp,
                status: reviewResult.status
            }
        });
    })
);

const authRouter = express.Router();

authRouter.post('/login', ErrorHandler.wrapAsync(async (req, res) => {
    const { username, password } = req.body;
    
    logger.info('用户登录尝试', {
        requestId: req.requestId,
        username
    });
    
    if (!username || !password) {
        throw ErrorHandler.createValidationError('用户名和密码不能为空');
    }
    
    const authResult = authService.authenticateUser(username, password);
    
    if (!authResult.success) {
        throw ErrorHandler.createAuthError(
            authResult.error || '用户名或密码错误',
            { username }
        );
    }
    
    logger.info('用户登录成功', {
        requestId: req.requestId,
        username: authResult.user.username,
        role: authResult.user.role
    });
    
    res.json({
        success: true,
        message: '登录成功',
        data: {
            user: {
                username: authResult.user.username,
                role: authResult.user.role,
                permissions: authResult.user.permissions
            },
            token: authResult.token,
            tokenType: authResult.tokenType,
            expiresIn: authResult.expiresIn,
            refreshToken: authResult.refreshToken,
            refreshTokenExpiresIn: authResult.refreshTokenExpiresIn
        }
    });
}));

authRouter.post('/refresh', ErrorHandler.wrapAsync(async (req, res) => {
    const { refreshToken } = req.body;
    
    logger.info('刷新令牌请求', {
        requestId: req.requestId,
        hasRefreshToken: !!refreshToken
    });
    
    if (!refreshToken) {
        throw ErrorHandler.createValidationError('缺少刷新令牌');
    }
    
    const refreshResult = authService.refreshAccessToken(refreshToken);
    
    if (!refreshResult.valid) {
        throw ErrorHandler.createAuthError(
            refreshResult.error || '刷新令牌无效或已过期',
            { reason: 'invalid_refresh_token' }
        );
    }
    
    logger.info('令牌刷新成功', {
        requestId: req.requestId
    });
    
    res.json({
        success: true,
        message: '令牌刷新成功',
        data: {
            token: refreshResult.token,
            tokenType: refreshResult.tokenType,
            expiresIn: refreshResult.expiresIn
        }
    });
}));

authRouter.post('/logout', 
    authService.middleware({ required: false }),
    ErrorHandler.wrapAsync(async (req, res) => {
        const authHeader = req.headers['authorization'];
        const { refreshToken } = req.body;
        
        logger.info('用户登出', {
            requestId: req.requestId,
            user: req.user?.username
        });
        
        if (authHeader) {
            const parts = authHeader.split(' ');
            if (parts.length === 2 && parts[0] === 'Bearer') {
                authService.revokeToken(parts[1]);
            }
        }
        
        if (refreshToken) {
            authService.revokeRefreshToken(refreshToken);
        }
        
        res.json({
            success: true,
            message: '已成功登出'
        });
    })
);

authRouter.get('/validate', 
    authService.middleware({ required: true }),
    ErrorHandler.wrapAsync(async (req, res) => {
        res.json({
            success: true,
            data: {
                valid: true,
                user: {
                    username: req.user.username,
                    role: req.user.role,
                    permissions: req.user.permissions
                },
                tokenPayload: req.tokenPayload
            }
        });
    })
);

apiRouter.use('/auth', authRouter);

app.use('/api', apiRouter);

app.use(ErrorHandler.middleware);

app.use(ErrorHandler.notFoundHandler);

const server = app.listen(PORT, () => {
    logger.info('========================================');
    logger.info('  实时视频内容审核系统');
    logger.info('========================================');
    logger.info(`服务器已启动`);
    logger.info(`地址: http://localhost:${PORT}`);
    logger.info(`API: http://localhost:${PORT}/api`);
    logger.info(`环境: ${ENV}`);
    logger.info('========================================');
    logger.info('功能特点:');
    logger.info('- 浏览器端实时视频分析');
    logger.info('- WebAssembly加速处理');
    logger.info('- MobileNetV3机器学习模型');
    logger.info('- 边缘计算，保护隐私');
    logger.info('- 仅上传可疑片段到云端');
    logger.info('========================================');
    logger.info('安全特性:');
    logger.info('- JWT身份认证');
    logger.info('- 速率限制保护');
    logger.info('- 集中式错误处理');
    logger.info('- 请求日志追踪');
    logger.info('========================================');
});

process.on('SIGTERM', () => {
    logger.info('收到SIGTERM信号，正在关闭服务器...');
    server.close(() => {
        logger.info('服务器已正常关闭');
        process.exit(0);
    });
});

process.on('SIGINT', () => {
    logger.info('收到SIGINT信号，正在关闭服务器...');
    server.close(() => {
        logger.info('服务器已正常关闭');
        process.exit(0);
    });
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('未处理的Promise拒绝', {
        reason: reason?.message || reason,
        promise: promise?.toString()
    });
});

process.on('uncaughtException', (error) => {
    logger.error('未捕获的异常', {
        error: error.message,
        stack: error.stack
    });
    server.close(() => {
        process.exit(1);
    });
});

module.exports = app;
