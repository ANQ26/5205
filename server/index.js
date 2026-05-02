const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 静态文件服务
app.use(express.static(path.join(__dirname, '../public')));

// 确保uploads目录存在
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// 配置multer用于文件上传
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
        // 使用时间戳和随机数生成唯一文件名
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `frame-${uniqueSuffix}${ext}`);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB限制
    },
    fileFilter: (req, file, cb) => {
        // 只允许图片文件
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('只允许上传图片文件'));
        }
    }
});

// 内存存储，用于临时文件
const memoryStorage = multer.memoryStorage();
const memoryUpload = multer({ storage: memoryStorage });

// API路由

// 健康检查
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

// 上传可疑内容
app.post('/api/upload', upload.single('image'), (req, res) => {
    try {
        const metadata = req.body.metadata ? JSON.parse(req.body.metadata) : {};
        
        // 模拟云端二次审核
        const analysisResult = simulateCloudAnalysis(metadata);
        
        // 记录上传信息
        const uploadInfo = {
            id: Date.now().toString(),
            filename: req.file ? req.file.filename : 'no-file',
            originalName: req.file ? req.file.originalname : 'no-name',
            size: req.file ? req.file.size : 0,
            metadata: metadata,
            cloudAnalysis: analysisResult,
            uploadTime: new Date().toISOString()
        };
        
        // 在实际应用中，这里应该保存到数据库
        console.log('收到可疑内容上传:', uploadInfo);
        
        res.json({
            success: true,
            message: '内容已接收并完成二次审核',
            uploadInfo: {
                id: uploadInfo.id,
                filename: uploadInfo.filename,
                cloudAnalysis: analysisResult
            }
        });
        
    } catch (error) {
        console.error('上传处理失败:', error);
        res.status(500).json({
            success: false,
            message: '上传处理失败',
            error: error.message
        });
    }
});

// 获取分析历史
app.get('/api/history', (req, res) => {
    try {
        const startDate = req.query.startDate;
        const endDate = req.query.endDate;
        
        // 模拟历史数据
        const history = generateMockHistory(startDate, endDate);
        
        res.json({
            success: true,
            data: history,
            query: {
                startDate: startDate || '未指定',
                endDate: endDate || '未指定'
            }
        });
        
    } catch (error) {
        console.error('获取历史记录失败:', error);
        res.status(500).json({
            success: false,
            message: '获取历史记录失败',
            error: error.message
        });
    }
});

// 获取统计数据
app.get('/api/statistics', (req, res) => {
    try {
        const statistics = generateMockStatistics();
        
        res.json({
            success: true,
            data: statistics.data,
            performanceMetrics: statistics.performanceMetrics
        });
        
    } catch (error) {
        console.error('获取统计数据失败:', error);
        res.status(500).json({
            success: false,
            message: '获取统计数据失败',
            error: error.message
        });
    }
});

// 提交审核结果
app.post('/api/review', (req, res) => {
    try {
        const { reviewId, decision, reviewerNotes } = req.body;
        
        if (!reviewId || !decision) {
            return res.status(400).json({
                success: false,
                message: '缺少必要参数: reviewId 或 decision'
            });
        }
        
        // 验证决策类型
        const validDecisions = ['approve', 'reject', 'flag', 'escalate'];
        if (!validDecisions.includes(decision)) {
            return res.status(400).json({
                success: false,
                message: `无效的决策类型。有效类型: ${validDecisions.join(', ')}`
            });
        }
        
        // 模拟保存审核结果
        const reviewResult = {
            reviewId: reviewId,
            decision: decision,
            reviewerNotes: reviewerNotes || '',
            timestamp: new Date().toISOString(),
            status: 'processed'
        };
        
        console.log('审核结果已提交:', reviewResult);
        
        res.json({
            success: true,
            message: '审核结果已成功提交',
            reviewResult: reviewResult
        });
        
    } catch (error) {
        console.error('提交审核结果失败:', error);
        res.status(500).json({
            success: false,
            message: '提交审核结果失败',
            error: error.message
        });
    }
});

// 辅助函数

// 模拟云端分析
function simulateCloudAnalysis(metadata) {
    // 90%的概率确认可疑，10%的概率误报
    const confirmedSuspicious = Math.random() < 0.9;
    
    // 获取风险级别
    const riskLevel = getRiskLevel(metadata.categories);
    
    return {
        confirmedSuspicious: confirmedSuspicious,
        confidence: confirmedSuspicious ? 
            (0.85 + Math.random() * 0.14) : 
            (0.3 + Math.random() * 0.3),
        riskLevel: confirmedSuspicious ? riskLevel : 'low',
        recommendedAction: confirmedSuspicious ? 
            getRecommendedAction(riskLevel) : 'no_action',
        categories: metadata.categories || [],
        reviewTimestamp: new Date().toISOString(),
        reviewId: 'review-' + Math.random().toString(36).substr(2, 9)
    };
}

// 获取风险级别
function getRiskLevel(categories) {
    if (!categories || categories.length === 0) {
        return 'medium';
    }
    
    const highRiskCategories = [
        'weapon', 'gun', 'firearm', 'explosive', 'bomb',
        'violence', 'blood', 'gore',
        'suicide', 'self-harm',
        'hate', 'racist', 'extremist'
    ];
    
    const mediumRiskCategories = [
        'nudity', 'sexual', 'adult',
        'drug', 'cocaine', 'heroine', 'marijuana',
        'theft', 'robbery', 'burglary',
        'animal_cruelty',
        'fake_document', 'forgery'
    ];
    
    for (const category of categories) {
        const lowerCategory = category.toLowerCase();
        
        if (highRiskCategories.some(high => lowerCategory.includes(high))) {
            return 'high';
        }
        
        if (mediumRiskCategories.some(medium => lowerCategory.includes(medium))) {
            return 'medium';
        }
    }
    
    return 'low';
}

// 获取推荐操作
function getRecommendedAction(riskLevel) {
    switch (riskLevel) {
        case 'high':
            return 'immediate_review';
        case 'medium':
            return 'priority_review';
        case 'low':
            return 'standard_review';
        default:
            return 'review';
    }
}

// 生成模拟历史数据
function generateMockHistory(startDate, endDate) {
    const history = [];
    const now = Date.now();
    
    // 生成过去7天的数据
    for (let i = 0; i < 7; i++) {
        const date = new Date(now - i * 24 * 60 * 60 * 1000);
        const dateStr = date.toISOString().split('T')[0];
        
        const totalAnalyses = Math.floor(Math.random() * 100) + 10;
        const suspiciousCount = Math.floor(totalAnalyses * (0.05 + Math.random() * 0.1));
        
        history.push({
            date: dateStr,
            totalAnalyses: totalAnalyses,
            safeCount: totalAnalyses - suspiciousCount,
            suspiciousCount: suspiciousCount,
            confirmedCount: Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
            falsePositiveCount: suspiciousCount - Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
            bandwidthSaved: (Math.random() * 500).toFixed(2)
        });
    }
    
    return history;
}

// 生成模拟统计数据
function generateMockStatistics() {
    return {
        data: {
            totalVideosProcessed: Math.floor(Math.random() * 1000) + 500,
            totalFramesAnalyzed: Math.floor(Math.random() * 100000) + 10000,
            suspiciousFramesDetected: Math.floor(Math.random() * 5000) + 500,
            confirmedByCloud: Math.floor(Math.random() * 3000) + 300,
            falsePositives: Math.floor(Math.random() * 500) + 50,
            averageProcessingTime: (15 + Math.random() * 10).toFixed(1),
            bandwidthSaved: (Math.random() * 10000).toFixed(2),
            cloudUploads: Math.floor(Math.random() * 1000) + 100
        },
        performanceMetrics: {
            localAnalysisSpeed: (25 + Math.random() * 15).toFixed(1),
            cloudResponseTime: (200 + Math.random() * 300).toFixed(0),
            modelAccuracy: (92 + Math.random() * 5).toFixed(1),
            falsePositiveRate: (3 + Math.random() * 2).toFixed(1)
        }
    };
}

// 错误处理中间件
app.use((error, req, res, next) => {
    console.error('服务器错误:', error);
    
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: '文件大小超过限制（最大5MB）'
            });
        }
    }
    
    res.status(500).json({
        success: false,
        message: '服务器内部错误',
        error: process.env.NODE_ENV === 'development' ? error.message : '服务器错误'
    });
});

// 404处理
app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
        res.status(404).json({
            success: false,
            message: 'API端点不存在'
        });
    } else {
        // 对于非API请求，返回主页（单页应用）
        res.sendFile(path.join(__dirname, '../public/index.html'));
    }
});

// 启动服务器
app.listen(PORT, () => {
    console.log(`========================================`);
    console.log(`  实时视频内容审核系统`);
    console.log(`========================================`);
    console.log(`服务器已启动`);
    console.log(`地址: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/api`);
    console.log(`========================================`);
    console.log(`功能特点:`);
    console.log(`- 浏览器端实时视频分析`);
    console.log(`- WebAssembly加速处理`);
    console.log(`- MobileNetV3机器学习模型`);
    console.log(`- 边缘计算，保护隐私`);
    console.log(`- 仅上传可疑片段到云端`);
    console.log(`========================================`);
});

// 优雅关闭
process.on('SIGTERM', () => {
    console.log('收到SIGTERM信号，正在关闭服务器...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('收到SIGINT信号，正在关闭服务器...');
    process.exit(0);
});
