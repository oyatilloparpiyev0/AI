/**
 * AI Assistant — Modulli arxitektura:
 * 1) StorageManager: Chat tarixi, mavzu va API sozlamalarini localStorage'da saqlash.
 * 2) DemoProvider: API ulanmagan holatda ishlovchi simulyatsiya (har doim `isDemo: true` qaytaradi).
 * 3) LiveAPIProvider: Haqiqiy REST API endpoint bilan ishlovchi adapter.
 * 4) VoiceController: Web Speech API orqali ovozli xabar kiritish.
 * 5) ChatController: 14 ta imkoniyatni boshqarish va UI bilan bog'lash.
 */

const STORAGE_KEYS = {
  CHATS: "ai_assistant_chats_v1",
  ACTIVE_CHAT_ID: "ai_assistant_active_chat_v1",
  THEME: "ai_assistant_theme_v1",
  API_CONFIG: "ai_assistant_api_config_v1"
};

const MODE_LABELS = {
  chat: "AI bilan chat",
  qa: "Savol-javob tizimi",
  write: "Matn yozish yordamchisi",
  translate: "Matnni tarjima qilish",
  summarize: "Matnni qisqartirish",
  code: "Kod yozish yordamchisi",
  math: "Matematik masalalarni yechish"
};

/* ==========================================================================
   1. StorageManager
   ========================================================================== */
class StorageManager {
  static loadChats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static saveChats(chats) {
    localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
  }

  static getActiveChatId() {
    return localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT_ID) || "";
  }

  static setActiveChatId(id) {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT_ID, id);
  }

  static getTheme() {
    return localStorage.getItem(STORAGE_KEYS.THEME) || "dark";
  }

  static setTheme(theme) {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  }

  static loadApiConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.API_CONFIG);
      return raw
        ? JSON.parse(raw)
        : {
            providerType: "demo",
            endpoint: "",
            model: "",
            apiKey: ""
          };
    } catch {
      return {
        providerType: "demo",
        endpoint: "",
        model: "",
        apiKey: ""
      };
    }
  }

  static saveApiConfig(config) {
    localStorage.setItem(STORAGE_KEYS.API_CONFIG, JSON.stringify(config));
  }
}

/* ==========================================================================
   2. DemoProvider (API ulanmagan holat — haqiqiy AI deb ko'rsatilmaydi)
   ========================================================================== */
class DemoProvider {
  async generate({ mode, prompt, targetLang, tone }) {
    await new Promise((resolve) => setTimeout(resolve, 450));

    let body = "";
    switch (mode) {
      case "qa":
        body = `Savolingiz ("${prompt}") bo'yicha namuna tahlil:\n• Asosiy jihat: Aniq ma'lumot olish uchun kontekst va manbani tekshirish tavsiya etiladi.\n• Uslub: ${tone}.`;
        break;
      case "write":
        body = `Tanlangan uslub (${tone}) asosida matn namunasi:\n\n"${prompt}" mavzusida tuzilgan struktura:\n1. Kirish va maqsad bayoni\n2. Asosiy dalillar yoki bosqichlar\n3. Xulosa va yakuniy fikr`;
        break;
      case "translate":
        body = `Tarjima namuna natijasi (${targetLang} tiliga):\n"${prompt}" -> [Haqiqiy API ulanmagani sababli bu namuna matn]`;
        break;
      case "summarize": {
        const words = prompt.trim().split(/\s+/).filter(Boolean);
        const shortPreview = words.slice(0, 14).join(" ");
        body = `Qisqartirilgan xulosa (${tone}):\n• Asosiy mazmun: ${shortPreview}${words.length > 14 ? "..." : ""}`;
        break;
      }
      case "code":
        body = `Namuna kod (so'rov: "${prompt}"):\n\n\`\`\`javascript\nfunction demoHelper(input) {\n  return {\n    query: input,\n    status: "demo_preview"\n  };\n}\n\`\`\``;
        break;
      case "math":
        body = this.solveSimpleMath(prompt);
        break;
      case "chat":
      default:
        body = `Suhbatdagi namuna javob (${tone} uslubda):\nSiz "${prompt}" haqida yozdingiz. Haqiqiy AI modeldan javob olish uchun "API Sozlamalari" bo'limidan endpoint va kalitni ulang.`;
        break;
    }

    return {
      text: body,
      isDemo: true,
      label: "Demo javob (API ulanmagan)"
    };
  }

  solveSimpleMath(expr) {
    const cleaned = expr.replace(/[^\d+\-*/().\s]/g, "").trim();
    if (/^[\d+\-*/().\s]+$/.test(cleaned) && /\d/.test(cleaned)) {
      try {
        const result = Function(`"use strict"; return (${cleaned});`)();
        if (typeof result === "number" && Number.isFinite(result)) {
          return `Matematik hisob-kitob (Demo):\n• Ifoda: ${cleaned}\n• Natija: ${result}`;
        }
      } catch {
        // Oddiy arifmetik bo'lmasa pastdagi matnga o'tadi
      }
    }
    return `Matematik masala namuna tahlili:\nMasalani ("${expr}") yechish uchun noma'lum o'zgaruvchini ajrating va amallarni ketma-ket bajaring. To'liq yechim uchun haqiqiy AI API ulanishi tavsiya etiladi.`;
  }
}

/* ==========================================================================
   3. LiveAPIProvider (Haqiqiy REST API arxitekturasi)
   ========================================================================== */
class LiveAPIProvider {
  constructor(config) {
    this.config = config;
  }

  isConfigured() {
    return (
      this.config.providerType === "custom_rest" &&
      Boolean(this.config.endpoint && this.config.endpoint.trim())
    );
  }

  buildSystemPrompt(mode, targetLang, tone) {
    const modeInstruction = {
      chat: "Foydalanuvchi bilan foydali va aniq suhbatlash.",
      qa: "Savollarga aniq, tushunarli va strukturalangan javob ber.",
      write: `Matn yozish yordamchisi sifatida ishla. Uslub: ${tone}.`,
      translate: `Matnni faqat ${targetLang} tiliga tabiiy va aniq tarjima qil.`,
      summarize: `Matndagi eng muhim fikrlarni ajratib, qisqa va lo'nda xulosa ber. Uslub: ${tone}.`,
      code: "Tajribali dasturchi sifatida toza, izohlangan va ishlaydigan kod yoz.",
      math: "Matematik masalalarni bosqichma-bosqich, tushunarli tushuntirib yech."
    }[mode] || "Foydalanuvchiga yordam ber.";

    return `${modeInstruction} Javobni o'zbek tilida (agar tarjima rejimida boshqa til so'ralmasa) taqdim et.`;
  }

  async generate({ mode, prompt, targetLang, tone, historyMessages }) {
    if (!this.isConfigured()) {
      throw new Error("API endpoint sozlanmagan.");
    }

    const formattedHistory = historyMessages.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content
    }));

    const payload = {
      model: this.config.model || "default-model",
      messages: [
        { role: "system", content: this.buildSystemPrompt(mode, targetLang, tone) },
        ...formattedHistory,
        { role: "user", content: prompt }
      ],
      temperature: 0.5
    };

    const headers = {
      "Content-Type": "application/json"
    };

    if (this.config.apiKey && this.config.apiKey.trim()) {
      headers.Authorization = `Bearer ${this.config.apiKey.trim()}`;
    }

    const response = await fetch(this.config.endpoint.trim(), {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`API xatosi: HTTP ${response.status}`);
    }

    const data = await response.json();
    const content =
      data?.choices?.[0]?.message?.content ||
      data?.output_text ||
      data?.reply ||
      data?.message;

    if (!content) {
      throw new Error("API javobidan matn o'qib bo'lmadi.");
    }

    return {
      text: String(content).trim(),
      isDemo: false,
      label: `API javobi (${payload.model})`
    };
  }
}

/* ==========================================================================
   4. VoiceController (Ovozli xabar interfeysi)
   ========================================================================== */
class VoiceController {
  constructor({ onResult, onStateChange }) {
    this.onResult = onResult;
    this.onStateChange = onStateChange;
    this.recognition = null;
    this.isListening = false;

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.lang = "uz-UZ";
      this.recognition.interimResults = true;
      this.recognition.continuous = false;

      this.recognition.onstart = () => {
        this.isListening = true;
        this.onStateChange(true, "Mikrofon faol — gapiring...");
      };

      this.recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
        }
        this.onResult(transcript.trim(), event.results[event.results.length - 1].isFinal);
      };

      this.recognition.onerror = (event) => {
        this.isListening = false;
        this.onStateChange(false, `Ovozli kiritish xatosi: ${event.error}`);
      };

      this.recognition.onend = () => {
        this.isListening = false;
        this.onStateChange(false, "");
      };
    }
  }

  toggle() {
    if (!this.recognition) {
      alert("Brauzeringiz Web Speech API ovozli kiritishni qo'llab-quvvatlamaydi.");
      return;
    }

    if (this.isListening) {
      this.recognition.stop();
    } else {
      this.recognition.start();
    }
  }

  stop() {
    if (this.recognition && this.isListening) {
      this.recognition.stop();
    }
  }
}

/* ==========================================================================
   5. ChatController (Asosiy ilova mantiqi)
   ========================================================================== */
class ChatController {
  constructor() {
    this.chats = StorageManager.loadChats();
    this.activeChatId = StorageManager.getActiveChatId();
    this.apiConfig = StorageManager.loadApiConfig();
    this.currentMode = "chat";
    this.isGenerating = false;

    this.demoProvider = new DemoProvider();
    this.liveProvider = new LiveAPIProvider(this.apiConfig);

    this.cacheDom();
    this.applyTheme(StorageManager.getTheme());
    this.ensureActiveChat();
    this.bindEvents();

    this.voice = new VoiceController({
      onResult: (transcript, isFinal) => {
        if (!transcript) return;
        this.promptInput.value = transcript;
        this.autoResizeTextarea();
        if (isFinal) {
          this.voiceBanner.classList.add("hidden");
        }
      },
      onStateChange: (active, statusText) => {
        if (active) {
          this.voiceBanner.classList.remove("hidden");
          this.voiceStatusText.textContent = statusText;
        } else {
          this.voiceBanner.classList.add("hidden");
        }
      }
    });

    this.renderAll();
  }

  cacheDom() {
    this.sidebar = document.getElementById("sidebar");
    this.sidebarOverlay = document.getElementById("sidebarOverlay");
    this.openSidebarBtn = document.getElementById("openSidebarBtn");
    this.closeSidebarBtn = document.getElementById("closeSidebarBtn");
    this.newChatBtn = document.getElementById("newChatBtn");
    this.deleteChatBtn = document.getElementById("deleteChatBtn");
    this.chatHistoryList = document.getElementById("chatHistoryList");
    this.currentChatTitle = document.getElementById("currentChatTitle");
    this.activeModeHint = document.getElementById("activeModeHint");
    this.providerStatusBadge = document.getElementById("providerStatusBadge");

    this.themeToggleBtn = document.getElementById("themeToggleBtn");
    this.themeIcon = document.getElementById("themeIcon");
    this.themeLabel = document.getElementById("themeLabel");

    this.modeChips = Array.from(document.querySelectorAll(".mode-chip"));
    this.translateLangGroup = document.getElementById("translateLangGroup");
    this.targetLangSelect = document.getElementById("targetLangSelect");
    this.styleToneSelect = document.getElementById("styleToneSelect");

    this.messagesContainer = document.getElementById("messagesContainer");
    this.welcomeScreen = document.getElementById("welcomeScreen");
    this.starterCards = Array.from(document.querySelectorAll(".starter-card"));

    this.voiceBtn = document.getElementById("voiceBtn");
    this.voiceBanner = document.getElementById("voiceBanner");
    this.voiceStatusText = document.getElementById("voiceStatusText");
    this.stopVoiceBtn = document.getElementById("stopVoiceBtn");

    this.composerForm = document.getElementById("composerForm");
    this.promptInput = document.getElementById("promptInput");
    this.sendBtn = document.getElementById("sendBtn");

    this.openApiModalBtn = document.getElementById("openApiModalBtn");
    this.apiModal = document.getElementById("apiModal");
    this.closeApiModalBtn = document.getElementById("closeApiModalBtn");
    this.apiSettingsForm = document.getElementById("apiSettingsForm");
    this.apiProviderType = document.getElementById("apiProviderType");
    this.apiEndpointInput = document.getElementById("apiEndpointInput");
    this.apiModelInput = document.getElementById("apiModelInput");
    this.apiKeyInput = document.getElementById("apiKeyInput");
    this.clearApiBtn = document.getElementById("clearApiBtn");
  }

  bindEvents() {
    this.openSidebarBtn.addEventListener("click", () => this.toggleSidebar(true));
    this.closeSidebarBtn.addEventListener("click", () => this.toggleSidebar(false));
    this.sidebarOverlay.addEventListener("click", () => this.toggleSidebar(false));

    this.newChatBtn.addEventListener("click", () => this.createNewChat());
    this.deleteChatBtn.addEventListener("click", () => this.deleteCurrentChat());

    this.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      const next = current === "dark" ? "light" : "dark";
      this.applyTheme(next);
      StorageManager.setTheme(next);
    });

    this.modeChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        this.setMode(chip.dataset.mode);
      });
    });

    this.starterCards.forEach((card) => {
      card.addEventListener("click", () => {
        const mode = card.dataset.starterMode || "chat";
        const prompt = card.dataset.starterPrompt || "";
        this.setMode(mode);
        this.promptInput.value = prompt;
        this.autoResizeTextarea();
        this.promptInput.focus();
      });
    });

    this.voiceBtn.addEventListener("click", () => this.voice.toggle());
    this.stopVoiceBtn.addEventListener("click", () => this.voice.stop());

    this.promptInput.addEventListener("input", () => this.autoResizeTextarea());
    this.promptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.composerForm.requestSubmit();
      }
    });

    this.composerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSendMessage();
    });

    // API modal
    this.openApiModalBtn.addEventListener("click", () => this.openApiModal());
    this.closeApiModalBtn.addEventListener("click", () => this.closeApiModal());
    this.apiModal.addEventListener("click", (e) => {
      if (e.target === this.apiModal) this.closeApiModal();
    });

    this.clearApiBtn.addEventListener("click", () => {
      this.apiConfig = { providerType: "demo", endpoint: "", model: "", apiKey: "" };
      this.liveProvider = new LiveAPIProvider(this.apiConfig);
      StorageManager.saveApiConfig(this.apiConfig);
      this.syncApiModalInputs();
      this.updateProviderUI();
    });

    this.apiSettingsForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this.apiConfig = {
        providerType: this.apiProviderType.value,
        endpoint: this.apiEndpointInput.value.trim(),
        model: this.apiModelInput.value.trim(),
        apiKey: this.apiKeyInput.value.trim()
      };
      this.liveProvider = new LiveAPIProvider(this.apiConfig);
      StorageManager.saveApiConfig(this.apiConfig);
      this.updateProviderUI();
      this.closeApiModal();
    });
  }

  applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (theme === "light") {
      this.themeIcon.textContent = "🌙";
      this.themeLabel.textContent = "Dark mode";
    } else {
      this.themeIcon.textContent = "☀️";
      this.themeLabel.textContent = "Light mode";
    }
  }

  toggleSidebar(open) {
    this.sidebar.classList.toggle("open", open);
    this.sidebarOverlay.classList.toggle("open", open);
  }

  ensureActiveChat() {
    if (!this.chats.length) {
      const fresh = this.makeChatObject();
      this.chats.unshift(fresh);
      this.activeChatId = fresh.id;
      StorageManager.saveChats(this.chats);
      StorageManager.setActiveChatId(this.activeChatId);
      return;
    }

    const exists = this.chats.some((c) => c.id === this.activeChatId);
    if (!exists) {
      this.activeChatId = this.chats[0].id;
      StorageManager.setActiveChatId(this.activeChatId);
    }
  }

  makeChatObject() {
    return {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: "Yangi suhbat",
      updatedAt: new Date().toISOString(),
      messages: []
    };
  }

  getActiveChat() {
    return this.chats.find((c) => c.id === this.activeChatId) || this.chats[0];
  }

  createNewChat() {
    const newChat = this.makeChatObject();
    this.chats.unshift(newChat);
    this.activeChatId = newChat.id;
    StorageManager.saveChats(this.chats);
    StorageManager.setActiveChatId(this.activeChatId);
    this.toggleSidebar(false);
    this.renderAll();
  }

  deleteCurrentChat() {
    const idx = this.chats.findIndex((c) => c.id === this.activeChatId);
    if (idx === -1) return;

    this.chats.splice(idx, 1);
    if (!this.chats.length) {
      const fresh = this.makeChatObject();
      this.chats.push(fresh);
    }
    this.activeChatId = this.chats[0].id;
    StorageManager.saveChats(this.chats);
    StorageManager.setActiveChatId(this.activeChatId);
    this.renderAll();
  }

  setMode(mode) {
    this.currentMode = mode;
    this.modeChips.forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.mode === mode);
    });
    this.translateLangGroup.classList.toggle("hidden", mode !== "translate");
    this.updateProviderUI();
  }

  updateProviderUI() {
    const isLive = this.liveProvider.isConfigured();
    const modeTitle = MODE_LABELS[this.currentMode] || "AI bilan chat";

    if (isLive) {
      this.providerStatusBadge.textContent = "API ulangan";
      this.providerStatusBadge.className = "status-pill status-live";
      this.activeModeHint.textContent = `Rejim: ${modeTitle} • Faol provayder: ${this.apiConfig.model || "REST API"}`;
    } else {
      this.providerStatusBadge.textContent = "Demo rejim";
      this.providerStatusBadge.className = "status-pill status-demo";
      this.activeModeHint.textContent = `Rejim: ${modeTitle} • API ulanmagan (Demo javoblar ko‘rsatiladi)`;
    }
  }

  autoResizeTextarea() {
    this.promptInput.style.height = "auto";
    this.promptInput.style.height = `${Math.min(this.promptInput.scrollHeight, 180)}px`;
  }

  async handleSendMessage() {
    if (this.isGenerating) return;

    const text = this.promptInput.value.trim();
    if (!text) return;

    this.voice.stop();
    const chat = this.getActiveChat();

    const userMessage = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      mode: this.currentMode,
      content: text,
      createdAt: new Date().toISOString()
    };

    chat.messages.push(userMessage);
    if (chat.title === "Yangi suhbat") {
      chat.title = text.slice(0, 38) + (text.length > 38 ? "..." : "");
    }
    chat.updatedAt = new Date().toISOString();

    this.promptInput.value = "";
    this.autoResizeTextarea();
    StorageManager.saveChats(this.chats);
    this.renderAll();

    this.isGenerating = true;
    this.sendBtn.disabled = true;

    const payload = {
      mode: this.currentMode,
      prompt: text,
      targetLang: this.targetLangSelect.value,
      tone: this.styleToneSelect.value,
      historyMessages: chat.messages
    };

    let responseData;
    if (this.liveProvider.isConfigured()) {
      try {
        responseData = await this.liveProvider.generate(payload);
      } catch (err) {
        const fallback = await this.demoProvider.generate(payload);
        responseData = {
          text: `API so‘rovida xatolik yuz berdi (${err.message}).\n\n${fallback.text}`,
          isDemo: true,
          label: "Demo javob (API xatosi sababli)"
        };
      }
    } else {
      responseData = await this.demoProvider.generate(payload);
    }

    const aiMessage = {
      id: `msg_${Date.now()}_a`,
      role: "assistant",
      mode: this.currentMode,
      content: responseData.text,
      isDemo: Boolean(responseData.isDemo),
      providerLabel: responseData.label || (responseData.isDemo ? "Demo javob (API ulanmagan)" : "API javobi"),
      createdAt: new Date().toISOString()
    };

    chat.messages.push(aiMessage);
    chat.updatedAt = new Date().toISOString();
    StorageManager.saveChats(this.chats);

    this.isGenerating = false;
    this.sendBtn.disabled = false;
    this.renderAll();
  }

  renderAll() {
    this.updateProviderUI();
    this.renderHistoryList();
    this.renderMessages();
  }

  renderHistoryList() {
    this.chatHistoryList.innerHTML = "";
    this.chats.forEach((chat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `history-item ${chat.id === this.activeChatId ? "active" : ""}`;

      const titleEl = document.createElement("span");
      titleEl.className = "history-title";
      titleEl.textContent = chat.title;

      const metaEl = document.createElement("span");
      metaEl.className = "history-meta";
      metaEl.textContent = `${chat.messages.length} ta xabar`;

      btn.appendChild(titleEl);
      btn.appendChild(metaEl);

      btn.addEventListener("click", () => {
        this.activeChatId = chat.id;
        StorageManager.setActiveChatId(this.activeChatId);
        this.toggleSidebar(false);
        this.renderAll();
      });

      this.chatHistoryList.appendChild(btn);
    });
  }

  renderMessages() {
    const chat = this.getActiveChat();
    this.currentChatTitle.textContent = chat.title;

    // Eski xabar elementlarini tozalash (welcomeScreen saqlab qolinadi)
    Array.from(this.messagesContainer.querySelectorAll(".message-row")).forEach((el) =>
      el.remove()
    );

    if (!chat.messages.length) {
      this.welcomeScreen.classList.remove("hidden");
      return;
    }

    this.welcomeScreen.classList.add("hidden");

    chat.messages.forEach((msg) => {
      const row = document.createElement("div");
      row.className = `message-row ${msg.role}`;

      const bubble = document.createElement("div");
      bubble.className = "message-bubble";

      const header = document.createElement("div");
      header.className = "message-header";

      const roleSpan = document.createElement("span");
      roleSpan.className = "message-role";
      roleSpan.textContent = msg.role === "user" ? "Siz" : "AI Assistant";
      header.appendChild(roleSpan);

      if (msg.role === "assistant") {
        const badge = document.createElement("span");
        badge.className = msg.isDemo ? "demo-tag" : "live-tag";
        badge.textContent = msg.isDemo
          ? "Demo javob (API ulanmagan)"
          : msg.providerLabel || "API javobi";
        header.appendChild(badge);
      }

      const contentDiv = document.createElement("div");
      contentDiv.className = "message-content";
      this.appendFormattedContent(contentDiv, msg.content);

      bubble.appendChild(header);
      bubble.appendChild(contentDiv);
      row.appendChild(bubble);

      if (msg.role === "assistant") {
        const actions = document.createElement("div");
        actions.className = "message-actions";

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "copy-btn";
        copyBtn.textContent = "📋 Nusxalash";
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(msg.content);
            copyBtn.textContent = "✓ Nusxalandi";
            setTimeout(() => {
              copyBtn.textContent = "📋 Nusxalash";
            }, 1500);
          } catch {
            copyBtn.textContent = "Nusxalab bo'lmadi";
          }
        });

        actions.appendChild(copyBtn);
        row.appendChild(actions);
      }

      this.messagesContainer.appendChild(row);
    });

    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  appendFormattedContent(container, rawText) {
    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = codeBlockRegex.exec(rawText)) !== null) {
      if (match.index > lastIndex) {
        const textPart = rawText.slice(lastIndex, match.index);
        container.appendChild(document.createTextNode(textPart));
      }

      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = match[2];
      pre.appendChild(code);
      container.appendChild(pre);

      lastIndex = codeBlockRegex.lastIndex;
    }

    if (lastIndex < rawText.length) {
      container.appendChild(document.createTextNode(rawText.slice(lastIndex)));
    }
  }

  openApiModal() {
    this.syncApiModalInputs();
    this.apiModal.classList.remove("hidden");
  }

  closeApiModal() {
    this.apiModal.classList.add("hidden");
  }

  syncApiModalInputs() {
    this.apiProviderType.value = this.apiConfig.providerType || "demo";
    this.apiEndpointInput.value = this.apiConfig.endpoint || "";
    this.apiModelInput.value = this.apiConfig.model || "";
    this.apiKeyInput.value = this.apiConfig.apiKey || "";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new ChatController();
});