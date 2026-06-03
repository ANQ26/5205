const ServerConfig = require('../config/server-config');
const { logger } = require('./logger');
const ErrorHandler = require('./error-handler');

class RateLimiter {
    constructor(config = {}) {
        this.config = {
            ...ServerConfig.rateLimit,
            ...config
        };
        
        this.requests = new Map();
        this.windowStart = Date.now();
    }
    
    getClientKey(req) {
        return req.ip || 
               req.connection.remoteAddress || 
               req.headers['x-forwarded-for'] || 
               'unknown';
    }
    
    resetWindowIfNeeded() {
        const now = Date.now();
        if (now - this.windowStart >= this.config.windowMs) {
            this.requests.clear();
            this.windowStart = now;
            return true;
        }
        return false;
    }
    
    getRemainingRequests(clientKey) {
        const count = this.requests.get(clientKey) || 0;
        return Math.max(0, this.config.maxRequests - count);
    }
    
    getRetryAfter() {
        const remainingTime = this.config.windowMs - (Date.now() - this.windowStart);
        return Math.ceil(remainingTime / 1000);
    }
    
    incrementRequest(clientKey) {
        const current = this.requests.get(clientKey) || 0;
        this.requests.set(clientKey, current + 1);
        return current + 1;
    }
    
    isRateLimited(clientKey) {
        this.resetWindowIfNeeded();
        const count = this.requests.get(clientKey) || 0;
        return count >= this.config.maxRequests;
    }
    
    middleware() {
        return (req, res, next) => {
            if (!this.config.enabled) {
                return next();
            }
            
            const clientKey = this.getClientKey(req);
            
            if (this.isRateLimited(clientKey)) {
                const remaining = this.getRemainingRequests(clientKey);
                const retryAfter = this.getRetryAfter();
                
                logger.warning('请求被限流', {
                    requestId: req.requestId,
                    clientKey,
                    remainingRequests: remaining,
                    retryAfter: `${retryAfter}s`
                });
                
                if (this.config.standardHeaders) {
                    res.set('X-RateLimit-Limit', this.config.maxRequests);
                    res.set('X-RateLimit-Remaining', remaining);
                    res.set('X-RateLimit-Reset', Math.ceil((this.windowStart + this.config.windowMs) / 1000));
                    res.set('Retry-After', retryAfter);
                }
                
                const error = ErrorHandler.createRateLimitError(
                    this.config.message,
                    {
                        limit: this.config.maxRequests,
                        remaining: remaining,
                        retryAfter: `${retryAfter}s`
                    }
                );
                
                next(error);
                return;
            }
            
            const count = this.incrementRequest(clientKey);
            const remaining = this.getRemainingRequests(clientKey);
            
            if (this.config.standardHeaders) {
                res.set('X-RateLimit-Limit', this.config.maxRequests);
                res.set('X-RateLimit-Remaining', remaining);
            }
            
            if (remaining <= this.config.maxRequests * 0.1) {
                logger.warning('接近限流阈值', {
                    requestId: req.requestId,
                    clientKey,
                    remainingRequests: remaining
                });
            }
            
            next();
        };
    }
    
    createPerEndpointLimiter(options = {}) {
        const limiter = new RateLimiter({
            ...this.config,
            ...options
        });
        
        return limiter.middleware();
    }
}

const rateLimiter = new RateLimiter();

module.exports = {
    RateLimiter,
    rateLimiter,
    defaultRateLimiter: rateLimiter
};
