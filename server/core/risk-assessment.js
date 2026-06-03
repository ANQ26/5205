const ServerConfig = require('../config/server-config');
const { logger } = require('./logger');

class RiskAssessmentService {
    constructor(config = {}) {
        this.riskConfig = ServerConfig.risk;
        this.mockConfig = ServerConfig.mock;
    }
    
    assessRisk(categories, confidence = 1, metadata = {}) {
        logger.info('开始风险评估', {
            categories,
            confidence,
            metadata: {
                frameNumber: metadata.frameNumber,
                videoName: metadata.videoName
            }
        });
        
        const riskResult = this.riskConfig.calculateRiskScore(categories, confidence);
        
        const riskLevelConfig = this.riskConfig.getRiskLevelConfig(riskResult.riskLevel);
        
        const assessment = {
            ...riskResult,
            riskLevelConfig: {
                ...riskLevelConfig
            },
            assessmentTimestamp: new Date().toISOString(),
            assessmentId: `assessment_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        };
        
        logger.info('风险评估完成', {
            assessmentId: assessment.assessmentId,
            riskLevel: assessment.riskLevel,
            score: assessment.score,
            matchedCategories: assessment.matchedCategories.length
        });
        
        return assessment;
    }
    
    performCloudAnalysis(metadata) {
        const analysisId = `analysis_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        logger.info('执行云端二次分析', {
            analysisId,
            categories: metadata.categories,
            frameNumber: metadata.frameNumber
        });
        
        const categories = metadata.categories || [];
        const hasHighRiskMatch = categories.some(cat => {
            const categoryInfo = this.riskConfig.findCategoryByKeyword(cat);
            return categoryInfo && categoryInfo.riskLevel === 'high';
        });
        
        const confirmedSuspicious = hasHighRiskMatch ? 
            (Math.random() < this.riskConfig.confirmationRate) :
            (Math.random() < (this.riskConfig.confirmationRate * 0.7));
        
        const accuracyRange = confirmedSuspicious ? 
            this.riskConfig.accuracyRange.high : 
            this.riskConfig.accuracyRange.low;
        
        const confidence = accuracyRange.min + Math.random() * (accuracyRange.max - accuracyRange.min);
        
        const riskAssessment = this.assessRisk(categories, confidence, metadata);
        
        const analysisResult = {
            analysisId,
            confirmedSuspicious,
            confidence,
            riskLevel: confirmedSuspicious ? riskAssessment.riskLevel : 'low',
            recommendedAction: confirmedSuspicious ? 
                riskAssessment.riskLevelConfig.recommendedAction : 
                'no_action',
            categories,
            matchedCategories: riskAssessment.matchedCategories,
            riskScore: riskAssessment.score,
            autoEscalate: confirmedSuspicious && riskAssessment.riskLevelConfig.autoEscalate,
            notifyAdmin: confirmedSuspicious && riskAssessment.riskLevelConfig.notifyAdmin,
            quarantineContent: confirmedSuspicious && riskAssessment.riskLevelConfig.quarantineContent,
            reviewTimestamp: new Date().toISOString(),
            reviewId: `review_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        };
        
        logger.info('云端分析完成', {
            analysisId,
            reviewId: analysisResult.reviewId,
            confirmedSuspicious: analysisResult.confirmedSuspicious,
            riskLevel: analysisResult.riskLevel,
            recommendedAction: analysisResult.recommendedAction
        });
        
        return analysisResult;
    }
    
    getRiskCategories() {
        return {
            highRisk: this.riskConfig.categories.highRisk,
            mediumRisk: this.riskConfig.categories.mediumRisk,
            lowRisk: this.riskConfig.categories.lowRisk
        };
    }
    
    getRiskLevelDefinitions() {
        return this.riskConfig.riskLevels;
    }
    
    validateUpload(file, metadata) {
        const errors = [];
        
        if (!file) {
            errors.push('缺少上传文件');
            return { valid: false, errors };
        }
        
        const maxSize = ServerConfig.upload.maxSize;
        if (file.size > maxSize) {
            const maxSizeMB = maxSize / (1024 * 1024);
            errors.push(`文件大小超过限制（最大 ${maxSizeMB}MB）`);
        }
        
        const allowedTypes = ServerConfig.upload.allowedTypes;
        if (!allowedTypes.includes(file.mimetype)) {
            errors.push('不支持的文件格式。只允许上传图片文件');
        }
        
        if (!metadata) {
            errors.push('缺少元数据');
        } else {
            if (!metadata.frameNumber && metadata.frameNumber !== 0) {
                errors.push('缺少帧编号');
            }
            if (!metadata.timestamp) {
                errors.push('缺少时间戳');
            }
        }
        
        return {
            valid: errors.length === 0,
            errors,
            warnings: []
        };
    }
    
    validateReviewSubmission(data) {
        const errors = [];
        
        if (!data.reviewId) {
            errors.push('缺少审核ID');
        }
        
        if (!data.decision) {
            errors.push('缺少审核决策');
        }
        
        const validDecisions = ['approve', 'reject', 'flag', 'escalate'];
        if (data.decision && !validDecisions.includes(data.decision)) {
            errors.push(`无效的审核决策。有效选项: ${validDecisions.join(', ')}`);
        }
        
        return {
            valid: errors.length === 0,
            errors
        };
    }
    
    async simulateDelay() {
        if (!this.mockConfig.enabled) {
            return;
        }
        
        const delay = this.mockConfig.responseDelay.min + 
            Math.random() * (this.mockConfig.responseDelay.max - this.mockConfig.responseDelay.min);
        
        return new Promise(resolve => setTimeout(resolve, delay));
    }
    
    generateStatistics(options = {}) {
        const baseStats = {
            totalVideosProcessed: Math.floor(Math.random() * 1000) + 500,
            totalFramesAnalyzed: Math.floor(Math.random() * 100000) + 10000,
            suspiciousFramesDetected: Math.floor(Math.random() * 5000) + 500,
            confirmedByCloud: Math.floor(Math.random() * 3000) + 300,
            falsePositives: Math.floor(Math.random() * 500) + 50,
            averageProcessingTime: (15 + Math.random() * 10).toFixed(1),
            bandwidthSaved: (Math.random() * 10000).toFixed(2),
            cloudUploads: Math.floor(Math.random() * 1000) + 100
        };
        
        const highRiskCount = Math.floor(baseStats.confirmedByCloud * 0.3);
        const mediumRiskCount = Math.floor(baseStats.confirmedByCloud * 0.5);
        const lowRiskCount = baseStats.confirmedByCloud - highRiskCount - mediumRiskCount;
        
        const performanceMetrics = {
            localAnalysisSpeed: (25 + Math.random() * 15).toFixed(1),
            cloudResponseTime: (200 + Math.random() * 300).toFixed(0),
            modelAccuracy: (92 + Math.random() * 5).toFixed(1),
            falsePositiveRate: (3 + Math.random() * 2).toFixed(1),
            riskDistribution: {
                high: highRiskCount,
                medium: mediumRiskCount,
                low: lowRiskCount
            }
        };
        
        return {
            ...baseStats,
            performanceMetrics,
            generatedAt: new Date().toISOString()
        };
    }
    
    generateHistoryData(days = 7) {
        const history = [];
        const now = Date.now();
        
        for (let i = 0; i < days; i++) {
            const date = new Date(now - i * 24 * 60 * 60 * 1000);
            const dateStr = date.toISOString().split('T')[0];
            
            const totalAnalyses = Math.floor(Math.random() * 100) + 10;
            const suspiciousCount = Math.floor(totalAnalyses * (0.05 + Math.random() * 0.1));
            
            const highRisk = Math.floor(suspiciousCount * 0.3);
            const mediumRisk = Math.floor(suspiciousCount * 0.5);
            const lowRisk = suspiciousCount - highRisk - mediumRisk;
            
            history.push({
                date: dateStr,
                totalAnalyses,
                safeCount: totalAnalyses - suspiciousCount,
                suspiciousCount,
                confirmedCount: Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
                falsePositiveCount: Math.floor(suspiciousCount * (0.1 + Math.random() * 0.15)),
                riskDistribution: {
                    high: highRisk,
                    medium: mediumRisk,
                    low: lowRisk
                },
                bandwidthSaved: (Math.random() * 500).toFixed(2),
                avgProcessingTimeMs: (10 + Math.random() * 20).toFixed(1)
            });
        }
        
        return {
            data: history,
            summary: {
                totalPeriod: days,
                totalAnalyses: history.reduce((sum, day) => sum + day.totalAnalyses, 0),
                totalSuspicious: history.reduce((sum, day) => sum + day.suspiciousCount, 0),
                totalConfirmed: history.reduce((sum, day) => sum + day.confirmedCount, 0),
                totalBandwidthSaved: history.reduce((sum, day) => sum + parseFloat(day.bandwidthSaved), 0).toFixed(2)
            }
        };
    }
}

const riskAssessmentService = new RiskAssessmentService();

module.exports = {
    RiskAssessmentService,
    riskAssessmentService,
    defaultRiskService: riskAssessmentService
};
