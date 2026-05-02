class HttpClient {
    constructor(options = {}) {
        this.config = { ...AppConfig.api, ...options };
        this.cacheManager = options.cacheManager || new CacheManager();
        this.authManager = options.authManager || new AuthManager();
        this.loadingManager = options.loadingManager || new LoadingManager();
        
        this.rateLimiter = new RateLimiter(AppConfig.rateLimit);
        this.debouncer = new Debouncer();
        this.abortControllers = new Map();
        this.requestIdCounter = 0;
    }
    
    generateRequestId() {
        return `req_${++this.requestIdCounter}_${Date.now()}`;
    }
    
    async request(method, url, options = {}) {
        const requestId = this.generateRequestId();
        const fullUrl = this.buildUrl(url, options.params);
        
        const abortController = new AbortController();
        this.abortControllers.set(requestId, abortController);
        
        const cacheKey = this.cacheManager.generateKey(method, fullUrl, options);
        const shouldCache = this.cacheManager.shouldCache(method, options);
        
        if (shouldCache && this.cacheManager.has(cacheKey)) {
            console.log(`[HttpClient] Cache hit for ${method} ${fullUrl}`);
            return this.cacheManager.get(cacheKey);
        }
        
        const loadingKey = options.loadingKey || requestId;
        let loadingHandle = null;
        
        if (options.showLoading !== false) {
            loadingHandle = this.loadingManager.start(loadingKey, {
                message: options.loadingMessage || '请求中...'
            });
        }
        
        try {
            await this.rateLimiter.waitForSlot();
            
            const response = await this.executeRequestWithRetry(
                method,
                fullUrl,
                options,
                abortController.signal,
                requestId
            );
            
            const result = await this.handleResponse(response, options);
            
            if (shouldCache && !options.skipCache) {
                this.cacheManager.set(cacheKey, result, options.cacheTTL);
            }
            
            if (loadingHandle) {
                loadingHandle.finish({ success: true });
            }
            
            return result;
            
        } catch (error) {
            if (loadingHandle) {
                loadingHandle.finish({ success: false, error });
            }
            
            throw this.handleError(error, options);
            
        } finally {
            this.abortControllers.delete(requestId);
        }
    }
    
    async executeRequestWithRetry(method, url, options, signal, requestId) {
        let lastError = null;
        let retryCount = 0;
        const maxRetries = options.maxRetries ?? this.config.maxRetries;
        
        while (retryCount <= maxRetries) {
            try {
                const fetchOptions = await this.buildFetchOptions(method, options, signal);
                
                console.log(`[HttpClient] ${method} ${url} (attempt ${retryCount + 1}/${maxRetries + 1})`);
                
                const response = await this.executeWithTimeout(
                    url,
                    fetchOptions,
                    options.timeout || this.config.timeout
                );
                
                if (!response.ok) {
                    const error = await this.createHttpError(response);
                    
                    if (this.shouldRetryRequest(error, retryCount, maxRetries, options)) {
                        lastError = error;
                        retryCount++;
                        await this.delayBeforeRetry(retryCount, options);
                        continue;
                    }
                    
                    throw error;
                }
                
                return response;
                
            } catch (error) {
                if (error.name === 'AbortError') {
                    throw error;
                }
                
                if (this.shouldRetryRequest(error, retryCount, maxRetries, options)) {
                    lastError = error;
                    retryCount++;
                    await this.delayBeforeRetry(retryCount, options);
                    continue;
                }
                
                throw error;
            }
        }
        
        throw lastError || ErrorConfig.createCustomError(
            'MAX_RETRIES_EXCEEDED',
            '请求失败，已达到最大重试次数',
            `Maximum retries (${maxRetries}) exceeded`,
            false,
            'error'
        );
    }
    
    async executeWithTimeout(url, options, timeout) {
        const controller = options.signal ? 
            this.chainAbortControllers(options.signal, timeout) :
            new AbortController();
        
        const timeoutId = setTimeout(() => {
            controller.abort();
        }, timeout);
        
        try {
            return await fetch(url, {
                ...options,
                signal: controller.signal
            });
        } catch (error) {
            if (error.name === 'AbortError' && !options.signal?.aborted) {
                throw ErrorConfig.createCustomError(
                    'TIMEOUT_ERROR',
                    '请求超时，请稍后重试',
                    `Request timeout after ${timeout}ms`,
                    true,
                    'warning'
                );
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
        }
    }
    
    chainAbortControllers(parentSignal, timeout) {
        const controller = new AbortController();
        
        parentSignal.addEventListener('abort', () => {
            controller.abort();
        });
        
        return controller;
    }
    
    async buildFetchOptions(method, options, signal) {
        const headers = new Headers(options.headers || {});
        
        if (!headers.has('Content-Type') && 
            method !== 'GET' && 
            method !== 'HEAD' &&
            !(options.body instanceof FormData)) {
            headers.set('Content-Type', 'application/json');
        }
        
        if (options.requireAuth !== false) {
            try {
                await this.authManager.ensureValidToken();
                const authHeader = this.authManager.getAuthHeader();
                for (const [key, value] of Object.entries(authHeader)) {
                    headers.set(key, value);
                }
            } catch (error) {
                if (options.requireAuth) {
                    throw error;
                }
            }
        }
        
        const fetchOptions = {
            method,
            headers,
            credentials: options.credentials || 'same-origin',
            signal
        };
        
        if (options.body) {
            if (options.body instanceof FormData) {
                fetchOptions.body = options.body;
            } else if (typeof options.body === 'object') {
                fetchOptions.body = JSON.stringify(options.body);
            } else {
                fetchOptions.body = options.body;
            }
        }
        
        return fetchOptions;
    }
    
    buildUrl(url, params) {
        let fullUrl = url;
        
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            fullUrl = AppConfig.api.baseUrl + url;
        }
        
        if (params && Object.keys(params).length > 0) {
            const urlObj = new URL(fullUrl, window.location.origin);
            
            for (const [key, value] of Object.entries(params)) {
                if (value !== undefined && value !== null) {
                    urlObj.searchParams.append(key, value);
                }
            }
            
            fullUrl = urlObj.toString();
        }
        
        return fullUrl;
    }
    
    async handleResponse(response, options) {
        const contentType = response.headers.get('Content-Type') || '';
        
        let data;
        if (contentType.includes('application/json')) {
            data = await response.json();
        } else if (contentType.includes('text/')) {
            data = await response.text();
        } else {
            data = await response.blob();
        }
        
        if (options.rawResponse) {
            return {
                response,
                data,
                status: response.status,
                headers: Object.fromEntries(response.headers.entries())
            };
        }
        
        return data;
    }
    
    async createHttpError(response) {
        const errorInfo = ErrorConfig.getErrorByHttpStatus(response.status);
        
        let responseBody;
        try {
            const contentType = response.headers.get('Content-Type') || '';
            if (contentType.includes('application/json')) {
                responseBody = await response.json();
            } else {
                responseBody = await response.text();
            }
        } catch (e) {
            responseBody = null;
        }
        
        const userMessage = responseBody?.message || responseBody?.error || errorInfo.userMessage;
        
        return ErrorConfig.createCustomError(
            errorInfo.code,
            userMessage,
            `HTTP ${response.status}: ${errorInfo.technicalMessage}`,
            errorInfo.retryable,
            errorInfo.logLevel,
            {
                status: response.status,
                statusText: response.statusText,
                responseBody,
                headers: Object.fromEntries(response.headers.entries())
            }
        );
    }
    
    shouldRetryRequest(error, retryCount, maxRetries, options) {
        if (retryCount >= maxRetries) {
            return false;
        }
        
        if (options.retryable === false) {
            return false;
        }
        
        if (error.isCustomError) {
            return error.retryable;
        }
        
        return ErrorConfig.shouldRetry(error);
    }
    
    async delayBeforeRetry(retryCount, options) {
        const baseDelay = options.retryDelay || this.config.retryDelay;
        const multiplier = options.retryBackoffMultiplier || this.config.retryBackoffMultiplier;
        
        const delay = baseDelay * Math.pow(multiplier, retryCount - 1);
        const jitter = delay * 0.1 * (Math.random() * 2 - 1);
        const actualDelay = Math.max(0, delay + jitter);
        
        console.log(`[HttpClient] Retrying in ${actualDelay.toFixed(0)}ms...`);
        
        return new Promise(resolve => setTimeout(resolve, actualDelay));
    }
    
    handleError(error, options) {
        const customError = error.isCustomError ? error : ErrorConfig.fromError(error);
        
        ErrorConfig.logError(customError, {
            url: options.url,
            method: options.method,
            params: options.params
        });
        
        if (options.showErrorToast !== false) {
            this.loadingManager.showError(customError.userMessage);
        }
        
        return customError;
    }
    
    cancelRequest(requestId) {
        const controller = this.abortControllers.get(requestId);
        if (controller) {
            controller.abort();
            this.abortControllers.delete(requestId);
            return true;
        }
        return false;
    }
    
    cancelAllRequests() {
        for (const [requestId, controller] of this.abortControllers) {
            controller.abort();
        }
        this.abortControllers.clear();
    }
    
    get(url, options = {}) {
        return this.request('GET', url, options);
    }
    
    post(url, body, options = {}) {
        return this.request('POST', url, { ...options, body });
    }
    
    put(url, body, options = {}) {
        return this.request('PUT', url, { ...options, body });
    }
    
    patch(url, body, options = {}) {
        return this.request('PATCH', url, { ...options, body });
    }
    
    delete(url, options = {}) {
        return this.request('DELETE', url, options);
    }
    
    upload(url, formData, options = {}) {
        return this.debouncer.debounce(
            `upload_${url}`,
            () => this.post(url, formData, {
                ...options,
                body: formData
            }),
            options.debounceDelay || AppConfig.debounce.uploadDelay
        );
    }
    
    clearCache() {
        this.cacheManager.clear();
    }
    
    invalidateCache(pattern) {
        const keysToDelete = [];
        
        for (const key of this.cacheManager.cache.keys()) {
            if (key.includes(pattern)) {
                keysToDelete.push(key);
            }
        }
        
        keysToDelete.forEach(key => this.cacheManager.delete(key));
    }
}

class RateLimiter {
    constructor(config) {
        this.config = config;
        this.requests = [];
        this.waitingQueue = [];
    }
    
    async waitForSlot() {
        if (!this.config.enabled) {
            return;
        }
        
        const now = Date.now();
        const windowStart = now - this.config.windowMs;
        
        this.requests = this.requests.filter(time => time > windowStart);
        
        if (this.requests.length < this.config.maxRequests) {
            this.requests.push(now);
            return;
        }
        
        return new Promise(resolve => {
            const waitTime = this.requests[0] + this.config.windowMs - now;
            
            this.waitingQueue.push({
                resolve,
                timestamp: now + waitTime
            });
            
            setTimeout(() => {
                this.processQueue();
            }, waitTime);
        });
    }
    
    processQueue() {
        const now = Date.now();
        const windowStart = now - this.config.windowMs;
        
        this.requests = this.requests.filter(time => time > windowStart);
        
        while (this.waitingQueue.length > 0 && 
               this.requests.length < this.config.maxRequests) {
            const next = this.waitingQueue.shift();
            this.requests.push(now);
            next.resolve();
        }
    }
}

class Debouncer {
    constructor() {
        this.timers = new Map();
    }
    
    debounce(key, fn, delay) {
        if (this.timers.has(key)) {
            clearTimeout(this.timers.get(key));
        }
        
        return new Promise((resolve, reject) => {
            const timer = setTimeout(async () => {
                try {
                    const result = await fn();
                    resolve(result);
                } catch (error) {
                    reject(error);
                } finally {
                    this.timers.delete(key);
                }
            }, delay);
            
            this.timers.set(key, timer);
        });
    }
    
    cancel(key) {
        if (this.timers.has(key)) {
            clearTimeout(this.timers.get(key));
            this.timers.delete(key);
            return true;
        }
        return false;
    }
    
    cancelAll() {
        for (const timer of this.timers.values()) {
            clearTimeout(timer);
        }
        this.timers.clear();
    }
}

window.HttpClient = HttpClient;
window.RateLimiter = RateLimiter;
window.Debouncer = Debouncer;
