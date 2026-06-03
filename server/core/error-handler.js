const ServerConfig = require('../config/server-config');
const { logger } = require('./logger');

class ErrorHandler {
    static errorCategories = {
        AUTH_ERROR: 'AUTH_ERROR',
        VALIDATION_ERROR: 'VALIDATION_ERROR',
        RATE_LIMIT_ERROR: 'RATE_LIMIT_ERROR',
        UPLOAD_ERROR: 'UPLOAD_ERROR',
        SERVER_ERROR: 'SERVER_ERROR',
        NOT_FOUND_ERROR: 'NOT_FOUND_ERROR',
        CONFLICT_ERROR: 'CONFLICT_ERROR'
    };
    
    static httpStatusMap = {
        400: this.errorCategories.VALIDATION_ERROR,
        401: this.errorCategories.AUTH_ERROR,
        403: this.errorCategories.AUTH_ERROR,
        404: this.errorCategories.NOT_FOUND_ERROR,
        409: this.errorCategories.CONFLICT_ERROR,
        422: this.errorCategories.VALIDATION_ERROR,
        429: this.errorCategories.RATE_LIMIT_ERROR,
        500: this.errorCategories.SERVER_ERROR
    };
    
    static createError(message, category, statusCode = 500, details = {}) {
        const error = new Error(message);
        error.isAppError = true;
        error.category = category;
        error.statusCode = statusCode;
        error.details = details;
        error.timestamp = new Date().toISOString();
        return error;
    }
    
    static createAuthError(message = '认证失败', details = {}) {
        return this.createError(message, this.errorCategories.AUTH_ERROR, 401, details);
    }
    
    static createValidationError(message = '验证失败', details = {}) {
        return this.createError(message, this.errorCategories.VALIDATION_ERROR, 400, details);
    }
    
    static createRateLimitError(message = '请求过于频繁', details = {}) {
        return this.createError(message, this.errorCategories.RATE_LIMIT_ERROR, 429, details);
    }
    
    static createUploadError(message = '上传失败', statusCode = 400, details = {}) {
        return this.createError(message, this.errorCategories.UPLOAD_ERROR, statusCode, details);
    }
    
    static createNotFoundError(message = '资源不存在', details = {}) {
        return this.createError(message, this.errorCategories.NOT_FOUND_ERROR, 404, details);
    }
    
    static createConflictError(message = '资源冲突', details = {}) {
        return this.createError(message, this.errorCategories.CONFLICT_ERROR, 409, details);
    }
    
    static formatErrorResponse(error, req = {}) {
        const requestId = req.requestId || 'unknown';
        
        if (error.isAppError) {
            return {
                success: false,
                error: {
                    code: error.category,
                    message: error.message,
                    details: error.details,
                    timestamp: error.timestamp,
                    requestId
                }
            };
        }
        
        const category = this.httpStatusMap[error.statusCode] || this.errorCategories.SERVER_ERROR;
        
        return {
            success: false,
            error: {
                code: category,
                message: error.message || '服务器内部错误',
                details: {},
                timestamp: new Date().toISOString(),
                requestId
            }
        };
    }
    
    static getUserMessage(error) {
        const userMessages = {
            [this.errorCategories.AUTH_ERROR]: '登录状态已过期，请重新登录',
            [this.errorCategories.VALIDATION_ERROR]: error.message || '提交的数据格式不正确',
            [this.errorCategories.RATE_LIMIT_ERROR]: '请求过于频繁，请稍后再试',
            [this.errorCategories.UPLOAD_ERROR]: error.message || '文件上传失败',
            [this.errorCategories.SERVER_ERROR]: '服务器暂时不可用，请稍后重试',
            [this.errorCategories.NOT_FOUND_ERROR]: error.message || '请求的资源不存在',
            [this.errorCategories.CONFLICT_ERROR]: error.message || '操作冲突，请刷新后重试'
        };
        
        if (error.isAppError) {
            return userMessages[error.category] || error.message;
        }
        
        return '发生未知错误，请稍后重试';
    }
    
    static middleware(err, req, res, next) {
        const requestId = req.requestId || 'unknown';
        
        logger.error('请求处理错误', {
            requestId,
            error: err.message,
            stack: err.stack,
            path: req.path,
            method: req.method
        });
        
        const response = this.formatErrorResponse(err, req);
        const statusCode = err.statusCode || 500;
        
        if (ServerConfig.server.env === 'development') {
            response.error.stack = err.stack;
        }
        
        res.status(statusCode).json(response);
    }
    
    static notFoundHandler(req, res) {
        if (req.path.startsWith('/api/')) {
            const error = this.createNotFoundError(`API端点不存在: ${req.path}`);
            const response = this.formatErrorResponse(error, req);
            res.status(404).json(response);
        } else {
            const path = require('path');
            res.sendFile(path.join(__dirname, '../../public/index.html'));
        }
    }
    
    static wrapAsync(fn) {
        return (req, res, next) => {
            Promise.resolve(fn(req, res, next)).catch(next);
        };
    }
}

module.exports = ErrorHandler;
