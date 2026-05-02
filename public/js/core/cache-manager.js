class CacheManager {
    constructor(config) {
        this.config = config || AppConfig.cache;
        this.cache = new Map();
        this.ttlMap = new Map();
    }
    
    generateKey(method, url, options = {}) {
        const keyParts = [
            method.toUpperCase(),
            url,
            options.body ? JSON.stringify(options.body) : '',
            options.params ? JSON.stringify(options.params) : ''
        ];
        return keyParts.join('|');
    }
    
    get(key) {
        if (!this.config.enabled) {
            return null;
        }
        
        const now = Date.now();
        const ttl = this.ttlMap.get(key);
        
        if (ttl && now > ttl) {
            this.cache.delete(key);
            this.ttlMap.delete(key);
            return null;
        }
        
        return this.cache.get(key) || null;
    }
    
    set(key, value, ttl = null) {
        if (!this.config.enabled) {
            return;
        }
        
        this.evictIfNeeded();
        
        const actualTTL = ttl || this.config.defaultTTL;
        this.cache.set(key, value);
        this.ttlMap.set(key, Date.now() + actualTTL);
    }
    
    has(key) {
        if (!this.config.enabled) {
            return false;
        }
        
        const now = Date.now();
        const ttl = this.ttlMap.get(key);
        
        if (ttl && now > ttl) {
            this.cache.delete(key);
            this.ttlMap.delete(key);
            return false;
        }
        
        return this.cache.has(key);
    }
    
    delete(key) {
        this.cache.delete(key);
        this.ttlMap.delete(key);
    }
    
    clear() {
        this.cache.clear();
        this.ttlMap.clear();
    }
    
    evictIfNeeded() {
        if (this.cache.size >= this.config.maxEntries) {
            const keys = Array.from(this.cache.keys());
            const keysToDelete = keys.slice(0, Math.floor(keys.length * 0.2));
            
            keysToDelete.forEach(key => {
                this.cache.delete(key);
                this.ttlMap.delete(key);
            });
        }
    }
    
    getStats() {
        return {
            size: this.cache.size,
            maxSize: this.config.maxEntries,
            ttlEntries: this.ttlMap.size,
            enabled: this.config.enabled
        };
    }
    
    shouldCache(method, options = {}) {
        if (!this.config.enabled) {
            return false;
        }
        
        if (options.skipCache) {
            return false;
        }
        
        const upperMethod = method.toUpperCase();
        return this.config.methods.includes(upperMethod);
    }
}

window.CacheManager = CacheManager;
