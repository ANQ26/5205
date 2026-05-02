const path = require('path');
const fs = require('fs');

const ServerConfig = {
    server: {
        port: process.env.PORT || 3000,
        host: process.env.HOST || '0.0.0.0',
        env: process.env.NODE_ENV || 'development'
    },
    
    cors: {
        enabled: true,
        origin: process.env.CORS_ORIGIN || '*',
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
    },
    
    api: {
        prefix: '/api',
        version: 'v1',
        timeout: 30000,
        maxRetries: 3
    },
    
    auth: {
        enabled: true,
        jwtSecret: process.env.JWT_SECRET || 'dev-secret-key-change-in-production',
        tokenExpiry: process.env.TOKEN_EXPIRY || '24h',
        refreshTokenExpiry: process.env.REFRESH_TOKEN_EXPIRY || '7d',
        issuer: 'video-moderation-system',
        audience: 'video-moderation-api'
    },
    
    rateLimit: {
        enabled: true,
        windowMs: 60 * 1000,
        maxRequests: 100,
        message: '请求过于频繁，请稍后再试',
        standardHeaders: true,
        legacyHeaders: false
    },
    
    upload: {
        dest: path.join(__dirname, '../../uploads'),
        maxSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'],
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.gif']
    },
    
    risk: {
        categories: {
            highRisk: [
                { name: 'weapon', keywords: ['weapon', 'knife', 'gun', 'firearm'], severity: 10 },
                { name: 'explosive', keywords: ['explosive', 'bomb', 'grenade', 'dynamite', 'tnt'], severity: 10 },
                { name: 'violence', keywords: ['violence', 'blood', 'gore', 'fight', 'attack', 'assault'], severity: 9 },
                { name: 'self_harm', keywords: ['suicide', 'self-harm', 'self_injury', 'cutting'], severity: 10 },
                { name: 'hate', keywords: ['hate', 'racist', 'extremist', 'terrorist', 'supremacist'], severity: 10 }
            ],
            mediumRisk: [
                { name: 'nudity', keywords: ['nudity', 'sexual', 'adult', 'porn', 'explicit'], severity: 7 },
                { name: 'drug', keywords: ['drug', 'cocaine', 'heroine', 'marijuana', 'cannabis', 'lsd', 'meth'], severity: 8 },
                { name: 'theft', keywords: ['theft', 'robbery', 'burglary', 'steal', 'shoplifting'], severity: 6 },
                { name: 'animal_cruelty', keywords: ['animal_cruelty', 'animal_abuse', 'torture'], severity: 8 },
                { name: 'forgery', keywords: ['fake_document', 'forgery', 'counterfeit', 'fraud'], severity: 7 }
            ],
            lowRisk: [
                { name: 'alcohol', keywords: ['alcohol', 'beer', 'wine', 'liquor', 'whiskey', 'vodka'], severity: 3 },
                { name: 'tobacco', keywords: ['smoking', 'cigarette', 'tobacco', 'vape', 'nicotine'], severity: 3 },
                { name: 'gambling', keywords: ['gambling', 'casino', 'betting', 'poker'], severity: 4 }
            ]
        },
        
        riskLevels: {
            high: {
                threshold: 8,
                recommendedAction: 'immediate_review',
                autoEscalate: true,
                notifyAdmin: true,
                quarantineContent: true
            },
            medium: {
                threshold: 5,
                recommendedAction: 'priority_review',
                autoEscalate: false,
                notifyAdmin: true,
                quarantineContent: false
            },
            low: {
                threshold: 1,
                recommendedAction: 'standard_review',
                autoEscalate: false,
                notifyAdmin: false,
                quarantineContent: false
            }
        },
        
        scoring: {
            confidenceWeight: 0.7,
            multipleMatchPenalty: 1.2
        },
        
        confirmationRate: 0.9,
        accuracyRange: {
            high: { min: 0.85, max: 0.99 },
            low: { min: 0.3, max: 0.6 }
        }
    },
    
    mock: {
        enabled: true,
        responseDelay: { min: 100, max: 500 }
    },
    
    logging: {
        level: process.env.LOG_LEVEL || 'info',
        formats: ['console'],
        includeTimestamp: true,
        includeRequestId: true
    },
    
    cache: {
        enabled: true,
        defaultTTL: 60000,
        maxEntries: 1000
    },
    
    users: {
        admin: {
            username: 'admin',
            password: 'admin123',
            role: 'admin',
            permissions: ['read', 'write', 'delete', 'admin']
        },
        reviewer: {
            username: 'reviewer',
            password: 'reviewer123',
            role: 'reviewer',
            permissions: ['read', 'write']
        }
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

ServerConfig.risk.getAllKeywords = function() {
    const allKeywords = [];
    Object.values(this.categories).forEach(categoryGroup => {
        categoryGroup.forEach(category => {
            allKeywords.push(...category.keywords);
        });
    });
    return [...new Set(allKeywords)];
};

ServerConfig.risk.findCategoryByKeyword = function(keyword) {
    const lowerKeyword = keyword.toLowerCase();
    
    for (const [riskLevel, categories] of Object.entries(this.categories)) {
        for (const category of categories) {
            if (category.keywords.some(kw => lowerKeyword.includes(kw.toLowerCase()))) {
                return {
                    ...category,
                    riskLevel: riskLevel
                };
            }
        }
    }
    
    return null;
};

ServerConfig.risk.calculateRiskScore = function(categories, confidence = 1) {
    let totalScore = 0;
    let matchedCategories = [];
    
    if (!categories || categories.length === 0) {
        return {
            score: 0,
            riskLevel: 'low',
            matchedCategories: []
        };
    }
    
    for (const category of categories) {
        const categoryInfo = this.findCategoryByKeyword(category);
        if (categoryInfo) {
            totalScore += categoryInfo.severity;
            matchedCategories.push({
                name: categoryInfo.name,
                severity: categoryInfo.severity,
                riskLevel: categoryInfo.riskLevel,
                originalKeyword: category
            });
        }
    }
    
    const weightedScore = totalScore * this.scoring.confidenceWeight * confidence;
    
    let riskLevel = 'low';
    if (weightedScore >= this.riskLevels.high.threshold) {
        riskLevel = 'high';
    } else if (weightedScore >= this.riskLevels.medium.threshold) {
        riskLevel = 'medium';
    }
    
    return {
        score: weightedScore,
        rawScore: totalScore,
        riskLevel: riskLevel,
        matchedCategories: matchedCategories,
        confidence: confidence
    };
};

ServerConfig.risk.getRiskLevelConfig = function(riskLevel) {
    return this.riskLevels[riskLevel] || this.riskLevels.low;
};

module.exports = ServerConfig;
