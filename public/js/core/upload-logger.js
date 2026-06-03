class UploadLogger {
    static logs = [];
    static storageKey = 'upload_logs';
    static maxLogs = 500;
    static enabled = true;
    
    static init() {
        this.loadLogs();
        console.log('[UploadLogger] 上传日志系统已初始化');
    }
    
    static loadLogs() {
        try {
            const stored = localStorage.getItem(this.storageKey);
            if (stored) {
                this.logs = JSON.parse(stored);
                console.log(`[UploadLogger] 从本地存储加载了 ${this.logs.length} 条日志`);
            }
        } catch (e) {
            console.warn('[UploadLogger] 加载日志失败:', e.message);
            this.logs = [];
        }
    }
    
    static saveLogs() {
        if (!this.enabled) return;
        
        try {
            const logsToStore = this.logs.slice(-this.maxLogs);
            localStorage.setItem(this.storageKey, JSON.stringify(logsToStore));
        } catch (e) {
            if (e.name === 'QuotaExceededError') {
                this.trimLogs();
                this.saveLogs();
            } else {
                console.warn('[UploadLogger] 保存日志失败:', e.message);
            }
        }
    }
    
    static trimLogs() {
        const originalLength = this.logs.length;
        this.logs = this.logs.slice(-Math.floor(this.maxLogs * 0.5));
        console.log(`[UploadLogger] 日志超出容量，已清理 ${originalLength - this.logs.length} 条记录`);
    }
    
    static addLog(entry) {
        if (!this.enabled) return;
        
        const logEntry = {
            id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            timestamp: new Date().toISOString(),
            ...entry
        };
        
        this.logs.push(logEntry);
        
        if (this.logs.length > this.maxLogs) {
            this.trimLogs();
        }
        
        this.saveLogs();
        
        return logEntry;
    }
    
    static logUploadStart(endpoint, metadata) {
        this.addLog({
            type: 'upload_start',
            endpoint,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName,
                categories: metadata.categories,
                confidence: metadata.confidence
            },
            status: 'started',
            message: '开始上传可疑内容'
        });
    }
    
    static logUploadSuccess(endpoint, metadata, result, duration) {
        this.addLog({
            type: 'upload_success',
            endpoint,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName,
                categories: metadata.categories,
                confidence: metadata.confidence
            },
            result: {
                success: true,
                uploadId: result.uploadInfo?.id,
                confirmedSuspicious: result.uploadInfo?.cloudAnalysis?.confirmedSuspicious,
                riskLevel: result.uploadInfo?.cloudAnalysis?.riskLevel
            },
            duration,
            status: 'success',
            message: '上传成功'
        });
    }
    
    static logUploadFailure(endpoint, metadata, error, retryCount) {
        this.addLog({
            type: 'upload_failure',
            endpoint,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName,
                categories: metadata.categories,
                confidence: metadata.confidence
            },
            error: {
                code: error.code || 'UNKNOWN_ERROR',
                message: error.userMessage || error.message || '未知错误',
                retryCount
            },
            status: 'failure',
            message: '上传失败'
        });
    }
    
    static logUploadTimeout(endpoint, metadata, timeout) {
        this.addLog({
            type: 'upload_timeout',
            endpoint,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName
            },
            timeout,
            status: 'timeout',
            message: `请求超时 (${(timeout / 1000).toFixed(0)}秒)`
        });
    }
    
    static logUploadThrottled(endpoint, metadata, message) {
        this.addLog({
            type: 'upload_throttled',
            endpoint,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName
            },
            status: 'throttled',
            message
        });
    }
    
    static logAuthError(endpoint, error) {
        this.addLog({
            type: 'auth_error',
            endpoint,
            error: {
                code: error.code,
                message: error.userMessage || error.message
            },
            status: 'auth_error',
            message: '认证失败'
        });
    }
    
    static logRetry(endpoint, retryCount, maxRetries) {
        this.addLog({
            type: 'upload_retry',
            endpoint,
            retryCount,
            maxRetries,
            status: 'retrying',
            message: `正在重试 (${retryCount}/${maxRetries})`
        });
    }
    
    static getLogs(filter = {}) {
        let filtered = [...this.logs];
        
        if (filter.type) {
            filtered = filtered.filter(log => log.type === filter.type);
        }
        
        if (filter.status) {
            filtered = filtered.filter(log => log.status === filter.status);
        }
        
        if (filter.limit) {
            filtered = filtered.slice(-filter.limit);
        }
        
        if (filter.startTime) {
            filtered = filtered.filter(log => log.timestamp >= filter.startTime);
        }
        
        if (filter.endTime) {
            filtered = filtered.filter(log => log.timestamp <= filter.endTime);
        }
        
        return filtered.reverse();
    }
    
    static getLogStats() {
        const stats = {
            total: this.logs.length,
            success: this.logs.filter(l => l.status === 'success').length,
            failure: this.logs.filter(l => l.status === 'failure').length,
            timeout: this.logs.filter(l => l.status === 'timeout').length,
            throttled: this.logs.filter(l => l.status === 'throttled').length,
            authErrors: this.logs.filter(l => l.status === 'auth_error').length,
            avgDuration: this.calculateAvgDuration(),
            last24Hours: this.getLogsInLastHours(24).length,
            lastHour: this.getLogsInLastHours(1).length
        };
        
        return stats;
    }
    
    static calculateAvgDuration() {
        const successLogs = this.logs.filter(l => l.status === 'success' && l.duration);
        if (successLogs.length === 0) return 0;
        
        const total = successLogs.reduce((sum, log) => sum + (log.duration || 0), 0);
        return Math.round(total / successLogs.length);
    }
    
    static getLogsInLastHours(hours) {
        const threshold = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
        return this.logs.filter(log => log.timestamp >= threshold);
    }
    
    static exportLogs() {
        const logsStr = JSON.stringify(this.logs, null, 2);
        const blob = new Blob([logsStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        
        a.href = url;
        a.download = `upload-logs-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        console.log(`[UploadLogger] 已导出 ${this.logs.length} 条日志`);
    }
    
    static clearLogs() {
        this.logs = [];
        localStorage.removeItem(this.storageKey);
        console.log('[UploadLogger] 日志已清空');
    }
    
    static enable() {
        this.enabled = true;
        console.log('[UploadLogger] 日志记录已启用');
    }
    
    static disable() {
        this.enabled = false;
        console.log('[UploadLogger] 日志记录已禁用');
    }
    
    static getRecentErrors(count = 10) {
        const errors = this.logs.filter(l => ['failure', 'timeout', 'auth_error', 'throttled'].includes(l.status));
        return errors.slice(-count).reverse();
    }
}

window.UploadLogger = UploadLogger;
