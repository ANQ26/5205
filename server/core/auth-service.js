const ServerConfig = require('../config/server-config');
const { logger } = require('./logger');
const ErrorHandler = require('./error-handler');

class AuthService {
    constructor(config = {}) {
        this.config = {
            ...ServerConfig.auth,
            ...config
        };
        
        this.tokenStore = new Map();
        this.sessions = new Map();
    }
    
    generateToken(user, expiresIn = this.config.tokenExpiry) {
        const now = Date.now();
        const expiry = now + this.parseDuration(expiresIn);
        
        const payload = {
            userId: user.username,
            username: user.username,
            role: user.role,
            permissions: user.permissions,
            iat: now,
            exp: expiry,
            iss: this.config.issuer,
            aud: this.config.audience
        };
        
        const token = this.encodeToken(payload);
        
        this.tokenStore.set(token, {
            payload,
            user,
            createdAt: now
        });
        
        return {
            token,
            expiresIn: this.parseDuration(expiresIn) / 1000,
            tokenType: 'Bearer'
        };
    }
    
    generateRefreshToken(user) {
        const refreshToken = `refresh_${Date.now()}_${Math.random().toString(36).substr(2, 20)}`;
        
        const expiry = Date.now() + this.parseDuration(this.config.refreshTokenExpiry);
        
        this.sessions.set(refreshToken, {
            user,
            createdAt: Date.now(),
            expiresAt: expiry
        });
        
        return {
            refreshToken,
            expiresIn: this.parseDuration(this.config.refreshTokenExpiry) / 1000
        };
    }
    
    parseDuration(duration) {
        if (typeof duration === 'number') {
            return duration;
        }
        
        const match = duration.match(/^(\d+)([smhd])$/);
        if (!match) {
            return 24 * 60 * 60 * 1000;
        }
        
        const amount = parseInt(match[1], 10);
        const unit = match[2];
        
        const multipliers = {
            s: 1000,
            m: 60 * 1000,
            h: 60 * 60 * 1000,
            d: 24 * 60 * 60 * 1000
        };
        
        return amount * (multipliers[unit] || 1000);
    }
    
    encodeToken(payload) {
        const header = { alg: 'HS256', typ: 'JWT' };
        const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
        const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const signature = this.createSignature(encodedHeader, encodedPayload);
        
        return `${encodedHeader}.${encodedPayload}.${signature}`;
    }
    
    createSignature(header, payload) {
        const data = `${header}.${payload}`;
        const signature = Buffer.from(data + this.config.jwtSecret).toString('base64url');
        return signature;
    }
    
    verifyToken(token) {
        try {
            const parts = token.split('.');
            if (parts.length !== 3) {
                return { valid: false, error: 'Invalid token format' };
            }
            
            const [encodedHeader, encodedPayload, signature] = parts;
            
            const expectedSignature = this.createSignature(encodedHeader, encodedPayload);
            if (signature !== expectedSignature) {
                return { valid: false, error: 'Invalid signature' };
            }
            
            const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
            
            const now = Date.now();
            if (payload.exp && now > payload.exp) {
                return { valid: false, error: 'Token expired', expired: true };
            }
            
            if (payload.iss && payload.iss !== this.config.issuer) {
                return { valid: false, error: 'Invalid issuer' };
            }
            
            if (payload.aud && payload.aud !== this.config.audience) {
                return { valid: false, error: 'Invalid audience' };
            }
            
            const storedToken = this.tokenStore.get(token);
            if (!storedToken) {
                return { valid: false, error: 'Token not found or revoked' };
            }
            
            return {
                valid: true,
                payload,
                user: storedToken.user
            };
            
        } catch (error) {
            logger.error('Token verification failed', { error: error.message });
            return { valid: false, error: 'Token verification failed' };
        }
    }
    
    refreshAccessToken(refreshToken) {
        const session = this.sessions.get(refreshToken);
        
        if (!session) {
            return { valid: false, error: 'Invalid refresh token' };
        }
        
        const now = Date.now();
        if (now > session.expiresAt) {
            this.sessions.delete(refreshToken);
            return { valid: false, error: 'Refresh token expired' };
        }
        
        const tokenResult = this.generateToken(session.user);
        
        return {
            valid: true,
            ...tokenResult
        };
    }
    
    revokeToken(token) {
        const removed = this.tokenStore.delete(token);
        logger.info('Token revoked', { removed });
        return removed;
    }
    
    revokeRefreshToken(refreshToken) {
        const removed = this.sessions.delete(refreshToken);
        logger.info('Refresh token revoked', { removed });
        return removed;
    }
    
    authenticateUser(username, password) {
        const user = ServerConfig.users[username.toLowerCase()];
        
        if (!user || user.password !== password) {
            return { success: false, error: 'Invalid username or password' };
        }
        
        const tokenResult = this.generateToken(user);
        const refreshResult = this.generateRefreshToken(user);
        
        return {
            success: true,
            user: {
                username: user.username,
                role: user.role,
                permissions: user.permissions
            },
            token: tokenResult.token,
            tokenType: tokenResult.tokenType,
            expiresIn: tokenResult.expiresIn,
            refreshToken: refreshResult.refreshToken,
            refreshTokenExpiresIn: refreshResult.expiresIn
        };
    }
    
    hasPermission(user, requiredPermission) {
        if (!user || !user.permissions) {
            return false;
        }
        
        if (user.permissions.includes('admin')) {
            return true;
        }
        
        return user.permissions.includes(requiredPermission);
    }
    
    middleware(options = {}) {
        const { required = true, permissions = [] } = options;
        
        return (req, res, next) => {
            if (!this.config.enabled && !required) {
                return next();
            }
            
            const authHeader = req.headers['authorization'];
            
            if (!authHeader) {
                if (!required) {
                    return next();
                }
                
                logger.warning('Authentication required but no token provided', {
                    requestId: req.requestId,
                    path: req.path
                });
                
                const error = ErrorHandler.createAuthError(
                    '认证失败：请提供有效令牌',
                    { reason: 'missing_token' }
                );
                
                return next(error);
            }
            
            const parts = authHeader.split(' ');
            if (parts.length !== 2 || parts[0] !== 'Bearer') {
                logger.warning('Invalid authorization header format', {
                    requestId: req.requestId
                });
                
                const error = ErrorHandler.createAuthError(
                    '认证失败：无效的授权格式',
                    { reason: 'invalid_format' }
                );
                
                return next(error);
            }
            
            const token = parts[1];
            const verification = this.verifyToken(token);
            
            if (!verification.valid) {
                logger.warning('Token verification failed', {
                    requestId: req.requestId,
                    error: verification.error
                });
                
                const error = ErrorHandler.createAuthError(
                    verification.expired ? '登录状态已过期，请重新登录' : '认证失败：无效的令牌',
                    { 
                        reason: verification.expired ? 'token_expired' : 'invalid_token',
                        expired: verification.expired
                    }
                );
                
                return next(error);
            }
            
            req.user = verification.user;
            req.token = token;
            req.tokenPayload = verification.payload;
            
            if (permissions.length > 0) {
                const hasAllPermissions = permissions.every(perm => 
                    this.hasPermission(verification.user, perm)
                );
                
                if (!hasAllPermissions) {
                    logger.warning('Insufficient permissions', {
                        requestId: req.requestId,
                        user: verification.user.username,
                        requiredPermissions: permissions,
                        userPermissions: verification.user.permissions
                    });
                    
                    const error = ErrorHandler.createAuthError(
                        '权限不足',
                        { 
                            reason: 'insufficient_permissions',
                            required: permissions,
                            available: verification.user.permissions
                        }
                    );
                    error.statusCode = 403;
                    
                    return next(error);
                }
            }
            
            logger.info('Authentication successful', {
                requestId: req.requestId,
                user: verification.user.username,
                role: verification.user.role
            });
            
            next();
        };
    }
    
    optional() {
        return this.middleware({ required: false });
    }
    
    requirePermission(permission) {
        return this.middleware({ required: true, permissions: [permission] });
    }
}

const authService = new AuthService();

module.exports = {
    AuthService,
    authService,
    defaultAuthService: authService
};
