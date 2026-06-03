class CacheManager {
    constructor(config) {
        this.config = config || AppConfig.cache;
        this.cache = new Map();
        this.ttlMap = new Map();
        this.storageKey = 'api_response_cache';
        this.storageTTLKey = 'api_response_cache_ttl';

        this.loadFromStorage();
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
            this.saveToStorage();
            return null;
        }

        const value = this.cache.get(key);
        if (value !== undefined) {
            console.log(`[CacheManager] 命中本地缓存: ${key.substring(0, 60)}...`);
        }
        return value || null;
    }

    set(key, value, ttl = null) {
        if (!this.config.enabled) {
            return;
        }

        this.evictIfNeeded();

        const actualTTL = ttl || this.config.defaultTTL;
        this.cache.set(key, value);
        this.ttlMap.set(key, Date.now() + actualTTL);

        this.saveToStorage();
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
            this.saveToStorage();
            return false;
        }

        return this.cache.has(key);
    }

    delete(key) {
        this.cache.delete(key);
        this.ttlMap.delete(key);
        this.saveToStorage();
    }

    clear() {
        this.cache.clear();
        this.ttlMap.clear();
        this.clearStorage();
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
            enabled: this.config.enabled,
            persistEnabled: this.config.persist !== false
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

    // ============ localStorage Persistence ============

    saveToStorage() {
        if (this.config.persist === false) return;

        try {
            const now = Date.now();
            const cacheData = {};
            const ttlData = {};

            for (const [key, value] of this.cache.entries()) {
                const ttl = this.ttlMap.get(key);
                if (ttl && ttl > now) {
                    cacheData[key] = value;
                    ttlData[key] = ttl;
                }
            }

            localStorage.setItem(this.storageKey, JSON.stringify(cacheData));
            localStorage.setItem(this.storageTTLKey, JSON.stringify(ttlData));
        } catch (e) {
            if (e.name === 'QuotaExceededError') {
                this.evictOldestFromStorage();
            }
            console.warn('[CacheManager] 缓存持久化失败:', e.message);
        }
    }

    loadFromStorage() {
        if (this.config.persist === false) return;

        try {
            const cacheStr = localStorage.getItem(this.storageKey);
            const ttlStr = localStorage.getItem(this.storageTTLKey);

            if (!cacheStr || !ttlStr) return;

            const cacheData = JSON.parse(cacheStr);
            const ttlData = JSON.parse(ttlStr);
            const now = Date.now();

            let loaded = 0;
            for (const [key, value] of Object.entries(cacheData)) {
                const ttl = ttlData[key];
                if (ttl && ttl > now) {
                    this.cache.set(key, value);
                    this.ttlMap.set(key, ttl);
                    loaded++;
                }
            }

            if (loaded > 0) {
                console.log(`[CacheManager] 从本地存储恢复 ${loaded} 条缓存记录`);
            }
        } catch (e) {
            console.warn('[CacheManager] 加载本地缓存失败:', e.message);
            this.clearStorage();
        }
    }

    clearStorage() {
        try {
            localStorage.removeItem(this.storageKey);
            localStorage.removeItem(this.storageTTLKey);
        } catch (e) {
            // ignore
        }
    }

    evictOldestFromStorage() {
        const keys = Array.from(this.cache.keys());
        const toRemove = Math.floor(keys.length * 0.5);
        keys.slice(0, toRemove).forEach(key => {
            this.cache.delete(key);
            this.ttlMap.delete(key);
        });
        this.saveToStorage();
    }
}

window.CacheManager = CacheManager;
