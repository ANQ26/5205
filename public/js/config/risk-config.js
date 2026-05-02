const RiskConfig = {
    categories: {
        highRisk: [
            { name: 'weapon', keywords: ['weapon', 'knife', 'gun', 'firearm', 'firearm'], severity: 10 },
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
            responsePriority: 'urgent',
            notificationLevel: 'critical'
        },
        medium: {
            threshold: 5,
            recommendedAction: 'priority_review',
            responsePriority: 'high',
            notificationLevel: 'warning'
        },
        low: {
            threshold: 1,
            recommendedAction: 'standard_review',
            responsePriority: 'normal',
            notificationLevel: 'info'
        }
    },
    
    scoring: {
        baseMultiplier: 1,
        keywordMatchBonus: 0.5,
        multipleMatchPenalty: 1.2,
        confidenceWeight: 0.7
    },
    
    actions: {
        immediate_review: {
            description: '立即人工审核',
            autoEscalate: true,
            notifyAdmin: true,
            quarantineContent: true,
            timeLimit: 300
        },
        priority_review: {
            description: '优先人工审核',
            autoEscalate: false,
            notifyAdmin: true,
            quarantineContent: false,
            timeLimit: 1800
        },
        standard_review: {
            description: '标准人工审核',
            autoEscalate: false,
            notifyAdmin: false,
            quarantineContent: false,
            timeLimit: 86400
        },
        no_action: {
            description: '无需操作',
            autoEscalate: false,
            notifyAdmin: false,
            quarantineContent: false,
            timeLimit: 0
        }
    },
    
    getAllKeywords() {
        const allKeywords = [];
        Object.values(this.categories).forEach(categoryGroup => {
            categoryGroup.forEach(category => {
                allKeywords.push(...category.keywords);
            });
        });
        return [...new Set(allKeywords)];
    },
    
    findCategoryByKeyword(keyword) {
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
    },
    
    calculateRiskScore(categories, confidence = 1) {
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
    },
    
    getRecommendedAction(riskLevel) {
        return this.riskLevels[riskLevel]?.recommendedAction || 'standard_review';
    },
    
    getActionConfig(action) {
        return this.actions[action] || this.actions.standard_review;
    }
};

window.RiskConfig = RiskConfig;
