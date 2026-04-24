// ==========================================
// AI小说助手 - 核心JavaScript逻辑
// ==========================================

// ==========================================
// 1. 工具函数和常量定义
// ==========================================
const STORAGE_KEYS = {
    NOVELS: 'ai_novel_assistant_novels',
    API_SETTINGS: 'ai_novel_assistant_api_settings',
    CURRENT_NOVEL: 'ai_novel_assistant_current_novel'
};

const DEFAULT_API_SETTINGS = {
    apiKey: '',
    model: 'qwen-max',
    temperature: 0.7,
    savedModels: ['qwen-max', 'qwen-plus', 'qwen-turbo']
};

// 生成唯一ID
function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// 本地存储封装
const Storage = {
    get(key) {
        try {
            const data = localStorage.getItem(key);
            return data ? JSON.parse(data) : null;
        } catch (e) {
            console.error('Storage get error:', e);
            return null;
        }
    },

    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            console.error('Storage set error:', e);
            return false;
        }
    },

    remove(key) {
        try {
            localStorage.removeItem(key);
            return true;
        } catch (e) {
            console.error('Storage remove error:', e);
            return false;
        }
    }
};

// ==========================================
// 2. API管理模块（百炼平台）
// ==========================================
const APIManager = {
    settings: null,

    init() {
        this.settings = Storage.get(STORAGE_KEYS.API_SETTINGS) || { ...DEFAULT_API_SETTINGS };
    },

    saveSettings(settings) {
        this.settings = { ...this.settings, ...settings };
        Storage.set(STORAGE_KEYS.API_SETTINGS, this.settings);
    },

    getSettings() {
        return { ...this.settings };
    },

    hasApiKey() {
        return this.settings.apiKey && this.settings.apiKey.trim().length > 0;
    },

    getSavedModels() {
        return this.settings.savedModels || DEFAULT_API_SETTINGS.savedModels;
    },

    addSavedModel(modelId) {
        if (!modelId || !modelId.trim()) return false;
        
        const trimmedModelId = modelId.trim();
        const savedModels = this.getSavedModels();
        
        if (!savedModels.includes(trimmedModelId)) {
            savedModels.unshift(trimmedModelId);
            this.saveSettings({ savedModels: savedModels });
            return true;
        }
        return false;
    },

    removeSavedModel(modelId) {
        const savedModels = this.getSavedModels();
        const index = savedModels.indexOf(modelId);
        if (index !== -1) {
            savedModels.splice(index, 1);
            this.saveSettings({ savedModels: savedModels });
            return true;
        }
        return false;
    },

    async testConnection(apiKey, modelId) {
        if (!apiKey || !apiKey.trim()) {
            return { success: false, message: '请输入API Key' };
        }

        if (!modelId || !modelId.trim()) {
            return { success: false, message: '请输入模型ID' };
        }

        const url = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
        
        const requestBody = {
            model: modelId.trim(),
            messages: [
                { role: 'user', content: 'Hi' }
            ],
            max_tokens: 10
        };

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey.trim()}`
                },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                let errorMessage = `HTTP错误: ${response.status}`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        if (errorData.error.message) {
                            errorMessage = errorData.error.message;
                        } else if (typeof errorData.error === 'string') {
                            errorMessage = errorData.error;
                        }
                    }
                } catch (e) {
                    // 解析错误时保持原始消息
                }
                return { success: false, message: errorMessage };
            }

            const data = await response.json();
            if (data.choices && data.choices.length > 0) {
                return { 
                    success: true, 
                    message: `连接成功！模型 "${modelId}" 可以正常使用。` 
                };
            } else {
                return { success: false, message: 'API返回格式异常' };
            }

        } catch (error) {
            console.error('API测试错误:', error);
            let errorMessage = '网络错误，请检查网络连接';
            if (error.message) {
                errorMessage = error.message;
            }
            return { success: false, message: errorMessage };
        }
    },

    async callAPI(messages, options = {}) {
        if (!this.hasApiKey()) {
            throw new Error('API Key未设置，请先在设置中配置API Key');
        }

        const url = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
        
        const requestBody = {
            model: options.model || this.settings.model,
            messages: messages,
            temperature: options.temperature || this.settings.temperature,
            stream: options.stream || false
        };

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.settings.apiKey}`
                },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error?.message || `API请求失败: ${response.status}`);
            }

            const data = await response.json();
            return data.choices[0].message.content;
        } catch (error) {
            console.error('API调用错误:', error);
            throw error;
        }
    },

    async callAPIStream(messages, onChunk, options = {}) {
        if (!this.hasApiKey()) {
            throw new Error('API Key未设置，请先在设置中配置API Key');
        }

        const url = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
        
        const requestBody = {
            model: options.model || this.settings.model,
            messages: messages,
            temperature: options.temperature || this.settings.temperature,
            stream: true,
            stream_options: {
                include_usage: true
            }
        };

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.settings.apiKey}`
                },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error?.message || `API请求失败: ${response.status}`);
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const dataStr = line.slice(6);
                        if (dataStr === '[DONE]') continue;
                        
                        try {
                            const data = JSON.parse(dataStr);
                            if (data.choices && data.choices[0].delta) {
                                const content = data.choices[0].delta.content || '';
                                if (content) {
                                    onChunk(content);
                                }
                            }
                        } catch (e) {
                            // 忽略解析错误
                        }
                    }
                }
            }
        } catch (error) {
            console.error('API流式调用错误:', error);
            throw error;
        }
    }
};

// ==========================================
// 3. 小说管理模块
// ==========================================
const NovelManager = {
    novels: [],
    currentNovelId: null,

    init() {
        this.novels = Storage.get(STORAGE_KEYS.NOVELS) || [];
        this.currentNovelId = Storage.get(STORAGE_KEYS.CURRENT_NOVEL);
    },

    save() {
        Storage.set(STORAGE_KEYS.NOVELS, this.novels);
        if (this.currentNovelId) {
            Storage.set(STORAGE_KEYS.CURRENT_NOVEL, this.currentNovelId);
        } else {
            Storage.remove(STORAGE_KEYS.CURRENT_NOVEL);
        }
    },

    createNovel(title, genre, description = '') {
        const novel = {
            id: generateId(),
            title: title || '未命名小说',
            genre: genre || '其他',
            description: description,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            outline: '',
            characters: [],
            messages: [],
            fullText: ''
        };
        this.novels.unshift(novel);
        this.save();
        return novel;
    },

    deleteNovel(novelId) {
        const index = this.novels.findIndex(n => n.id === novelId);
        if (index !== -1) {
            this.novels.splice(index, 1);
            if (this.currentNovelId === novelId) {
                this.currentNovelId = null;
            }
            this.save();
        }
    },

    getNovel(novelId) {
        return this.novels.find(n => n.id === novelId);
    },

    getCurrentNovel() {
        return this.getNovel(this.currentNovelId);
    },

    selectNovel(novelId) {
        this.currentNovelId = novelId;
        this.save();
    },

    updateNovel(novelId, updates) {
        const novel = this.getNovel(novelId);
        if (novel) {
            Object.assign(novel, updates);
            novel.updatedAt = Date.now();
            this.save();
        }
    },

    getAllNovels() {
        return [...this.novels];
    }
};

// ==========================================
// 4. 提示词模板模块
// ==========================================
const PromptTemplates = {
    generateOutline: function(novelInfo, chapterCount) {
        return `请帮我生成一个完整的小说大纲，具体要求如下：

小说标题：${novelInfo.title || '待命名'}
小说类型：${novelInfo.genre || '其他'}
基本构思：${novelInfo.description || '请根据类型自由发挥'}
预计章节数：${chapterCount}章

请生成一个详细的大纲，包括：
1. 故事背景设定
2. 主要人物简介
3. 故事主线发展脉络
4. 分章节大纲（每章包含：章节标题、主要情节、关键转折）
5. 结局走向

请用清晰的层次结构输出，使用Markdown格式。`;
    },

    generateCharacter: function(description, count = 1) {
        const plural = count > 1 ? `${count}个` : '一个';
        return `请帮我设计${plural}小说人物，要求如下：

人物描述：${description}

请为每个人物提供以下信息：
1. 姓名
2. 角色定位（主角/配角/反派等）
3. 性别
4. 年龄
5. 外貌描述
6. 性格特点
7. 能力/技能
8. 背景故事
9. 与其他人物的潜在关系

请用清晰的格式输出，每个人物之间用分隔线分开。`;
    },

    modifySegment: function(originalText, modifyPrompt, style) {
        let styleInstruction = '';
        switch (style) {
            case 'expand':
                styleInstruction = '请扩写这段内容，增加更多的细节描写，让场景更加生动。';
                break;
            case 'condense':
                styleInstruction = '请缩写这段内容，保留核心情节，去除冗余描述。';
                break;
            case 'rewrite':
                styleInstruction = '请改写这段内容，用不同的表达方式重新组织语言。';
                break;
            case 'polish':
                styleInstruction = '请润色这段内容，优化表达方式，让文字更加优美流畅。';
                break;
            default:
                styleInstruction = '请根据要求修改这段内容，保持原有风格。';
        }

        return `${styleInstruction}

修改要求：${modifyPrompt}

原文内容：
${originalText}

请直接输出修改后的内容，不要添加其他说明。`;
    },

    conversationSystem: function(novel) {
        let context = `你是一位专业的小说写作助手，帮助用户创作小说。

当前小说信息：
- 标题：${novel.title}
- 类型：${novel.genre}`;

        if (novel.outline) {
            context += `\n\n小说大纲：\n${novel.outline}`;
        }

        if (novel.characters && novel.characters.length > 0) {
            context += `\n\n人物设定：`;
            novel.characters.forEach(char => {
                context += `\n\n【${char.name}】`;
                context += `\n角色：${char.role}`;
                context += `\n性别：${char.gender || '不详'}`;
                context += `\n年龄：${char.age || '不详'}`;
                if (char.personality) context += `\n性格：${char.personality}`;
                if (char.abilities) context += `\n能力：${char.abilities}`;
                if (char.background) context += `\n背景：${char.background}`;
            });
        }

        context += `\n\n请根据以上背景信息，帮助用户完成小说创作。`;

        return context;
    },

    thinkProcessSystem: function(novel) {
        return `你是一位专业的小说写作助手，帮助用户创作小说。在给出最终回答之前，你需要先展示你的思考过程。

思考过程要求：
1. 分析用户的需求和意图
2. 回顾当前小说的背景、大纲和人物设定
3. 规划如何满足用户的需求
4. 考虑情节的合理性和连贯性
5. 思考如何让内容更加精彩

请用以下格式输出：
<think>
这里是你的思考过程，详细分析如何创作这段内容
</think>

然后再输出最终的小说内容。

${PromptTemplates.conversationSystem(novel)}`;
    }
};

// ==========================================
// 5. UI控制器模块
// ==========================================
const UIController = {
    elements: {},
    selectedText: '',
    editingCharacterId: null,

    init() {
        this.cacheElements();
        this.bindEvents();
        this.renderNovelsList();
        this.loadApiSettings();
        
        if (NovelManager.currentNovelId) {
            const novel = NovelManager.getCurrentNovel();
            if (novel) {
                this.selectNovel(novel.id);
            }
        }
    },

    cacheElements() {
        // 主界面元素
        this.elements = {
            // 侧边栏
            novelsContainer: document.getElementById('novels-container'),
            newNovelBtn: document.getElementById('new-novel-btn'),
            apiSettingsBtn: document.getElementById('api-settings-btn'),
            
            // 主内容区
            noNovelSelected: document.getElementById('no-novel-selected'),
            novelWorkspace: document.getElementById('novel-workspace'),
            
            // 标签页
            tabs: document.querySelectorAll('.tab'),
            panels: document.querySelectorAll('.panel'),
            
            // 对话面板
            messagesContainer: document.getElementById('messages-container'),
            userInput: document.getElementById('user-input'),
            sendBtn: document.getElementById('send-btn'),
            insertOutlineBtn: document.getElementById('insert-outline-btn'),
            insertCharacterBtn: document.getElementById('insert-character-btn'),
            regenerateBtn: document.getElementById('regenerate-btn'),
            
            // 大纲面板
            outlineContent: document.getElementById('outline-content'),
            generateOutlineBtn: document.getElementById('generate-outline-btn'),
            importOutlineBtn: document.getElementById('import-outline-btn'),
            clearOutlineBtn: document.getElementById('clear-outline-btn'),
            
            // 人物面板
            charactersList: document.getElementById('characters-list'),
            newCharacterBtn: document.getElementById('new-character-btn'),
            generateCharacterBtn: document.getElementById('generate-character-btn'),
            
            // 编辑器面板
            editorContent: document.getElementById('editor-content'),
            selectSegmentBtn: document.getElementById('select-segment-btn'),
            modifySegmentBtn: document.getElementById('modify-segment-btn'),
            
            // 工作台操作按钮
            saveNovelBtn: document.getElementById('save-novel-btn'),
            exportNovelBtn: document.getElementById('export-novel-btn'),
            
            // 模态框
            newNovelModal: document.getElementById('new-novel-modal'),
            apiSettingsModal: document.getElementById('api-settings-modal'),
            generateOutlineModal: document.getElementById('generate-outline-modal'),
            characterEditorModal: document.getElementById('character-editor-modal'),
            modifySegmentModal: document.getElementById('modify-segment-modal'),
            importOutlineModal: document.getElementById('import-outline-modal'),
            generateCharacterModal: document.getElementById('generate-character-modal'),
            
            // 新建小说表单
            novelTitle: document.getElementById('novel-title'),
            novelGenre: document.getElementById('novel-genre'),
            novelDescription: document.getElementById('novel-description'),
            createNovelBtn: document.getElementById('create-novel-btn'),
            
            // API设置表单
            apiKey: document.getElementById('api-key'),
            apiModel: document.getElementById('api-model'),
            apiTemperature: document.getElementById('api-temperature'),
            temperatureValue: document.getElementById('temperature-value'),
            saveApiBtn: document.getElementById('save-api-btn'),
            testApiBtn: document.getElementById('test-api-btn'),
            testResult: document.getElementById('test-result'),
            savedModelsList: document.getElementById('saved-models-list'),
            
            // 生成大纲表单
            outlinePrompt: document.getElementById('outline-prompt'),
            outlineChapters: document.getElementById('outline-chapters'),
            confirmGenerateOutlineBtn: document.getElementById('confirm-generate-outline-btn'),
            
            // 人物编辑表单
            charName: document.getElementById('char-name'),
            charRole: document.getElementById('char-role'),
            charGender: document.getElementById('char-gender'),
            charAge: document.getElementById('char-age'),
            charPersonality: document.getElementById('char-personality'),
            charAbilities: document.getElementById('char-abilities'),
            charBackground: document.getElementById('char-background'),
            charRelationship: document.getElementById('char-relationship'),
            customFieldsContainer: document.getElementById('custom-fields-container'),
            addCustomFieldBtn: document.getElementById('add-custom-field-btn'),
            saveCharacterBtn: document.getElementById('save-character-btn'),
            
            // 选段修改表单
            selectedTextPreview: document.getElementById('selected-text-preview'),
            modifyPrompt: document.getElementById('modify-prompt'),
            modifyStyle: document.getElementById('modify-style'),
            confirmModifyBtn: document.getElementById('confirm-modify-btn'),
            
            // 导入大纲表单
            importOutlineText: document.getElementById('import-outline-text'),
            confirmImportOutlineBtn: document.getElementById('confirm-import-outline-btn'),
            
            // 生成人物表单
            genCharPrompt: document.getElementById('gen-char-prompt'),
            genCharCount: document.getElementById('gen-char-count'),
            confirmGenCharBtn: document.getElementById('confirm-gen-char-btn')
        };
    },

    bindEvents() {
        // 侧边栏事件
        this.elements.newNovelBtn.addEventListener('click', () => this.openModal(this.elements.newNovelModal));
        
        // 标签页切换
        this.elements.tabs.forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab));
        });
        
        // 对话面板事件
        this.elements.sendBtn.addEventListener('click', () => this.sendMessage());
        this.elements.userInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        this.elements.insertOutlineBtn.addEventListener('click', () => this.insertOutlineReference());
        this.elements.insertCharacterBtn.addEventListener('click', () => this.insertCharacterReference());
        this.elements.regenerateBtn.addEventListener('click', () => this.regenerateLastMessage());
        
        // 大纲面板事件
        this.elements.generateOutlineBtn.addEventListener('click', () => this.openModal(this.elements.generateOutlineModal));
        this.elements.importOutlineBtn.addEventListener('click', () => this.openModal(this.elements.importOutlineModal));
        this.elements.clearOutlineBtn.addEventListener('click', () => this.clearOutline());
        
        // 人物面板事件
        this.elements.newCharacterBtn.addEventListener('click', () => this.openCharacterEditor());
        this.elements.generateCharacterBtn.addEventListener('click', () => this.openModal(this.elements.generateCharacterModal));
        
        // 编辑器面板事件
        this.elements.selectSegmentBtn.addEventListener('click', () => this.selectTextSegment());
        this.elements.modifySegmentBtn.addEventListener('click', () => this.openModifySegmentModal());
        this.elements.editorContent.addEventListener('input', () => this.saveEditorContent());
        
        // 工作台操作按钮
        this.elements.saveNovelBtn.addEventListener('click', () => this.saveCurrentNovel());
        this.elements.exportNovelBtn.addEventListener('click', () => this.exportNovel());
        
        // 新建小说表单
        this.elements.createNovelBtn.addEventListener('click', () => this.createNewNovel());
        
        // API设置表单
        this.elements.apiTemperature.addEventListener('input', (e) => {
            this.elements.temperatureValue.textContent = e.target.value;
        });
        this.elements.saveApiBtn.addEventListener('click', () => this.saveApiSettings());
        this.elements.testApiBtn.addEventListener('click', () => this.testApiConnection());
        
        this.elements.apiSettingsBtn.addEventListener('click', () => {
            this.loadApiSettings();
            this.openModal(this.elements.apiSettingsModal);
        });
        
        // 生成大纲表单
        this.elements.confirmGenerateOutlineBtn.addEventListener('click', () => this.generateOutline());
        
        // 人物编辑表单
        this.elements.addCustomFieldBtn.addEventListener('click', () => this.addCustomField());
        this.elements.saveCharacterBtn.addEventListener('click', () => this.saveCharacter());
        
        // 快速选择选项事件委托
        this.elements.characterEditorModal.addEventListener('click', (e) => {
            if (e.target.classList.contains('quick-option')) {
                const quickOptions = e.target.closest('.quick-options');
                if (quickOptions) {
                    const targetId = quickOptions.dataset.target;
                    const input = document.getElementById(targetId);
                    if (input) {
                        input.value = e.target.textContent.trim();
                    }
                }
            }
        });
        
        // 选段修改表单
        this.elements.confirmModifyBtn.addEventListener('click', () => this.modifySegment());
        
        // 导入大纲表单
        this.elements.confirmImportOutlineBtn.addEventListener('click', () => this.importOutline());
        
        // 生成人物表单
        this.elements.confirmGenCharBtn.addEventListener('click', () => this.generateCharacters());
        
        // 模态框通用事件
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => {
            modal.querySelector('.modal-close').addEventListener('click', () => this.closeModal(modal));
            modal.querySelectorAll('.modal-cancel').forEach(btn => {
                btn.addEventListener('click', () => this.closeModal(modal));
            });
            modal.addEventListener('click', (e) => {
                if (e.target === modal) this.closeModal(modal);
            });
        });
    },

    // ==========================================
    // 小说列表相关
    // ==========================================
    renderNovelsList() {
        const novels = NovelManager.getAllNovels();
        
        if (novels.length === 0) {
            this.elements.novelsContainer.innerHTML = `
                <div class="empty-list">
                    <p>还没有小说</p>
                    <p style="font-size: 12px;">点击上方按钮创建</p>
                </div>
            `;
            return;
        }
        
        this.elements.novelsContainer.innerHTML = novels.map(novel => `
            <div class="novel-item ${novel.id === NovelManager.currentNovelId ? 'active' : ''}" data-id="${novel.id}">
                <div class="novel-item-title">${this.escapeHtml(novel.title)}</div>
                <div class="novel-item-genre">${this.escapeHtml(novel.genre)}</div>
                <div class="novel-item-actions">
                    <button class="novel-item-delete" data-id="${novel.id}" title="删除">🗑️</button>
                </div>
            </div>
        `).join('');
        
        this.elements.novelsContainer.querySelectorAll('.novel-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (!e.target.classList.contains('novel-item-delete')) {
                    this.selectNovel(item.dataset.id);
                }
            });
        });
        
        this.elements.novelsContainer.querySelectorAll('.novel-item-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('确定要删除这本小说吗？此操作不可撤销。')) {
                    NovelManager.deleteNovel(btn.dataset.id);
                    this.renderNovelsList();
                    this.elements.noNovelSelected.classList.remove('hidden');
                    this.elements.novelWorkspace.classList.add('hidden');
                }
            });
        });
    },

    selectNovel(novelId) {
        NovelManager.selectNovel(novelId);
        const novel = NovelManager.getCurrentNovel();
        
        if (!novel) return;
        
        this.elements.noNovelSelected.classList.add('hidden');
        this.elements.novelWorkspace.classList.remove('hidden');
        
        this.renderNovelsList();
        this.renderMessages();
        this.renderOutline();
        this.renderCharacters();
        this.renderEditor();
        
        this.switchTab(this.elements.tabs[0]);
    },

    createNewNovel() {
        const title = this.elements.novelTitle.value.trim();
        const genre = this.elements.novelGenre.value;
        const description = this.elements.novelDescription.value.trim();
        
        if (!title) {
            alert('请输入小说标题');
            return;
        }
        
        const novel = NovelManager.createNovel(title, genre, description);
        this.closeModal(this.elements.newNovelModal);
        this.elements.novelTitle.value = '';
        this.elements.novelDescription.value = '';
        this.elements.novelGenre.value = '玄幻';
        
        this.renderNovelsList();
        this.selectNovel(novel.id);
    },

    // ==========================================
    // 对话相关
    // ==========================================
    renderMessages() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (novel.messages.length === 0) {
            this.elements.messagesContainer.innerHTML = `
                <div class="empty-list">
                    <p>开始你的创作对话</p>
                    <p style="font-size: 12px;">输入你想要的内容，AI将帮助你创作</p>
                </div>
            `;
            return;
        }
        
        this.elements.messagesContainer.innerHTML = novel.messages.map((msg, index) => `
            <div class="message ${msg.role}" data-index="${index}">
                <div class="message-avatar">
                    ${msg.role === 'user' ? '👤' : '🤖'}
                </div>
                <div class="message-content">
                    ${this.renderMessageContent(msg)}
                </div>
                ${msg.role === 'assistant' ? `
                    <div class="message-actions">
                        <button class="message-action-btn" data-action="copy" data-index="${index}">复制</button>
                        <button class="message-action-btn" data-action="insert" data-index="${index}">插入到正文</button>
                        <button class="message-action-btn" data-action="regenerate" data-index="${index}">重新生成</button>
                    </div>
                ` : ''}
            </div>
        `).join('');
        
        this.elements.messagesContainer.querySelectorAll('.message-action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.dataset.action;
                const index = parseInt(btn.dataset.index);
                this.handleMessageAction(action, index);
            });
        });
        
        this.elements.messagesContainer.scrollTop = this.elements.messagesContainer.scrollHeight;
    },

    renderMessageContent(msg) {
        let content = msg.content || '';
        let thoughtProcess = '';
        
        const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/);
        if (thinkMatch) {
            thoughtProcess = thinkMatch[1].trim();
            content = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
        }
        
        let html = '';
        if (thoughtProcess) {
            html += `
                <div class="thought-process">
                    <div class="thought-process-label">💭 思考过程</div>
                    <div>${this.formatMessage(thoughtProcess)}</div>
                </div>
            `;
        }
        
        html += this.formatMessage(content);
        return html;
    },

    formatMessage(text) {
        return this.escapeHtml(text)
            .replace(/\n/g, '<br>')
            .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
            .replace(/`([^`]+)`/g, '<code>$1</code>');
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    async sendMessage() {
        const input = this.elements.userInput.value.trim();
        if (!input) return;
        
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        novel.messages.push({
            role: 'user',
            content: input
        });
        
        this.elements.userInput.value = '';
        this.renderMessages();
        
        const loadingId = 'loading-' + Date.now();
        this.elements.messagesContainer.innerHTML += `
            <div class="message assistant" id="${loadingId}">
                <div class="message-avatar">🤖</div>
                <div class="message-content">
                    <span class="loading"></span> AI正在思考中...
                </div>
            </div>
        `;
        this.elements.messagesContainer.scrollTop = this.elements.messagesContainer.scrollHeight;
        
        try {
            const messages = [
                { role: 'system', content: PromptTemplates.thinkProcessSystem(novel) },
                ...novel.messages.slice(-10)
            ];
            
            let fullContent = '';
            
            await APIManager.callAPIStream(messages, (chunk) => {
                fullContent += chunk;
                const loadingEl = document.getElementById(loadingId);
                if (loadingEl) {
                    const contentEl = loadingEl.querySelector('.message-content');
                    if (contentEl) {
                        contentEl.innerHTML = this.renderMessageContent({ content: fullContent });
                    }
                }
                this.elements.messagesContainer.scrollTop = this.elements.messagesContainer.scrollHeight;
            });
            
            novel.messages.push({
                role: 'assistant',
                content: fullContent
            });
            
            NovelManager.save();
            this.renderMessages();
            
        } catch (error) {
            const loadingEl = document.getElementById(loadingId);
            if (loadingEl) {
                loadingEl.remove();
            }
            novel.messages.pop();
            NovelManager.save();
            this.renderMessages();
            alert('发生错误：' + error.message);
        }
    },

    handleMessageAction(action, index) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel || !novel.messages[index]) return;
        
        const message = novel.messages[index];
        
        switch (action) {
            case 'copy':
                navigator.clipboard.writeText(message.content).then(() => {
                    alert('已复制到剪贴板');
                });
                break;
            case 'insert':
                this.insertToEditor(message.content);
                break;
            case 'regenerate':
                this.regenerateMessage(index);
                break;
        }
    },

    insertOutlineReference() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.outline) {
            alert('还没有设置大纲，请先在"小说大纲"标签页中添加大纲');
            return;
        }
        
        const reference = `\n\n【参考大纲】\n${novel.outline}\n`;
        this.elements.userInput.value += reference;
        this.elements.userInput.focus();
    },

    insertCharacterReference() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.characters || novel.characters.length === 0) {
            alert('还没有添加人物设定，请先在"人物设定"标签页中添加人物');
            return;
        }
        
        let reference = '\n\n【参考人物】\n';
        novel.characters.forEach(char => {
            reference += `\n- ${char.name} (${char.role})`;
        });
        reference += '\n';
        
        this.elements.userInput.value += reference;
        this.elements.userInput.focus();
    },

    regenerateLastMessage() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const assistantIndex = novel.messages.map(m => m.role).lastIndexOf('assistant');
        if (assistantIndex > 0) {
            this.regenerateMessage(assistantIndex);
        } else {
            alert('没有可重新生成的消息');
        }
    },

    async regenerateMessage(index) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const userIndex = index - 1;
        if (userIndex < 0 || novel.messages[userIndex].role !== 'user') {
            alert('无法重新生成此消息');
            return;
        }
        
        novel.messages = novel.messages.slice(0, userIndex + 1);
        NovelManager.save();
        this.renderMessages();
        
        await this.sendMessage();
    },

    // ==========================================
    // 大纲相关
    // ==========================================
    renderOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.outline) {
            this.elements.outlineContent.innerHTML = `
                <div class="empty-list">
                    <p>还没有设置大纲</p>
                    <p style="font-size: 12px;">点击上方按钮生成或导入大纲</p>
                </div>
            `;
            return;
        }
        
        this.elements.outlineContent.innerHTML = '';
        const textarea = document.createElement('textarea');
        textarea.value = novel.outline;
        textarea.style.width = '100%';
        textarea.style.height = '100%';
        textarea.style.minHeight = '300px';
        textarea.style.padding = '16px';
        textarea.style.border = 'none';
        textarea.style.borderRadius = 'var(--radius-md)';
        textarea.style.backgroundColor = 'var(--input-bg)';
        textarea.style.color = 'var(--text-color)';
        textarea.style.fontSize = '14px';
        textarea.style.lineHeight = '1.8';
        textarea.style.resize = 'vertical';
        textarea.style.outline = 'none';
        textarea.style.fontFamily = 'inherit';
        textarea.placeholder = '在此编辑大纲内容...';
        
        const saveTimeout = { timer: null };
        textarea.addEventListener('input', () => {
            if (saveTimeout.timer) {
                clearTimeout(saveTimeout.timer);
            }
            saveTimeout.timer = setTimeout(() => {
                novel.outline = textarea.value;
                NovelManager.save();
            }, 500);
        });
        
        this.elements.outlineContent.appendChild(textarea);
    },

    async generateOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.closeModal(this.elements.generateOutlineModal);
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const prompt = this.elements.outlinePrompt.value.trim();
        const chapters = this.elements.outlineChapters.value;
        
        if (!prompt && !novel.description) {
            alert('请输入小说构思描述');
            return;
        }
        
        this.closeModal(this.elements.generateOutlineModal);
        
        const novelInfo = {
            title: novel.title,
            genre: novel.genre,
            description: prompt || novel.description
        };
        
        try {
            const messages = [
                { role: 'user', content: PromptTemplates.generateOutline(novelInfo, chapters) }
            ];
            
            this.elements.outlineContent.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <span class="loading"></span>
                    <p style="margin-top: 16px;">正在生成大纲，请稍候...</p>
                </div>
            `;
            
            const outline = await APIManager.callAPI(messages);
            
            novel.outline = outline;
            NovelManager.save();
            this.renderOutline();
            
            const extractedCount = this.extractCharactersFromOutline(outline, novel);
            if (extractedCount > 0) {
                if (confirm(`大纲中检测到 ${extractedCount} 个人物，是否同步到人物设定？`)) {
                    this.renderCharacters();
                }
            } else {
                alert('大纲生成成功！');
            }
            
        } catch (error) {
            alert('生成大纲失败：' + error.message);
            this.renderOutline();
        }
    },

    extractCharactersFromOutline(outlineText, novel) {
        if (!outlineText || !novel) return 0;
        
        const existingNames = novel.characters ? novel.characters.map(c => c.name) : [];
        let addedCount = 0;
        
        const characterSections = outlineText.split(/(?:主要人物|人物介绍|人物设定|【人物】)[：:]*\s*/i);
        
        characterSections.forEach(section => {
            const lines = section.split('\n');
            let currentCharacter = null;
            
            lines.forEach(line => {
                line = line.trim();
                if (!line) return;
                
                const nameMatch = line.match(/^[-\*•\d]+[、.．]\s*([^：:：]+)[：:：]/);
                if (nameMatch) {
                    const name = nameMatch[1].trim();
                    if (name && !existingNames.includes(name)) {
                        if (currentCharacter) {
                            novel.characters.push(currentCharacter);
                            existingNames.push(currentCharacter.name);
                            addedCount++;
                        }
                        currentCharacter = {
                            id: generateId(),
                            name: name,
                            role: '配角',
                            gender: '',
                            age: '',
                            personality: '',
                            abilities: '',
                            background: '',
                            relationship: '',
                            customFields: []
                        };
                        
                        const restMatch = line.match(/^[-\*•\d]+[、.．]\s*[^：:：]+[：:：]\s*(.+)$/);
                        if (restMatch && currentCharacter) {
                            const content = restMatch[1].trim();
                            if (content.includes('主角')) currentCharacter.role = '主角';
                            else if (content.includes('反派')) currentCharacter.role = '反派';
                            currentCharacter.background = content;
                        }
                    } else if (name && currentCharacter && currentCharacter.name !== name) {
                        if (currentCharacter) {
                            novel.characters.push(currentCharacter);
                            existingNames.push(currentCharacter.name);
                            addedCount++;
                        }
                        currentCharacter = {
                            id: generateId(),
                            name: name,
                            role: '配角',
                            gender: '',
                            age: '',
                            personality: '',
                            abilities: '',
                            background: '',
                            relationship: '',
                            customFields: []
                        };
                    }
                } else if (currentCharacter) {
                    const lowerLine = line.toLowerCase();
                    
                    if (lowerLine.includes('性别') || line.includes('男') || line.includes('女')) {
                        if (line.includes('：') || line.includes(':')) {
                            const genderMatch = line.match(/[性別][：:：]\s*([^，,\s]+)/);
                            if (genderMatch) {
                                currentCharacter.gender = genderMatch[1].trim();
                            }
                        } else if (line.includes('男') && !line.includes('女')) {
                            currentCharacter.gender = '男';
                        } else if (line.includes('女') && !line.includes('男')) {
                            currentCharacter.gender = '女';
                        }
                    }
                    
                    if (lowerLine.includes('年龄') || lowerLine.includes('年纪')) {
                        const ageMatch = line.match(/[年齡纪][：:：]\s*([^，,\s]+)/);
                        if (ageMatch) {
                            currentCharacter.age = ageMatch[1].trim();
                        }
                    }
                    
                    if (lowerLine.includes('性格')) {
                        const personalityMatch = line.match(/[性恪][：:：]\s*(.+)$/);
                        if (personalityMatch) {
                            currentCharacter.personality = personalityMatch[1].trim();
                        }
                    }
                    
                    if (lowerLine.includes('能力') || lowerLine.includes('技能')) {
                        const abilityMatch = line.match(/(?:能力|技能)[：:：]\s*(.+)$/);
                        if (abilityMatch) {
                            currentCharacter.abilities = abilityMatch[1].trim();
                        }
                    }
                    
                    if (lowerLine.includes('背景') || lowerLine.includes('介绍')) {
                        const bgMatch = line.match(/(?:背景|介绍)[：:：]\s*(.+)$/);
                        if (bgMatch) {
                            currentCharacter.background = (currentCharacter.background ? currentCharacter.background + '\n' : '') + bgMatch[1].trim();
                        }
                    }
                    
                    if (lowerLine.includes('主角')) currentCharacter.role = '主角';
                    if (lowerLine.includes('反派')) currentCharacter.role = '反派';
                }
            });
            
            if (currentCharacter && !existingNames.includes(currentCharacter.name)) {
                novel.characters.push(currentCharacter);
                addedCount++;
            }
        });
        
        if (addedCount > 0) {
            NovelManager.save();
        }
        
        return addedCount;
    },

    importOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const content = this.elements.importOutlineText.value.trim();
        if (!content) {
            alert('请输入大纲内容');
            return;
        }
        
        novel.outline = content;
        NovelManager.save();
        this.closeModal(this.elements.importOutlineModal);
        this.elements.importOutlineText.value = '';
        this.renderOutline();
        
        const extractedCount = this.extractCharactersFromOutline(content, novel);
        if (extractedCount > 0) {
            if (confirm(`大纲中检测到 ${extractedCount} 个人物，是否同步到人物设定？`)) {
                this.renderCharacters();
            } else {
                alert('大纲导入成功！');
            }
        } else {
            alert('大纲导入成功！');
        }
    },

    clearOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (confirm('确定要清空大纲吗？')) {
            novel.outline = '';
            NovelManager.save();
            this.renderOutline();
        }
    },

    // ==========================================
    // 人物设定相关
    // ==========================================
    renderCharacters() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.characters || novel.characters.length === 0) {
            this.elements.charactersList.innerHTML = `
                <div class="empty-list" style="grid-column: 1/-1;">
                    <p>还没有添加人物</p>
                    <p style="font-size: 12px;">点击上方按钮添加或生成人物</p>
                </div>
            `;
            return;
        }
        
        this.elements.charactersList.innerHTML = novel.characters.map(char => `
            <div class="character-card" data-id="${char.id}">
                <div class="character-header">
                    <div class="character-name">${this.escapeHtml(char.name)}</div>
                    <div class="character-role">${this.escapeHtml(char.role)}</div>
                </div>
                <div class="character-details">
                    ${char.gender ? `<div class="character-detail"><span class="character-detail-label">性别:</span><span class="character-detail-value">${this.escapeHtml(char.gender)}</span></div>` : ''}
                    ${char.age ? `<div class="character-detail"><span class="character-detail-label">年龄:</span><span class="character-detail-value">${this.escapeHtml(char.age)}</span></div>` : ''}
                    ${char.personality ? `<div class="character-detail"><span class="character-detail-label">性格:</span><span class="character-detail-value">${this.escapeHtml(char.personality)}</span></div>` : ''}
                    ${char.abilities ? `<div class="character-detail"><span class="character-detail-label">能力:</span><span class="character-detail-value">${this.escapeHtml(char.abilities)}</span></div>` : ''}
                </div>
                <div class="character-actions">
                    <button class="btn-sm character-edit" data-id="${char.id}">编辑</button>
                    <button class="btn-sm character-delete" data-id="${char.id}" style="color: var(--danger-color);">删除</button>
                </div>
            </div>
        `).join('');
        
        this.elements.charactersList.querySelectorAll('.character-edit').forEach(btn => {
            btn.addEventListener('click', () => this.openCharacterEditor(btn.dataset.id));
        });
        
        this.elements.charactersList.querySelectorAll('.character-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                if (confirm('确定要删除这个人物吗？')) {
                    this.deleteCharacter(btn.dataset.id);
                }
            });
        });
    },

    openCharacterEditor(characterId = null) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        this.editingCharacterId = characterId;
        
        if (characterId) {
            const character = novel.characters.find(c => c.id === characterId);
            if (character) {
                this.elements.charName.value = character.name || '';
                this.elements.charRole.value = character.role || '';
                this.elements.charGender.value = character.gender || '';
                this.elements.charAge.value = character.age || '';
                this.elements.charPersonality.value = character.personality || '';
                this.elements.charAbilities.value = character.abilities || '';
                this.elements.charBackground.value = character.background || '';
                this.elements.charRelationship.value = character.relationship || '';
                
                this.elements.customFieldsContainer.innerHTML = '';
                if (character.customFields) {
                    character.customFields.forEach(field => {
                        this.addCustomField(field.name, field.value);
                    });
                }
            }
        } else {
            this.elements.charName.value = '';
            this.elements.charRole.value = '';
            this.elements.charGender.value = '';
            this.elements.charAge.value = '';
            this.elements.charPersonality.value = '';
            this.elements.charAbilities.value = '';
            this.elements.charBackground.value = '';
            this.elements.charRelationship.value = '';
            this.elements.customFieldsContainer.innerHTML = '';
        }
        
        this.openModal(this.elements.characterEditorModal);
    },

    saveCharacter() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const name = this.elements.charName.value.trim();
        if (!name) {
            alert('请输入人物姓名');
            return;
        }
        
        const customFields = [];
        this.elements.customFieldsContainer.querySelectorAll('.custom-field').forEach(field => {
            const inputs = field.querySelectorAll('input');
            if (inputs[0] && inputs[1]) {
                const fieldName = inputs[0].value.trim();
                const fieldValue = inputs[1].value.trim();
                if (fieldName) {
                    customFields.push({ name: fieldName, value: fieldValue });
                }
            }
        });
        
        const characterData = {
            name: name,
            role: this.elements.charRole.value,
            gender: this.elements.charGender.value,
            age: this.elements.charAge.value.trim(),
            personality: this.elements.charPersonality.value.trim(),
            abilities: this.elements.charAbilities.value.trim(),
            background: this.elements.charBackground.value.trim(),
            relationship: this.elements.charRelationship.value.trim(),
            customFields: customFields
        };
        
        if (this.editingCharacterId) {
            const index = novel.characters.findIndex(c => c.id === this.editingCharacterId);
            if (index !== -1) {
                novel.characters[index] = { ...novel.characters[index], ...characterData };
            }
        } else {
            novel.characters.push({
                id: generateId(),
                ...characterData
            });
        }
        
        NovelManager.save();
        this.closeModal(this.elements.characterEditorModal);
        this.renderCharacters();
        alert('人物保存成功！');
    },

    deleteCharacter(characterId) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        novel.characters = novel.characters.filter(c => c.id !== characterId);
        NovelManager.save();
        this.renderCharacters();
    },

    addCustomField(name = '', value = '') {
        const fieldHtml = `
            <div class="custom-field">
                <input type="text" placeholder="字段名" value="${this.escapeHtml(name)}">
                <input type="text" placeholder="字段值" value="${this.escapeHtml(value)}">
                <button type="button" class="remove-field-btn">&times;</button>
            </div>
        `;
        this.elements.customFieldsContainer.insertAdjacentHTML('beforeend', fieldHtml);
        
        const lastField = this.elements.customFieldsContainer.lastElementChild;
        lastField.querySelector('.remove-field-btn').addEventListener('click', function() {
            lastField.remove();
        });
    },

    async generateCharacters() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.closeModal(this.elements.generateCharacterModal);
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const prompt = this.elements.genCharPrompt.value.trim();
        const count = this.elements.genCharCount.value;
        
        if (!prompt) {
            alert('请描述你想要的人物');
            return;
        }
        
        this.closeModal(this.elements.generateCharacterModal);
        
        try {
            const messages = [
                { role: 'user', content: PromptTemplates.generateCharacter(prompt, count) }
            ];
            
            this.elements.charactersList.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; padding: 40px;">
                    <span class="loading"></span>
                    <p style="margin-top: 16px;">正在生成人物设定，请稍候...</p>
                </div>
            `;
            
            const response = await APIManager.callAPI(messages);
            const characters = this.parseGeneratedCharacters(response);
            
            characters.forEach(char => {
                novel.characters.push({
                    id: generateId(),
                    ...char
                });
            });
            
            NovelManager.save();
            this.renderCharacters();
            
            alert(`成功生成 ${characters.length} 个人物！`);
            
        } catch (error) {
            alert('生成人物失败：' + error.message);
            this.renderCharacters();
        }
    },

    parseGeneratedCharacters(text) {
        const characters = [];
        const sections = text.split(/---+|={3,}/).filter(s => s.trim());
        
        sections.forEach(section => {
            const character = {};
            
            const nameMatch = section.match(/(?:姓名|名字)[：:]\s*([^\n]+)/i);
            if (nameMatch) character.name = nameMatch[1].trim();
            
            const roleMatch = section.match(/(?:角色|定位)[：:]\s*([^\n]+)/i);
            if (roleMatch) character.role = roleMatch[1].trim();
            
            const genderMatch = section.match(/性别[：:]\s*([^\n]+)/i);
            if (genderMatch) character.gender = genderMatch[1].trim();
            
            const ageMatch = section.match(/年龄[：:]\s*([^\n]+)/i);
            if (ageMatch) character.age = ageMatch[1].trim();
            
            const personalityMatch = section.match(/(?:性格|特点)[：:]\s*((?:(?!\n(?:能力|背景|关系|姓名|角色|性别|年龄))[\s\S])+)/i);
            if (personalityMatch) character.personality = personalityMatch[1].trim();
            
            const abilitiesMatch = section.match(/(?:能力|技能)[：:]\s*((?:(?!\n(?:性格|背景|关系|姓名|角色|性别|年龄))[\s\S])+)/i);
            if (abilitiesMatch) character.abilities = abilitiesMatch[1].trim();
            
            const backgroundMatch = section.match(/(?:背景|故事)[：:]\s*((?:(?!\n(?:性格|能力|关系|姓名|角色|性别|年龄))[\s\S])+)/i);
            if (backgroundMatch) character.background = backgroundMatch[1].trim();
            
            if (character.name) {
                if (!character.role) character.role = '配角';
                characters.push(character);
            }
        });
        
        return characters;
    },

    // ==========================================
    // 编辑器相关
    // ==========================================
    renderEditor() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        this.elements.editorContent.innerHTML = novel.fullText || '';
    },

    saveEditorContent() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        novel.fullText = this.elements.editorContent.innerHTML;
        NovelManager.save();
    },

    insertToEditor(content) {
        let cleanContent = content;
        const thinkMatch = cleanContent.match(/<think>[\s\S]*?<\/think>/);
        if (thinkMatch) {
            cleanContent = cleanContent.replace(/<think>[\s\S]*?<\/think>/, '').trim();
        }
        
        this.elements.editorContent.innerHTML += '\n\n' + this.escapeHtml(cleanContent).replace(/\n/g, '<br>');
        this.saveEditorContent();
        this.switchTab(this.elements.tabs[3]);
    },

    selectTextSegment() {
        const selection = window.getSelection();
        if (!selection.rangeCount || selection.isCollapsed) {
            alert('请先在编辑器中选择要修改的文字片段');
            return;
        }
        
        const range = selection.getRangeAt(0);
        if (!this.elements.editorContent.contains(range.commonAncestorContainer)) {
            alert('请在编辑器中选择文字');
            return;
        }
        
        this.selectedText = range.toString();
        if (!this.selectedText.trim()) {
            alert('选择的内容为空');
            return;
        }
        
        this.openModifySegmentModal();
    },

    openModifySegmentModal() {
        if (!this.selectedText) {
            const selection = window.getSelection();
            if (selection.rangeCount && !selection.isCollapsed) {
                this.selectedText = selection.toString();
            }
        }
        
        if (!this.selectedText) {
            alert('请先选择要修改的文字片段');
            return;
        }
        
        this.elements.selectedTextPreview.textContent = this.selectedText;
        this.elements.modifyPrompt.value = '';
        this.elements.modifyStyle.value = 'default';
        
        this.openModal(this.elements.modifySegmentModal);
    },

    async modifySegment() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.closeModal(this.elements.modifySegmentModal);
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const prompt = this.elements.modifyPrompt.value.trim();
        const style = this.elements.modifyStyle.value;
        
        if (!prompt) {
            alert('请描述你想要如何修改这段文字');
            return;
        }
        
        this.closeModal(this.elements.modifySegmentModal);
        
        try {
            const messages = [
                { role: 'user', content: PromptTemplates.modifySegment(this.selectedText, prompt, style) }
            ];
            
            const tempContent = this.elements.editorContent.innerHTML;
            this.elements.editorContent.innerHTML = `
                <div style="text-align: center; padding: 40px; color: var(--text-muted);">
                    <span class="loading"></span>
                    <p style="margin-top: 16px;">正在修改文字，请稍候...</p>
                </div>
            `;
            
            const modifiedText = await APIManager.callAPI(messages);
            
            const selection = window.getSelection();
            if (selection.rangeCount) {
                selection.removeAllRanges();
            }
            
            const findAndReplace = (container, searchText, replaceText) => {
                const treeWalker = document.createTreeWalker(
                    container,
                    NodeFilter.SHOW_TEXT,
                    null,
                    false
                );
                
                let node;
                while (node = treeWalker.nextNode()) {
                    const index = node.nodeValue.indexOf(searchText);
                    if (index !== -1) {
                        const range = document.createRange();
                        range.setStart(node, index);
                        range.setEnd(node, index + searchText.length);
                        
                        const replacement = document.createElement('span');
                        replacement.innerHTML = this.escapeHtml(replaceText).replace(/\n/g, '<br>');
                        
                        range.deleteContents();
                        range.insertNode(replacement);
                        return true;
                    }
                }
                return false;
            };
            
            this.elements.editorContent.innerHTML = tempContent;
            
            if (!findAndReplace(this.elements.editorContent, this.selectedText, modifiedText)) {
                this.elements.editorContent.innerHTML = this.elements.editorContent.innerHTML.replace(
                    this.escapeHtml(this.selectedText),
                    this.escapeHtml(modifiedText).replace(/\n/g, '<br>')
                );
            }
            
            this.saveEditorContent();
            this.selectedText = '';
            alert('修改完成！');
            
        } catch (error) {
            alert('修改失败：' + error.message);
        }
    },

    // ==========================================
    // 其他功能
    // ==========================================
    loadApiSettings() {
        const settings = APIManager.getSettings();
        this.elements.apiKey.value = settings.apiKey || '';
        this.elements.apiModel.value = settings.model || 'qwen-max';
        this.elements.apiTemperature.value = settings.temperature || 0.7;
        this.elements.temperatureValue.textContent = settings.temperature || 0.7;
        
        this.elements.testResult.classList.add('hidden');
        
        this.renderSavedModels();
    },

    renderSavedModels() {
        const savedModels = APIManager.getSavedModels();
        
        if (!savedModels || savedModels.length === 0) {
            this.elements.savedModelsList.innerHTML = '<span style="color: var(--text-muted); font-size: 13px;">暂无保存的模型</span>';
            return;
        }
        
        this.elements.savedModelsList.innerHTML = savedModels.map(model => `
            <span class="saved-model-tag" data-model="${this.escapeHtml(model)}">
                ${this.escapeHtml(model)}
                <span class="remove" data-model="${this.escapeHtml(model)}">&times;</span>
            </span>
        `).join('');
        
        this.elements.savedModelsList.querySelectorAll('.saved-model-tag').forEach(tag => {
            tag.addEventListener('click', (e) => {
                if (e.target.classList.contains('remove')) {
                    return;
                }
                const model = tag.dataset.model;
                this.elements.apiModel.value = model;
            });
        });
        
        this.elements.savedModelsList.querySelectorAll('.saved-model-tag .remove').forEach(removeBtn => {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const model = removeBtn.dataset.model;
                if (confirm(`确定要删除模型 "${model}" 吗？`)) {
                    APIManager.removeSavedModel(model);
                    this.renderSavedModels();
                }
            });
        });
    },

    async testApiConnection() {
        const apiKey = this.elements.apiKey.value.trim();
        const modelId = this.elements.apiModel.value.trim();
        
        this.elements.testResult.className = 'test-result loading';
        this.elements.testResult.classList.remove('hidden');
        this.elements.testResult.innerHTML = '<span class="test-result-icon">⏳</span>正在测试连接...';
        
        const result = await APIManager.testConnection(apiKey, modelId);
        
        if (result.success) {
            this.elements.testResult.className = 'test-result success';
            this.elements.testResult.innerHTML = `<span class="test-result-icon">✅</span>${result.message}`;
            
            if (modelId) {
                APIManager.addSavedModel(modelId);
                this.renderSavedModels();
            }
        } else {
            this.elements.testResult.className = 'test-result error';
            this.elements.testResult.innerHTML = `<span class="test-result-icon">❌</span>${result.message}`;
        }
    },

    saveApiSettings() {
        const modelId = this.elements.apiModel.value.trim();
        
        if (!modelId) {
            alert('请输入模型ID');
            return;
        }
        
        const settings = {
            apiKey: this.elements.apiKey.value.trim(),
            model: modelId,
            temperature: parseFloat(this.elements.apiTemperature.value)
        };
        
        APIManager.saveSettings(settings);
        APIManager.addSavedModel(modelId);
        
        this.closeModal(this.elements.apiSettingsModal);
        alert('API设置已保存！');
    },

    saveCurrentNovel() {
        NovelManager.save();
        alert('小说已保存！');
    },

    exportNovel() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        let exportContent = `# ${novel.title}\n\n`;
        exportContent += `## 基本信息\n`;
        exportContent += `- 类型：${novel.genre}\n`;
        exportContent += `- 创建时间：${new Date(novel.createdAt).toLocaleString()}\n`;
        exportContent += `- 最后更新：${new Date(novel.updatedAt).toLocaleString()}\n\n`;
        
        if (novel.outline) {
            exportContent += `## 小说大纲\n\n${novel.outline}\n\n`;
        }
        
        if (novel.characters && novel.characters.length > 0) {
            exportContent += `## 人物设定\n\n`;
            novel.characters.forEach(char => {
                exportContent += `### ${char.name} (${char.role})\n`;
                if (char.gender) exportContent += `- 性别：${char.gender}\n`;
                if (char.age) exportContent += `- 年龄：${char.age}\n`;
                if (char.personality) exportContent += `- 性格：${char.personality}\n`;
                if (char.abilities) exportContent += `- 能力：${char.abilities}\n`;
                if (char.background) exportContent += `- 背景：${char.background}\n`;
                if (char.relationship) exportContent += `- 关系：${char.relationship}\n`;
                exportContent += '\n';
            });
        }
        
        if (novel.fullText) {
            exportContent += `## 小说正文\n\n`;
            const textContent = novel.fullText
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<[^>]+>/g, '');
            exportContent += textContent + '\n\n';
        }
        
        if (novel.messages && novel.messages.length > 0) {
            exportContent += `## 创作对话记录\n\n`;
            novel.messages.forEach((msg, index) => {
                const role = msg.role === 'user' ? '用户' : 'AI助手';
                let content = msg.content;
                content = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
                exportContent += `---\n**${role}**：\n${content}\n\n`;
            });
        }
        
        const blob = new Blob([exportContent], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${novel.title}_导出.md`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        alert('小说已导出！');
    },

    // ==========================================
    // UI通用方法
    // ==========================================
    switchTab(clickedTab) {
        this.elements.tabs.forEach(tab => tab.classList.remove('active'));
        clickedTab.classList.add('active');
        
        const tabName = clickedTab.dataset.tab;
        this.elements.panels.forEach(panel => {
            panel.classList.remove('active');
            if (panel.id === `${tabName}-panel`) {
                panel.classList.add('active');
            }
        });
    },

    openModal(modal) {
        modal.classList.remove('hidden');
    },

    closeModal(modal) {
        modal.classList.add('hidden');
    }
};

// ==========================================
// 初始化应用
// ==========================================
document.addEventListener('DOMContentLoaded', function() {
    APIManager.init();
    NovelManager.init();
    UIController.init();
    
    console.log('AI小说助手已启动');
});
