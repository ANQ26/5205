class LoadingManager {
    constructor() {
        this.loadingStates = new Map();
        this.listeners = new Set();
        this.globalLoadingCount = 0;
        this.toastQueue = [];
        this.toastContainer = null;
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
        
        this.notifyListeners();
        
        return {
            key,
            update: (updates) => this.update(key, updates),
            finish: () => this.finish(key)
        };
    }
    
    update(key, updates) {
        const state = this.loadingStates.get(key);
        if (state) {
            Object.assign(state, updates);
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
