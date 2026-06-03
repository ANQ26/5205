const AppConfig = {
    api: {
        baseUrl: '/api',
        timeout: 30000,
        maxRetries: 3,
        retryDelay: 1000,
        retryBackoffMultiplier: 2
    },

    cache: {
        enabled: true,
        defaultTTL: 60000,
        maxEntries: 100,
        methods: ['GET'],
        persist: true
    },

    rateLimit: {
        enabled: true,
        maxRequests: 10,
        windowMs: 1000,
        keyGenerator: (endpoint) => endpoint
    },

    debounce: {
        uploadDelay: 300,
        searchDelay: 200,
        uploadCooldown: 5000,
        maxUploadsPerWindow: 3,
        uploadWindowMs: 60000
    },

    timeout: {
        default: 30000,
        upload: 60000,
        download: 45000,
        min: 5000,
        max: 120000
    },

    mock: {
        enabled: true,
        localDomains: ['localhost', '127.0.0.1', ''],
        responseDelay: {
            min: 100,
            max: 500
        },
        confirmationRate: 0.9,
        accuracyRange: {
            high: { min: 0.85, max: 0.99 },
            low: { min: 0.3, max: 0.6 }
        }
    },

    auth: {
        tokenKey: 'auth_token',
        refreshTokenKey: 'refresh_token',
        tokenExpiryKey: 'token_expiry',
        headerName: 'Authorization',
        tokenPrefix: 'Bearer ',
        autoRefresh: true,
        refreshThreshold: 300000
    },

    endpoints: {
        upload: '/upload',
        history: '/history',
        statistics: '/statistics',
        review: '/review',
        auth: {
            login: '/auth/login',
            refresh: '/auth/refresh',
            logout: '/auth/logout',
            validate: '/auth/validate'
        }
    }
};

window.AppConfig = AppConfig;
