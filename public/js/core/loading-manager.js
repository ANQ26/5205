class LoadingManager {
    constructor() {
        this.loadingStates = new Map();
        this.listeners = new Set();
        this.globalLoadingCount = 0;
        this.toastQueue = [];
        this.toastContainer = null;
        this.modalElement = null;
        this.modalVisible = false;
    }

    start(key, options = {}) {
        const state = {
            key,
            loading: true,
            message: options.message || '加载中...',
            progress: options.progress || 0,
            startTime: Date.now(),
            options
        };

        this.loadingStates.set(key, state);
        this.globalLoadingCount++;

        if (options.showModal !== false) {
            this.showModal(state.message, state.progress);
        }

        this.notifyListeners();

        return {
            key,
            update: (updates) => this.update(key, updates),
            finish: (result) => this.finish(key, result)
        };
    }

    update(key, updates) {
        const state = this.loadingStates.get(key);
        if (state) {
            Object.assign(state, updates);
            if (updates.message || updates.progress !== undefined) {
                this.updateModal(updates.message || state.message, updates.progress ?? state.progress);
            }
            this.notifyListeners();
        }
    }

    finish(key, result = {}) {
        const state = this.loadingStates.get(key);
        if (state) {
            state.loading = false;
            state.endTime = Date.now();
            state.duration = state.endTime - state.startTime;
            state.result = result;

            this.globalLoadingCount = Math.max(0, this.globalLoadingCount - 1);

            if (this.globalLoadingCount === 0) {
                this.hideModal();
            }

            setTimeout(() => {
                this.loadingStates.delete(key);
            }, 100);

            this.notifyListeners();
        }
    }

    isLoading(key) {
        if (key) {
            const state = this.loadingStates.get(key);
            return state ? state.loading : false;
        }
        return this.globalLoadingCount > 0;
    }

    getState(key) {
        return this.loadingStates.get(key) || null;
    }

    getGlobalState() {
        return {
            isLoading: this.globalLoadingCount > 0,
            activeLoaders: this.globalLoadingCount,
            states: Array.from(this.loadingStates.values())
        };
    }

    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    notifyListeners() {
        const globalState = this.getGlobalState();
        this.listeners.forEach(listener => {
            try {
                listener(globalState);
            } catch (error) {
                console.error('Loading listener error:', error);
            }
        });
    }

    // ============ Modal Overlay ============

    showModal(message = '正在与云端通信...', progress = 0) {
        this.ensureModal();

        const msgEl = this.modalElement.querySelector('.loading-modal-message');
        const progressBar = this.modalElement.querySelector('.loading-modal-progress-fill');
        const progressText = this.modalElement.querySelector('.loading-modal-progress-text');

        if (msgEl) msgEl.textContent = message;
        if (progressBar) progressBar.style.width = progress + '%';
        if (progressText) progressText.textContent = progress > 0 ? `${progress}%` : '';

        this.modalElement.classList.add('loading-modal-visible');
        this.modalVisible = true;
    }

    updateModal(message, progress) {
        if (!this.modalVisible || !this.modalElement) return;

        const msgEl = this.modalElement.querySelector('.loading-modal-message');
        const progressBar = this.modalElement.querySelector('.loading-modal-progress-fill');
        const progressText = this.modalElement.querySelector('.loading-modal-progress-text');

        if (msgEl && message) msgEl.textContent = message;
        if (progressBar && progress !== undefined) progressBar.style.width = progress + '%';
        if (progressText && progress !== undefined) progressText.textContent = progress > 0 ? `${progress}%` : '';
    }

    hideModal() {
        if (this.modalElement) {
            this.modalElement.classList.remove('loading-modal-visible');
            this.modalVisible = false;
        }
    }

    showRetryModal(message, retryCount, maxRetries) {
        this.ensureModal();

        const msgEl = this.modalElement.querySelector('.loading-modal-message');
        const progressBar = this.modalElement.querySelector('.loading-modal-progress-fill');
        const retryInfo = this.modalElement.querySelector('.loading-modal-retry');

        if (msgEl) msgEl.textContent = message;
        if (progressBar) {
            const progress = ((retryCount) / maxRetries) * 100;
            progressBar.style.width = progress + '%';
            progressBar.classList.add('loading-modal-progress-retry');
        }
        if (retryInfo) {
            retryInfo.textContent = `重试中 (${retryCount}/${maxRetries})...`;
            retryInfo.style.display = 'block';
        }

        this.modalElement.classList.add('loading-modal-visible');
        this.modalVisible = true;
    }

    ensureModal() {
        if (this.modalElement) return;

        this.modalElement = document.createElement('div');
        this.modalElement.className = 'loading-modal-overlay';
        this.modalElement.innerHTML = `
            <div class="loading-modal-content">
                <div class="loading-modal-spinner"></div>
                <p class="loading-modal-message">正在与云端通信...</p>
                <div class="loading-modal-progress">
                    <div class="loading-modal-progress-fill"></div>
                </div>
                <span class="loading-modal-progress-text"></span>
                <span class="loading-modal-retry" style="display:none;"></span>
            </div>
        `;

        document.body.appendChild(this.modalElement);
        this.injectModalStyles();
    }

    injectModalStyles() {
        if (document.getElementById('loading-modal-styles')) return;

        const style = document.createElement('style');
        style.id = 'loading-modal-styles';
        style.textContent = `
            .loading-modal-overlay {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.5);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 10000;
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.3s ease;
                backdrop-filter: blur(4px);
            }

            .loading-modal-visible {
                opacity: 1;
                pointer-events: all;
            }

            .loading-modal-content {
                background: white;
                border-radius: 16px;
                padding: 40px 50px;
                text-align: center;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
                min-width: 320px;
                max-width: 420px;
            }

            .loading-modal-spinner {
                width: 48px;
                height: 48px;
                border: 4px solid #e8e8e8;
                border-top: 4px solid #1890ff;
                border-radius: 50%;
                animation: loading-modal-spin 0.8s linear infinite;
                margin: 0 auto 20px;
            }

            @keyframes loading-modal-spin {
                to { transform: rotate(360deg); }
            }

            .loading-modal-message {
                font-size: 16px;
                color: #333;
                margin: 0 0 20px;
                line-height: 1.5;
            }

            .loading-modal-progress {
                width: 100%;
                height: 6px;
                background: #e8e8e8;
                border-radius: 3px;
                overflow: hidden;
                margin-bottom: 8px;
            }

            .loading-modal-progress-fill {
                height: 100%;
                background: linear-gradient(90deg, #1890ff, #36cfc9);
                border-radius: 3px;
                transition: width 0.3s ease;
                width: 0%;
            }

            .loading-modal-progress-fill.loading-modal-progress-retry {
                background: linear-gradient(90deg, #faad14, #ff7a45);
            }

            .loading-modal-progress-text {
                font-size: 12px;
                color: #888;
            }

            .loading-modal-retry {
                display: block;
                margin-top: 8px;
                font-size: 13px;
                color: #faad14;
                font-weight: 500;
            }
        `;

        document.head.appendChild(style);
    }

    // ============ Toast Notifications ============

    showToast(message, type = 'info', duration = 3000) {
        this.ensureToastContainer();

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `
            <span class="toast-icon">${this.getToastIcon(type)}</span>
            <span class="toast-message">${message}</span>
            <button class="toast-close">&times;</button>
        `;

        this.toastContainer.appendChild(toast);

        const closeBtn = toast.querySelector('.toast-close');
        closeBtn.addEventListener('click', () => this.removeToast(toast));

        toast.addEventListener('click', (e) => {
            if (e.target !== closeBtn) {
                this.removeToast(toast);
            }
        });

        const toastId = Date.now();
        toast.dataset.toastId = toastId;

        this.toastQueue.push({ id: toastId, element: toast });

        if (duration > 0) {
            setTimeout(() => this.removeToast(toast), duration);
        }

        setTimeout(() => toast.classList.add('toast-visible'), 10);

        return toastId;
    }

    removeToast(toastElement) {
        if (!toastElement || !toastElement.parentNode) return;

        toastElement.classList.remove('toast-visible');
        toastElement.classList.add('toast-hiding');

        setTimeout(() => {
            if (toastElement.parentNode) {
                toastElement.parentNode.removeChild(toastElement);
            }

            const toastId = toastElement.dataset.toastId;
            this.toastQueue = this.toastQueue.filter(t => t.id.toString() !== toastId);
        }, 300);
    }

    hideToast(toastId) {
        const toast = this.toastQueue.find(t => t.id.toString() === toastId.toString());
        if (toast) {
            this.removeToast(toast.element);
        }
    }

    ensureToastContainer() {
        if (!this.toastContainer) {
            this.toastContainer = document.createElement('div');
            this.toastContainer.className = 'toast-container';
            document.body.appendChild(this.toastContainer);
            this.injectToastStyles();
        }
    }

    getToastIcon(type) {
        const icons = {
            info: 'ℹ️',
            success: '✅',
            warning: '⚠️',
            error: '❌',
            loading: '⏳'
        };
        return icons[type] || icons.info;
    }

    showSuccess(message, duration = 3000) {
        return this.showToast(message, 'success', duration);
    }

    showError(message, duration = 5000) {
        return this.showToast(message, 'error', duration);
    }

    showWarning(message, duration = 4000) {
        return this.showToast(message, 'warning', duration);
    }

    showInfo(message, duration = 3000) {
        return this.showToast(message, 'info', duration);
    }

    showLoading(message = '加载中...') {
        return this.showToast(message, 'loading', 0);
    }

    injectToastStyles() {
        if (document.getElementById('toast-styles')) return;

        const style = document.createElement('style');
        style.id = 'toast-styles';
        style.textContent = `
            .toast-container {
                position: fixed;
                top: 20px;
                right: 20px;
                z-index: 9999;
                display: flex;
                flex-direction: column;
                gap: 10px;
                max-width: 400px;
            }

            .toast {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 12px 16px;
                border-radius: 8px;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
                transform: translateX(120%);
                opacity: 0;
                transition: all 0.3s ease;
                min-width: 250px;
                backdrop-filter: blur(10px);
            }

            .toast-visible {
                transform: translateX(0);
                opacity: 1;
            }

            .toast-hiding {
                transform: translateX(120%);
                opacity: 0;
            }

            .toast-info {
                background: rgba(230, 242, 255, 0.95);
                border-left: 4px solid #1890ff;
                color: #0050b3;
            }

            .toast-success {
                background: rgba(246, 255, 237, 0.95);
                border-left: 4px solid #52c41a;
                color: #237804;
            }

            .toast-warning {
                background: rgba(255, 251, 230, 0.95);
                border-left: 4px solid #faad14;
                color: #ad6800;
            }

            .toast-error {
                background: rgba(255, 242, 240, 0.95);
                border-left: 4px solid #ff4d4f;
                color: #a8071a;
            }

            .toast-loading {
                background: rgba(255, 255, 255, 0.95);
                border-left: 4px solid #1890ff;
                color: #333;
            }

            .toast-icon {
                font-size: 18px;
                flex-shrink: 0;
            }

            .toast-message {
                flex: 1;
                font-size: 14px;
                line-height: 1.5;
            }

            .toast-close {
                background: none;
                border: none;
                font-size: 18px;
                cursor: pointer;
                padding: 0 4px;
                opacity: 0.6;
                transition: opacity 0.2s;
                flex-shrink: 0;
            }

            .toast-close:hover {
                opacity: 1;
            }

            @keyframes spin {
                to { transform: rotate(360deg); }
            }

            .toast-loading .toast-icon {
                animation: spin 1s linear infinite;
            }

            @media (max-width: 480px) {
                .toast-container {
                    left: 20px;
                    right: 20px;
                    max-width: none;
                }

                .toast {
                    min-width: auto;
                }
            }
        `;

        document.head.appendChild(style);
    }

    wrapWithLoading(promiseFn, key, options = {}) {
        const loading = this.start(key, options);

        return async (...args) => {
            try {
                const result = await promiseFn(...args);
                loading.finish({ success: true, result });
                return result;
            } catch (error) {
                loading.finish({ success: false, error });
                throw error;
            }
        };
    }
}

window.LoadingManager = LoadingManager;
