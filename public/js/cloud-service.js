class CloudService {
    static apiBaseUrl = '/api';
    static isInitialized = false;
    
    static init() {
        // 初始化云端服务配置
        this.isInitialized = true;
        console.log('云端服务已初始化');
    }
    
    static async uploadSuspiciousContent(imageBlob, metadata) {
        try {
            const formData = new FormData();
            formData.append('image', imageBlob, 'suspicious-frame.jpg');
            formData.append('metadata', JSON.stringify(metadata));
            
            const response = await fetch(`${this.apiBaseUrl}/upload`, {
                method: 'POST',
                body: formData
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            console.log('云端上传成功:', result);
            return result;
            
        } catch (error) {
            console.error('云端上传失败:', error);
            
            // 如果是本地开发环境，模拟云端响应
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                console.log('使用模拟云端响应（本地开发模式）');
                return this.simulateCloudResponse(metadata);
            }
            
            throw error;
        }
    }
    
    static simulateCloudResponse(metadata) {
        // 模拟云端二次审核的响应
        // 在实际应用中，这应该由真正的云端服务返回
        
        // 模拟处理延迟
        const delay = 100 + Math.random() * 500;
        
        return new Promise((resolve) => {
            setTimeout(() => {
                // 模拟云端审核结果
                // 90%的概率确认可疑，10%的概率误报
                const confirmedSuspicious = Math.random() < 0.9;
                
                const response = {
                    success: true,
                    message: '云端二次审核完成',
                    metadata: metadata,
                    cloudAnalysis: {
                        confirmedSuspicious: confirmedSuspicious,
                        confidence: confirmedSuspicious ? 
                            (0.85 + Math.random() * 0.14) : // 85%-99%置信度
                            (0.3 + Math.random() * 0.3),     // 30%-60%置信度
                        riskLevel: confirmedSuspicious ? 
                            this.getRiskLevel(metadata.categories) : 'low',
                        recommendedAction: confirmedSuspicious ? 
                            this.getRecommendedAction(metadata.categories) : 'no_action',
                        categories: metadata.categories,
                        reviewTimestamp: new Date().toISOString(),
                        reviewId: 'review-' + Math.random().toString(36).substr(2, 9)
                    }
                };
                
                // 记录模拟的云端响应
                console.log('模拟云端审核结果:', response.cloudAnalysis);
                
                resolve(response);
            }, delay);
        });
    }
    
    static getRiskLevel(categories) {
        // 根据可疑类别确定风险级别
        if (!categories || categories.length === 0) {
            return 'low';
        }
        
        const highRiskCategories = [
            'weapon', 'gun', 'firearm', 'explosive', 'bomb',
            'violence', 'blood', 'gore',
            'suicide', 'self-harm',
            'hate', 'racist', 'extremist'
        ];
        
        const mediumRiskCategories = [
            'nudity', 'sexual', 'adult',
            'drug', 'cocaine', 'heroine', 'marijuana',
            'theft', 'robbery', 'burglary',
            'animal_cruelty',
            'fake_document', 'forgery'
        ];
        
        const lowRiskCategories = [
            'alcohol', 'beer', 'wine', 'liquor',
            'smoking', 'cigarette', 'tobacco'
        ];
        
        for (const category of categories) {
            const lowerCategory = category.toLowerCase();
            
            if (highRiskCategories.some(high => lowerCategory.includes(high))) {
                return 'high';
            }
            
            if (mediumRiskCategories.some(medium => lowerCategory.includes(medium))) {
                return 'medium';
            }
            
            if (lowRiskCategories.some(low => lowerCategory.includes(low))) {
                return 'low';
            }
        }
        
        return 'medium'; // 默认中等风险
    }
    
    static getRecommendedAction(categories) {
        // 根据可疑类别推荐操作
        const riskLevel = this.getRiskLevel(categories);
        
        switch (riskLevel) {
            case 'high':
                return 'immediate_review';
            case 'medium':
                return 'priority_review';
            case 'low':
                return 'standard_review';
            default:
                return 'review';
        }
    }
    
    static async getAnalysisHistory(startDate, endDate) {
        // 获取分析历史记录
        try {
            const params = new URLSearchParams();
            if (startDate) params.append('startDate', startDate);
            if (endDate) params.append('endDate', endDate);
            
            const response = await fetch(
                `${this.apiBaseUrl}/history?${params.toString()}`,
                { method: 'GET' }
            );
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            return await response.json();
            
        } catch (error) {
            console.error('获取分析历史失败:', error);
            
            // 本地开发模式下返回模拟数据
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                return this.simulateHistory();
            }
            
            throw error;
        }
    }
    
    static simulateHistory() {
        // 模拟历史记录数据
        const history = [];
        const now = Date.now();
        
        // 生成过去7天的模拟数据
        for (let i = 0; i < 7; i++) {
            const date = new Date(now - i * 24 * 60 * 60 * 1000);
            const dateStr = date.toISOString().split('T')[0];
            
            const totalAnalyses = Math.floor(Math.random() * 100) + 10;
            const suspiciousCount = Math.floor(totalAnalyses * (0.05 + Math.random() * 0.1));
            
            history.push({
                date: dateStr,
                totalAnalyses: totalAnalyses,
                safeCount: totalAnalyses - suspiciousCount,
                suspiciousCount: suspiciousCount,
                confirmedCount: Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
                falsePositiveCount: suspiciousCount - Math.floor(suspiciousCount * (0.7 + Math.random() * 0.25)),
                bandwidthSaved: (Math.random() * 500).toFixed(2)
            });
        }
        
        return {
            success: true,
            data: history,
            summary: {
                totalPeriod: 7,
                totalAnalyses: history.reduce((sum, day) => sum + day.totalAnalyses, 0),
                totalSuspicious: history.reduce((sum, day) => sum + day.suspiciousCount, 0),
                totalConfirmed: history.reduce((sum, day) => sum + day.confirmedCount, 0),
                totalBandwidthSaved: history.reduce((sum, day) => sum + parseFloat(day.bandwidthSaved), 0).toFixed(2)
            }
        };
    }
    
    static async getStatistics() {
        // 获取统计数据
        try {
            const response = await fetch(`${this.apiBaseUrl}/statistics`, {
                method: 'GET'
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            return await response.json();
            
        } catch (error) {
            console.error('获取统计数据失败:', error);
            
            // 本地开发模式下返回模拟数据
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                return this.simulateStatistics();
            }
            
            throw error;
        }
    }
    
    static simulateStatistics() {
        // 模拟统计数据
        return {
            success: true,
            data: {
                totalVideosProcessed: Math.floor(Math.random() * 1000) + 500,
                totalFramesAnalyzed: Math.floor(Math.random() * 100000) + 10000,
                suspiciousFramesDetected: Math.floor(Math.random() * 5000) + 500,
                confirmedByCloud: Math.floor(Math.random() * 3000) + 300,
                falsePositives: Math.floor(Math.random() * 500) + 50,
                averageProcessingTime: (15 + Math.random() * 10).toFixed(1), // 毫秒
                bandwidthSaved: (Math.random() * 10000).toFixed(2), // MB
                cloudUploads: Math.floor(Math.random() * 1000) + 100
            },
            performanceMetrics: {
                localAnalysisSpeed: (25 + Math.random() * 15).toFixed(1), // FPS
                cloudResponseTime: (200 + Math.random() * 300).toFixed(0), // 毫秒
                modelAccuracy: (92 + Math.random() * 5).toFixed(1), // 百分比
                falsePositiveRate: (3 + Math.random() * 2).toFixed(1) // 百分比
            }
        };
    }
    
    static async submitReview(reviewId, decision, reviewerNotes = '') {
        // 提交人工审核结果
        try {
            const response = await fetch(`${this.apiBaseUrl}/review`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    reviewId: reviewId,
                    decision: decision,
                    reviewerNotes: reviewerNotes,
                    timestamp: new Date().toISOString()
                })
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            return await response.json();
            
        } catch (error) {
            console.error('提交审核结果失败:', error);
            throw error;
        }
    }
}

// 导出CloudService类
window.CloudService = CloudService;
