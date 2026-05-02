const ErrorConfig = {
    categories: {
        network: {
            code: 'NETWORK_ERROR',
            userMessage: '网络连接失败，请检查网络状态后重试',
            technicalMessage: 'Network connectivity issue detected',
            retryable: true,
            logLevel: 'warning'
        },
        timeout: {
            code: 'TIMEOUT_ERROR',
            userMessage: '请求超时，请稍后重试',
            technicalMessage: 'Request timeout exceeded',
            retryable: true,
            logLevel: 'warning'
        },
        auth: {
            unauthorized: {
                code: 'UNAUTHORIZED',
                userMessage: '登录状态已过期，请重新登录',
                technicalMessage: 'Invalid or expired authentication token',
                retryable: false,
                logLevel: 'warning',
                action: 'redirect_login'
            },
            forbidden: {
                code: 'FORBIDDEN',
                userMessage: '您没有权限执行此操作',
                technicalMessage: 'Insufficient permissions',
                retryable: false,
                logLevel: 'warning'
            },
            tokenExpired: {
                code: 'TOKEN_EXPIRED',
                userMessage: '登录状态已过期，正在刷新...',
                technicalMessage: 'JWT token expired',
                retryable: true,
                logLevel: 'info',
                action: 'refresh_token'
            }
        },
        validation: {
            code: 'VALIDATION_ERROR',
            userMessage: '提交的数据格式不正确，请检查后重试',
            technicalMessage: 'Input validation failed',
            retryable: false,
            logLevel: 'info'
        },
        server: {
            internal: {
                code: 'INTERNAL_ERROR',
                userMessage: '服务器内部错误，请稍后重试',
                technicalMessage: 'Internal server error',
                retryable: true,
                logLevel: 'error'
            },
            unavailable: {
                code: 'SERVICE_UNAVAILABLE',
                userMessage: '服务暂时不可用，请稍后重试',
                technicalMessage: 'Service unavailable',
                retryable: true,
                logLevel: 'error'
            },
            tooManyRequests: {
                code: 'TOO_MANY_REQUESTS',
                userMessage: '请求过于频繁，请稍后再试',
                technicalMessage: 'Rate limit exceeded',
                retryable: true,
                logLevel: 'warning',
                retryAfter: 60
            }
        },
        client: {
            notFound: {
                code: 'NOT_FOUND',
                userMessage: '请求的资源不存在',
                technicalMessage: 'Resource not found',
                retryable: false,
                logLevel: 'warning'
            },
            badRequest: {
                code: 'BAD_REQUEST',
                userMessage: '请求参数有误',
                technicalMessage: 'Bad request parameters',
                retryable: false,
                logLevel: 'warning'
            },
            conflict: {
                code: 'CONFLICT',
                userMessage: '操作冲突，请刷新后重试',
                technicalMessage: 'Resource conflict',
                retryable: false,
                logLevel: 'warning'
            }
        },
        upload: {
            fileTooLarge: {
                code: 'FILE_TOO_LARGE',
                userMessage: '文件大小超过限制（最大5MB）',
                technicalMessage: 'File size exceeds limit',
                retryable: false,
                logLevel: 'info'
            },
            invalidFileType: {
                code: 'INVALID_FILE_TYPE',
                userMessage: '不支持的文件格式，请上传图片文件',
                technicalMessage: 'Invalid file type',
                retryable: false,
                logLevel: 'info'
            },
            uploadFailed: {
                code: 'UPLOAD_FAILED',
                userMessage: '文件上传失败，请重试',
                technicalMessage: 'Upload failed',
                retryable: true,
                logLevel: 'warning'
            }
        },
        unknown: {
            code: 'UNKNOWN_ERROR',
            userMessage: '发生未知错误，请稍后重试',
            technicalMessage: 'Unknown error occurred',
            retryable: false,
            logLevel: 'error'
        }
    },
    
    httpStatusMap: {
        400: 'client.badRequest',
        401: 'auth.unauthorized',
        403: 'auth.forbidden',
        404: 'client.notFound',
        409: 'client.conflict',
        429: 'server.tooManyRequests',
        500: 'server.internal',
        502: 'server.unavailable',
        503: 'server.unavailable',
        504: 'timeout'
    },
    
    getErrorByHttpStatus(status) {
        const path = this.httpStatusMap[status];
        if (path) {
            const parts = path.split('.');
            let error = this.categories;
            for (const part of parts) {
                error = error[part];
                if (!error) break;
            }
            return error || this.categories.unknown;
        }
        return this.categories.unknown;
    },
    
    getErrorByCode(errorCode) {
        const search = (obj, code) => {
            for (const key in obj) {
                if (obj[key].code === code) {
                    return obj[key];
                }
                if (typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
                    const found = search(obj[key], code);
                    if (found) return found;
                }
            }
            return null;
        };
        
        return search(this.categories, errorCode) || this.categories.unknown;
    },
    
    fromError(error) {
        if (error.isCustomError) {
            return error;
        }
        
        let errorInfo;
        
        if (error.status) {
            errorInfo = this.getErrorByHttpStatus(error.status);
        } else if (error.code) {
            errorInfo = this.getErrorByCode(error.code);
        } else if (error.name === 'AbortError') {
            errorInfo = {
                ...this.categories.timeout,
                code: 'REQUEST_CANCELLED',
                userMessage: '请求已取消',
                technicalMessage: 'Request was cancelled by user',
                retryable: false
            };
        } else if (error.message && error.message.includes('timeout')) {
            errorInfo = this.categories.timeout;
        } else if (error.message && error.message.includes('NetworkError')) {
            errorInfo = this.categories.network;
        } else {
            errorInfo = this.categories.unknown;
        }
        
        return this.createCustomError(
            errorInfo.code,
            errorInfo.userMessage,
            errorInfo.technicalMessage + ': ' + (error.message || ''),
            errorInfo.retryable,
            errorInfo.logLevel,
            error
        );
    },
    
    createCustomError(code, userMessage, technicalMessage, retryable = false, logLevel = 'error', originalError = null) {
        const customError = new Error(userMessage);
        customError.name = 'AppError';
        customError.isCustomError = true;
        customError.code = code;
        customError.userMessage = userMessage;
        customError.technicalMessage = technicalMessage;
        customError.retryable = retryable;
        customError.logLevel = logLevel;
        customError.originalError = originalError;
        customError.timestamp = new Date().toISOString();
        
        if (originalError && originalError.stack) {
            customError.stack = originalError.stack;
        }
        
        return customError;
    },
    
    shouldRetry(error) {
        if (!error) return false;
        if (error.isCustomError) {
            return error.retryable;
        }
        const errorInfo = this.fromError(error);
        return errorInfo.retryable;
    },
    
    logError(error, context = {}) {
        const timestamp = new Date().toISOString();
        const logEntry = {
            timestamp,
            level: error.logLevel || 'error',
            code: error.code || 'UNKNOWN',
            message: error.technicalMessage || error.message,
            userMessage: error.userMessage,
            context,
            stack: error.stack
        };
        
        switch (error.logLevel || 'error') {
            case 'debug':
                console.debug(`[${timestamp}] DEBUG:`, logEntry);
                break;
            case 'info':
                console.info(`[${timestamp}] INFO:`, logEntry);
                break;
            case 'warning':
                console.warn(`[${timestamp}] WARNING:`, logEntry);
                break;
            case 'error':
            default:
                console.error(`[${timestamp}] ERROR:`, logEntry);
        }
        
        return logEntry;
    }
};

window.ErrorConfig = ErrorConfig;
