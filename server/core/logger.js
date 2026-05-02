const ServerConfig = require('./server-config');

class Logger {
    constructor(config = {}) {
        this.level = config.level || ServerConfig.logging.level;
        this.formats = config.formats || ServerConfig.logging.formats;
        this.includeTimestamp = config.includeTimestamp ?? ServerConfig.logging.includeTimestamp;
        this.includeRequestId = config.includeRequestId ?? ServerConfig.logging.includeRequestId;
        
        this.levels = {
            debug: 0,
            info: 1,
            warning: 2,
            error: 3,
            fatal: 4
        };
    }
    
    shouldLog(level) {
        return this.levels[level] >= this.levels[this.level];
    }
    
    formatMessage(level, message, context = {}) {
        const parts = [];
        
        if (this.includeTimestamp) {
            parts.push(`[${new Date().toISOString()}]`);
        }
        
        parts.push(`[${level.toUpperCase()}]`);
        
        if (this.includeRequestId && context.requestId) {
            parts.push(`[${context.requestId}]`);
        }
        
        if (typeof message === 'string') {
            parts.push(message);
        } else if (message instanceof Error) {
            parts.push(message.message);
            if (message.stack) {
                context.stack = message.stack;
            }
        } else {
            parts.push(JSON.stringify(message));
        }
        
        const contextKeys = Object.keys(context);
        if (contextKeys.length > 0) {
            const contextStr = JSON.stringify(context, null, 2);
            parts.push(`\nContext: ${contextStr}`);
        }
        
        return parts.join(' ');
    }
    
    log(level, message, context = {}) {
        if (!this.shouldLog(level)) {
            return;
        }
        
        const formattedMessage = this.formatMessage(level, message, context);
        
        if (this.formats.includes('console')) {
            switch (level) {
                case 'debug':
                    console.debug(formattedMessage);
                    break;
                case 'info':
                    console.info(formattedMessage);
                    break;
                case 'warning':
                    console.warn(formattedMessage);
                    break;
                case 'error':
                case 'fatal':
                    console.error(formattedMessage);
                    break;
                default:
                    console.log(formattedMessage);
            }
        }
    }
    
    debug(message, context) {
        this.log('debug', message, context);
    }
    
    info(message, context) {
        this.log('info', message, context);
    }
    
    warning(message, context) {
        this.log('warning', message, context);
    }
    
    error(message, context) {
        this.log('error', message, context);
    }
    
    fatal(message, context) {
        this.log('fatal', message, context);
    }
    
    request(req, res, next) {
        const startTime = Date.now();
        const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        req.requestId = requestId;
        req.logger = this;
        
        this.info(`[${req.method}] ${req.path}`, {
            requestId,
            ip: req.ip || req.connection.remoteAddress,
            userAgent: req.get('User-Agent'),
            contentType: req.get('Content-Type')
        });
        
        const originalSend = res.send;
        res.send = function(body) {
            const duration = Date.now() - startTime;
            req.logger.info(`[${req.method}] ${req.path} completed`, {
                requestId,
                statusCode: res.statusCode,
                duration: `${duration}ms`,
                contentLength: body ? Buffer.byteLength(body) : 0
            });
            return originalSend.call(this, body);
        };
        
        next();
    }
}

const logger = new Logger();

module.exports = {
    Logger,
    logger,
    defaultLogger: logger
};
