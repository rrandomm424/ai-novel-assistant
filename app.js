// ==========================================
// AI小说助手 - 核心JavaScript逻辑
// ==========================================

// ==========================================
// 1. 工具函数和常量定义
// ==========================================
const STORAGE_KEYS = {
    NOVELS: 'ai_novel_assistant_novels',
    API_SETTINGS: 'ai_novel_assistant_api_settings',
    CURRENT_NOVEL: 'ai_novel_assistant_current_novel',
    WRITING_STYLES: 'ai_novel_assistant_writing_styles',
    INSPIRATIONS: 'ai_novel_assistant_inspirations'
};

const DEFAULT_API_SETTINGS = {
    providers: [
        {
            id: 'aliyun-bailian',
            name: '阿里云百炼',
            apiKey: '',
            endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
            models: ['qwen-max', 'qwen-plus', 'qwen-turbo'],
            defaultModel: 'qwen-max'
        }
    ],
    activeProviderId: 'aliyun-bailian',
    temperature: 0.7
};

const DEFAULT_WRITING_STYLES = [];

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
// 2. API管理模块（多服务商支持）
// ==========================================
const APIManager = {
    settings: null,

    init() {
        const savedSettings = Storage.get(STORAGE_KEYS.API_SETTINGS);
        
        if (savedSettings) {
            if (savedSettings.providers) {
                this.settings = savedSettings;
            } else {
                this.settings = this.migrateOldSettings(savedSettings);
            }
        } else {
            this.settings = JSON.parse(JSON.stringify(DEFAULT_API_SETTINGS));
        }
    },

    migrateOldSettings(oldSettings) {
        const newSettings = JSON.parse(JSON.stringify(DEFAULT_API_SETTINGS));
        
        if (oldSettings.apiKey) {
            newSettings.providers[0].apiKey = oldSettings.apiKey;
        }
        if (oldSettings.model) {
            newSettings.providers[0].defaultModel = oldSettings.model;
        }
        if (oldSettings.temperature) {
            newSettings.temperature = oldSettings.temperature;
        }
        if (oldSettings.savedModels && Array.isArray(oldSettings.savedModels)) {
            newSettings.providers[0].models = oldSettings.savedModels;
        }
        
        Storage.set(STORAGE_KEYS.API_SETTINGS, newSettings);
        return newSettings;
    },

    saveSettings(settings) {
        this.settings = { ...this.settings, ...settings };
        Storage.set(STORAGE_KEYS.API_SETTINGS, this.settings);
    },

    getSettings() {
        return { ...this.settings };
    },

    getProviders() {
        return this.settings.providers || [];
    },

    getActiveProvider() {
        const providers = this.getProviders();
        return providers.find(p => p.id === this.settings.activeProviderId) || providers[0] || null;
    },

    setActiveProvider(providerId) {
        const providers = this.getProviders();
        const provider = providers.find(p => p.id === providerId);
        if (provider) {
            this.settings.activeProviderId = providerId;
            this.saveSettings({ activeProviderId: providerId });
            return true;
        }
        return false;
    },

    addProvider(providerData) {
        const provider = {
            id: 'provider-' + generateId(),
            name: providerData.name || '新服务商',
            apiKey: providerData.apiKey || '',
            endpoint: providerData.endpoint || '',
            models: providerData.models || [],
            defaultModel: providerData.defaultModel || ''
        };
        
        if (!this.settings.providers) {
            this.settings.providers = [];
        }
        this.settings.providers.push(provider);
        this.saveSettings({ providers: this.settings.providers });
        
        return provider;
    },

    updateProvider(providerId, updates) {
        const index = this.settings.providers.findIndex(p => p.id === providerId);
        if (index !== -1) {
            this.settings.providers[index] = {
                ...this.settings.providers[index],
                ...updates
            };
            this.saveSettings({ providers: this.settings.providers });
            return true;
        }
        return false;
    },

    deleteProvider(providerId) {
        const providers = this.getProviders();
        if (providers.length <= 1) {
            return { success: false, message: '至少需要保留一个服务商' };
        }
        
        const index = providers.findIndex(p => p.id === providerId);
        if (index !== -1) {
            providers.splice(index, 1);
            
            if (this.settings.activeProviderId === providerId) {
                this.settings.activeProviderId = providers[0].id;
            }
            
            this.saveSettings({ 
                providers: providers, 
                activeProviderId: this.settings.activeProviderId 
            });
            return { success: true };
        }
        return { success: false, message: '服务商不存在' };
    },

    addModelToProvider(providerId, modelId) {
        if (!modelId || !modelId.trim()) return false;
        
        const trimmedModelId = modelId.trim();
        const provider = this.settings.providers.find(p => p.id === providerId);
        
        if (provider) {
            if (!provider.models) {
                provider.models = [];
            }
            if (!provider.models.includes(trimmedModelId)) {
                provider.models.unshift(trimmedModelId);
                if (!provider.defaultModel) {
                    provider.defaultModel = trimmedModelId;
                }
                this.saveSettings({ providers: this.settings.providers });
                return true;
            }
        }
        return false;
    },

    removeModelFromProvider(providerId, modelId) {
        const provider = this.settings.providers.find(p => p.id === providerId);
        
        if (provider && provider.models) {
            const index = provider.models.indexOf(modelId);
            if (index !== -1) {
                provider.models.splice(index, 1);
                
                if (provider.defaultModel === modelId) {
                    provider.defaultModel = provider.models[0] || '';
                }
                
                this.saveSettings({ providers: this.settings.providers });
                return true;
            }
        }
        return false;
    },

    hasApiKey() {
        const provider = this.getActiveProvider();
        return provider && provider.apiKey && provider.apiKey.trim().length > 0;
    },

    getSavedModels(providerId = null) {
        const provider = providerId 
            ? this.settings.providers.find(p => p.id === providerId)
            : this.getActiveProvider();
        
        return provider ? (provider.models || []) : [];
    },

    getDefaultModel(providerId = null) {
        const provider = providerId 
            ? this.settings.providers.find(p => p.id === providerId)
            : this.getActiveProvider();
        
        return provider ? (provider.defaultModel || '') : '';
    },

    async testConnection(providerId, apiKey, modelId, endpoint) {
        if (!apiKey || !apiKey.trim()) {
            return { success: false, message: '请输入API Key' };
        }

        if (!modelId || !modelId.trim()) {
            return { success: false, message: '请输入模型ID' };
        }

        if (!endpoint || !endpoint.trim()) {
            return { success: false, message: '请输入API端点地址' };
        }

        const url = endpoint.trim();
        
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
        const provider = this.getActiveProvider();
        
        if (!provider) {
            throw new Error('没有可用的API服务商');
        }

        if (!provider.apiKey || !provider.apiKey.trim()) {
            throw new Error('API Key未设置，请先在设置中配置API Key');
        }

        if (!provider.endpoint || !provider.endpoint.trim()) {
            throw new Error('API端点未设置');
        }

        const url = provider.endpoint;
        const model = options.model || provider.defaultModel;
        
        const requestBody = {
            model: model,
            messages: messages,
            temperature: options.temperature || this.settings.temperature,
            stream: options.stream || false
        };

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${provider.apiKey}`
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
        const provider = this.getActiveProvider();
        
        if (!provider) {
            throw new Error('没有可用的API服务商');
        }

        if (!provider.apiKey || !provider.apiKey.trim()) {
            throw new Error('API Key未设置，请先在设置中配置API Key');
        }

        if (!provider.endpoint || !provider.endpoint.trim()) {
            throw new Error('API端点未设置');
        }

        const url = provider.endpoint;
        const model = options.model || provider.defaultModel;
        
        const requestBody = {
            model: model,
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
                    'Authorization': `Bearer ${provider.apiKey}`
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
// 3. 文风管理模块
// ==========================================
const WritingStyleManager = {
    styles: [],
    
    init() {
        const savedStyles = Storage.get(STORAGE_KEYS.WRITING_STYLES);
        if (savedStyles) {
            this.styles = savedStyles;
        } else {
            this.styles = [...DEFAULT_WRITING_STYLES];
        }
    },
    
    save() {
        Storage.set(STORAGE_KEYS.WRITING_STYLES, this.styles);
    },
    
    getAll() {
        return this.styles;
    },
    
    getById(styleId) {
        return this.styles.find(s => s.id === styleId);
    },
    
    add(styleData) {
        const style = {
            id: generateId(),
            name: styleData.name || '未命名文风',
            description: styleData.description || '',
            features: styleData.features || [],
            vocabulary: styleData.vocabulary || [],
            examples: styleData.examples || [],
            systemPrompt: styleData.systemPrompt || '',
            focus: styleData.focus || 'all',
            sourceText: styleData.sourceText || '',
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        
        this.styles.push(style);
        this.save();
        return style;
    },
    
    update(styleId, updates) {
        const index = this.styles.findIndex(s => s.id === styleId);
        if (index === -1) return false;
        
        this.styles[index] = {
            ...this.styles[index],
            ...updates,
            updatedAt: Date.now()
        };
        
        this.save();
        return true;
    },
    
    delete(styleId) {
        const index = this.styles.findIndex(s => s.id === styleId);
        if (index === -1) return false;
        
        this.styles.splice(index, 1);
        this.save();
        return true;
    },
    
    generateSystemPrompt(style) {
        let prompt = `你是一位专业的小说作家，精通各种写作风格。请严格按照以下文风特点进行创作：

【文风名称】${style.name}

【文风简介】
${style.description}

【行文特点】
${style.features.map((f, i) => `${i + 1}. ${f}`).join('\n')}

【常用词汇】
${style.vocabulary.map((v, i) => `${i + 1}. ${v}`).join('\n')}

【示例片段】
${style.examples.map((e, i) => `示例${i + 1}：\n${e}`).join('\n\n')}

【创作要求】
1. 严格遵循上述文风特点进行创作
2. 使用与示例片段相似的语气和表达
3. 保持行文的一致性和流畅性
4. 注重细节描写和情感表达`;

        return prompt;
    },
    
    async analyzeText(text, options = {}) {
        const { name = '未命名文风', focus = 'all' } = options;
        
        const focusPrompt = {
            all: '全面分析文本的叙事结构、对话描写、环境描写、人物塑造等方面',
            narrative: '重点分析文本的叙事结构、节奏控制、情节推进方式',
            dialogue: '重点分析文本的对话风格、语气特点、人物语言特色',
            description: '重点分析文本的环境描写、景物刻画、氛围营造方式',
            character: '重点分析文本的人物塑造、性格描写、心理刻画方式'
        };
        
        const prompt = `请作为一位专业的文学评论家，详细分析以下小说文本的文风特点。${focusPrompt[focus] || focusPrompt.all}。

要求以JSON格式输出分析结果，包含以下字段：
1. description: 文风简介（100-200字的简要描述）
2. features: 行文特点数组（5-8个特点，每个特点一句话描述）
3. vocabulary: 常用词汇数组（8-15个具有代表性的词汇或短语）
4. examples: 示例片段数组（从文本中提取2-3个最能体现该文风的片段，每个片段100-200字）

注意：
- 所有分析必须基于提供的文本内容
- 提取的示例片段必须是原文中的连续段落
- 常用词汇应该是该文风具有代表性的、反复出现的词汇
- 行文特点要具体、可操作，而不是模糊的描述

【待分析文本】
${text.substring(0, 15000)}

请直接输出JSON格式，不要包含其他文字。`;

        const response = await APIManager.callAPI([
            { role: 'user', content: prompt }
        ]);
        
        try {
            let jsonStr = response.trim();
            
            if (jsonStr.startsWith('```json')) {
                jsonStr = jsonStr.slice(7);
            }
            if (jsonStr.startsWith('```')) {
                jsonStr = jsonStr.slice(3);
            }
            if (jsonStr.endsWith('```')) {
                jsonStr = jsonStr.slice(0, -3);
            }
            
            jsonStr = jsonStr.trim();
            
            const analysis = JSON.parse(jsonStr);
            
            const styleData = {
                name: name,
                description: analysis.description || '',
                features: analysis.features || [],
                vocabulary: analysis.vocabulary || [],
                examples: analysis.examples || [],
                focus: focus,
                sourceText: text
            };
            
            styleData.systemPrompt = this.generateSystemPrompt(styleData);
            
            return styleData;
            
        } catch (e) {
            console.error('解析文风分析结果失败:', e);
            console.log('原始响应:', response);
            
            throw new Error('无法解析AI返回的分析结果，请重试或手动编辑文风。');
        }
    }
};

// ==========================================
// 5. 灵感库管理模块
// ==========================================
const InspirationManager = {
    inspirations: [],
    
    init() {
        const savedInspirations = Storage.get(STORAGE_KEYS.INSPIRATIONS);
        this.inspirations = savedInspirations || [];
    },
    
    save() {
        Storage.set(STORAGE_KEYS.INSPIRATIONS, this.inspirations);
    },
    
    getAll() {
        return [...this.inspirations];
    },
    
    getById(inspirationId) {
        return this.inspirations.find(i => i.id === inspirationId);
    },
    
    getByIds(ids) {
        return this.inspirations.filter(i => ids.includes(i.id));
    },
    
    add(inspirationData) {
        const inspiration = {
            id: generateId(),
            title: inspirationData.title || '未命名灵感',
            content: inspirationData.content || '',
            type: inspirationData.type || 'text',
            imageData: inspirationData.imageData || null,
            tags: inspirationData.tags || [],
            description: inspirationData.description || '',
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        
        this.inspirations.unshift(inspiration);
        this.save();
        return inspiration;
    },
    
    update(inspirationId, updates) {
        const index = this.inspirations.findIndex(i => i.id === inspirationId);
        if (index === -1) return false;
        
        this.inspirations[index] = {
            ...this.inspirations[index],
            ...updates,
            updatedAt: Date.now()
        };
        
        this.save();
        return true;
    },
    
    delete(inspirationId) {
        const index = this.inspirations.findIndex(i => i.id === inspirationId);
        if (index === -1) return false;
        
        this.inspirations.splice(index, 1);
        this.save();
        return true;
    },
    
    getByTag(tag) {
        return this.inspirations.filter(i => i.tags && i.tags.includes(tag));
    },
    
    getAllTags() {
        const allTags = new Set();
        this.inspirations.forEach(i => {
            if (i.tags && i.tags.length > 0) {
                i.tags.forEach(tag => allTags.add(tag));
            }
        });
        return Array.from(allTags);
    }
};

// ==========================================
// 6. 小说管理模块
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
            chapterOutlines: [],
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
    generateOutline: function(novelInfo, chapterCount, characters = []) {
        const hasCharacters = characters && characters.length > 0;
        
        let context = `请帮我生成一个完整的小说大纲，具体要求如下：

小说标题：${novelInfo.title || '待命名'}
小说类型：${novelInfo.genre || '其他'}
基本构思：${novelInfo.description || '请根据类型自由发挥'}
预计章节数：${chapterCount}章`;

        if (hasCharacters) {
            context += `\n\n【重要！已有人物设定 - 必须严格遵守】`;
            context += `\n\n以下人物设定是**强制性要求**，生成大纲时必须严格基于这些人物设定，不得自行创建新的主要人物：`;
            
            characters.forEach((char, index) => {
                context += `\n\n【人物${index + 1}：${char.name}】`;
                context += `\n- 角色定位：${char.role}`;
                if (char.gender) context += `\n- 性别：${char.gender}`;
                if (char.age) context += `\n- 年龄：${char.age}`;
                if (char.personality) context += `\n- 性格特点：${char.personality}`;
                if (char.abilities) context += `\n- 能力/技能：${char.abilities}`;
                if (char.background) context += `\n- 背景故事：${char.background}`;
                if (char.relationship) context += `\n- 人物关系：${char.relationship}`;
            });
            
            context += `\n\n【严格约束要求】：`;
            context += `\n1. **必须**将以上${characters.length}个人物作为**核心人物**来设计故事情节`;
            context += `\n2. **不得**自行创建新的主要人物（配角可以根据情节需要适当添加，但需明确标注为"配角"）`;
            context += `\n3. **必须**确保每个人物的性格、背景在故事发展中保持一致`;
            context += `\n4. **必须**在第二部分"主要人物简介"中**完整复现**这些人物设定`;
            context += `\n5. **必须**在分章节大纲中明确标注每章涉及的人物`;
        } else {
            context += `\n\n【说明】：目前没有预设人物设定，你可以根据小说构思自行设计主要人物。`;
        }

        context += `

请生成一个详细的大纲，包括以下5个部分：

---
## 第一部分：故事背景设定
描述故事发生的时代、地点、世界观设定等。

## 第二部分：主要人物简介
【重要！必须严格按照以下格式和要求输出】

对于每个人物，**必须**包含以下字段，并使用精确的格式：

**格式要求（每个人物）：**
### 人物姓名：[姓名]
- **角色定位**：[主角/配角/反派/重要配角等]
- **性别**：[男/女/不详/其他]
- **年龄**：[具体年龄或年龄范围]
- **外貌特征**：[详细的外貌描述]
- **性格特点**：[详细的性格分析]
- **能力/技能**：[人物具备的特殊能力或技能]
- **背景故事**：[人物的出身、经历、家庭背景等]
- **人物关系**：[与其他人物的关系网络]
- **核心动机**：[推动人物行动的主要目标或欲望]
- **角色弧光**：[人物在故事中的成长或变化轨迹]

【严格要求】：
${hasCharacters ? `
1. **必须**完整复现之前提供的${characters.length}个人物设定
2. **必须**使用上述精确的字段名称，便于系统自动解析
3. **不得**遗漏任何已设定的人物信息
4. **可以**在原有设定基础上补充合理的细节，但**不得**改变核心设定
5. 每个人物之间用"---"分隔线分隔
` : `
1. 请根据小说构思设计主要人物
2. **必须**使用上述精确的字段名称，便于系统自动解析
3. 主角至少设计1-2人，配角根据需要设计
4. 每个人物之间用"---"分隔线分隔
`}

【示例格式】：
### 人物姓名：林风
- **角色定位**：主角
- **性别**：男
- **年龄**：22岁
- **外貌特征**：身材修长，面容清秀，眼神中带着坚毅，左眉上方有一道浅浅的疤痕
- **性格特点**：外表冷静，内心炽热，重情重义，一旦认定的事情就会坚持到底
- **能力/技能**：精通剑术，拥有特殊的感知能力
- **背景故事**：出身于普通农家，少年时遭遇变故，被一位神秘老者收养并传授武艺
- **人物关系**：与女主角苏晴是青梅竹马，与反派萧天是宿敌
- **核心动机**：为了保护身边的人，为了揭开自己身世之谜
- **角色弧光**：从一个只想安稳度日的年轻人，成长为肩负天下重任的英雄

---

### 人物姓名：苏晴
- **角色定位**：女主角
- **性别**：女
- **年龄**：20岁
- ...（其他字段）

## 第三部分：故事主线发展脉络
用简短的几句话描述整个故事的起承转合。

## 第四部分：分章节大纲

**【重要！强制格式要求】**

每一章**必须**用以下精确格式开始和结束：

**开始标记：@@@第X章@@@**
**结束标记：@@@第X章结束@@@**

X是章节的数字编号（如1、2、3...）

示例格式：

@@@第1章@@@
章节标题：这里写第一章的标题
主要情节：这里写本章的主要情节
关键转折：这里写本章的关键转折
涉及人物：列出本章涉及的主要人物
其他详细内容：...
@@@第1章结束@@@

@@@第2章@@@
章节标题：这里写第二章的标题
主要情节：...
关键转折：...
涉及人物：...
@@@第2章结束@@@

...以此类推，直到第${chapterCount}章

## 第五部分：结局走向
描述故事的最终结局。
---

**【极端重要！必须严格遵守】**

1. **@@@第X章@@@** 是章节的**开始标记**，X必须是纯数字
2. **@@@第X章结束@@@** 是章节的**结束标记**，X必须与开始标记的数字一致
3. 章节标题行必须用"章节标题："开头
4. 开始标记和结束标记必须**单独一行**，前后不要有其他文字
5. 绝对不要使用"【章节X】"、"第X章"、"1."、"一、"等其他格式
6. 必须生成**正好${chapterCount}章**，章节编号从1到${chapterCount}连续

【示例】：
@@@第1章@@@
章节标题：初入异世
主要情节：主角穿越到一个陌生的世界，发现自己身处一片森林...
关键转折：主角在森林中发现了一个神秘的发光物体...
涉及人物：主角（林风）、神秘老者
@@@第1章结束@@@

只有严格按照这个格式输出，后续系统才能**100%准确**地解析出每一章的内容！`;

        return context;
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

    generateChapterOutline: function(novel, chapterInfo, additionalIdeas = '') {
        let context = `请帮我为以下章节生成详细的细纲，具体要求如下：

小说标题：${novel.title || '待命名'}
小说类型：${novel.genre || '其他'}

当前章节信息：
- 章节序号：${chapterInfo.chapterNumber || '待定'}
- 章节标题：${chapterInfo.chapterTitle || '待定'}
- 章节大纲摘要：${chapterInfo.summary || chapterInfo.chapterSummary || '请根据整体大纲确定'}

整体小说大纲：
${novel.outline || '暂无'}`;

        if (novel.characters && novel.characters.length > 0) {
            context += `\n\n人物设定：`;
            novel.characters.forEach(char => {
                context += `\n\n【${char.name}】`;
                context += `\n角色：${char.role}`;
                if (char.gender) context += `\n性别：${char.gender}`;
                if (char.age) context += `\n年龄：${char.age}`;
                if (char.personality) context += `\n性格：${char.personality}`;
                if (char.abilities) context += `\n能力：${char.abilities}`;
                if (char.background) context += `\n背景：${char.background}`;
            });
        }

        if (additionalIdeas) {
            context += `\n\n用户补充想法：${additionalIdeas}`;
        }

        context += `

请生成该章节的详细细纲，包括：
1. 本章核心目标（本章要达成什么情节目的）
2. 出场人物（列出本章会出现的人物及他们的作用）
3. 场景设置（本章故事发生的地点和环境描写要点）
4. 情节发展（按时间顺序列出本章的关键情节节点，至少5个节点）
5. 对话要点（列出本章的关键对话内容和场景）
6. 情绪氛围（本章要营造的情绪氛围和节奏变化）
7. 本章结尾（本章如何收尾，留下什么悬念或铺垫）
8. 与前后章的衔接（如何承接上一章，如何为下一章铺垫）

请用清晰的层次结构输出，使用Markdown格式。细纲要足够详细，以便后续可以根据细纲直接生成正文。`;

        return context;
    },

    generateChapterContent: function(novel, chapterOutline, wordCount = 3000) {
        let context = `请根据以下细纲，为小说生成详细的正文内容。

小说标题：${novel.title || '待命名'}
小说类型：${novel.genre || '其他'}
目标字数：约${wordCount}字

整体小说大纲参考：
${novel.outline || '暂无'}

章节细纲：
${chapterOutline.content || chapterOutline.summary || '请提供细纲内容'}

当前章节信息：
- 章节序号：第${chapterOutline.chapterNumber || '?' }章
- 章节标题：${chapterOutline.chapterTitle || '待定'}`;

        if (novel.characters && novel.characters.length > 0) {
            context += `\n\n人物设定（请严格按照以下设定描写人物性格和行为）：`;
            novel.characters.forEach(char => {
                context += `\n\n【${char.name}】`;
                context += `\n角色：${char.role}`;
                if (char.gender) context += `\n性别：${char.gender}`;
                if (char.age) context += `\n年龄：${char.age}`;
                if (char.personality) context += `\n性格：${char.personality}`;
                if (char.abilities) context += `\n能力：${char.abilities}`;
                if (char.background) context += `\n背景：${char.background}`;
            });
        }

        context += `

写作要求：
1. 请严格按照细纲的情节发展来写，不要偏离
2. 注意人物性格的一致性，对话要符合人物身份
3. 描写要生动细致，包括环境描写、心理描写、动作描写
4. 保持良好的节奏，张弛有度
5. 字数控制在${wordCount}字左右，可以上下浮动10%
6. 直接输出正文内容，不需要添加其他说明

请开始创作：`;

        return context;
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
        this.selectedProviderId = null;
        this.selectedPreset = null;
        
        this.elements = {
            novelsContainer: document.getElementById('novels-container'),
            newNovelBtn: document.getElementById('new-novel-btn'),
            apiSettingsBtn: document.getElementById('api-settings-btn'),
            
            noNovelSelected: document.getElementById('no-novel-selected'),
            novelWorkspace: document.getElementById('novel-workspace'),
            
            tabs: document.querySelectorAll('.tab'),
            panels: document.querySelectorAll('.panel'),
            
            messagesContainer: document.getElementById('messages-container'),
            userInput: document.getElementById('user-input'),
            sendBtn: document.getElementById('send-btn'),
            insertOutlineBtn: document.getElementById('insert-outline-btn'),
            insertCharacterBtn: document.getElementById('insert-character-btn'),
            regenerateBtn: document.getElementById('regenerate-btn'),
            
            outlineContent: document.getElementById('outline-content'),
            outlineMarkdownPreview: document.getElementById('outline-markdown-preview'),
            generateOutlineBtn: document.getElementById('generate-outline-btn'),
            importOutlineBtn: document.getElementById('import-outline-btn'),
            clearOutlineBtn: document.getElementById('clear-outline-btn'),
            
            charactersList: document.getElementById('characters-list'),
            newCharacterBtn: document.getElementById('new-character-btn'),
            generateCharacterBtn: document.getElementById('generate-character-btn'),
            
            editorContent: document.getElementById('editor-content'),
            markdownPreview: document.getElementById('markdown-preview'),
            plainTextView: document.getElementById('plain-text-view'),
            viewModeBtns: document.querySelectorAll('.view-mode-btn'),
            selectSegmentBtn: document.getElementById('select-segment-btn'),
            modifySegmentBtn: document.getElementById('modify-segment-btn'),
            exportMarkdownBtn: document.getElementById('export-markdown-btn'),
            exportPlainBtn: document.getElementById('export-plain-btn'),
            
            saveNovelBtn: document.getElementById('save-novel-btn'),
            exportNovelBtn: document.getElementById('export-novel-btn'),
            
            newNovelModal: document.getElementById('new-novel-modal'),
            apiSettingsModal: document.getElementById('api-settings-modal'),
            generateOutlineModal: document.getElementById('generate-outline-modal'),
            characterEditorModal: document.getElementById('character-editor-modal'),
            modifySegmentModal: document.getElementById('modify-segment-modal'),
            importOutlineModal: document.getElementById('import-outline-modal'),
            generateCharacterModal: document.getElementById('generate-character-modal'),
            addProviderModal: document.getElementById('add-provider-modal'),
            
            novelTitle: document.getElementById('novel-title'),
            novelGenre: document.getElementById('novel-genre'),
            novelDescription: document.getElementById('novel-description'),
            createNovelBtn: document.getElementById('create-novel-btn'),
            
            apiKey: document.getElementById('api-key'),
            apiModel: document.getElementById('api-model'),
            apiTemperature: document.getElementById('api-temperature'),
            temperatureValue: document.getElementById('temperature-value'),
            saveApiBtn: document.getElementById('save-api-btn'),
            testApiBtn: document.getElementById('test-api-btn'),
            testResult: document.getElementById('test-result'),
            savedModelsList: document.getElementById('saved-models-list'),
            
            providersList: document.getElementById('providers-list'),
            addProviderBtn: document.getElementById('add-provider-btn'),
            providerEditorSection: document.getElementById('provider-editor-section'),
            
            providerName: document.getElementById('provider-name'),
            providerApiKey: document.getElementById('provider-api-key'),
            providerEndpoint: document.getElementById('provider-endpoint'),
            providerDefaultModel: document.getElementById('provider-default-model'),
            providerModelsList: document.getElementById('provider-models-list'),
            addModelInput: document.getElementById('add-model-input'),
            addModelBtn: document.getElementById('add-model-btn'),
            testProviderApiBtn: document.getElementById('test-provider-api-btn'),
            setActiveProviderBtn: document.getElementById('set-active-provider-btn'),
            deleteProviderBtn: document.getElementById('delete-provider-btn'),
            providerTestResult: document.getElementById('provider-test-result'),
            
            presetProviders: document.getElementById('preset-providers'),
            customProviderForm: document.getElementById('custom-provider-form'),
            newProviderName: document.getElementById('new-provider-name'),
            newProviderEndpoint: document.getElementById('new-provider-endpoint'),
            newProviderModels: document.getElementById('new-provider-models'),
            confirmAddProviderBtn: document.getElementById('confirm-add-provider-btn'),
            
            outlinePrompt: document.getElementById('outline-prompt'),
            outlineChapters: document.getElementById('outline-chapters'),
            confirmGenerateOutlineBtn: document.getElementById('confirm-generate-outline-btn'),
            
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
            
            selectedTextPreview: document.getElementById('selected-text-preview'),
            modifyPrompt: document.getElementById('modify-prompt'),
            modifyStyle: document.getElementById('modify-style'),
            confirmModifyBtn: document.getElementById('confirm-modify-btn'),
            
            importOutlineText: document.getElementById('import-outline-text'),
            confirmImportOutlineBtn: document.getElementById('confirm-import-outline-btn'),
            
            genCharPrompt: document.getElementById('gen-char-prompt'),
            genCharCount: document.getElementById('gen-char-count'),
            confirmGenCharBtn: document.getElementById('confirm-gen-char-btn'),
            
            parseChaptersBtn: document.getElementById('parse-chapters-btn'),
            manualAddChapterBtn: document.getElementById('manual-add-chapter-btn'),
            viewOutlineForManualBtn: document.getElementById('view-outline-for-manual-btn'),
            generateAllChapterOutlinesBtn: document.getElementById('generate-all-chapter-outlines-btn'),
            chapterOutlinesList: document.getElementById('chapter-outlines-list'),
            generateChapterOutlineModal: document.getElementById('generate-chapter-outline-modal'),
            chapterOutlineSelect: document.getElementById('chapter-outline-select'),
            chapterOutlineIdeas: document.getElementById('chapter-outline-ideas'),
            confirmGenerateChapterOutlineBtn: document.getElementById('confirm-generate-chapter-outline-btn'),
            
            manualAddChapterModal: document.getElementById('manual-add-chapter-modal'),
            manualChapterNumber: document.getElementById('manual-chapter-number'),
            manualChapterTitle: document.getElementById('manual-chapter-title'),
            manualChapterSummary: document.getElementById('manual-chapter-summary'),
            confirmManualAddChapterBtn: document.getElementById('confirm-manual-add-chapter-btn'),
            
            viewOutlineForManualModal: document.getElementById('view-outline-for-manual-modal'),
            outlineForManualCopy: document.getElementById('outline-for-manual-copy'),
            copyAllOutlineBtn: document.getElementById('copy-all-outline-btn'),
            
            viewChapterOutlineModal: document.getElementById('view-chapter-outline-modal'),
            chapterOutlineTitle: document.getElementById('chapter-outline-title'),
            chapterOutlineContent: document.getElementById('chapter-outline-content'),
            saveChapterOutlineBtn: document.getElementById('save-chapter-outline-btn'),
            generateContentFromOutlineBtn: document.getElementById('generate-content-from-outline-btn'),
            
            generateChapterContentBtn: document.getElementById('generate-chapter-content-btn'),
            generateChapterContentModal: document.getElementById('generate-chapter-content-modal'),
            contentChapterOutlineSelect: document.getElementById('content-chapter-outline-select'),
            chapterWordCount: document.getElementById('chapter-word-count'),
            chapterContentIdeas: document.getElementById('chapter-content-ideas'),
            confirmGenerateChapterContentBtn: document.getElementById('confirm-generate-chapter-content-btn'),
            contentStyleSelect: document.getElementById('content-style-select'),
            
            uploadTextBtn: document.getElementById('upload-text-btn'),
            learnFromNovelBtn: document.getElementById('learn-from-novel-btn'),
            writingStylesList: document.getElementById('writing-styles-list'),
            writingStyleDetails: document.getElementById('writing-style-details'),
            noStyleSelected: document.getElementById('no-style-selected'),
            
            styleName: document.getElementById('style-name'),
            styleDescription: document.getElementById('style-description'),
            styleFeatures: document.getElementById('style-features'),
            styleVocabulary: document.getElementById('style-vocabulary'),
            styleExamples: document.getElementById('style-examples'),
            styleSystemPrompt: document.getElementById('style-system-prompt'),
            editStyleBtn: document.getElementById('edit-style-btn'),
            deleteStyleBtn: document.getElementById('delete-style-btn'),
            copyPromptBtn: document.getElementById('copy-prompt-btn'),
            
            uploadTextModal: document.getElementById('upload-text-modal'),
            styleNameInput: document.getElementById('style-name-input'),
            styleUploadArea: document.getElementById('style-upload-area'),
            styleFileInput: document.getElementById('style-file-input'),
            styleTextInput: document.getElementById('style-text-input'),
            styleFocus: document.getElementById('style-focus'),
            styleLearningProgress: document.getElementById('style-learning-progress'),
            styleProgressFill: document.getElementById('style-progress-fill'),
            styleProgressText: document.getElementById('style-progress-text'),
            selectedFileInfo: document.getElementById('selected-file-info'),
            selectedFileName: document.getElementById('selected-file-name'),
            clearSelectedFile: document.getElementById('clear-selected-file'),
            startLearningBtn: document.getElementById('start-learning-btn'),
            
            editStyleModal: document.getElementById('edit-style-modal'),
            editStyleName: document.getElementById('edit-style-name'),
            editStyleDescription: document.getElementById('edit-style-description'),
            editStyleFeatures: document.getElementById('edit-style-features'),
            editStyleVocabulary: document.getElementById('edit-style-vocabulary'),
            editStyleExamples: document.getElementById('edit-style-examples'),
            editStyleSystemPrompt: document.getElementById('edit-style-system-prompt'),
            saveEditStyleBtn: document.getElementById('save-edit-style-btn'),
            
            inspirationsList: document.getElementById('inspirations-list'),
            inspirationDetails: document.getElementById('inspiration-details'),
            noInspirationSelected: document.getElementById('no-inspiration-selected'),
            addInspirationBtn: document.getElementById('add-inspiration-btn'),
            importInspirationsBtn: document.getElementById('import-inspirations-btn'),
            inspirationTagFilter: document.getElementById('inspiration-tag-filter'),
            
            inspirationEditorModal: document.getElementById('inspiration-editor-modal'),
            inspirationTitle: document.getElementById('inspiration-title'),
            inspirationContent: document.getElementById('inspiration-content'),
            inspirationImageUploadArea: document.getElementById('inspiration-image-upload-area'),
            inspirationImageInput: document.getElementById('inspiration-image-input'),
            inspirationImagePreview: document.getElementById('inspiration-image-preview'),
            inspirationImagePreviewContainer: document.getElementById('inspiration-image-preview-container'),
            inspirationRemoveImageBtn: document.getElementById('inspiration-remove-image-btn'),
            inspirationTags: document.getElementById('inspiration-tags'),
            inspirationDescription: document.getElementById('inspiration-description'),
            saveInspirationBtn: document.getElementById('save-inspiration-btn'),
            
            selectInspirationsModal: document.getElementById('select-inspirations-modal'),
            selectInspirationTagFilter: document.getElementById('select-inspirations-tag-filter'),
            selectInspirationSearch: document.getElementById('select-inspirations-search'),
            selectInspirationsList: document.getElementById('select-inspirations-list'),
            selectedInspirationsConfig: document.getElementById('selected-inspirations-config'),
            confirmSelectInspirationsBtn: document.getElementById('confirm-select-inspirations-btn'),
            
            generateOutlineWithInspirationBtn: document.getElementById('generate-outline-with-inspiration-btn'),
            generateContentWithInspirationBtn: document.getElementById('generate-content-with-inspiration-btn'),
            
            editInspirationBtn: document.getElementById('edit-inspiration-btn'),
            deleteInspirationBtn: document.getElementById('delete-inspiration-btn')
        };
        
        this.currentSelectedStyleId = null;
        this.uploadedFile = null;
        
        this.currentSelectedInspirationId = null;
        this.editingInspirationId = null;
        this.currentInspirationImageData = null;
        this.selectInspirationContext = null;
        this.selectedInspirationIds = [];
        this.selectedInspirationsConfig = {};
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
        this.elements.plainTextView.addEventListener('input', () => this.syncPlainTextToEditor());
        
        // 视图模式切换事件
        this.elements.viewModeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.mode;
                const target = btn.dataset.target || 'editor';
                this.switchViewMode(mode, target);
            });
        });
        
        // 导出按钮事件
        this.elements.exportMarkdownBtn.addEventListener('click', () => this.exportMarkdownOnly());
        this.elements.exportPlainBtn.addEventListener('click', () => this.exportPlainTextOnly());
        
        // 工作台操作按钮
        this.elements.saveNovelBtn.addEventListener('click', () => this.saveCurrentNovel());
        this.elements.exportNovelBtn.addEventListener('click', () => this.exportNovel());
        
        // 新建小说表单
        this.elements.createNovelBtn.addEventListener('click', () => this.createNewNovel());
        
        this.elements.apiTemperature.addEventListener('input', (e) => {
            this.elements.temperatureValue.textContent = e.target.value;
        });
        this.elements.saveApiBtn.addEventListener('click', () => this.saveApiSettings());
        
        if (this.elements.addProviderBtn) {
            this.elements.addProviderBtn.addEventListener('click', () => this.openAddProviderModal());
        }
        if (this.elements.addModelBtn) {
            this.elements.addModelBtn.addEventListener('click', () => this.addModelToCurrentProvider());
        }
        if (this.elements.testProviderApiBtn) {
            this.elements.testProviderApiBtn.addEventListener('click', () => this.testCurrentProvider());
        }
        if (this.elements.setActiveProviderBtn) {
            this.elements.setActiveProviderBtn.addEventListener('click', () => this.setCurrentProviderAsActive());
        }
        if (this.elements.deleteProviderBtn) {
            this.elements.deleteProviderBtn.addEventListener('click', () => this.deleteCurrentProvider());
        }
        if (this.elements.confirmAddProviderBtn) {
            this.elements.confirmAddProviderBtn.addEventListener('click', () => this.confirmAddProvider());
        }
        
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
        
        // 细纲相关事件
        this.elements.parseChaptersBtn.addEventListener('click', () => this.parseChaptersFromOutline());
        
        if (this.elements.manualAddChapterBtn) {
            this.elements.manualAddChapterBtn.addEventListener('click', () => this.openManualAddChapterModal());
        }
        if (this.elements.viewOutlineForManualBtn) {
            this.elements.viewOutlineForManualBtn.addEventListener('click', () => this.openViewOutlineForManualModal());
        }
        if (this.elements.generateAllChapterOutlinesBtn) {
            this.elements.generateAllChapterOutlinesBtn.addEventListener('click', () => this.generateAllChapterOutlines());
        }
        
        this.elements.confirmGenerateChapterOutlineBtn.addEventListener('click', () => this.generateChapterOutline());
        this.elements.saveChapterOutlineBtn.addEventListener('click', () => this.saveCurrentChapterOutline());
        this.elements.generateContentFromOutlineBtn.addEventListener('click', () => this.openGenerateContentFromOutline());
        
        // 手动添加章节相关
        if (this.elements.confirmManualAddChapterBtn) {
            this.elements.confirmManualAddChapterBtn.addEventListener('click', () => this.confirmManualAddChapter());
        }
        if (this.elements.copyAllOutlineBtn) {
            this.elements.copyAllOutlineBtn.addEventListener('click', () => this.copyAllOutlineToClipboard());
        }
        
        // 从细纲生成正文
        this.elements.generateChapterContentBtn.addEventListener('click', () => this.openGenerateChapterContentModal());
        this.elements.confirmGenerateChapterContentBtn.addEventListener('click', () => this.generateChapterContentFromOutline());
        
        // 文风学习相关事件
        if (this.elements.uploadTextBtn) {
            this.elements.uploadTextBtn.addEventListener('click', () => this.openUploadTextModal());
        }
        if (this.elements.learnFromNovelBtn) {
            this.elements.learnFromNovelBtn.addEventListener('click', () => this.learnFromCurrentNovel());
        }
        
        if (this.elements.styleUploadArea) {
            this.elements.styleUploadArea.addEventListener('click', () => {
                if (this.elements.styleFileInput) {
                    this.elements.styleFileInput.click();
                }
            });
            
            this.elements.styleUploadArea.addEventListener('dragover', (e) => {
                e.preventDefault();
                this.elements.styleUploadArea.classList.add('dragover');
            });
            
            this.elements.styleUploadArea.addEventListener('dragleave', () => {
                this.elements.styleUploadArea.classList.remove('dragover');
            });
            
            this.elements.styleUploadArea.addEventListener('drop', (e) => {
                e.preventDefault();
                this.elements.styleUploadArea.classList.remove('dragover');
                const files = e.dataTransfer.files;
                if (files.length > 0) {
                    this.handleStyleFileSelect(files[0]);
                }
            });
        }
        
        if (this.elements.styleFileInput) {
            this.elements.styleFileInput.addEventListener('change', (e) => {
                const files = e.target.files;
                if (files.length > 0) {
                    this.handleStyleFileSelect(files[0]);
                }
            });
        }
        
        if (this.elements.clearSelectedFile) {
            this.elements.clearSelectedFile.addEventListener('click', () => {
                this.clearSelectedFile();
            });
        }
        
        if (this.elements.startLearningBtn) {
            this.elements.startLearningBtn.addEventListener('click', () => this.startStyleLearning());
        }
        
        if (this.elements.editStyleBtn) {
            this.elements.editStyleBtn.addEventListener('click', () => this.openEditStyleModal());
        }
        
        if (this.elements.deleteStyleBtn) {
            this.elements.deleteStyleBtn.addEventListener('click', () => this.deleteCurrentStyle());
        }
        
        if (this.elements.copyPromptBtn) {
            this.elements.copyPromptBtn.addEventListener('click', () => this.copyStylePromptToClipboard());
        }
        
        if (this.elements.saveEditStyleBtn) {
            this.elements.saveEditStyleBtn.addEventListener('click', () => this.saveEditedStyle());
        }
        
        if (this.elements.addInspirationBtn) {
            this.elements.addInspirationBtn.addEventListener('click', () => this.openAddInspirationModal());
        }
        
        if (this.elements.importInspirationsBtn) {
            this.elements.importInspirationsBtn.addEventListener('click', () => this.importInspirations());
        }
        
        if (this.elements.inspirationTagFilter) {
            this.elements.inspirationTagFilter.addEventListener('change', (e) => {
                this.renderInspirationsList(e.target.value);
            });
        }
        
        if (this.elements.inspirationImageUploadArea) {
            this.elements.inspirationImageUploadArea.addEventListener('click', () => {
                if (this.elements.inspirationImageInput) {
                    this.elements.inspirationImageInput.click();
                }
            });
            
            this.elements.inspirationImageUploadArea.addEventListener('dragover', (e) => {
                e.preventDefault();
                this.elements.inspirationImageUploadArea.classList.add('dragover');
            });
            
            this.elements.inspirationImageUploadArea.addEventListener('dragleave', () => {
                this.elements.inspirationImageUploadArea.classList.remove('dragover');
            });
            
            this.elements.inspirationImageUploadArea.addEventListener('drop', (e) => {
                e.preventDefault();
                this.elements.inspirationImageUploadArea.classList.remove('dragover');
                const files = e.dataTransfer.files;
                if (files.length > 0) {
                    this.handleInspirationImageSelect(files[0]);
                }
            });
        }
        
        if (this.elements.inspirationImageInput) {
            this.elements.inspirationImageInput.addEventListener('change', (e) => {
                const files = e.target.files;
                if (files.length > 0) {
                    this.handleInspirationImageSelect(files[0]);
                }
            });
        }
        
        if (this.elements.inspirationRemoveImageBtn) {
            this.elements.inspirationRemoveImageBtn.addEventListener('click', () => {
                this.clearInspirationImage();
            });
        }
        
        if (this.elements.saveInspirationBtn) {
            this.elements.saveInspirationBtn.addEventListener('click', () => this.saveInspiration());
        }
        
        if (this.elements.editInspirationBtn) {
            this.elements.editInspirationBtn.addEventListener('click', () => this.openEditInspirationModal());
        }
        
        if (this.elements.deleteInspirationBtn) {
            this.elements.deleteInspirationBtn.addEventListener('click', () => this.deleteCurrentInspiration());
        }
        
        if (this.elements.generateOutlineWithInspirationBtn) {
            this.elements.generateOutlineWithInspirationBtn.addEventListener('click', () => {
                this.selectInspirationContext = 'outline';
                this.openSelectInspirationsModal();
            });
        }
        
        if (this.elements.generateContentWithInspirationBtn) {
            this.elements.generateContentWithInspirationBtn.addEventListener('click', () => {
                this.selectInspirationContext = 'content';
                this.openSelectInspirationsModal();
            });
        }
        
        if (this.elements.selectInspirationTagFilter) {
            this.elements.selectInspirationTagFilter.addEventListener('change', () => {
                this.renderSelectInspirationsList();
            });
        }
        
        if (this.elements.selectInspirationSearch) {
            this.elements.selectInspirationSearch.addEventListener('input', () => {
                this.renderSelectInspirationsList();
            });
        }
        
        if (this.elements.confirmSelectInspirationsBtn) {
            this.elements.confirmSelectInspirationsBtn.addEventListener('click', () => this.confirmSelectInspirations());
        }
        
        // 字数选择选项
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('word-count-option')) {
                document.querySelectorAll('.word-count-option').forEach(opt => opt.classList.remove('selected'));
                e.target.classList.add('selected');
                this.elements.chapterWordCount.value = e.target.dataset.count;
            }
        });
        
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
        this.renderChapterOutlines();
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
        
        if (!novel.characters || novel.characters.length === 0) {
            const goToCharacters = confirm('建议您先完成人物设定，这样生成的大纲会更加贴合人物性格和设定。\n\n是否先跳转到人物设定页面？');
            if (goToCharacters) {
                this.closeModal(this.elements.generateOutlineModal);
                const charactersTab = Array.from(this.elements.tabs).find(t => t.dataset.tab === 'characters');
                if (charactersTab) this.switchTab(charactersTab);
                return;
            }
        }
        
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
                { role: 'user', content: PromptTemplates.generateOutline(novelInfo, chapters, novel.characters) }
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
            
            const syncResult = this.syncCharactersFromOutline(outline, novel);
            
            let message = '大纲生成成功！\n\n';
            
            if (syncResult.added > 0) {
                message += `✓ 新增 ${syncResult.added} 个人物\n`;
            }
            if (syncResult.updated > 0) {
                message += `✓ 更新 ${syncResult.updated} 个人物信息\n`;
            }
            if (syncResult.added === 0 && syncResult.updated === 0) {
                message += '人物信息已保持同步';
            }
            
            this.renderCharacters();
            alert(message);
            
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

    async autoRegenerateOutlineAfterCharacterChange() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const chapterCount = this.estimateChapterCountFromOutline(novel.outline) || 20;
        const description = novel.description || '继续沿用之前的小说构思';
        
        const novelInfo = {
            title: novel.title,
            genre: novel.genre,
            description: description
        };
        
        try {
            const messages = [
                { role: 'user', content: PromptTemplates.generateOutline(novelInfo, chapterCount, novel.characters) }
            ];
            
            const outlineTab = Array.from(this.elements.tabs).find(t => t.dataset.tab === 'outline');
            if (outlineTab) this.switchTab(outlineTab);
            
            this.elements.outlineContent.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <span class="loading"></span>
                    <p style="margin-top: 16px;">正在基于最新人物设定重新生成大纲，请稍候...</p>
                    <p style="font-size: 12px; margin-top: 8px; color: var(--text-muted);">
                        人物数量：${novel.characters?.length || 0} 人 | 预计章节：${chapterCount} 章
                    </p>
                </div>
            `;
            
            const outline = await APIManager.callAPI(messages);
            
            novel.outline = outline;
            NovelManager.save();
            this.renderOutline();
            
            const syncResult = this.syncCharactersFromOutline(outline, novel);
            
            let message = '大纲重新生成成功！\n\n';
            
            if (syncResult.added > 0) {
                message += `✓ 新增 ${syncResult.added} 个人物\n`;
            }
            if (syncResult.updated > 0) {
                message += `✓ 更新 ${syncResult.updated} 个人物信息\n`;
            }
            if (syncResult.added === 0 && syncResult.updated === 0) {
                message += '人物信息已保持同步';
            }
            
            this.renderCharacters();
            alert(message);
            
        } catch (error) {
            alert('重新生成大纲失败：' + error.message);
            this.renderOutline();
        }
    },

    estimateChapterCountFromOutline(outlineText) {
        if (!outlineText) return 20;
        
        const atMarkPattern = /@@@第(\d+)章@@@/g;
        let match;
        let maxChapter = 0;
        
        while ((match = atMarkPattern.exec(outlineText)) !== null) {
            const chapterNum = parseInt(match[1]);
            if (chapterNum > maxChapter) maxChapter = chapterNum;
        }
        
        if (maxChapter > 0) return maxChapter;
        
        const legacyPattern = /第\s*(\d+)\s*[章节篇]/g;
        while ((match = legacyPattern.exec(outlineText)) !== null) {
            const chapterNum = parseInt(match[1]);
            if (chapterNum > maxChapter) maxChapter = chapterNum;
        }
        
        return maxChapter > 0 ? maxChapter : 20;
    },

    syncCharactersFromOutline(outlineText, novel) {
        if (!outlineText || !novel) return { added: 0, updated: 0 };
        
        const result = { added: 0, updated: 0 };
        const parsedCharacters = this.parseCharactersFromEnhancedOutline(outlineText);
        
        if (parsedCharacters.length === 0) {
            const basicCount = this.extractCharactersFromOutline(outlineText, novel);
            result.added = basicCount;
            return result;
        }
        
        const existingNames = novel.characters ? novel.characters.map(c => c.name) : [];
        
        parsedCharacters.forEach(parsedChar => {
            const existingIndex = novel.characters.findIndex(
                c => this.namesMatch(c.name, parsedChar.name)
            );
            
            if (existingIndex === -1) {
                novel.characters.push({
                    id: generateId(),
                    ...parsedChar,
                    customFields: []
                });
                result.added++;
            } else {
                const existingChar = novel.characters[existingIndex];
                let hasUpdates = false;
                
                if (parsedChar.role && !existingChar.role) {
                    existingChar.role = parsedChar.role;
                    hasUpdates = true;
                }
                if (parsedChar.gender && !existingChar.gender) {
                    existingChar.gender = parsedChar.gender;
                    hasUpdates = true;
                }
                if (parsedChar.age && !existingChar.age) {
                    existingChar.age = parsedChar.age;
                    hasUpdates = true;
                }
                if (parsedChar.personality && !existingChar.personality) {
                    existingChar.personality = parsedChar.personality;
                    hasUpdates = true;
                }
                if (parsedChar.abilities && !existingChar.abilities) {
                    existingChar.abilities = parsedChar.abilities;
                    hasUpdates = true;
                }
                if (parsedChar.background && !existingChar.background) {
                    existingChar.background = parsedChar.background;
                    hasUpdates = true;
                }
                if (parsedChar.relationship && !existingChar.relationship) {
                    existingChar.relationship = parsedChar.relationship;
                    hasUpdates = true;
                }
                
                if (hasUpdates) {
                    result.updated++;
                }
            }
        });
        
        if (result.added > 0 || result.updated > 0) {
            NovelManager.save();
        }
        
        return result;
    },

    namesMatch(name1, name2) {
        if (!name1 || !name2) return false;
        
        const n1 = name1.trim().toLowerCase();
        const n2 = name2.trim().toLowerCase();
        
        if (n1 === n2) return true;
        
        if (n1.includes(n2) || n2.includes(n1)) return true;
        
        const clean1 = n1.replace(/[（(].*[）)]/g, '').trim();
        const clean2 = n2.replace(/[（(].*[）)]/g, '').trim();
        
        return clean1 === clean2;
    },

    parseCharactersFromEnhancedOutline(outlineText) {
        const characters = [];
        
        const characterSectionMatch = outlineText.match(/##\s*第二部分[：:：]?\s*主要人物简介[\s\S]*?(?=##\s*第三部分|$)/i);
        
        if (!characterSectionMatch) return characters;
        
        const characterSection = characterSectionMatch[0];
        
        const characterBlocks = characterSection.split(/###\s*人物姓名[：:：]\s*/);
        
        for (let i = 1; i < characterBlocks.length; i++) {
            const block = characterBlocks[i];
            const character = this.parseCharacterBlock(block);
            if (character && character.name) {
                characters.push(character);
            }
        }
        
        if (characters.length === 0) {
            const separatorBlocks = characterSection.split(/---+/);
            for (const block of separatorBlocks) {
                const character = this.parseCharacterBlock(block);
                if (character && character.name) {
                    characters.push(character);
                }
            }
        }
        
        return characters;
    },

    parseCharacterBlock(block) {
        if (!block || block.trim() === '') return null;
        
        const character = {
            name: '',
            role: '配角',
            gender: '',
            age: '',
            personality: '',
            abilities: '',
            background: '',
            relationship: '',
            appearance: '',
            motivation: '',
            arc: ''
        };
        
        const firstLineMatch = block.match(/^([^\n]+)/);
        if (firstLineMatch) {
            let name = firstLineMatch[1].trim();
            name = name.replace(/^[：:：].*$/, '');
            name = name.replace(/^[-*•\d]+\s*/, '');
            character.name = name;
        }
        
        const fieldPatterns = [
            { key: 'role', patterns: [/角色定位[：:：]\s*([^\n]+)/i, /角色[：:：]\s*([^\n]+)/i] },
            { key: 'gender', patterns: [/性别[：:：]\s*([^\n]+)/i] },
            { key: 'age', patterns: [/年龄[：:：]\s*([^\n]+)/i] },
            { key: 'appearance', patterns: [/外貌特征[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'personality', patterns: [/性格特点[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i, /性格[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'abilities', patterns: [/能力[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i, /技能[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'background', patterns: [/背景故事[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i, /背景[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'relationship', patterns: [/人物关系[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i, /关系[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'motivation', patterns: [/核心动机[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] },
            { key: 'arc', patterns: [/角色弧光[：:：]\s*((?:(?!\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：])[\s\S])+)/i] }
        ];
        
        fieldPatterns.forEach(({ key, patterns }) => {
            for (const pattern of patterns) {
                const match = block.match(pattern);
                if (match) {
                    character[key] = match[1].trim();
                    break;
                }
            }
        });
        
        if (!character.name || character.name.trim() === '') {
            const nameMatch = block.match(/([^\n：:：]+)[：:：]/);
            if (nameMatch) {
                character.name = nameMatch[1].trim();
            }
        }
        
        Object.keys(character).forEach(key => {
            if (typeof character[key] === 'string') {
                character[key] = character[key].replace(/\n\s*-?\s*\*\*[\u4e00-\u9fa5]+\*\*[：:：].*$/, '').trim();
            }
        });
        
        return character.name ? character : null;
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
        
        const syncResult = this.syncCharactersFromOutline(content, novel);
        
        let message = '大纲导入成功！\n\n';
        
        if (syncResult.added > 0) {
            message += `✓ 新增 ${syncResult.added} 个人物\n`;
        }
        if (syncResult.updated > 0) {
            message += `✓ 更新 ${syncResult.updated} 个人物信息\n`;
        }
        if (syncResult.added === 0 && syncResult.updated === 0) {
            message += '人物信息已保持同步';
        }
        
        this.renderCharacters();
        alert(message);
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
    // 细纲相关
    // ==========================================
    
    openManualAddChapterModal() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        this.elements.manualChapterNumber.value = '';
        this.elements.manualChapterTitle.value = '';
        this.elements.manualChapterSummary.value = '';
        
        this.openModal(this.elements.manualAddChapterModal);
    },

    openViewOutlineForManualModal() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.outline || novel.outline.trim() === '') {
            alert('还没有大纲内容，请先生成或导入大纲');
            return;
        }
        
        this.elements.outlineForManualCopy.value = novel.outline;
        this.openModal(this.elements.viewOutlineForManualModal);
    },

    confirmManualAddChapter() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const chapterNumber = parseInt(this.elements.manualChapterNumber.value);
        const chapterTitle = this.elements.manualChapterTitle.value.trim();
        const chapterSummary = this.elements.manualChapterSummary.value.trim();
        
        if (!chapterNumber || chapterNumber < 1) {
            alert('请输入有效的章节序号');
            return;
        }
        
        if (!chapterTitle) {
            alert('请输入章节标题');
            return;
        }
        
        const existingChapter = novel.chapterOutlines?.find(c => c.chapterNumber === chapterNumber);
        if (existingChapter) {
            const overwrite = confirm(`第${chapterNumber}章已存在（"${existingChapter.chapterTitle}"）。\n\n是否覆盖？`);
            if (!overwrite) return;
            
            existingChapter.chapterTitle = chapterTitle;
            existingChapter.summary = chapterSummary;
        } else {
            if (!novel.chapterOutlines) {
                novel.chapterOutlines = [];
            }
            
            novel.chapterOutlines.push({
                id: generateId(),
                chapterNumber: chapterNumber,
                chapterTitle: chapterTitle,
                summary: chapterSummary,
                content: '',
                generated: false,
                manuallyAdded: true
            });
        }
        
        novel.chapterOutlines.sort((a, b) => a.chapterNumber - b.chapterNumber);
        NovelManager.save();
        
        this.closeModal(this.elements.manualAddChapterModal);
        this.renderChapterOutlines();
        
        alert(`第${chapterNumber}章"${chapterTitle}"已添加成功！`);
    },

    copyAllOutlineToClipboard() {
        const outlineText = this.elements.outlineForManualCopy.value;
        if (!outlineText) {
            alert('没有可复制的内容');
            return;
        }
        
        this.elements.outlineForManualCopy.select();
        this.elements.outlineForManualCopy.setSelectionRange(0, 99999);
        
        try {
            navigator.clipboard.writeText(outlineText).then(() => {
                alert('已复制到剪贴板！\n\n现在可以：\n1. 关闭此窗口\n2. 点击"手动添加章节"\n3. 粘贴到章节内容框中');
            }).catch(err => {
                document.execCommand('copy');
                alert('已尝试复制到剪贴板！');
            });
        } catch (e) {
            try {
                document.execCommand('copy');
                alert('已尝试复制到剪贴板！');
            } catch (e2) {
                alert('复制失败，请手动选中文本后按 Ctrl+C 复制');
            }
        }
    },

    parseChaptersFromOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.outline || novel.outline.trim() === '') {
            alert('请先生成或导入大纲，然后才能解析章节');
            return;
        }
        
        const outlineText = novel.outline;
        const chapters = [];
        
        chapters.push(...this.parseChaptersWithStrongPattern(outlineText));
        
        if (chapters.length === 0) {
            chapters.push(...this.parseChaptersWithLegacyPattern(outlineText));
        }
        
        if (chapters.length === 0) {
            alert('未能从大纲中解析出章节。\n\n【正确格式要求】：\n1. 使用"自动生成大纲"功能，它会按照 @@@第X章@@@ 格式生成章节\n2. 或手动在大纲中添加以下标记：\n   开始标记：@@@第1章@@@\n   章节标题：你的章节标题\n   ...章节内容...\n   结束标记：@@@第1章结束@@@\n\n【其他选项】：\n- 在"章节细纲"页面点击"手动添加章节"按钮\n- 或直接在大纲中选择文本，右键复制粘贴到细纲编辑框');
            return;
        }
        
        chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
        
        if (novel.chapterOutlines && novel.chapterOutlines.length > 0) {
            const mergeConfirmed = confirm(`已解析到 ${chapters.length} 个章节。是否合并到现有的细纲列表中？\n\n点击确定：合并（保留已有细纲）\n点击取消：替换（清空现有细纲）`);
            
            if (mergeConfirmed) {
                chapters.forEach(newChapter => {
                    const existing = novel.chapterOutlines.find(c => c.chapterNumber === newChapter.chapterNumber);
                    if (!existing) {
                        novel.chapterOutlines.push(newChapter);
                    }
                });
                novel.chapterOutlines.sort((a, b) => a.chapterNumber - b.chapterNumber);
            } else {
                novel.chapterOutlines = chapters;
            }
        } else {
            novel.chapterOutlines = chapters;
        }
        
        NovelManager.save();
        this.renderChapterOutlines();
        alert(`成功解析到 ${chapters.length} 个章节！`);
    },

    parseChaptersWithStrongPattern(outlineText) {
        const chapters = [];
        
        chapters.push(...this.parseChaptersWithAtMarkPattern(outlineText));
        
        if (chapters.length === 0) {
            chapters.push(...this.parseChaptersWithOldStrongPattern(outlineText));
        }
        
        return chapters;
    },

    parseChaptersWithAtMarkPattern(outlineText) {
        const chapters = [];
        
        const startPattern = /@@@第(\d+)章@@@/g;
        const endPattern = /@@@第(\d+)章结束@@@/g;
        
        const startMatches = [];
        const endMatches = [];
        
        let match;
        while ((match = startPattern.exec(outlineText)) !== null) {
            startMatches.push({
                chapterNumber: parseInt(match[1]),
                index: match.index,
                fullMatch: match[0]
            });
        }
        
        while ((match = endPattern.exec(outlineText)) !== null) {
            endMatches.push({
                chapterNumber: parseInt(match[1]),
                index: match.index
            });
        }
        
        startMatches.forEach((startMatch) => {
            const chapterNumber = startMatch.chapterNumber;
            
            const existingChapter = chapters.find(c => c.chapterNumber === chapterNumber);
            if (existingChapter) return;
            
            const startIndex = startMatch.index + startMatch.fullMatch.length;
            
            let endIndex = outlineText.length;
            const correspondingEnd = endMatches.find(e => e.chapterNumber === chapterNumber);
            if (correspondingEnd && correspondingEnd.index > startIndex) {
                endIndex = correspondingEnd.index;
            } else {
                const nextStart = startMatches.find(s => s.chapterNumber > chapterNumber && s.index > startIndex);
                if (nextStart) {
                    endIndex = nextStart.index;
                }
            }
            
            let chapterContent = outlineText.substring(startIndex, endIndex).trim();
            
            let chapterTitle = `第${chapterNumber}章`;
            
            const titleMatch = chapterContent.match(/章节标题[：:：]\s*([^\n]+)/i);
            if (titleMatch) {
                chapterTitle = titleMatch[1].trim();
            } else {
                const firstLineMatch = chapterContent.match(/^([^\n]{2,50})/m);
                if (firstLineMatch) {
                    const firstLine = firstLineMatch[1].trim();
                    if (!firstLine.includes('主要情节') && !firstLine.includes('关键转折') && !firstLine.includes('涉及人物')) {
                        chapterTitle = firstLine;
                    }
                }
            }
            
            chapters.push({
                id: generateId(),
                chapterNumber: chapterNumber,
                chapterTitle: chapterTitle,
                summary: chapterContent,
                content: '',
                generated: false,
                fromAtMarkPattern: true
            });
        });
        
        chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
        
        return chapters;
    },

    parseChaptersWithOldStrongPattern(outlineText) {
        const chapters = [];
        
        const strongPattern = /【章节\s*(\d+)\s*】\s*章节标题[：:：]\s*([^\n]+)/g;
        let match;
        
        while ((match = strongPattern.exec(outlineText)) !== null) {
            const chapterNumber = parseInt(match[1]);
            let chapterTitle = match[2].trim();
            
            chapterTitle = chapterTitle.replace(/^(章节标题[：:：]?\s*)+/i, '').trim();
            chapterTitle = chapterTitle.replace(/^[：:：]+\s*/, '').trim();
            
            if (chapterNumber > 0 && chapterTitle.length > 0) {
                const existingChapter = chapters.find(c => c.chapterNumber === chapterNumber);
                if (!existingChapter) {
                    const chapterSummary = this.extractChapterSummary(outlineText, match.index, chapterNumber);
                    
                    chapters.push({
                        id: generateId(),
                        chapterNumber: chapterNumber,
                        chapterTitle: chapterTitle,
                        summary: chapterSummary,
                        content: '',
                        generated: false
                    });
                }
            }
        }
        
        return chapters;
    },

    parseChaptersWithLegacyPattern(outlineText) {
        const chapters = [];
        const foundNumbers = new Set();
        
        const legacyPatterns = [
            {
                pattern: /第\s*(\d+)\s*[章节篇]\s*[：:：]?\s*([^\n]{3,})/g,
                validate: (match, fullText, index) => {
                    const beforeText = fullText.substring(Math.max(0, index - 50), index);
                    if (beforeText.includes('章节标题') || beforeText.includes('章节：')) {
                        return false;
                    }
                    if (match[2].includes('主要情节') || match[2].includes('关键转折')) {
                        return false;
                    }
                    return true;
                }
            },
            {
                pattern: /^(\d+)[、.．\s]+([^\n]{5,})/gm,
                validate: (match, fullText, index) => {
                    const chapterNum = parseInt(match[1]);
                    if (chapterNum > 500) return false;
                    
                    const beforeText = fullText.substring(Math.max(0, index - 100), index);
                    const lineStartMatch = fullText.substring(Math.max(0, index - 10), index);
                    
                    if (beforeText.includes('主要人物') || beforeText.includes('人物介绍')) {
                        return false;
                    }
                    
                    if (!/^[\s\n]*$/.test(lineStartMatch) && index > 0) {
                        const prevChar = fullText[index - 1];
                        if (prevChar !== '\n' && prevChar !== ' ') {
                            return false;
                        }
                    }
                    
                    return true;
                }
            }
        ];
        
        legacyPatterns.forEach(({ pattern, validate }) => {
            let match;
            const globalPattern = new RegExp(pattern.source, pattern.flags);
            
            while ((match = globalPattern.exec(outlineText)) !== null) {
                const chapterNumber = parseInt(match[1]);
                let chapterTitle = match[2].trim();
                
                if (foundNumbers.has(chapterNumber)) continue;
                
                if (!validate(match, outlineText, match.index)) continue;
                
                chapterTitle = chapterTitle.replace(/^[：:：\s]+/, '');
                chapterTitle = chapterTitle.replace(/^章节?\s*标题?[：:：]?\s*/i, '');
                chapterTitle = chapterTitle.split(/[：:：]/)[0].trim();
                
                if (chapterTitle.includes('主要情节') || 
                    chapterTitle.includes('关键转折') ||
                    chapterTitle.includes('涉及人物') ||
                    chapterTitle.length < 2) {
                    continue;
                }
                
                if (chapterNumber > 0 && chapterTitle.length > 1) {
                    foundNumbers.add(chapterNumber);
                    chapters.push({
                        id: generateId(),
                        chapterNumber: chapterNumber,
                        chapterTitle: chapterTitle,
                        summary: '',
                        content: '',
                        generated: false
                    });
                }
            }
        });
        
        chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
        
        if (chapters.length > 0) {
            const expectedSequence = Array.from({ length: chapters.length }, (_, i) => i + 1);
            const actualSequence = chapters.map(c => c.chapterNumber);
            
            const isSequential = expectedSequence.every((val, idx) => val === actualSequence[idx]);
            
            if (!isSequential) {
                console.log('警告：解析的章节不是连续序列', actualSequence);
            }
        }
        
        return chapters;
    },

    extractChapterSummary(outlineText, matchStartIndex, chapterNumber) {
        const nextChapterPattern = new RegExp(`【章节\\s*\\d+\\s*】`);
        const nextMatch = outlineText.substring(matchStartIndex).match(nextChapterPattern);
        
        let endIndex = outlineText.length;
        if (nextMatch && nextMatch.index > 0) {
            endIndex = matchStartIndex + nextMatch.index;
        }
        
        const chapterText = outlineText.substring(matchStartIndex, endIndex);
        
        let summary = chapterText
            .replace(/【章节\s*\d+\s*】\s*章节标题[：:：]\s*[^\n]+\n?/, '')
            .trim();
        
        return summary.substring(0, 500);
    },

    renderChapterOutlines() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const chapterOutlines = novel.chapterOutlines || [];
        
        if (chapterOutlines.length === 0) {
            this.elements.chapterOutlinesList.innerHTML = `
                <div class="empty-list" style="grid-column: 1/-1;">
                    <p>还没有章节细纲</p>
                    <p style="font-size: 12px;">请先生成大纲，然后点击"从大纲解析章节"按钮</p>
                </div>
            `;
            return;
        }
        
        this.elements.chapterOutlinesList.innerHTML = chapterOutlines.map(chapter => {
            const hasContent = chapter.content && chapter.content.trim() !== '';
            const hasSummary = chapter.summary && chapter.summary.trim() !== '';
            const previewContent = hasContent ? chapter.content : (hasSummary ? chapter.summary : '');
            const statusText = hasContent ? '已有细纲' : (hasSummary ? '已解析大纲' : '待生成');
            const statusClass = hasContent ? 'completed' : (hasSummary ? 'parsed' : 'pending');
            
            return `
            <div class="chapter-outline-card ${hasContent ? 'has-outline' : ''}" data-id="${chapter.id}">
                <div class="chapter-outline-header">
                    <span class="chapter-outline-number">第${chapter.chapterNumber}章</span>
                    <span class="chapter-outline-title">${this.escapeHtml(chapter.chapterTitle)}</span>
                    <span class="chapter-outline-status ${statusClass}">
                        ${statusText}
                    </span>
                </div>
                ${previewContent ? `
                    <div class="chapter-outline-preview">${this.escapeHtml(previewContent.substring(0, 200))}${previewContent.length > 200 ? '...' : ''}</div>
                ` : ''}
                <div class="chapter-outline-actions">
                    <button class="btn-sm generate-chapter-outline-btn" data-id="${chapter.id}">
                        ${hasContent ? '✨ 重新生成细纲' : '✨ 生成细纲'}
                    </button>
                    ${hasContent || hasSummary ? `
                        <button class="btn-sm view-chapter-outline-btn" data-id="${chapter.id}">👁️ 查看/编辑</button>
                    ` : ''}
                    <button class="btn-sm delete-chapter-outline-btn" data-id="${chapter.id}" style="color: var(--danger-color);">删除</button>
                </div>
            </div>
            `;
        }).join('');
        
        this.elements.chapterOutlinesList.querySelectorAll('.generate-chapter-outline-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openGenerateChapterOutlineModal(btn.dataset.id);
            });
        });
        
        this.elements.chapterOutlinesList.querySelectorAll('.view-chapter-outline-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openViewChapterOutlineModal(btn.dataset.id);
            });
        });
        
        this.elements.chapterOutlinesList.querySelectorAll('.delete-chapter-outline-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('确定要删除这个章节吗？')) {
                    novel.chapterOutlines = novel.chapterOutlines.filter(c => c.id !== btn.dataset.id);
                    NovelManager.save();
                    this.renderChapterOutlines();
                }
            });
        });
    },

    openGenerateChapterOutlineModal(chapterId = null) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!novel.outline || novel.outline.trim() === '') {
            alert('请先生成或导入大纲，然后才能生成细纲');
            return;
        }
        
        const chapterOutlines = novel.chapterOutlines || [];
        
        if (chapterOutlines.length === 0) {
            alert('请先点击"从大纲解析章节"按钮解析章节');
            return;
        }
        
        this.elements.chapterOutlineSelect.innerHTML = '<option value="">请选择章节</option>' + 
            chapterOutlines.map(c => 
                `<option value="${c.id}" ${c.id === chapterId ? 'selected' : ''}>
                    第${c.chapterNumber}章 - ${this.escapeHtml(c.chapterTitle)}
                </option>`
            ).join('');
        
        this.elements.chapterOutlineIdeas.value = '';
        this.openModal(this.elements.generateChapterOutlineModal);
    },

    async generateChapterOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.closeModal(this.elements.generateChapterOutlineModal);
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const chapterId = this.elements.chapterOutlineSelect.value;
        if (!chapterId) {
            alert('请选择要生成细纲的章节');
            return;
        }
        
        const chapter = novel.chapterOutlines.find(c => c.id === chapterId);
        if (!chapter) {
            alert('未找到该章节');
            return;
        }
        
        const additionalIdeas = this.elements.chapterOutlineIdeas.value.trim();
        
        this.closeModal(this.elements.generateChapterOutlineModal);
        
        try {
            const messages = [
                { role: 'user', content: PromptTemplates.generateChapterOutline(novel, chapter, additionalIdeas) }
            ];
            
            const chapterCard = this.elements.chapterOutlinesList.querySelector(`[data-id="${chapterId}"]`);
            if (chapterCard) {
                chapterCard.innerHTML = `
                    <div style="text-align: center; padding: 20px;">
                        <span class="loading"></span>
                        <p style="margin-top: 12px;">正在生成第${chapter.chapterNumber}章细纲...</p>
                    </div>
                `;
            }
            
            const outline = await APIManager.callAPI(messages);
            
            chapter.content = outline;
            chapter.generated = true;
            NovelManager.save();
            this.renderChapterOutlines();
            
            alert(`第${chapter.chapterNumber}章细纲生成成功！`);
            
        } catch (error) {
            alert('生成细纲失败：' + error.message);
            this.renderChapterOutlines();
        }
    },

    openViewChapterOutlineModal(chapterId) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const chapter = novel.chapterOutlines.find(c => c.id === chapterId);
        if (!chapter) {
            alert('未找到该章节');
            return;
        }
        
        this.editingChapterOutlineId = chapterId;
        
        this.elements.chapterOutlineTitle.textContent = `第${chapter.chapterNumber}章 - ${chapter.chapterTitle}`;
        this.elements.chapterOutlineContent.value = chapter.content || chapter.summary || '';
        
        this.openModal(this.elements.viewChapterOutlineModal);
    },

    saveCurrentChapterOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel || !this.editingChapterOutlineId) return;
        
        const chapter = novel.chapterOutlines.find(c => c.id === this.editingChapterOutlineId);
        if (!chapter) return;
        
        chapter.content = this.elements.chapterOutlineContent.value;
        chapter.generated = true;
        NovelManager.save();
        
        this.closeModal(this.elements.viewChapterOutlineModal);
        this.renderChapterOutlines();
        alert('细纲已保存！');
    },

    openGenerateContentFromOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel || !this.editingChapterOutlineId) return;
        
        const chapter = novel.chapterOutlines.find(c => c.id === this.editingChapterOutlineId);
        if (!chapter) return;
        
        if (!chapter.content && !chapter.summary) {
            alert('该章节还没有细纲，请先生成细纲');
            return;
        }
        
        this.closeModal(this.elements.viewChapterOutlineModal);
        
        this.openGenerateChapterContentModal(chapter.id);
    },

    // ==========================================
    // 从细纲生成正文相关
    // ==========================================
    openGenerateChapterContentModal(chapterId = null) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const chapterOutlines = (novel.chapterOutlines || []).filter(c => 
            (c.content && c.content.trim() !== '') || (c.summary && c.summary.trim() !== '')
        );
        
        if (chapterOutlines.length === 0) {
            alert('没有可用的细纲，请先生成细纲');
            return;
        }
        
        this.elements.contentChapterOutlineSelect.innerHTML = '<option value="">请选择细纲</option>' + 
            chapterOutlines.map(c => 
                `<option value="${c.id}" ${c.id === chapterId ? 'selected' : ''}>
                    第${c.chapterNumber}章 - ${this.escapeHtml(c.chapterTitle)}
                </option>`
            ).join('');
        
        this.elements.chapterWordCount.value = 3000;
        this.elements.chapterContentIdeas.value = '';
        
        document.querySelectorAll('.word-count-option').forEach(opt => {
            opt.classList.remove('selected');
            if (opt.dataset.count === '3000') {
                opt.classList.add('selected');
            }
        });
        
        this.loadStyleSelectOptions();
        
        this.openModal(this.elements.generateChapterContentModal);
    },

    async generateChapterContentFromOutline() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        if (!APIManager.hasApiKey()) {
            alert('请先在设置中配置API Key');
            this.closeModal(this.elements.generateChapterContentModal);
            this.openModal(this.elements.apiSettingsModal);
            return;
        }
        
        const chapterId = this.elements.contentChapterOutlineSelect.value;
        if (!chapterId) {
            alert('请选择要生成正文的细纲');
            return;
        }
        
        const chapter = novel.chapterOutlines.find(c => c.id === chapterId);
        if (!chapter) {
            alert('未找到该章节');
            return;
        }
        
        const wordCount = parseInt(this.elements.chapterWordCount.value) || 3000;
        const additionalIdeas = this.elements.chapterContentIdeas.value.trim();
        const styleId = this.elements.contentStyleSelect ? this.elements.contentStyleSelect.value : '';
        
        let style = null;
        if (styleId) {
            style = WritingStyleManager.getById(styleId);
        }
        
        this.closeModal(this.elements.generateChapterContentModal);
        
        try {
            let prompt = PromptTemplates.generateChapterContent(novel, chapter, wordCount);
            if (additionalIdeas) {
                prompt += `\n\n用户补充要求：${additionalIdeas}`;
            }
            
            let messages = [];
            
            if (style && style.systemPrompt) {
                messages.push({ role: 'system', content: style.systemPrompt });
            }
            
            messages.push({ role: 'user', content: prompt });
            
            this.switchTab(Array.from(this.elements.tabs).find(t => t.dataset.tab === 'editor'));
            
            let styleInfo = style ? `（使用文风：${style.name}）` : '';
            
            this.elements.editorContent.innerHTML = `
                <div style="text-align: center; padding: 40px; color: var(--text-muted);">
                    <span class="loading"></span>
                    <p style="margin-top: 16px;">正在生成第${chapter.chapterNumber}章正文${styleInfo}，预计${wordCount}字...</p>
                    <p style="font-size: 12px; margin-top: 8px;">请稍候，这可能需要一些时间...</p>
                </div>
            `;
            
            let fullContent = `\n\n# 第${chapter.chapterNumber}章 ${chapter.chapterTitle}\n\n`;
            
            await APIManager.callAPIStream(messages, (chunk) => {
                fullContent += chunk;
                this.elements.editorContent.innerHTML = this.escapeHtml(fullContent).replace(/\n/g, '<br>');
                this.elements.editorContent.scrollTop = this.elements.editorContent.scrollHeight;
            });
            
            novel.fullText += fullContent;
            NovelManager.save();
            this.renderEditor();
            
            alert(`第${chapter.chapterNumber}章正文生成完成！`);
            
        } catch (error) {
            alert('生成正文失败：' + error.message);
            this.renderEditor();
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
        
        if (novel.outline && novel.outline.trim() !== '') {
            const isEdit = !!this.editingCharacterId;
            const action = isEdit ? '修改' : '添加';
            const shouldRegenerate = confirm(
                `已${action}人物"${name}"。\n\n` +
                `检测到当前已有小说大纲，是否基于最新的人物设定重新生成大纲？\n\n` +
                `点击"确定"：重新生成大纲（会覆盖现有大纲）\n` +
                `点击"取消"：保留现有大纲`
            );
            
            if (shouldRegenerate) {
                this.autoRegenerateOutlineAfterCharacterChange();
                return;
            }
        }
        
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
            
            if (novel.outline && novel.outline.trim() !== '') {
                const charNames = characters.map(c => c.name).join('、');
                const shouldRegenerate = confirm(
                    `已成功生成 ${characters.length} 个人物：${charNames}\n\n` +
                    `检测到当前已有小说大纲，是否基于最新的人物设定重新生成大纲？\n\n` +
                    `点击"确定"：重新生成大纲（会覆盖现有大纲）\n` +
                    `点击"取消"：保留现有大纲`
                );
                
                if (shouldRegenerate) {
                    this.autoRegenerateOutlineAfterCharacterChange();
                    return;
                }
            }
            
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
        
        // 将纯文本转换为HTML显示（换行转<br>）
        if (novel.fullText) {
            // 检查是否是HTML格式（包含<br>标签）
            if (novel.fullText.includes('<br') || novel.fullText.includes('<div')) {
                // 旧格式，先转换为纯文本
                const plainText = this.htmlToPlainText(novel.fullText);
                // 保存为纯文本格式（转换为新格式）
                novel.fullText = plainText;
                NovelManager.save();
                // 再转换为HTML显示
                this.elements.editorContent.innerHTML = this.escapeHtml(plainText).replace(/\n/g, '<br>');
            } else {
                // 新格式，纯文本，直接转换为HTML
                this.elements.editorContent.innerHTML = this.escapeHtml(novel.fullText).replace(/\n/g, '<br>');
            }
        } else {
            this.elements.editorContent.innerHTML = '';
        }
        
        // 重置视图模式
        this.switchViewMode('edit');
    },
    
    // ==========================================
    // Markdown相关功能
    // ==========================================
    
    markdownToHtml(markdown) {
        if (!markdown) return '';
        
        let html = markdown;
        
        // 先处理HTML转义，避免XSS
        html = this.escapeHtml(html);
        
        // 处理代码块（```）
        html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
            return `<pre><code>${code.trim()}</code></pre>`;
        });
        
        // 处理行内代码（`）
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
        
        // 处理标题
        html = html.replace(/^######\s+(.+)$/gm, '<h6>$1</h6>');
        html = html.replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>');
        html = html.replace(/^####\s+(.+)$/gm, '<h4>$1</h4>');
        html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
        html = html.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
        html = html.replace(/^#\s+(.+)$/gm, '<h1>$1</h1>');
        
        // 处理分隔线
        html = html.replace(/^[-*_]{3,}$/gm, '<hr>');
        
        // 处理引用
        html = html.replace(/^>\s+(.+)$/gm, '<blockquote>$1</blockquote>');
        
        // 处理加粗、斜体、删除线
        html = html.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
        html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
        html = html.replace(/___([^_]+)___/g, '<strong><em>$1</em></strong>');
        html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
        html = html.replace(/_([^_]+)_/g, '<em>$1</em>');
        
        // 处理链接
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
        
        // 处理图片
        html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');
        
        // 处理表格（简单处理）
        // 先处理表头分隔线
        html = html.replace(/^[\s|]*[-:]+[-:| ]*$/gm, '---TABLE_SEPARATOR---');
        
        // 处理表格行
        const lines = html.split('\n');
        let inTable = false;
        let tableRows = [];
        
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            
            // 检查是否是表格行（包含|）
            if (line.includes('|') && line.trim().startsWith('|') || line.trim().endsWith('|')) {
                inTable = true;
                tableRows.push(line);
            } else if (line === '---TABLE_SEPARATOR---') {
                // 忽略分隔线，但标记在表格中
                if (tableRows.length > 0) {
                    tableRows.push('---SEPARATOR---');
                }
            } else if (inTable) {
                // 表格结束，渲染表格
                if (tableRows.length > 0) {
                    const tableHtml = this.renderTable(tableRows);
                    // 替换表格行
                    const tableStart = i - tableRows.length;
                    lines.splice(tableStart, tableRows.length, tableHtml);
                    i = tableStart;
                }
                inTable = false;
                tableRows = [];
            }
        }
        
        // 处理最后可能的表格
        if (inTable && tableRows.length > 0) {
            const tableHtml = this.renderTable(tableRows);
            const tableStart = lines.length - tableRows.length;
            lines.splice(tableStart, tableRows.length, tableHtml);
        }
        
        html = lines.join('\n');
        
        // 处理无序列表
        html = html.replace(/^[\s]*[-*+]\s+(.+)$/gm, (match, item) => {
            return `<li>${item}</li>`;
        });
        
        // 处理有序列表
        html = html.replace(/^[\s]*\d+\.\s+(.+)$/gm, (match, item) => {
            return `<li class="ordered">${item}</li>`;
        });
        
        // 包装列表
        // 这是一个简化的实现，实际的列表嵌套处理会更复杂
        // 这里我们简单地将相邻的li包装成ul或ol
        
        // 先处理有序列表
        html = html.replace(/(<li class="ordered">.*?<\/li>\s*)+/gs, (match) => {
            return `<ol>${match.replace(/ class="ordered"/g, '')}</ol>`;
        });
        
        // 再处理无序列表
        html = html.replace(/(<li>.*?<\/li>\s*)+/gs, (match) => {
            return `<ul>${match}</ul>`;
        });
        
        // 处理段落（连续的非标签行）
        // 将换行转换为<br>，但要注意标签之间的换行
        const lines2 = html.split('\n');
        const result = [];
        let paragraph = [];
        
        for (let i = 0; i < lines2.length; i++) {
            const line = lines2[i].trim();
            
            // 如果是空行，结束当前段落
            if (line === '') {
                if (paragraph.length > 0) {
                    result.push(`<p>${paragraph.join(' ')}</p>`);
                    paragraph = [];
                }
                continue;
            }
            
            // 检查是否是标签行
            if (line.startsWith('<h') || 
                line.startsWith('<pre') || 
                line.startsWith('<blockquote') || 
                line.startsWith('<hr') ||
                line.startsWith('<ul') ||
                line.startsWith('<ol') ||
                line.startsWith('<table') ||
                line.startsWith('</')) {
                // 结束当前段落
                if (paragraph.length > 0) {
                    result.push(`<p>${paragraph.join(' ')}</p>`);
                    paragraph = [];
                }
                result.push(line);
            } else {
                // 添加到当前段落
                paragraph.push(line);
            }
        }
        
        // 处理最后一个段落
        if (paragraph.length > 0) {
            result.push(`<p>${paragraph.join(' ')}</p>`);
        }
        
        html = result.join('\n');
        
        return html;
    },
    
    renderTable(rows) {
        if (!rows || rows.length === 0) return '';
        
        let html = '<table>';
        let isHeader = true;
        
        for (const row of rows) {
            if (row === '---SEPARATOR---') {
                isHeader = false;
                continue;
            }
            
            // 分割单元格
            let cells = row.split('|');
            // 移除空的首尾单元格
            if (cells[0].trim() === '') cells.shift();
            if (cells[cells.length - 1].trim() === '') cells.pop();
            
            const cellTag = isHeader ? 'th' : 'td';
            html += '<tr>';
            for (const cell of cells) {
                html += `<${cellTag}>${cell.trim()}</${cellTag}>`;
            }
            html += '</tr>';
        }
        
        html += '</table>';
        return html;
    },
    
    markdownToPlainText(markdown) {
        if (!markdown) return '';
        
        let text = markdown;
        
        // 移除思考过程标签
        text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
        
        // 移除代码块标记，但保留内容
        text = text.replace(/```[\s\S]*?```/g, (match) => {
            // 提取代码内容，移除```标记
            return match.replace(/```\s*/g, '').trim();
        });
        
        // 移除行内代码标记
        text = text.replace(/`([^`]+)`/g, '$1');
        
        // 移除标题标记
        text = text.replace(/^#+\s+/gm, '');
        
        // 移除加粗、斜体、删除线标记
        text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
        text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
        text = text.replace(/\*([^*]+)\*/g, '$1');
        text = text.replace(/~~([^~]+)~~/g, '$1');
        text = text.replace(/___([^_]+)___/g, '$1');
        text = text.replace(/__([^_]+)__/g, '$1');
        text = text.replace(/_([^_]+)_/g, '$1');
        
        // 处理链接，只保留文本
        text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
        
        // 处理图片，移除
        text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
        
        // 移除引用标记
        text = text.replace(/^>\s+/gm, '');
        
        // 移除列表标记
        text = text.replace(/^[-*+]\s+/gm, '');
        text = text.replace(/^\d+\.\s+/gm, '');
        
        // 移除分隔线
        text = text.replace(/^[-*_]{3,}$/gm, '');
        
        // 移除表格标记（简化处理）
        text = text.replace(/\|/g, ' ');
        text = text.replace(/^[\s-:|]+$/gm, '');
        
        // 处理多余的空行（保留一个空行作为分段）
        text = text.replace(/\n{3,}/g, '\n\n');
        
        // 移除首尾空白
        text = text.trim();
        
        return text;
    },
    
    // ==========================================
    // 视图模式切换
    // ==========================================
    
    switchViewMode(mode, target = 'editor') {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        // 更新按钮状态（只更新当前目标的按钮）
        this.elements.viewModeBtns.forEach(btn => {
            if (btn.dataset.target === target) {
                btn.classList.remove('active');
                if (btn.dataset.mode === mode) {
                    btn.classList.add('active');
                }
            }
        });
        
        if (target === 'outline') {
            // 大纲页面的视图切换
            this.elements.outlineContent.classList.add('hidden');
            this.elements.outlineMarkdownPreview.classList.add('hidden');
            
            // 获取大纲内容
            let outlineText = '';
            // 检查outlineContent是否包含textarea
            const textarea = this.elements.outlineContent.querySelector('textarea');
            if (textarea) {
                outlineText = textarea.value;
            } else if (novel.outline) {
                outlineText = novel.outline;
            }
            
            switch (mode) {
                case 'edit':
                    // 编辑模式
                    this.elements.outlineContent.classList.remove('hidden');
                    break;
                    
                case 'markdown':
                    // Markdown预览模式
                    this.elements.outlineMarkdownPreview.classList.remove('hidden');
                    // 将内容转换为Markdown HTML
                    const markdownHtml = this.markdownToHtml(outlineText);
                    this.elements.outlineMarkdownPreview.innerHTML = markdownHtml;
                    break;
            }
        } else {
            // 编辑器页面的视图切换
            this.elements.editorContent.classList.add('hidden');
            this.elements.markdownPreview.classList.add('hidden');
            this.elements.plainTextView.classList.add('hidden');
            
            // 获取当前编辑器的纯文本内容
            const currentHtml = this.elements.editorContent.innerHTML;
            const plainText = this.htmlToPlainText(currentHtml);
            
            switch (mode) {
                case 'edit':
                    // 编辑模式
                    this.elements.editorContent.classList.remove('hidden');
                    break;
                    
                case 'markdown':
                    // Markdown预览模式
                    this.elements.markdownPreview.classList.remove('hidden');
                    // 将内容转换为Markdown HTML
                    const markdownHtml = this.markdownToHtml(plainText);
                    this.elements.markdownPreview.innerHTML = markdownHtml;
                    break;
                    
                case 'plain':
                    // 纯净文本模式
                    this.elements.plainTextView.classList.remove('hidden');
                    // 将Markdown转换为纯净文本
                    const pureText = this.markdownToPlainText(plainText);
                    this.elements.plainTextView.textContent = pureText;
                    break;
            }
        }
    },
    
    htmlToPlainText(html) {
        if (!html) return '';
        
        // 先处理<br>标签为换行
        let text = html.replace(/<br\s*\/?>/gi, '\n');
        
        // 然后移除其他HTML标签
        text = text.replace(/<[^>]+>/g, '');
        
        // 解码HTML实体
        const temp = document.createElement('div');
        temp.innerHTML = text;
        text = temp.textContent || temp.innerText || '';
        
        return text;
    },
    
    syncPlainTextToEditor() {
        // 当纯净文本模式下编辑时，同步回编辑器
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const plainText = this.elements.plainTextView.textContent;
        // 转换为HTML格式（换行转<br>）
        const htmlContent = plainText.replace(/\n/g, '<br>');
        this.elements.editorContent.innerHTML = htmlContent;
        this.saveEditorContent();
    },
    
    // ==========================================
    // 导出功能
    // ==========================================
    
    exportMarkdownOnly() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        // 获取编辑器的纯文本内容（包含Markdown标记）
        const currentHtml = this.elements.editorContent.innerHTML;
        const markdownContent = this.htmlToPlainText(currentHtml);
        
        if (!markdownContent || markdownContent.trim() === '') {
            alert('没有可导出的内容');
            return;
        }
        
        const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${novel.title}_Markdown格式.md`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        alert('Markdown格式内容已导出！');
    },
    
    exportPlainTextOnly() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        // 获取编辑器的纯文本内容
        const currentHtml = this.elements.editorContent.innerHTML;
        const plainText = this.htmlToPlainText(currentHtml);
        
        // 转换为纯净文本（移除Markdown标记）
        const pureText = this.markdownToPlainText(plainText);
        
        if (!pureText || pureText.trim() === '') {
            alert('没有可导出的内容');
            return;
        }
        
        const blob = new Blob([pureText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${novel.title}_纯文本格式.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        alert('纯文本格式内容已导出！');
    },

    saveEditorContent() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        // 将HTML转换为纯文本保存
        const html = this.elements.editorContent.innerHTML;
        novel.fullText = this.htmlToPlainText(html);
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
        this.elements.apiTemperature.value = settings.temperature || 0.7;
        this.elements.temperatureValue.textContent = settings.temperature || 0.7;
        
        this.selectedProviderId = null;
        
        if (this.elements.providerEditorSection) {
            this.elements.providerEditorSection.style.display = 'none';
        }
        
        this.renderProviders();
    },

    renderProviders() {
        const providers = APIManager.getProviders();
        const activeProviderId = APIManager.settings.activeProviderId;
        
        if (!providers || providers.length === 0) {
            this.elements.providersList.innerHTML = `
                <div class="empty-list" style="padding: 20px; text-align: center;">
                    <p>还没有添加服务商</p>
                    <p style="font-size: 12px; color: var(--text-muted);">点击下方按钮添加</p>
                </div>
            `;
            return;
        }
        
        this.elements.providersList.innerHTML = providers.map(provider => {
            const isActive = provider.id === activeProviderId;
            const hasApiKey = provider.apiKey && provider.apiKey.trim().length > 0;
            
            return `
            <div class="provider-card ${isActive ? 'active' : ''}" data-id="${this.escapeHtml(provider.id)}">
                <div class="provider-info" style="flex: 1;">
                    <div class="provider-name">
                        ${this.escapeHtml(provider.name)}
                        ${isActive ? '<span class="provider-badge">当前使用</span>' : ''}
                    </div>
                    <div class="provider-status">
                        ${hasApiKey ? '✓ 已配置API Key' : '⚠ 未配置API Key'}
                        ${provider.defaultModel ? ` | 模型: ${this.escapeHtml(provider.defaultModel)}` : ''}
                    </div>
                </div>
                <div class="provider-card-actions">
                    ${!isActive ? `<button class="btn-sm btn-outline set-active-btn" data-id="${this.escapeHtml(provider.id)}">切换</button>` : ''}
                    <button class="btn-sm btn-secondary edit-provider-btn" data-id="${this.escapeHtml(provider.id)}">编辑</button>
                </div>
            </div>
            `;
        }).join('');
        
        this.elements.providersList.querySelectorAll('.set-active-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const providerId = btn.dataset.id;
                APIManager.setActiveProvider(providerId);
                this.renderProviders();
            });
        });
        
        this.elements.providersList.querySelectorAll('.edit-provider-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.selectProvider(btn.dataset.id);
            });
        });
        
        this.elements.providersList.querySelectorAll('.provider-card').forEach(card => {
            card.addEventListener('click', () => {
                const providerId = card.dataset.id;
                const isActive = card.classList.contains('active');
                
                if (!isActive) {
                    APIManager.setActiveProvider(providerId);
                    this.renderProviders();
                }
            });
        });
    },

    selectProvider(providerId) {
        const providers = APIManager.getProviders();
        const provider = providers.find(p => p.id === providerId);
        
        if (!provider) return;
        
        this.selectedProviderId = providerId;
        
        this.elements.providersList.querySelectorAll('.provider-card').forEach(card => {
            card.classList.remove('active');
            if (card.dataset.id === providerId) {
                card.classList.add('active');
            }
        });
        
        if (this.elements.providerEditorSection) {
            this.elements.providerEditorSection.style.display = 'block';
        }
        
        this.elements.providerName.value = provider.name || '';
        this.elements.providerApiKey.value = provider.apiKey || '';
        this.elements.providerEndpoint.value = provider.endpoint || '';
        this.elements.providerDefaultModel.value = provider.defaultModel || '';
        
        this.elements.providerTestResult.classList.add('hidden');
        
        this.renderProviderModels(providerId);
    },

    renderProviderModels(providerId) {
        const models = APIManager.getSavedModels(providerId);
        
        if (!models || models.length === 0) {
            this.elements.providerModelsList.innerHTML = '<span style="color: var(--text-muted); font-size: 13px;">暂无保存的模型</span>';
            return;
        }
        
        this.elements.providerModelsList.innerHTML = models.map(model => `
            <span class="saved-model-tag" data-model="${this.escapeHtml(model)}">
                ${this.escapeHtml(model)}
                <span class="remove" data-model="${this.escapeHtml(model)}">&times;</span>
            </span>
        `).join('');
        
        this.elements.providerModelsList.querySelectorAll('.saved-model-tag').forEach(tag => {
            tag.addEventListener('click', (e) => {
                if (e.target.classList.contains('remove')) {
                    return;
                }
                const model = tag.dataset.model;
                this.elements.providerDefaultModel.value = model;
            });
        });
        
        this.elements.providerModelsList.querySelectorAll('.saved-model-tag .remove').forEach(removeBtn => {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const model = removeBtn.dataset.model;
                if (confirm(`确定要删除模型 "${model}" 吗？`)) {
                    APIManager.removeModelFromProvider(this.selectedProviderId, model);
                    this.renderProviderModels(this.selectedProviderId);
                }
            });
        });
    },

    openAddProviderModal() {
        this.selectedPreset = null;
        
        if (this.elements.presetProviders) {
            this.elements.presetProviders.querySelectorAll('.preset-provider').forEach(preset => {
                preset.classList.remove('selected');
            });
        }
        
        if (this.elements.customProviderForm) {
            this.elements.customProviderForm.style.display = 'none';
        }
        
        this.elements.newProviderName.value = '';
        this.elements.newProviderEndpoint.value = '';
        this.elements.newProviderModels.value = '';
        
        if (this.elements.presetProviders) {
            this.elements.presetProviders.querySelectorAll('.preset-provider').forEach(preset => {
                preset.addEventListener('click', () => {
                    this.selectPresetProvider(preset);
                });
            });
        }
        
        this.openModal(this.elements.addProviderModal);
    },

    selectPresetProvider(presetElement) {
        if (this.elements.presetProviders) {
            this.elements.presetProviders.querySelectorAll('.preset-provider').forEach(p => {
                p.classList.remove('selected');
            });
        }
        
        presetElement.classList.add('selected');
        this.selectedPreset = presetElement.dataset.preset;
        
        const presetConfigs = {
            aliyun: {
                name: '阿里云百炼',
                endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
                models: 'qwen-max,qwen-plus,qwen-turbo,qwen-max-0428,qwen-max-0725'
            },
            openai: {
                name: 'OpenAI',
                endpoint: 'https://api.openai.com/v1/chat/completions',
                models: 'gpt-4o,gpt-4-turbo,gpt-4,gpt-3.5-turbo'
            },
            anthropic: {
                name: 'Anthropic Claude',
                endpoint: 'https://api.anthropic.com/v1/messages',
                models: 'claude-3-5-sonnet-20241022,claude-3-opus-20240229,claude-3-sonnet-20240229'
            },
            custom: {
                name: '',
                endpoint: '',
                models: ''
            }
        };
        
        const config = presetConfigs[this.selectedPreset] || presetConfigs.custom;
        
        if (this.selectedPreset === 'custom') {
            this.elements.customProviderForm.style.display = 'block';
            this.elements.newProviderName.value = '';
            this.elements.newProviderEndpoint.value = '';
            this.elements.newProviderModels.value = '';
        } else {
            this.elements.customProviderForm.style.display = 'none';
            this.elements.newProviderName.value = config.name;
            this.elements.newProviderEndpoint.value = config.endpoint;
            this.elements.newProviderModels.value = config.models;
        }
    },

    confirmAddProvider() {
        const name = this.elements.newProviderName.value.trim();
        const endpoint = this.elements.newProviderEndpoint.value.trim();
        const modelsStr = this.elements.newProviderModels.value.trim();
        
        if (!name) {
            alert('请输入服务商名称');
            return;
        }
        
        if (!endpoint) {
            alert('请输入API端点地址');
            return;
        }
        
        const models = modelsStr ? modelsStr.split(',').map(m => m.trim()).filter(m => m) : [];
        
        const providerData = {
            name: name,
            endpoint: endpoint,
            models: models,
            defaultModel: models.length > 0 ? models[0] : '',
            apiKey: ''
        };
        
        const newProvider = APIManager.addProvider(providerData);
        
        this.closeModal(this.elements.addProviderModal);
        
        this.renderProviders();
        this.selectProvider(newProvider.id);
        
        alert(`服务商 "${name}" 添加成功！`);
    },

    addModelToCurrentProvider() {
        if (!this.selectedProviderId) {
            alert('请先选择一个服务商');
            return;
        }
        
        const modelId = this.elements.addModelInput.value.trim();
        if (!modelId) {
            alert('请输入模型ID');
            return;
        }
        
        const added = APIManager.addModelToProvider(this.selectedProviderId, modelId);
        
        if (added) {
            this.elements.addModelInput.value = '';
            this.renderProviderModels(this.selectedProviderId);
            alert(`模型 "${modelId}" 添加成功！`);
        } else {
            alert(`模型 "${modelId}" 已存在`);
        }
    },

    async testCurrentProvider() {
        if (!this.selectedProviderId) {
            alert('请先选择一个服务商');
            return;
        }
        
        const apiKey = this.elements.providerApiKey.value.trim();
        const modelId = this.elements.providerDefaultModel.value.trim();
        const endpoint = this.elements.providerEndpoint.value.trim();
        
        if (!apiKey) {
            alert('请输入API Key');
            return;
        }
        
        if (!modelId) {
            alert('请输入模型ID');
            return;
        }
        
        this.elements.providerTestResult.className = 'test-result test-loading';
        this.elements.providerTestResult.classList.remove('hidden');
        this.elements.providerTestResult.innerHTML = '<span class="test-result-icon loading"></span><span class="test-result-text">正在测试连接...</span>';
        
        const result = await APIManager.testConnection(
            this.selectedProviderId, 
            apiKey, 
            modelId, 
            endpoint
        );
        
        if (result.success) {
            this.elements.providerTestResult.className = 'test-result success';
            this.elements.providerTestResult.innerHTML = `<span class="test-result-icon">✅</span><span class="test-result-text">${this.escapeHtml(result.message)}</span>`;
            
            if (modelId) {
                APIManager.addModelToProvider(this.selectedProviderId, modelId);
                this.renderProviderModels(this.selectedProviderId);
            }
        } else {
            this.elements.providerTestResult.className = 'test-result error';
            this.elements.providerTestResult.innerHTML = `<span class="test-result-icon">❌</span><span class="test-result-text">${this.escapeHtml(result.message)}</span>`;
        }
    },

    setCurrentProviderAsActive() {
        if (!this.selectedProviderId) {
            alert('请先选择一个服务商');
            return;
        }
        
        const success = APIManager.setActiveProvider(this.selectedProviderId);
        
        if (success) {
            this.renderProviders();
            alert('已设为当前使用的服务商！');
        }
    },

    deleteCurrentProvider() {
        if (!this.selectedProviderId) {
            alert('请先选择一个服务商');
            return;
        }
        
        const providers = APIManager.getProviders();
        if (providers.length <= 1) {
            alert('至少需要保留一个服务商');
            return;
        }
        
        const provider = providers.find(p => p.id === this.selectedProviderId);
        if (!provider) return;
        
        if (confirm(`确定要删除服务商 "${provider.name}" 吗？`)) {
            const result = APIManager.deleteProvider(this.selectedProviderId);
            
            if (result.success) {
                this.selectedProviderId = null;
                if (this.elements.providerEditorSection) {
                    this.elements.providerEditorSection.style.display = 'none';
                }
                this.renderProviders();
                alert('服务商已删除');
            } else {
                alert(result.message);
            }
        }
    },

    saveCurrentProvider() {
        if (!this.selectedProviderId) {
            return;
        }
        
        const updates = {
            name: this.elements.providerName.value.trim(),
            apiKey: this.elements.providerApiKey.value.trim(),
            endpoint: this.elements.providerEndpoint.value.trim(),
            defaultModel: this.elements.providerDefaultModel.value.trim()
        };
        
        if (!updates.name) {
            alert('服务商名称不能为空');
            return;
        }
        
        if (!updates.endpoint) {
            alert('API端点地址不能为空');
            return;
        }
        
        APIManager.updateProvider(this.selectedProviderId, updates);
        this.renderProviders();
    },

    saveApiSettings() {
        this.saveCurrentProvider();
        
        const temperature = parseFloat(this.elements.apiTemperature.value);
        APIManager.saveSettings({ temperature: temperature });
        
        this.closeModal(this.elements.apiSettingsModal);
        alert('API设置已保存！');
    },

    // ==========================================
    // 文风学习相关
    // ==========================================
    loadWritingStyles() {
        const styles = WritingStyleManager.getAll();
        this.currentSelectedStyleId = null;
        
        if (!styles || styles.length === 0) {
            this.elements.writingStylesList.innerHTML = `
                <div class="empty-list" style="padding: 20px; text-align: center;">
                    <p>还没有学习的文风</p>
                    <p style="font-size: 12px; color: var(--text-muted);">点击上方按钮上传文本进行学习</p>
                </div>
            `;
            this.elements.writingStyleDetails.classList.add('hidden');
            this.elements.noStyleSelected.classList.remove('hidden');
            return;
        }
        
        this.elements.writingStylesList.innerHTML = styles.map(style => `
            <div class="writing-style-item" data-id="${this.escapeHtml(style.id)}">
                <div class="style-item-name">${this.escapeHtml(style.name)}</div>
                <div class="style-item-desc">${this.escapeHtml(style.description || '暂无描述')}</div>
            </div>
        `).join('');
        
        this.elements.writingStylesList.querySelectorAll('.writing-style-item').forEach(item => {
            item.addEventListener('click', () => {
                this.selectWritingStyle(item.dataset.id);
            });
        });
        
        if (this.currentSelectedStyleId) {
            const selectedItem = this.elements.writingStylesList.querySelector(`[data-id="${this.currentSelectedStyleId}"]`);
            if (selectedItem) {
                selectedItem.classList.add('active');
            }
        }
    },

    selectWritingStyle(styleId) {
        const style = WritingStyleManager.getById(styleId);
        if (!style) return;
        
        this.currentSelectedStyleId = styleId;
        
        this.elements.writingStylesList.querySelectorAll('.writing-style-item').forEach(item => {
            item.classList.remove('active');
            if (item.dataset.id === styleId) {
                item.classList.add('active');
            }
        });
        
        this.elements.writingStyleDetails.classList.remove('hidden');
        this.elements.noStyleSelected.classList.add('hidden');
        
        this.elements.styleName.textContent = style.name;
        this.elements.styleDescription.textContent = style.description || '暂无描述';
        
        if (style.features && style.features.length > 0) {
            this.elements.styleFeatures.innerHTML = style.features.map(f => `
                <div class="style-feature-item">${this.escapeHtml(f)}</div>
            `).join('');
        } else {
            this.elements.styleFeatures.innerHTML = '<span style="color: var(--text-muted);">暂无特点分析</span>';
        }
        
        if (style.vocabulary && style.vocabulary.length > 0) {
            this.elements.styleVocabulary.innerHTML = style.vocabulary.map(v => `
                <span class="style-vocab-tag">${this.escapeHtml(v)}</span>
            `).join('');
        } else {
            this.elements.styleVocabulary.innerHTML = '<span style="color: var(--text-muted);">暂无词汇分析</span>';
        }
        
        if (style.examples && style.examples.length > 0) {
            this.elements.styleExamples.innerHTML = style.examples.map(e => `
                <div class="style-example-block">${this.escapeHtml(e)}</div>
            `).join('');
        } else {
            this.elements.styleExamples.innerHTML = '<span style="color: var(--text-muted);">暂无示例片段</span>';
        }
        
        this.elements.styleSystemPrompt.textContent = style.systemPrompt || '暂无生成提示词';
    },

    openUploadTextModal() {
        this.uploadedFile = null;
        this.elements.styleNameInput.value = '';
        this.elements.styleTextInput.value = '';
        this.elements.styleFocus.value = 'all';
        this.elements.styleLearningProgress.style.display = 'none';
        this.elements.selectedFileInfo.classList.add('hidden');
        
        this.openModal(this.elements.uploadTextModal);
    },

    handleStyleFileSelect(file) {
        if (!file) return;
        
        const validTypes = ['text/plain', 'text/markdown', 'text/x-markdown'];
        const validExtensions = ['.txt', '.md'];
        const fileExtension = '.' + file.name.split('.').pop().toLowerCase();
        
        if (!validTypes.includes(file.type) && !validExtensions.includes(fileExtension)) {
            alert('请上传 .txt 或 .md 格式的文本文件');
            return;
        }
        
        this.uploadedFile = file;
        this.elements.selectedFileName.textContent = file.name;
        this.elements.selectedFileInfo.classList.remove('hidden');
    },

    clearSelectedFile() {
        this.uploadedFile = null;
        if (this.elements.styleFileInput) {
            this.elements.styleFileInput.value = '';
        }
        this.elements.selectedFileInfo.classList.add('hidden');
    },

    async startStyleLearning() {
        const name = this.elements.styleNameInput.value.trim();
        const textInput = this.elements.styleTextInput.value.trim();
        const focus = this.elements.styleFocus.value;
        
        if (!name) {
            alert('请输入文风名称');
            return;
        }
        
        let text = '';
        
        if (this.uploadedFile) {
            try {
                text = await this.readFileAsText(this.uploadedFile);
            } catch (e) {
                alert('读取文件失败：' + e.message);
                return;
            }
        }
        
        if (!text && textInput) {
            text = textInput;
        }
        
        if (!text) {
            alert('请上传文本文件或粘贴文本内容');
            return;
        }
        
        if (text.length < 1000) {
            if (!confirm('文本内容较少（少于1000字），可能无法准确分析文风特点。是否继续？')) {
                return;
            }
        }
        
        this.elements.styleLearningProgress.style.display = 'block';
        this.elements.styleProgressFill.style.width = '20%';
        this.elements.styleProgressText.textContent = '正在准备分析...';
        this.elements.startLearningBtn.disabled = true;
        
        try {
            this.elements.styleProgressFill.style.width = '40%';
            this.elements.styleProgressText.textContent = '正在调用AI分析文风...';
            
            const styleData = await WritingStyleManager.analyzeText(text, {
                name: name,
                focus: focus
            });
            
            this.elements.styleProgressFill.style.width = '80%';
            this.elements.styleProgressText.textContent = '正在保存文风...';
            
            const newStyle = WritingStyleManager.add(styleData);
            
            this.elements.styleProgressFill.style.width = '100%';
            this.elements.styleProgressText.textContent = '分析完成！';
            
            setTimeout(() => {
                this.closeModal(this.elements.uploadTextModal);
                this.loadWritingStyles();
                this.selectWritingStyle(newStyle.id);
                alert(`文风 "${name}" 学习完成！`);
            }, 500);
            
        } catch (e) {
            console.error('文风学习失败:', e);
            alert('文风学习失败：' + e.message);
        } finally {
            this.elements.startLearningBtn.disabled = false;
            this.elements.styleLearningProgress.style.display = 'none';
        }
    },

    readFileAsText(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(e);
            reader.readAsText(file, 'UTF-8');
        });
    },

    learnFromCurrentNovel() {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) {
            alert('请先选择一个小说');
            return;
        }
        
        let novelText = '';
        
        if (novel.chapterOutlines && novel.chapterOutlines.length > 0) {
            novel.chapterOutlines.forEach(chapter => {
                if (chapter.content) {
                    novelText += chapter.content + '\n\n';
                }
            });
        }
        
        if (novel.content) {
            novelText += novel.content;
        }
        
        if (!novelText || novelText.trim().length < 500) {
            alert('当前小说内容太少，无法学习文风。请先添加更多章节内容。');
            return;
        }
        
        this.uploadedFile = null;
        this.elements.styleNameInput.value = novel.title + ' 文风';
        this.elements.styleTextInput.value = novelText;
        this.elements.styleFocus.value = 'all';
        this.elements.styleLearningProgress.style.display = 'none';
        this.elements.selectedFileInfo.classList.add('hidden');
        
        this.openModal(this.elements.uploadTextModal);
    },

    openEditStyleModal() {
        if (!this.currentSelectedStyleId) {
            alert('请先选择一个文风');
            return;
        }
        
        const style = WritingStyleManager.getById(this.currentSelectedStyleId);
        if (!style) return;
        
        this.elements.editStyleName.value = style.name;
        this.elements.editStyleDescription.value = style.description || '';
        this.elements.editStyleFeatures.value = (style.features || []).map(f => '• ' + f).join('\n');
        this.elements.editStyleVocabulary.value = (style.vocabulary || []).map(v => '• ' + v).join('\n');
        this.elements.editStyleExamples.value = (style.examples || []).join('\n\n---\n\n');
        this.elements.editStyleSystemPrompt.value = style.systemPrompt || '';
        
        this.openModal(this.elements.editStyleModal);
    },

    saveEditedStyle() {
        if (!this.currentSelectedStyleId) {
            alert('请先选择一个文风');
            return;
        }
        
        const name = this.elements.editStyleName.value.trim();
        if (!name) {
            alert('文风名称不能为空');
            return;
        }
        
        const description = this.elements.editStyleDescription.value.trim();
        
        let features = [];
        const featuresText = this.elements.editStyleFeatures.value.trim();
        if (featuresText) {
            features = featuresText.split('\n')
                .map(f => f.trim())
                .filter(f => f)
                .map(f => f.startsWith('• ') ? f.slice(2) : f);
        }
        
        let vocabulary = [];
        const vocabText = this.elements.editStyleVocabulary.value.trim();
        if (vocabText) {
            vocabulary = vocabText.split('\n')
                .map(v => v.trim())
                .filter(v => v)
                .map(v => v.startsWith('• ') ? v.slice(2) : v);
        }
        
        let examples = [];
        const examplesText = this.elements.editStyleExamples.value.trim();
        if (examplesText) {
            examples = examplesText.split(/\n+---\n+|\n{3,}/)
                .map(e => e.trim())
                .filter(e => e);
        }
        
        let systemPrompt = this.elements.editStyleSystemPrompt.value.trim();
        
        if (!systemPrompt && (features.length > 0 || vocabulary.length > 0)) {
            systemPrompt = `你是一位专业的小说作家，精通各种写作风格。请严格按照以下文风特点进行创作：

【文风名称】${name}

【文风简介】
${description}

【行文特点】
${features.map((f, i) => `${i + 1}. ${f}`).join('\n')}

【常用词汇】
${vocabulary.map((v, i) => `${i + 1}. ${v}`).join('\n')}

【示例片段】
${examples.map((e, i) => `示例${i + 1}：\n${e}`).join('\n\n')}

【创作要求】
1. 严格遵循上述文风特点进行创作
2. 使用与示例片段相似的语气和表达
3. 保持行文的一致性和流畅性
4. 注重细节描写和情感表达`;
        }
        
        const updates = {
            name: name,
            description: description,
            features: features,
            vocabulary: vocabulary,
            examples: examples,
            systemPrompt: systemPrompt
        };
        
        WritingStyleManager.update(this.currentSelectedStyleId, updates);
        
        this.closeModal(this.elements.editStyleModal);
        this.loadWritingStyles();
        this.selectWritingStyle(this.currentSelectedStyleId);
        
        alert('文风已保存！');
    },

    deleteCurrentStyle() {
        if (!this.currentSelectedStyleId) {
            alert('请先选择一个文风');
            return;
        }
        
        const style = WritingStyleManager.getById(this.currentSelectedStyleId);
        if (!style) return;
        
        if (confirm(`确定要删除文风 "${style.name}" 吗？此操作不可撤销。`)) {
            WritingStyleManager.delete(this.currentSelectedStyleId);
            this.currentSelectedStyleId = null;
            this.loadWritingStyles();
            alert('文风已删除');
        }
    },

    copyStylePromptToClipboard() {
        if (!this.currentSelectedStyleId) {
            alert('请先选择一个文风');
            return;
        }
        
        const style = WritingStyleManager.getById(this.currentSelectedStyleId);
        if (!style || !style.systemPrompt) {
            alert('该文风没有生成提示词');
            return;
        }
        
        navigator.clipboard.writeText(style.systemPrompt).then(() => {
            const originalText = this.elements.copyPromptBtn.textContent;
            this.elements.copyPromptBtn.textContent = '✓ 已复制';
            setTimeout(() => {
                this.elements.copyPromptBtn.textContent = originalText;
            }, 2000);
        }).catch(() => {
            alert('复制失败，请手动复制');
        });
    },

    loadStyleSelectOptions() {
        if (!this.elements.contentStyleSelect) return;
        
        const styles = WritingStyleManager.getAll();
        
        this.elements.contentStyleSelect.innerHTML = '<option value="">不使用特定文风（默认）</option>';
        
        if (styles && styles.length > 0) {
            styles.forEach(style => {
                const option = document.createElement('option');
                option.value = style.id;
                option.textContent = style.name;
                this.elements.contentStyleSelect.appendChild(option);
            });
        }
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
        
        if (novel.chapterOutlines && novel.chapterOutlines.length > 0) {
            const hasOutlines = novel.chapterOutlines.some(c => c.content && c.content.trim() !== '');
            if (hasOutlines) {
                exportContent += `## 章节细纲\n\n`;
                novel.chapterOutlines.forEach(chapter => {
                    if (chapter.content && chapter.content.trim() !== '') {
                        exportContent += `### 第${chapter.chapterNumber}章 ${chapter.chapterTitle}\n\n`;
                        exportContent += chapter.content + '\n\n';
                        exportContent += '---\n\n';
                    }
                });
            }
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
        
        if (tabName === 'writing-styles') {
            this.loadWritingStyles();
        }
        
        if (tabName === 'inspirations') {
            this.loadInspirations();
        }
    },

    openModal(modal) {
        modal.classList.remove('hidden');
    },

    closeModal(modal) {
        modal.classList.add('hidden');
    },

    loadInspirations() {
        this.renderInspirationTagFilter();
        this.renderInspirationsList();
    },

    renderInspirationTagFilter() {
        const tags = InspirationManager.getAllTags();
        let options = '<option value="">全部标签</option>';
        tags.forEach(tag => {
            options += `<option value="${this.escapeHtml(tag)}">${this.escapeHtml(tag)}</option>`;
        });
        
        if (this.elements.inspirationTagFilter) {
            this.elements.inspirationTagFilter.innerHTML = options;
        }
        if (this.elements.selectInspirationTagFilter) {
            this.elements.selectInspirationTagFilter.innerHTML = options;
        }
    },

    renderInspirationsList(filterTag = '') {
        let inspirations = InspirationManager.getAll();
        
        if (filterTag) {
            inspirations = inspirations.filter(i => i.tags && i.tags.includes(filterTag));
        }
        
        if (inspirations.length === 0) {
            if (this.elements.inspirationsList) {
                this.elements.inspirationsList.innerHTML = `
                    <div class="empty-list">
                        <p>还没有灵感</p>
                        <p style="font-size: 12px;">点击上方按钮添加</p>
                    </div>
                `;
            }
            this.currentSelectedInspirationId = null;
            this.showNoInspirationSelected();
            return;
        }
        
        if (this.elements.inspirationsList) {
            this.elements.inspirationsList.innerHTML = inspirations.map(inspiration => {
                const hasText = inspiration.content && inspiration.content.trim();
                const hasImage = inspiration.imageData;
                
                let typeLabel = '文字';
                let typeClass = '';
                let previewText = '';
                
                if (hasText && hasImage) {
                    typeLabel = '文字+图片';
                    typeClass = 'image-type';
                    previewText = inspiration.content.substring(0, 80) + (inspiration.content.length > 80 ? '...' : '') + ' [+图片]';
                } else if (hasImage) {
                    typeLabel = '图片';
                    typeClass = 'image-type';
                    previewText = '📷 图片灵感';
                } else {
                    typeLabel = '文字';
                    previewText = inspiration.content.substring(0, 100) + (inspiration.content.length > 100 ? '...' : '');
                }
                
                return `
                <div class="inspiration-item ${inspiration.id === this.currentSelectedInspirationId ? 'active' : ''}" data-id="${inspiration.id}">
                    <div class="inspiration-item-header">
                        <span class="inspiration-item-title">${this.escapeHtml(inspiration.title)}</span>
                        <span class="inspiration-item-type ${typeClass}">
                            ${typeLabel}
                        </span>
                    </div>
                    <div class="inspiration-item-preview">${this.escapeHtml(previewText)}</div>
                    ${inspiration.tags && inspiration.tags.length > 0 ? `
                        <div class="inspiration-item-tags">
                            ${inspiration.tags.slice(0, 3).map(tag => `
                                <span class="inspiration-item-tag">${this.escapeHtml(tag)}</span>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            `;
            }).join('');
            
            this.elements.inspirationsList.querySelectorAll('.inspiration-item').forEach(item => {
                item.addEventListener('click', () => {
                    this.selectInspiration(item.dataset.id);
                });
            });
        }
        
        if (!this.currentSelectedInspirationId && inspirations.length > 0) {
            this.selectInspiration(inspirations[0].id);
        }
    },

    selectInspiration(inspirationId) {
        this.currentSelectedInspirationId = inspirationId;
        const inspiration = InspirationManager.getById(inspirationId);
        
        if (!inspiration) {
            this.showNoInspirationSelected();
            return;
        }
        
        this.elements.inspirationsList.querySelectorAll('.inspiration-item').forEach(item => {
            item.classList.toggle('active', item.dataset.id === inspirationId);
        });
        
        this.renderInspirationDetails(inspiration);
    },

    showNoInspirationSelected() {
        if (this.elements.noInspirationSelected) {
            this.elements.noInspirationSelected.classList.remove('hidden');
        }
        if (this.elements.inspirationDetails) {
            this.elements.inspirationDetails.classList.add('hidden');
        }
    },

    renderInspirationDetails(inspiration) {
        if (this.elements.noInspirationSelected) {
            this.elements.noInspirationSelected.classList.add('hidden');
        }
        if (this.elements.inspirationDetails) {
            this.elements.inspirationDetails.classList.remove('hidden');
        }
        
        const dateStr = new Date(inspiration.createdAt).toLocaleString('zh-CN');
        
        let contentHtml = '';
        
        if (inspiration.content && inspiration.content.trim()) {
            contentHtml += `
                <div class="inspiration-detail-section">
                    <div class="inspiration-detail-section-title">灵感内容（文字）</div>
                    <div class="inspiration-detail-content">${this.escapeHtml(inspiration.content)}</div>
                </div>
            `;
        }
        
        if (inspiration.imageData) {
            contentHtml += `
                <div class="inspiration-detail-section">
                    <div class="inspiration-detail-section-title">灵感图片</div>
                    <div class="inspiration-detail-image-container">
                        <img src="${inspiration.imageData}" alt="灵感图片" class="inspiration-detail-image">
                    </div>
                </div>
            `;
        }
        
        let typeLabel = '文字灵感';
        let hasText = inspiration.content && inspiration.content.trim();
        let hasImage = inspiration.imageData;
        
        if (hasText && hasImage) {
            typeLabel = '混合灵感（文字+图片）';
        } else if (hasImage) {
            typeLabel = '图片灵感';
        }
        
        let tagsHtml = '';
        if (inspiration.tags && inspiration.tags.length > 0) {
            tagsHtml = `
                <div class="inspiration-detail-tags">
                    ${inspiration.tags.map(tag => `
                        <span class="inspiration-detail-tag">${this.escapeHtml(tag)}</span>
                    `).join('')}
                </div>
            `;
        }
        
        let descriptionHtml = '';
        if (inspiration.description) {
            descriptionHtml = `
                <div class="inspiration-detail-section">
                    <div class="inspiration-detail-section-title">使用说明</div>
                    <div class="inspiration-detail-description">${this.escapeHtml(inspiration.description)}</div>
                </div>
            `;
        }
        
        if (this.elements.inspirationDetails) {
            this.elements.inspirationDetails.innerHTML = `
                <div class="inspiration-detail-header">
                    <h3 class="inspiration-detail-title">${this.escapeHtml(inspiration.title)}</h3>
                    <div class="inspiration-detail-meta">
                        <span class="inspiration-detail-type ${hasImage ? 'image-type' : ''}">
                            ${typeLabel}
                        </span>
                        <span class="inspiration-detail-date">创建时间：${dateStr}</span>
                    </div>
                </div>
                ${tagsHtml}
                ${contentHtml}
                ${descriptionHtml}
                <div class="inspiration-detail-actions">
                    <button class="btn btn-secondary" id="edit-inspiration-btn" data-id="${inspiration.id}">编辑</button>
                    <button class="btn btn-danger" id="delete-inspiration-btn" data-id="${inspiration.id}">删除</button>
                </div>
            `;
            
            const editBtn = this.elements.inspirationDetails.querySelector('#edit-inspiration-btn');
            const deleteBtn = this.elements.inspirationDetails.querySelector('#delete-inspiration-btn');
            
            if (editBtn) {
                editBtn.addEventListener('click', () => this.openEditInspirationModal());
            }
            if (deleteBtn) {
                deleteBtn.addEventListener('click', () => this.deleteCurrentInspiration());
            }
        }
    },

    openAddInspirationModal() {
        this.editingInspirationId = null;
        this.currentInspirationImageData = null;
        
        if (this.elements.inspirationTitle) {
            this.elements.inspirationTitle.value = '未命名灵感';
        }
        if (this.elements.inspirationContent) {
            this.elements.inspirationContent.value = '';
        }
        if (this.elements.inspirationTags) {
            this.elements.inspirationTags.value = '';
        }
        if (this.elements.inspirationDescription) {
            this.elements.inspirationDescription.value = '';
        }
        if (this.elements.inspirationImagePreviewContainer) {
            this.elements.inspirationImagePreviewContainer.classList.add('hidden');
        }
        if (this.elements.inspirationImagePreview) {
            this.elements.inspirationImagePreview.src = '';
        }
        if (this.elements.inspirationImageUploadArea) {
            this.elements.inspirationImageUploadArea.classList.remove('hidden');
        }
        
        this.openModal(this.elements.inspirationEditorModal);
    },

    openEditInspirationModal() {
        if (!this.currentSelectedInspirationId) return;
        
        const inspiration = InspirationManager.getById(this.currentSelectedInspirationId);
        if (!inspiration) return;
        
        this.editingInspirationId = inspiration.id;
        this.currentInspirationImageData = inspiration.imageData || null;
        
        if (this.elements.inspirationTitle) {
            this.elements.inspirationTitle.value = inspiration.title;
        }
        if (this.elements.inspirationContent) {
            this.elements.inspirationContent.value = inspiration.content || '';
        }
        if (this.elements.inspirationTags) {
            this.elements.inspirationTags.value = (inspiration.tags || []).join(', ');
        }
        if (this.elements.inspirationDescription) {
            this.elements.inspirationDescription.value = inspiration.description || '';
        }
        
        if (inspiration.imageData) {
            if (this.elements.inspirationImagePreviewContainer) {
                this.elements.inspirationImagePreviewContainer.classList.remove('hidden');
            }
            if (this.elements.inspirationImagePreview) {
                this.elements.inspirationImagePreview.src = inspiration.imageData;
            }
            if (this.elements.inspirationImageUploadArea) {
                this.elements.inspirationImageUploadArea.classList.add('hidden');
            }
        } else {
            if (this.elements.inspirationImagePreviewContainer) {
                this.elements.inspirationImagePreviewContainer.classList.add('hidden');
            }
            if (this.elements.inspirationImageUploadArea) {
                this.elements.inspirationImageUploadArea.classList.remove('hidden');
            }
        }
        
        this.openModal(this.elements.inspirationEditorModal);
    },

    handleInspirationImageSelect(file) {
        if (!file.type.startsWith('image/')) {
            alert('请选择图片文件');
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (e) => {
            this.currentInspirationImageData = e.target.result;
            if (this.elements.inspirationImagePreviewContainer) {
                this.elements.inspirationImagePreviewContainer.classList.remove('hidden');
            }
            if (this.elements.inspirationImagePreview) {
                this.elements.inspirationImagePreview.src = e.target.result;
            }
            if (this.elements.inspirationImageUploadArea) {
                this.elements.inspirationImageUploadArea.classList.add('hidden');
            }
        };
        reader.readAsDataURL(file);
    },

    clearInspirationImage() {
        this.currentInspirationImageData = null;
        if (this.elements.inspirationImagePreviewContainer) {
            this.elements.inspirationImagePreviewContainer.classList.add('hidden');
        }
        if (this.elements.inspirationImagePreview) {
            this.elements.inspirationImagePreview.src = '';
        }
        if (this.elements.inspirationImageUploadArea) {
            this.elements.inspirationImageUploadArea.classList.remove('hidden');
        }
        if (this.elements.inspirationImageInput) {
            this.elements.inspirationImageInput.value = '';
        }
    },

    saveInspiration() {
        const title = this.elements.inspirationTitle.value.trim();
        const content = this.elements.inspirationContent.value.trim();
        const tagsStr = this.elements.inspirationTags.value.trim();
        const description = this.elements.inspirationDescription.value.trim();
        
        if (!title) {
            alert('请输入灵感标题');
            return;
        }
        
        if (!content && !this.currentInspirationImageData) {
            alert('请至少输入文字内容或上传图片');
            return;
        }
        
        const tags = tagsStr ? tagsStr.split(/[,，\s]+/).filter(t => t.trim()) : [];
        
        const inspirationData = {
            title: title,
            content: content,
            imageData: this.currentInspirationImageData,
            tags: tags,
            description: description
        };
        
        if (this.editingInspirationId) {
            InspirationManager.update(this.editingInspirationId, inspirationData);
        } else {
            InspirationManager.add(inspirationData);
        }
        
        this.closeModal(this.elements.inspirationEditorModal);
        this.loadInspirations();
    },

    deleteCurrentInspiration() {
        if (!this.currentSelectedInspirationId) return;
        
        if (!confirm('确定要删除这条灵感吗？此操作不可撤销。')) {
            return;
        }
        
        InspirationManager.delete(this.currentSelectedInspirationId);
        this.currentSelectedInspirationId = null;
        this.loadInspirations();
    },

    importInspirations() {
        alert('批量导入功能开发中');
    },

    openSelectInspirationsModal() {
        this.selectedInspirationIds = [];
        this.selectedInspirationsConfig = {};
        
        if (this.elements.selectInspirationSearch) {
            this.elements.selectInspirationSearch.value = '';
        }
        if (this.elements.selectInspirationTagFilter) {
            this.elements.selectInspirationTagFilter.value = '';
        }
        
        this.renderInspirationTagFilter();
        this.renderSelectInspirationsList();
        this.renderSelectedInspirationsConfig();
        this.openModal(this.elements.selectInspirationsModal);
    },

    renderSelectInspirationsList() {
        let inspirations = InspirationManager.getAll();
        
        const tagFilter = this.elements.selectInspirationTagFilter ? this.elements.selectInspirationTagFilter.value : '';
        const searchText = this.elements.selectInspirationSearch ? this.elements.selectInspirationSearch.value.toLowerCase() : '';
        
        if (tagFilter) {
            inspirations = inspirations.filter(i => i.tags && i.tags.includes(tagFilter));
        }
        
        if (searchText) {
            inspirations = inspirations.filter(i => 
                i.title.toLowerCase().includes(searchText) ||
                (i.content && i.content.toLowerCase().includes(searchText)) ||
                (i.tags && i.tags.some(t => t.toLowerCase().includes(searchText)))
            );
        }
        
        if (inspirations.length === 0) {
            if (this.elements.selectInspirationsList) {
                this.elements.selectInspirationsList.innerHTML = `
                    <div class="empty-list">
                        <p>没有找到符合条件的灵感</p>
                    </div>
                `;
            }
            return;
        }
        
        if (this.elements.selectInspirationsList) {
            this.elements.selectInspirationsList.innerHTML = inspirations.map(inspiration => {
                const isSelected = this.selectedInspirationIds.includes(inspiration.id);
                const hasText = inspiration.content && inspiration.content.trim();
                const hasImage = inspiration.imageData;
                
                let typeLabel = '文字';
                let typeClass = '';
                
                if (hasText && hasImage) {
                    typeLabel = '文字+图片';
                } else if (hasImage) {
                    typeLabel = '图片';
                    typeClass = 'image-type';
                }
                
                let previewText = '';
                if (hasText) {
                    previewText = inspiration.content.substring(0, 80) + (inspiration.content.length > 80 ? '...' : '');
                } else if (hasImage) {
                    previewText = '📷 图片灵感';
                }
                
                return `
                    <div class="select-inspiration-item ${isSelected ? 'selected' : ''}" data-id="${inspiration.id}">
                        <input type="checkbox" ${isSelected ? 'checked' : ''}>
                        <div class="select-inspiration-content">
                            <div class="select-inspiration-header">
                                <span class="select-inspiration-title">${this.escapeHtml(inspiration.title)}</span>
                                <span class="select-inspiration-type ${typeClass}">
                                    ${typeLabel}
                                </span>
                            </div>
                            <div class="select-inspiration-preview">${this.escapeHtml(previewText)}</div>
                        </div>
                    </div>
                `;
            }).join('');
            
            this.elements.selectInspirationsList.querySelectorAll('.select-inspiration-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    if (e.target.tagName !== 'INPUT') {
                        const checkbox = item.querySelector('input[type="checkbox"]');
                        if (checkbox) {
                            checkbox.checked = !checkbox.checked;
                        }
                    }
                    this.toggleInspirationSelection(item.dataset.id);
                });
            });
        }
    },

    toggleInspirationSelection(inspirationId) {
        const index = this.selectedInspirationIds.indexOf(inspirationId);
        if (index === -1) {
            this.selectedInspirationIds.push(inspirationId);
            if (!this.selectedInspirationsConfig[inspirationId]) {
                this.selectedInspirationsConfig[inspirationId] = {
                    description: '',
                    usageType: 'auto'
                };
            }
        } else {
            this.selectedInspirationIds.splice(index, 1);
            delete this.selectedInspirationsConfig[inspirationId];
        }
        
        this.renderSelectInspirationsList();
        this.renderSelectedInspirationsConfig();
    },

    renderSelectedInspirationsConfig() {
        if (!this.elements.selectedInspirationsConfig) return;
        
        if (this.selectedInspirationIds.length === 0) {
            this.elements.selectedInspirationsConfig.innerHTML = `
                <p style="color: var(--text-muted); font-size: 13px; padding: 20px; text-align: center;">请从上方选择灵感</p>
            `;
            return;
        }
        
        const selectedInspirations = InspirationManager.getByIds(this.selectedInspirationIds);
        
        this.elements.selectedInspirationsConfig.innerHTML = selectedInspirations.map(inspiration => {
            const config = this.selectedInspirationsConfig[inspiration.id] || { description: '', usageType: 'auto' };
            
            const hasText = inspiration.content && inspiration.content.trim();
            const hasImage = inspiration.imageData;
            
            let typeLabel = '文字';
            let typeClass = '';
            
            if (hasText && hasImage) {
                typeLabel = '文字+图片';
            } else if (hasImage) {
                typeLabel = '图片';
                typeClass = 'image-type';
            }
            
            return `
                <div class="inspiration-config-item" data-id="${inspiration.id}">
                    <div class="inspiration-config-header" data-id="${inspiration.id}">
                        <div class="inspiration-config-title">
                            ${this.escapeHtml(inspiration.title)}
                            <span class="inspiration-config-type-badge ${typeClass}">${typeLabel}</span>
                        </div>
                        <div style="display: flex; align-items: center;">
                            <span class="inspiration-config-toggle">▼</span>
                            <span class="inspiration-config-remove" data-id="${inspiration.id}" title="移除">×</span>
                        </div>
                    </div>
                    <div class="inspiration-config-body" data-id="${inspiration.id}">
                        <div class="inspiration-config-section">
                            <label>使用说明（可选）</label>
                            <textarea 
                                data-inspiration-id="${inspiration.id}" 
                                data-config-field="description"
                                placeholder="描述你希望AI如何使用这个灵感，例如：'将这个句子作为主角的口头禅' 或 '请根据这张图片描述场景'。"
                            >${this.escapeHtml(config.description)}</textarea>
                        </div>
                        <div class="inspiration-config-section">
                            <label>使用方式</label>
                            <select data-inspiration-id="${inspiration.id}" data-config-field="usageType">
                                <option value="auto" ${config.usageType === 'auto' ? 'selected' : ''}>让AI自动处理（推荐）</option>
                                <option value="integrate" ${config.usageType === 'integrate' ? 'selected' : ''}>将灵感内容融入文本</option>
                                <option value="reference" ${config.usageType === 'reference' ? 'selected' : ''}>仅作为参考</option>
                                <option value="quote" ${config.usageType === 'quote' ? 'selected' : ''}>直接引用灵感内容</option>
                            </select>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
        
        this.elements.selectedInspirationsConfig.querySelectorAll('.inspiration-config-header').forEach(header => {
            header.addEventListener('click', (e) => {
                if (e.target.classList.contains('inspiration-config-remove')) {
                    return;
                }
                const id = header.dataset.id;
                const body = this.elements.selectedInspirationsConfig.querySelector(`.inspiration-config-body[data-id="${id}"]`);
                const toggle = header.querySelector('.inspiration-config-toggle');
                
                if (body) {
                    body.classList.toggle('expanded');
                }
                if (toggle) {
                    toggle.classList.toggle('expanded');
                }
            });
        });
        
        this.elements.selectedInspirationsConfig.querySelectorAll('.inspiration-config-remove').forEach(removeBtn => {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleInspirationSelection(removeBtn.dataset.id);
            });
        });
        
        this.elements.selectedInspirationsConfig.querySelectorAll('textarea[data-config-field]').forEach(textarea => {
            textarea.addEventListener('input', (e) => {
                const inspirationId = e.target.dataset.inspirationId;
                const field = e.target.dataset.configField;
                if (this.selectedInspirationsConfig[inspirationId]) {
                    this.selectedInspirationsConfig[inspirationId][field] = e.target.value;
                }
            });
        });
        
        this.elements.selectedInspirationsConfig.querySelectorAll('select[data-config-field]').forEach(select => {
            select.addEventListener('change', (e) => {
                const inspirationId = e.target.dataset.inspirationId;
                const field = e.target.dataset.configField;
                if (this.selectedInspirationsConfig[inspirationId]) {
                    this.selectedInspirationsConfig[inspirationId][field] = e.target.value;
                }
            });
        });
    },

    confirmSelectInspirations() {
        if (this.selectedInspirationIds.length === 0) {
            alert('请至少选择一条灵感');
            return;
        }
        
        const selectedInspirations = InspirationManager.getByIds(this.selectedInspirationIds);
        
        const inspirationsWithConfig = selectedInspirations.map(inspiration => {
            const config = this.selectedInspirationsConfig[inspiration.id] || { description: '', usageType: 'auto' };
            return {
                ...inspiration,
                config: {
                    description: config.description,
                    usageType: config.usageType
                }
            };
        });
        
        const inspirationContext = {
            inspirations: inspirationsWithConfig
        };
        
        this.closeModal(this.elements.selectInspirationsModal);
        
        if (this.selectInspirationContext === 'outline') {
            this.generateOutlineWithInspirations(inspirationContext);
        } else if (this.selectInspirationContext === 'content') {
            this.generateContentWithInspirations(inspirationContext);
        }
    },

    generateOutlineWithInspirations(inspirationContext) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const prompt = this.elements.outlinePrompt.value.trim();
        const chapters = parseInt(this.elements.outlineChapters.value) || 10;
        
        if (!prompt) {
            alert('请输入大纲要求');
            return;
        }
        
        const enhancedPrompt = this.buildPromptWithInspirations(prompt, inspirationContext, 'outline');
        
        this.closeModal(this.elements.generateOutlineModal);
        
        const systemPrompt = PromptTemplates.buildOutlineSystemPrompt({
            genre: novel.genre,
            chapters: chapters,
            title: novel.title
        });
        
        const userMessage = enhancedPrompt;
        
        this.addMessage('user', `生成大纲（带灵感）：${enhancedPrompt.substring(0, 100)}...`);
        
        APIManager.sendMessage(systemPrompt, userMessage, (content) => {
            this.updateLastAssistantMessage(content);
        }, (finalContent) => {
            NovelManager.updateNovel(novel.id, { outline: finalContent });
            this.renderOutline();
        }, (error) => {
            this.updateLastAssistantMessage(`生成失败：${error.message}`);
        });
    },

    generateContentWithInspirations(inspirationContext) {
        const novel = NovelManager.getCurrentNovel();
        if (!novel) return;
        
        const chapterOutlineId = this.elements.contentChapterOutlineSelect.value;
        const wordCount = parseInt(this.elements.chapterWordCount.value) || 3000;
        const contentIdeas = this.elements.chapterContentIdeas.value.trim();
        const styleId = this.elements.contentStyleSelect.value;
        
        if (!chapterOutlineId) {
            alert('请选择要生成的章节细纲');
            return;
        }
        
        const chapterOutline = novel.chapterOutlines.find(co => co.id === chapterOutlineId);
        if (!chapterOutline) return;
        
        this.closeModal(this.elements.generateChapterContentModal);
        
        const chapterSummary = chapterOutline.summary || '';
        
        let systemPrompt = PromptTemplates.buildContentSystemPrompt({
            genre: novel.genre,
            style: styleId ? WritingStyleManager.getById(styleId) : null,
            previousContent: novel.fullText.substring(Math.max(0, novel.fullText.length - 2000)),
            targetWordCount: wordCount
        });
        
        let userMessage = `章节标题：${chapterOutline.title}\n\n`;
        userMessage += `章节细纲：${chapterSummary}\n\n`;
        
        if (contentIdeas) {
            userMessage += `补充要求：${contentIdeas}\n\n`;
        }
        
        userMessage = this.buildPromptWithInspirations(userMessage, inspirationContext, 'content');
        
        this.addMessage('user', `生成第${chapterOutline.chapterNumber}章正文（带灵感）`);
        
        APIManager.sendMessage(systemPrompt, userMessage, (content) => {
            this.updateLastAssistantMessage(content);
        }, (finalContent) => {
            const cleanContent = this.cleanGeneratedContent(finalContent);
            const fullText = (novel.fullText || '') + '\n\n' + cleanContent;
            NovelManager.updateNovel(novel.id, { fullText: fullText });
            
            const index = novel.chapterOutlines.findIndex(co => co.id === chapterOutlineId);
            if (index !== -1) {
                novel.chapterOutlines[index].contentGenerated = true;
                novel.chapterOutlines[index].generatedContent = cleanContent;
                NovelManager.updateNovel(novel.id, { chapterOutlines: novel.chapterOutlines });
                this.renderChapterOutlines();
            }
            
            this.renderEditor();
        }, (error) => {
            this.updateLastAssistantMessage(`生成失败：${error.message}`);
        });
    },

    buildPromptWithInspirations(basePrompt, inspirationContext, contextType) {
        if (!inspirationContext || !inspirationContext.inspirations || inspirationContext.inspirations.length === 0) {
            return basePrompt;
        }
        
        let prompt = basePrompt + '\n\n';
        prompt += '【参考灵感】\n';
        prompt += '以下是用户提供的灵感素材，请在创作时灵活运用：\n\n';
        
        inspirationContext.inspirations.forEach((inspiration, index) => {
            prompt += `灵感 ${index + 1}：${inspiration.title}\n`;
            
            const hasText = inspiration.content && inspiration.content.trim();
            const hasImage = inspiration.imageData;
            
            if (hasText) {
                prompt += `文字内容：\n${inspiration.content}\n`;
            }
            
            if (hasImage) {
                prompt += `类型：包含图片灵感\n`;
                if (inspiration.description) {
                    prompt += `灵感描述：${inspiration.description}\n`;
                }
            }
            
            if (inspiration.config) {
                if (inspiration.config.description && inspiration.config.description.trim()) {
                    prompt += `用户指定使用说明：${inspiration.config.description}\n`;
                }
                
                const usageType = inspiration.config.usageType || 'auto';
                if (usageType === 'integrate') {
                    prompt += '使用方式：请将此灵感自然融入到你的创作中，让它成为作品的一部分。\n';
                } else if (usageType === 'reference') {
                    prompt += '使用方式：请以此灵感为参考进行创作，可以进行适当的改编和扩展。\n';
                } else if (usageType === 'quote') {
                    prompt += '使用方式：请在合适的位置直接引用此灵感内容。\n';
                } else {
                    prompt += '使用方式：请根据此灵感内容自行判断最佳的使用方式，灵活运用到创作中。\n';
                }
            }
            
            prompt += '\n';
        });
        
        return prompt;
    }
};

// ==========================================
// 初始化应用
// ==========================================
document.addEventListener('DOMContentLoaded', function() {
    APIManager.init();
    WritingStyleManager.init();
    InspirationManager.init();
    NovelManager.init();
    UIController.init();
    
    console.log('AI小说助手已启动');
});
