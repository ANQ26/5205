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

            if (document.getElementById('useWasm').checked) {
                await WasmLoader.init();
                console.log('WebAssembly模块加载成功');
            }

            await VideoAnalyzer.init();
            console.log('视频分析器初始化成功');

            CloudService.init();
            console.log('云端服务初始化成功');

            this.updateAuthUI();
            this.loadUploadLogs();
            this.updateStatus('系统准备就绪，请上传视频');
        } catch (error) {
            console.error('初始化失败:', error);
            this.updateStatus('系统初始化失败: ' + error.message);
        }
    }

    initEventListeners() {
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

        document.getElementById('startAnalysis').addEventListener('click', () => this.startAnalysis());
        document.getElementById('stopAnalysis').addEventListener('click', () => this.stopAnalysis());
        document.getElementById('exportResults').addEventListener('click', () => this.exportResults());

        document.getElementById('confidenceThreshold').addEventListener('input', (e) => {
            const value = e.target.value;
            document.getElementById('thresholdValue').textContent = value + '%';
        });

        const videoPlayer = document.getElementById('videoPlayer');
        videoPlayer.addEventListener('loadedmetadata', () => {
            this.totalFrames = Math.floor(videoPlayer.duration * 30);
        });

        // Auth events
        document.getElementById('loginBtn').addEventListener('click', () => this.showLoginModal());
        document.getElementById('logoutBtn').addEventListener('click', () => this.handleLogout());
        document.getElementById('loginCancel').addEventListener('click', () => this.hideLoginModal());
        document.getElementById('loginForm').addEventListener('submit', (e) => this.handleLogin(e));

        // Settings events
        document.getElementById('requestTimeout').addEventListener('change', (e) => {
            const timeout = parseInt(e.target.value);
            CloudService.setTimeout(timeout);
            CloudService.showInfo(`请求超时时间已设为 ${timeout / 1000} 秒`);
        });

        document.getElementById('maxRetries').addEventListener('change', (e) => {
            const retries = parseInt(e.target.value);
            AppConfig.api.maxRetries = retries;
            CloudService.showInfo(`失败重试次数已设为 ${retries} 次`);
        });

        document.getElementById('enableCache').addEventListener('change', (e) => {
            AppConfig.cache.enabled = e.target.checked;
            if (!e.target.checked) {
                CloudService.clearCache();
            }
            CloudService.showInfo(e.target.checked ? '响应缓存已启用' : '响应缓存已禁用');
        });

        // Log events
        document.getElementById('refreshLogs').addEventListener('click', () => this.loadUploadLogs());
        document.getElementById('exportLogs').addEventListener('click', () => UploadLogger.exportLogs());
        document.getElementById('clearLogs').addEventListener('click', () => {
            if (confirm('确定要清空所有上传日志吗？')) {
                UploadLogger.clearLogs();
                this.loadUploadLogs();
                CloudService.showInfo('上传日志已清空');
            }
        });
    }

    // ============ Auth UI ============

    showLoginModal() {
        document.getElementById('loginModal').classList.add('login-modal-active');
    }

    hideLoginModal() {
        document.getElementById('loginModal').classList.remove('login-modal-active');
        document.getElementById('loginForm').reset();
    }

    async handleLogin(e) {
        e.preventDefault();

        const username = document.getElementById('loginUsername').value.trim();
        const password = document.getElementById('loginPassword').value;

        if (!username || !password) return;

        try {
            await CloudService.login({ username, password });
            this.hideLoginModal();
            this.updateAuthUI();
        } catch (error) {
            // Error toast already shown by CloudService
        }
    }

    async handleLogout() {
        try {
            await CloudService.logout();
            this.updateAuthUI();
        } catch (error) {
            // Error handled internally
        }
    }

    updateAuthUI() {
        const isAuth = CloudService.isAuthenticated();
        const indicator = document.getElementById('authIndicator');
        const text = document.getElementById('authText');
        const loginBtn = document.getElementById('loginBtn');
        const logoutBtn = document.getElementById('logoutBtn');

        if (isAuth) {
            indicator.className = 'auth-indicator auth-indicator-active';
            text.textContent = '已认证';
            loginBtn.style.display = 'none';
            logoutBtn.style.display = 'inline-block';
        } else {
            indicator.className = 'auth-indicator';
            text.textContent = '未登录';
            loginBtn.style.display = 'inline-block';
            logoutBtn.style.display = 'none';
        }
    }

    // ============ Upload Logs UI ============

    loadUploadLogs() {
        const container = document.getElementById('logsContainer');
        const statsEl = document.getElementById('logsStats');

        const logs = UploadLogger.getRecentLogs(30);
        const stats = UploadLogger.getLogStats();

        statsEl.textContent = `共 ${stats.total} 条 | 错误率: ${stats.errorRate}%`;

        if (logs.length === 0) {
            container.innerHTML = '<p class="logs-empty">暂无上传日志</p>';
            return;
        }

        container.innerHTML = logs.reverse().map(log => {
            const time = new Date(log.timestamp).toLocaleString('zh-CN');
            const statusClass = this.getLogStatusClass(log.status);
            const statusText = this.getLogStatusText(log.status);

            return `
                <div class="log-entry log-entry-${statusClass}">
                    <span class="log-time">${time}</span>
                    <span class="log-type">${log.type}</span>
                    <span class="log-status log-status-${statusClass}">${statusText}</span>
                    ${log.error ? `<span class="log-error">${log.error.message || ''}</span>` : ''}
                    ${log.duration ? `<span class="log-duration">${log.duration}ms</span>` : ''}
                </div>
            `;
        }).join('');
    }

    getLogStatusClass(status) {
        const map = {
            'success': 'success',
            'failed': 'error',
            'timeout': 'warning',
            'retrying': 'warning',
            'throttled': 'warning',
            'auth_error': 'error',
            'pending': 'info'
        };
        return map[status] || 'info';
    }

    getLogStatusText(status) {
        const map = {
            'success': '成功',
            'failed': '失败',
            'timeout': '超时',
            'retrying': '重试中',
            'throttled': '已限流',
            'auth_error': '认证错误',
            'pending': '进行中'
        };
        return map[status] || status;
    }

    // ============ Video Handling ============

    handleVideoFile(file) {
        this.videoFile = file;
        const videoPlayer = document.getElementById('videoPlayer');
        const objectURL = URL.createObjectURL(file);

        videoPlayer.src = objectURL;
        videoPlayer.load();

        this.updateStatus('视频已加载: ' + file.name);
        document.getElementById('startAnalysis').disabled = false;

        this.resetStats();

        console.log('视频文件已加载:', file.name);
    }

    async startAnalysis() {
        if (!this.videoFile || this.isAnalyzing) return;

        this.isAnalyzing = true;
        this.processingStartTime = Date.now();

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

        videoPlayer.play();

        const analyzeFrame = async () => {
            if (!this.isAnalyzing || videoPlayer.paused || videoPlayer.ended) {
                if (videoPlayer.ended) {
                    this.finishAnalysis();
                }
                return;
            }

            if (this.analysisFrameCount % frameInterval === 0) {
                canvas.width = videoPlayer.videoWidth;
                canvas.height = videoPlayer.videoHeight;
                ctx.drawImage(videoPlayer, 0, 0, canvas.width, canvas.height);

                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

                let analysisResult;
                if (useWasm && WasmLoader.isReady) {
                    analysisResult = await WasmLoader.analyzeFrame(imageData);
                } else {
                    analysisResult = await VideoAnalyzer.analyzeFrame(imageData);
                }

                this.analysisFrameCount++;
                this.updateStats(analysisResult);

                if (analysisResult.suspicious) {
                    this.handleSuspiciousFrame(analysisResult, canvas, enableCloudUpload);
                } else {
                    this.handleSafeFrame(analysisResult);
                }

                document.getElementById('frameCount').textContent = this.analysisFrameCount;
                document.getElementById('confidence').textContent =
                    (analysisResult.confidence * 100).toFixed(1) + '%';
            }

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
        this.loadUploadLogs();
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

        if (enableCloudUpload) {
            try {
                canvas.toBlob(async (blob) => {
                    const metadata = {
                        frameNumber: this.analysisFrameCount,
                        timestamp: Date.now(),
                        categories: analysisResult.categories,
                        confidence: analysisResult.confidence,
                        videoName: this.videoFile ? this.videoFile.name : 'unknown'
                    };

                    try {
                        await CloudService.uploadSuspiciousContent(blob, metadata);
                        this.cloudUploadCount++;
                        document.getElementById('cloudUploadCount').textContent = this.cloudUploadCount;

                        const frameSize = blob.size;
                        const estimatedVideoSize = this.videoFile ? this.videoFile.size : 0;
                        this.bandwidthSaved = Math.max(0, estimatedVideoSize - this.cloudUploadCount * frameSize) / (1024 * 1024);
                        document.getElementById('bandwidthSaved').textContent = this.bandwidthSaved.toFixed(2);

                        console.log('可疑片段已上传到云端');
                    } catch (error) {
                        console.error('上传可疑片段失败:', error);
                    }

                    this.loadUploadLogs();
                }, 'image/jpeg', 0.8);
            } catch (error) {
                console.error('上传可疑片段失败:', error);
            }
        }
    }

    updateStats(analysisResult) {
        document.getElementById('localAnalysisCount').textContent = this.analysisFrameCount;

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
                enableCloudUpload: document.getElementById('enableCloudUpload').checked,
                requestTimeout: document.getElementById('requestTimeout').value,
                maxRetries: document.getElementById('maxRetries').value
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

document.addEventListener('DOMContentLoaded', () => {
    window.videoModerationSystem = new VideoModerationSystem();
});
