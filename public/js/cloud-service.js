class CloudService {
    static httpClient = null;
    static authManager = null;
    static loadingManager = null;
    static isInitialized = false;

    static init() {
        if (this.isInitialized) {
            return;
        }

        UploadLogger.init();

        this.authManager = new AuthManager(AppConfig.auth);
        this.loadingManager = new LoadingManager();

        this.httpClient = new HttpClient({
            cacheManager: new CacheManager(AppConfig.cache),
            authManager: this.authManager,
            loadingManager: this.loadingManager,
            uploadLogger: UploadLogger,
            ...AppConfig.api
        });

        this.isInitialized = true;
        console.log('[CloudService] 云端服务已初始化');
    }

    static getHttpClient() {
        if (!this.isInitialized) {
            this.init();
        }
        return this.httpClient;
    }

    static getAuthManager() {
        if (!this.isInitialized) {
            this.init();
        }
        return this.authManager;
    }

    static getLoadingManager() {
        if (!this.isInitialized) {
            this.init();
        }
        return this.loadingManager;
    }

    static async uploadSuspiciousContent(imageBlob, metadata, options = {}) {
        this.ensureInitialized();

        const formData = new FormData();
        formData.append('image', imageBlob, `suspicious-frame-${Date.now()}.jpg`);
        formData.append('metadata', JSON.stringify(metadata));

        const startTime = Date.now();
        UploadLogger.logUploadStart(AppConfig.endpoints.upload, metadata);

        try {
            console.log('[CloudService] 上传可疑内容:', metadata);

            const result = await this.httpClient.upload(
                AppConfig.endpoints.upload,
                formData,
                {
                    loadingMessage: '正在上传可疑内容至云端...',
                    showLoading: options.showLoading !== false,
                    showModal: true,
                    showErrorToast: options.showErrorToast !== false,
                    requireAuth: options.requireAuth !== false,
                    timeout: options.timeout || AppConfig.timeout.upload,
                    ...options
                }
            );

            const duration = Date.now() - startTime;
            UploadLogger.logUploadSuccess(AppConfig.endpoints.upload, metadata, result, duration);

            console.log('[CloudService] 可疑内容上传成功:', result);
            return result;

        } catch (error) {
            const duration = Date.now() - startTime;

            if (error.code === 'UPLOAD_THROTTLED') {
                UploadLogger.logUploadThrottled(AppConfig.endpoints.upload, metadata, error.message);
            } else if (error.code === 'TIMEOUT_ERROR') {
                UploadLogger.logUploadTimeout(AppConfig.endpoints.upload, metadata, options.timeout || AppConfig.timeout.upload);
            } else if (error.code === 'NOT_AUTHENTICATED' || error.code === 'NO_REFRESH_TOKEN') {
                UploadLogger.logAuthError(AppConfig.endpoints.upload, error);
            } else {
                UploadLogger.logUploadFailure(AppConfig.endpoints.upload, metadata, error, options.maxRetries || AppConfig.api.maxRetries);
            }

            console.error('[CloudService] 可疑内容上传失败:', error);

            if (AppConfig.mock.enabled && this.isLocalDevelopment()) {
                console.log('[CloudService] 使用模拟云端响应（开发模式）');
                return await this.getMockUploadResponse(metadata);
            }

            throw error;
        }
    }

    static async getAnalysisHistory(startDate, endDate, options = {}) {
        this.ensureInitialized();

        const params = {};
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;

        try {
            console.log('[CloudService] 获取分析历史:', params);

            const result = await this.httpClient.get(
                AppConfig.endpoints.history,
                {
                    params,
                    loadingMessage: '正在加载历史记录...',
                    showLoading: options.showLoading !== false,
                    showErrorToast: options.showErrorToast !== false,
                    requireAuth: options.requireAuth !== false,
                    skipCache: options.skipCache,
                    cacheTTL: options.cacheTTL,
                    timeout: options.timeout || AppConfig.timeout.default,
                    ...options
                }
            );

            console.log('[CloudService] 分析历史获取成功');
            return result;

        } catch (error) {
            console.error('[CloudService] 获取分析历史失败:', error);

            if (AppConfig.mock.enabled && this.isLocalDevelopment()) {
                console.log('[CloudService] 使用模拟历史数据（开发模式）');
                return await this.getMockHistoryResponse();
            }

            throw error;
        }
    }

    static async getStatistics(options = {}) {
        this.ensureInitialized();

        try {
            console.log('[CloudService] 获取统计数据');

            const result = await this.httpClient.get(
                AppConfig.endpoints.statistics,
                {
                    loadingMessage: '正在加载统计数据...',
                    showLoading: options.showLoading !== false,
                    showErrorToast: options.showErrorToast !== false,
                    requireAuth: options.requireAuth !== false,
                    skipCache: options.skipCache,
                    cacheTTL: options.cacheTTL || 60000,
                    timeout: options.timeout || AppConfig.timeout.default,
                    ...options
                }
            );

            console.log('[CloudService] 统计数据获取成功');
            return result;

        } catch (error) {
            console.error('[CloudService] 获取统计数据失败:', error);

            if (AppConfig.mock.enabled && this.isLocalDevelopment()) {
                console.log('[CloudService] 使用模拟统计数据（开发模式）');
                return await this.getMockStatisticsResponse();
            }

            throw error;
        }
    }

    static async submitReview(reviewId, decision, reviewerNotes = '', options = {}) {
        this.ensureInitialized();

        if (!reviewId) {
            throw ErrorConfig.createCustomError(
                'VALIDATION_ERROR',
                '审核ID不能为空',
                'Missing reviewId parameter',
                false,
                'info'
            );
        }

        const validDecisions = ['approve', 'reject', 'flag', 'escalate'];
        if (!validDecisions.includes(decision)) {
            throw ErrorConfig.createCustomError(
                'VALIDATION_ERROR',
                `无效的审核决策。有效选项: ${validDecisions.join(', ')}`,
                `Invalid decision: ${decision}`,
                false,
                'info'
            );
        }

        try {
            console.log('[CloudService] 提交审核结果:', { reviewId, decision });

            const result = await this.httpClient.post(
                AppConfig.endpoints.review,
                {
                    reviewId,
                    decision,
                    reviewerNotes,
                    timestamp: new Date().toISOString()
                },
                {
                    loadingMessage: '正在提交审核结果...',
                    showLoading: options.showLoading !== false,
                    showErrorToast: options.showErrorToast !== false,
                    requireAuth: options.requireAuth !== false,
                    timeout: options.timeout || AppConfig.timeout.default,
                    ...options
                }
            );

            console.log('[CloudService] 审核结果提交成功:', result);
            return result;

        } catch (error) {
            console.error('[CloudService] 提交审核结果失败:', error);
            throw error;
        }
    }

    static async login(credentials, options = {}) {
        this.ensureInitialized();

        if (!credentials || !credentials.username || !credentials.password) {
            throw ErrorConfig.createCustomError(
                'VALIDATION_ERROR',
                '用户名和密码不能为空',
                'Missing credentials',
                false,
                'info'
            );
        }

        try {
            console.log('[CloudService] 用户登录:', credentials.username);

            const result = await this.authManager.login(credentials);

            this.loadingManager.showSuccess('登录成功');
            console.log('[CloudService] 登录成功');

            return result;

        } catch (error) {
            console.error('[CloudService] 登录失败:', error);
            this.loadingManager.showError(error.userMessage || '登录失败');
            throw error;
        }
    }

    static async logout(options = {}) {
        this.ensureInitialized();

        try {
            console.log('[CloudService] 用户登出');

            const result = await this.authManager.logout();

            this.httpClient.clearCache();
            this.loadingManager.showSuccess('已退出登录');

            console.log('[CloudService] 登出成功');
            return result;

        } catch (error) {
            console.error('[CloudService] 登出失败:', error);
            throw error;
        }
    }

    static isAuthenticated() {
        this.ensureInitialized();
        return this.authManager.isAuthenticated();
    }

    static cancelAllRequests() {
        if (this.httpClient) {
            this.httpClient.cancelAllRequests();
            console.log('[CloudService] 所有请求已取消');
        }
    }

    static invalidateCache(pattern) {
        if (this.httpClient) {
            this.httpClient.invalidateCache(pattern);
            console.log(`[CloudService] 缓存已失效 (pattern: ${pattern})`);
        }
    }

    static clearCache() {
        if (this.httpClient) {
            this.httpClient.clearCache();
            console.log('[CloudService] 缓存已清空');
        }
    }

    static getUploadLogs(filter) {
        return UploadLogger.getLogs(filter);
    }

    static getUploadLogStats() {
        return UploadLogger.getLogStats();
    }

    static exportUploadLogs() {
        UploadLogger.exportLogs();
    }

    static setTimeout(timeout) {
        if (timeout >= AppConfig.timeout.min && timeout <= AppConfig.timeout.max) {
            AppConfig.api.timeout = timeout;
            AppConfig.timeout.default = timeout;
            console.log(`[CloudService] 超时时间已设置为 ${timeout}ms`);
        }
    }

    static ensureInitialized() {
        if (!this.isInitialized) {
            this.init();
        }
    }

    static isLocalDevelopment() {
        const hostname = window.location.hostname;
        return AppConfig.mock.localDomains.includes(hostname);
    }

    static async getMockUploadResponse(metadata) {
        await this.simulateNetworkDelay();

        const mockConfig = AppConfig.mock;
        const confirmedSuspicious = Math.random() < mockConfig.confirmationRate;

        const accuracyRange = confirmedSuspicious ?
            mockConfig.accuracyRange.high :
            mockConfig.accuracyRange.low;

        const confidence = accuracyRange.min + Math.random() * (accuracyRange.max - accuracyRange.min);

        return {
            success: true,
            message: '云端二次审核完成（模拟）',
            uploadInfo: {
                id: `mock-${Date.now()}`,
                filename: `mock-frame-${Date.now()}.jpg`,
                cloudAnalysis: {
                    confirmedSuspicious: confirmedSuspicious,
                    confidence: confidence,
                    riskLevel: confirmedSuspicious ? 'medium' : 'low',
                    recommendedAction: confirmedSuspicious ? 'priority_review' : 'no_action',
                    categories: metadata.categories || [],
                    reviewTimestamp: new Date().toISOString(),
                    reviewId: `mock-review-${Date.now()}`
                }
            }
        };
    }

    static async getMockHistoryResponse() {
        await this.simulateNetworkDelay();

        const history = [];
        const now = Date.now();

        for (let i = 0; i < 7; i++) {
            const date = new Date(now - i * 24 * 60 * 60 * 1000);
            const dateStr = date.toISOString().split('T')[0];

            const totalAnalyses = Math.floor(Math.random() * 100) + 10;
            const suspiciousCount = Math.floor(totalAnalyses * (0.05 + Math.random() * 0.1));

            history.push({
                date: dateStr,
                totalAnalyses,
                safeCount: totalAnalyses - suspiciousCount,
                suspiciousCount,
                confirmedCount: Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
                falsePositiveCount: suspiciousCount - Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
                bandwidthSaved: (Math.random() * 500).toFixed(2)
            });
        }

        return {
            success: true,
            data: history,
            query: {
                startDate: '未指定',
                endDate: '未指定'
            },
            summary: {
                totalPeriod: 7,
                totalAnalyses: history.reduce((sum, day) => sum + day.totalAnalyses, 0),
                totalSuspicious: history.reduce((sum, day) => sum + day.suspiciousCount, 0),
                totalConfirmed: history.reduce((sum, day) => sum + day.confirmedCount, 0),
                totalBandwidthSaved: history.reduce((sum, day) => sum + parseFloat(day.bandwidthSaved), 0).toFixed(2)
            }
        };
    }

    static async getMockStatisticsResponse() {
        await this.simulateNetworkDelay();

        return {
            success: true,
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

    static async simulateNetworkDelay() {
        const mockConfig = AppConfig.mock;
        const delay = mockConfig.responseDelay.min +
            Math.random() * (mockConfig.responseDelay.max - mockConfig.responseDelay.min);

        return new Promise(resolve => setTimeout(resolve, delay));
    }

    static showToast(message, type = 'info', duration = 3000) {
        this.ensureInitialized();
        return this.loadingManager.showToast(message, type, duration);
    }

    static showSuccess(message) {
        this.ensureInitialized();
        return this.loadingManager.showSuccess(message);
    }

    static showError(message) {
        this.ensureInitialized();
        return this.loadingManager.showError(message);
    }

    static showWarning(message) {
        this.ensureInitialized();
        return this.loadingManager.showWarning(message);
    }

    static showInfo(message) {
        this.ensureInitialized();
        return this.loadingManager.showInfo(message);
    }
}

window.CloudService = CloudService;
