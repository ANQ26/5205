class VideoModerationSystem {
    constructor() {
        this.videoFile = null;
        this.isAnalyzing = false;
        this.analysisFrameCount = 0;
        this.safeFrames = [];
        this.suspiciousFrames = [];
        this.totalFrames = 0;
        this.processingStartTime = 0;
        this.cloudUploadCount = 0;
        this.bandwidthSaved = 0;
        
        this.initEventListeners();
        this.initComponents();
    }
    
    async initComponents() {
        try {
            console.log('正在初始化视频审核系统...');
            
            // 初始化WebAssembly模块
            if (document.getElementById('useWasm').checked) {
                await WasmLoader.init();
                console.log('WebAssembly模块加载成功');
            }
            
            // 初始化视频分析器
            await VideoAnalyzer.init();
            console.log('视频分析器初始化成功');
            
            // 初始化云端服务
            CloudService.init();
            console.log('云端服务初始化成功');
            
            this.updateStatus('系统准备就绪，请上传视频');
        } catch (error) {
            console.error('初始化失败:', error);
            this.updateStatus('系统初始化失败: ' + error.message);
        }
    }
    
    initEventListeners() {
        // 视频上传
        const uploadArea = document.getElementById('uploadArea');
        const videoInput = document.getElementById('videoInput');
        
        uploadArea.addEventListener('click', () => videoInput.click());
        
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.classList.add('dragover');
        });
        
        uploadArea.addEventListener('dragleave', () => {
            uploadArea.classList.remove('dragover');
        });
        
        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('dragover');
            const files = e.dataTransfer.files;
            if (files.length > 0 && files[0].type.startsWith('video/')) {
                this.handleVideoFile(files[0]);
            }
        });
        
        videoInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                this.handleVideoFile(e.target.files[0]);
            }
        });
        
        // 控制按钮
        document.getElementById('startAnalysis').addEventListener('click', () => this.startAnalysis());
        document.getElementById('stopAnalysis').addEventListener('click', () => this.stopAnalysis());
        document.getElementById('exportResults').addEventListener('click', () => this.exportResults());
        
        // 设置选项
        document.getElementById('confidenceThreshold').addEventListener('input', (e) => {
            const value = e.target.value;
            document.getElementById('thresholdValue').textContent = value + '%';
        });
        
        // 视频播放事件
        const videoPlayer = document.getElementById('videoPlayer');
        videoPlayer.addEventListener('loadedmetadata', () => {
            this.totalFrames = Math.floor(videoPlayer.duration * 30); // 假设30fps
        });
    }
    
    handleVideoFile(file) {
        this.videoFile = file;
        const videoPlayer = document.getElementById('videoPlayer');
        const objectURL = URL.createObjectURL(file);
        
        videoPlayer.src = objectURL;
        videoPlayer.load();
        
        // 更新UI
        this.updateStatus('视频已加载: ' + file.name);
        document.getElementById('startAnalysis').disabled = false;
        
        // 重置统计
        this.resetStats();
        
        console.log('视频文件已加载:', file.name);
    }
    
    async startAnalysis() {
        if (!this.videoFile || this.isAnalyzing) return;
        
        this.isAnalyzing = true;
        this.processingStartTime = Date.now();
        
        // 更新UI
        document.getElementById('startAnalysis').disabled = true;
        document.getElementById('stopAnalysis').disabled = false;
        document.getElementById('exportResults').disabled = false;
        
        const videoPlayer = document.getElementById('videoPlayer');
        const canvas = document.getElementById('analysisCanvas');
        const ctx = canvas.getContext('2d');
        
        const frameInterval = parseInt(document.getElementById('frameInterval').value);
        const confidenceThreshold = parseInt(document.getElementById('confidenceThreshold').value) / 100;
        const useWasm = document.getElementById('useWasm').checked;
        const enableCloudUpload = document.getElementById('enableCloudUpload').checked;
        
        this.updateStatus('正在分析视频...');
        
        // 播放视频并逐帧分析
        videoPlayer.play();
        
        const analyzeFrame = async () => {
            if (!this.isAnalyzing || videoPlayer.paused || videoPlayer.ended) {
                if (videoPlayer.ended) {
                    this.finishAnalysis();
                }
                return;
            }
            
            if (this.analysisFrameCount % frameInterval === 0) {
                // 将视频帧绘制到Canvas
                canvas.width = videoPlayer.videoWidth;
                canvas.height = videoPlayer.videoHeight;
                ctx.drawImage(videoPlayer, 0, 0, canvas.width, canvas.height);
                
                // 获取图像数据
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                
                let analysisResult;
                if (useWasm && WasmLoader.isReady) {
                    // 使用WebAssembly加速
                    analysisResult = await WasmLoader.analyzeFrame(imageData);
                } else {
                    // 使用纯JavaScript和TensorFlow.js
                    analysisResult = await VideoAnalyzer.analyzeFrame(imageData);
                }
                
                // 更新统计
                this.analysisFrameCount++;
                this.updateStats(analysisResult);
                
                // 检查是否可疑
                if (analysisResult.suspicious) {
                    this.handleSuspiciousFrame(analysisResult, canvas, enableCloudUpload);
                } else {
                    this.handleSafeFrame(analysisResult);
                }
                
                // 更新UI
                document.getElementById('frameCount').textContent = this.analysisFrameCount;
                document.getElementById('confidence').textContent = 
                    (analysisResult.confidence * 100).toFixed(1) + '%';
            }
            
            // 继续下一帧
            requestAnimationFrame(analyzeFrame);
        };
        
        analyzeFrame();
    }
    
    stopAnalysis() {
        this.isAnalyzing = false;
        const videoPlayer = document.getElementById('videoPlayer');
        videoPlayer.pause();
        
        document.getElementById('startAnalysis').disabled = false;
        document.getElementById('stopAnalysis').disabled = true;
        
        this.updateStatus('分析已暂停');
    }
    
    finishAnalysis() {
        this.isAnalyzing = false;
        document.getElementById('startAnalysis').disabled = false;
        document.getElementById('stopAnalysis').disabled = true;
        
        const processingTime = (Date.now() - this.processingStartTime) / 1000;
        const fps = this.analysisFrameCount / processingTime;
        
        document.getElementById('processingSpeed').textContent = fps.toFixed(1);
        
        this.updateStatus('分析完成！');
        this.updateResultsSummary();
    }
    
    handleSafeFrame(analysisResult) {
        this.safeFrames.push({
            frameNumber: this.analysisFrameCount,
            categories: analysisResult.categories,
            confidence: analysisResult.confidence,
            timestamp: Date.now()
        });
        
        this.updateSafeList();
    }
    
    async handleSuspiciousFrame(analysisResult, canvas, enableCloudUpload) {
        this.suspiciousFrames.push({
            frameNumber: this.analysisFrameCount,
            categories: analysisResult.categories,
            confidence: analysisResult.confidence,
            timestamp: Date.now()
        });
        
        this.updateSuspiciousList();
        
        // 上传可疑片段到云端（如果启用）
        if (enableCloudUpload) {
            try {
                // 将Canvas转换为Blob
                canvas.toBlob(async (blob) => {
                    const metadata = {
                        frameNumber: this.analysisFrameCount,
                        timestamp: Date.now(),
                        categories: analysisResult.categories,
                        confidence: analysisResult.confidence,
                        videoName: this.videoFile ? this.videoFile.name : 'unknown'
                    };
                    
                    await CloudService.uploadSuspiciousContent(blob, metadata);
                    this.cloudUploadCount++;
                    document.getElementById('cloudUploadCount').textContent = this.cloudUploadCount;
                    
                    // 计算节省的带宽（假设只上传可疑帧，而不是整个视频）
                    // 这里只是一个估算
                    const frameSize = blob.size;
                    const estimatedVideoSize = this.videoFile ? this.videoFile.size : 0;
                    this.bandwidthSaved = Math.max(0, estimatedVideoSize - this.cloudUploadCount * frameSize) / (1024 * 1024);
                    document.getElementById('bandwidthSaved').textContent = this.bandwidthSaved.toFixed(2);
                    
                    console.log('可疑片段已上传到云端');
                }, 'image/jpeg', 0.8);
            } catch (error) {
                console.error('上传可疑片段失败:', error);
            }
        }
    }
    
    updateStats(analysisResult) {
        document.getElementById('localAnalysisCount').textContent = this.analysisFrameCount;
        
        // 更新置信度显示
        if (analysisResult.suspicious) {
            document.getElementById('analysisStatus').textContent = '检测到可疑内容！';
            document.getElementById('analysisStatus').style.color = '#dc3545';
        } else {
            document.getElementById('analysisStatus').textContent = '分析中...';
            document.getElementById('analysisStatus').style.color = '#007bff';
        }
    }
    
    updateSafeList() {
        const safeList = document.getElementById('safeList');
        if (this.safeFrames.length === 0) {
            safeList.innerHTML = '<p>无</p>';
            return;
        }
        
        // 只显示最近的10个安全帧
        const recentFrames = this.safeFrames.slice(-10);
        safeList.innerHTML = recentFrames.map(frame => `
            <p>帧 ${frame.frameNumber}: ${frame.categories.join(', ')} (置信度: ${(frame.confidence * 100).toFixed(1)}%)</p>
        `).join('');
    }
    
    updateSuspiciousList() {
        const suspiciousList = document.getElementById('suspiciousList');
        if (this.suspiciousFrames.length === 0) {
            suspiciousList.innerHTML = '<p>无</p>';
            return;
        }
        
        suspiciousList.innerHTML = this.suspiciousFrames.map(frame => `
            <p>帧 ${frame.frameNumber}: ${frame.categories.join(', ')} (置信度: ${(frame.confidence * 100).toFixed(1)}%)</p>
        `).join('');
    }
    
    updateResultsSummary() {
        const summary = document.getElementById('resultsSummary');
        const safePercent = this.analysisFrameCount > 0 ? 
            (this.safeFrames.length / this.analysisFrameCount * 100).toFixed(1) : 0;
        const suspiciousPercent = this.analysisFrameCount > 0 ? 
            (this.suspiciousFrames.length / this.analysisFrameCount * 100).toFixed(1) : 0;
        
        summary.innerHTML = `
            <div class="alert alert-info">
                <p><strong>分析完成！</strong></p>
                <p>总分析帧数: ${this.analysisFrameCount}</p>
                <p>安全内容: ${this.safeFrames.length} 帧 (${safePercent}%)</p>
                <p>可疑内容: ${this.suspiciousFrames.length} 帧 (${suspiciousPercent}%)</p>
                <p>云端上传: ${this.cloudUploadCount} 个可疑片段</p>
                <p>节省带宽: ${this.bandwidthSaved.toFixed(2)} MB</p>
            </div>
        `;
    }
    
    updateStatus(message) {
        document.getElementById('analysisStatus').textContent = message;
    }
    
    resetStats() {
        this.analysisFrameCount = 0;
        this.safeFrames = [];
        this.suspiciousFrames = [];
        this.cloudUploadCount = 0;
        this.bandwidthSaved = 0;
        
        document.getElementById('localAnalysisCount').textContent = '0';
        document.getElementById('cloudUploadCount').textContent = '0';
        document.getElementById('processingSpeed').textContent = '0';
        document.getElementById('bandwidthSaved').textContent = '0';
        document.getElementById('frameCount').textContent = '0';
        document.getElementById('confidence').textContent = '0%';
        
        document.getElementById('resultsSummary').innerHTML = '<p>分析尚未开始</p>';
        document.getElementById('safeList').innerHTML = '<p>无</p>';
        document.getElementById('suspiciousList').innerHTML = '<p>无</p>';
    }
    
    exportResults() {
        const results = {
            videoName: this.videoFile ? this.videoFile.name : 'unknown',
            analysisTime: new Date().toISOString(),
            totalFrames: this.analysisFrameCount,
            safeFrames: this.safeFrames,
            suspiciousFrames: this.suspiciousFrames,
            cloudUploadCount: this.cloudUploadCount,
            bandwidthSaved: this.bandwidthSaved,
            settings: {
                confidenceThreshold: document.getElementById('confidenceThreshold').value,
                frameInterval: document.getElementById('frameInterval').value,
                useWasm: document.getElementById('useWasm').checked,
                enableCloudUpload: document.getElementById('enableCloudUpload').checked
            }
        };
        
        const dataStr = JSON.stringify(results, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = `video-moderation-results-${Date.now()}.json`;
        link.click();
        
        console.log('结果已导出');
    }
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    window.videoModerationSystem = new VideoModerationSystem();
});
