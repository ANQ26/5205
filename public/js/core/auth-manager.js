class AuthManager {
    constructor(config) {
        this.config = config || AppConfig.auth;
        this.tokenRefreshPromise = null;
        this.isRefreshing = false;
    }
    
    getToken() {
        const token = localStorage.getItem(this.config.tokenKey);
        const expiry = localStorage.getItem(this.config.tokenExpiryKey);
        
        if (!token) {
            return null;
        }
        
        if (expiry) {
            const expiryTime = parseInt(expiry, 10);
            if (Date.now() >= expiryTime) {
                this.clearTokens();
                return null;
            }
        }
        
        return token;
    }
    
    getRefreshToken() {
        return localStorage.getItem(this.config.refreshTokenKey);
    }
    
    setToken(token, expiresIn = null, refreshToken = null) {
        localStorage.setItem(this.config.tokenKey, token);
        
        if (expiresIn) {
            const expiryTime = Date.now() + (expiresIn * 1000);
            localStorage.setItem(this.config.tokenExpiryKey, expiryTime.toString());
        }
        
        if (refreshToken) {
            localStorage.setItem(this.config.refreshTokenKey, refreshToken);
        }
    }
    
    clearTokens() {
        localStorage.removeItem(this.config.tokenKey);
        localStorage.removeItem(this.config.refreshTokenKey);
        localStorage.removeItem(this.config.tokenExpiryKey);
    }
    
    isAuthenticated() {
        const token = this.getToken();
        return !!token;
    }
    
    isTokenExpiringSoon() {
        const expiry = localStorage.getItem(this.config.tokenExpiryKey);
        if (!expiry) {
            return false;
        }
        
        const expiryTime = parseInt(expiry, 10);
        const timeUntilExpiry = expiryTime - Date.now();
        
        return timeUntilExpiry < this.config.refreshThreshold;
    }
    
    getAuthHeader() {
        const token = this.getToken();
        if (!token) {
            return {};
        }
        
        return {
            [this.config.headerName]: this.config.tokenPrefix + token
        };
    }
    
    async validateToken() {
        const token = this.getToken();
        if (!token) {
            return { valid: false, error: 'No token available' };
        }
        
        try {
            const response = await fetch(AppConfig.api.baseUrl + AppConfig.endpoints.auth.validate, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...this.getAuthHeader()
                }
            });
            
            if (response.ok) {
                const data = await response.json();
                return { valid: true, data };
            } else {
                this.clearTokens();
                return { valid: false, error: 'Token validation failed', status: response.status };
            }
        } catch (error) {
            console.error('Token validation error:', error);
            return { valid: false, error: error.message };
        }
    }
    
    async refreshToken() {
        if (this.isRefreshing && this.tokenRefreshPromise) {
            return this.tokenRefreshPromise;
        }
        
        const refreshToken = this.getRefreshToken();
        if (!refreshToken) {
            this.clearTokens();
            throw ErrorConfig.createCustomError(
                'NO_REFRESH_TOKEN',
                '登录状态已过期，请重新登录',
                'No refresh token available',
                false,
                'warning'
            );
        }
        
        this.isRefreshing = true;
        
        this.tokenRefreshPromise = this.performTokenRefresh(refreshToken)
            .finally(() => {
                this.isRefreshing = false;
                this.tokenRefreshPromise = null;
            });
        
        return this.tokenRefreshPromise;
    }
    
    async performTokenRefresh(refreshToken) {
        try {
            const response = await fetch(AppConfig.api.baseUrl + AppConfig.endpoints.auth.refresh, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ refreshToken })
            });
            
            if (response.ok) {
                const data = await response.json();
                this.setToken(data.token, data.expiresIn, data.refreshToken);
                return { success: true, data };
            } else if (response.status === 401) {
                this.clearTokens();
                throw ErrorConfig.createCustomError(
                    'REFRESH_TOKEN_EXPIRED',
                    '登录状态已过期，请重新登录',
                    'Refresh token expired',
                    false,
                    'warning'
                );
            } else {
                throw ErrorConfig.createCustomError(
                    'REFRESH_FAILED',
                    '刷新登录状态失败，请重试',
                    `Token refresh failed with status: ${response.status}`,
                    true,
                    'warning'
                );
            }
        } catch (error) {
            if (error.isCustomError) {
                throw error;
            }
            
            throw ErrorConfig.fromError(error);
        }
    }
    
    async ensureValidToken() {
        if (!this.isAuthenticated()) {
            throw ErrorConfig.createCustomError(
                'NOT_AUTHENTICATED',
                '请先登录',
                'User not authenticated',
                false,
                'warning'
            );
        }
        
        if (this.isTokenExpiringSoon() && this.config.autoRefresh) {
            try {
                await this.refreshToken();
            } catch (error) {
                console.warn('Token refresh failed:', error);
                if (!this.isAuthenticated()) {
                    throw error;
                }
            }
        }
        
        return this.getToken();
    }
    
    async login(credentials) {
        try {
            const response = await fetch(AppConfig.api.baseUrl + AppConfig.endpoints.auth.login, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(credentials)
            });
            
            if (response.ok) {
                const data = await response.json();
                this.setToken(data.token, data.expiresIn, data.refreshToken);
                return { success: true, data };
            } else {
                const errorData = await response.json().catch(() => ({}));
                throw ErrorConfig.createCustomError(
                    'LOGIN_FAILED',
                    errorData.message || '登录失败，请检查用户名和密码',
                    `Login failed with status: ${response.status}`,
                    response.status === 429,
                    response.status === 429 ? 'warning' : 'error'
                );
            }
        } catch (error) {
            if (error.isCustomError) {
                throw error;
            }
            
            throw ErrorConfig.fromError(error);
        }
    }
    
    async logout() {
        try {
            const token = this.getToken();
            if (token) {
                await fetch(AppConfig.api.baseUrl + AppConfig.endpoints.auth.logout, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...this.getAuthHeader()
                    }
                }).catch(() => {});
            }
        } finally {
            this.clearTokens();
        }
        
        return { success: true };
    }
    
    subscribeToAuthChanges(callback) {
        const originalSetItem = Storage.prototype.setItem;
        const originalRemoveItem = Storage.prototype.removeItem;
        
        Storage.prototype.setItem = function(key, value) {
            if (key === AppConfig.auth.tokenKey || key === AppConfig.auth.tokenExpiryKey) {
                setTimeout(() => callback(), 0);
            }
            return originalSetItem.call(this, key, value);
        };
        
        Storage.prototype.removeItem = function(key) {
            if (key === AppConfig.auth.tokenKey || key === AppConfig.auth.tokenExpiryKey) {
                setTimeout(() => callback(), 0);
            }
            return originalRemoveItem.call(this, key, value);
        };
        
        return () => {
            Storage.prototype.setItem = originalSetItem;
            Storage.prototype.removeItem = originalRemoveItem;
        };
    }
}

window.AuthManager = AuthManager;
