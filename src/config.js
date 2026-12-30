// Secure config storage for SkyMate (supports 11 AI providers + custom base URL).
// API keys are encrypted with Electron safeStorage (OS DPAPI on Windows).

const fs = require("node:fs");
const path = require("node:path");
const { providerIds, defaultModels, validateApiKeyFormat } = require("./providers");
const { defaultExcludedApps, normalizeExcludedApps } = require("./session-policy");
const { defaultWorkflows, normalizeWorkflow } = require("./workflows");
const { coreCodes, languageCode } = require("./languages");
const { DEFAULT_FEMALE_VOICE, isAllowedVoice } = require("./tts");

const defaultTasks = [
  { id: "study", name: "Study Mode", command: "Notepad kholo aur YouTube pe lofi music search karo" },
  { id: "work", name: "Side by Side", command: "Chrome aur Notepad side by side laga do" },
  { id: "note", name: "Quick Note", command: "Notepad kholo aur likho Today's notes:" },
  { id: "snap", name: "Take Screenshot", command: "Screenshot lo" },
];

const defaults = {
  provider: "gemini",
  models: defaultModels(),
  customBaseUrl: "",
  approvalMode: "matters",
  agentFirstMode: true,
  guideOnly: false,
  actionPacing: "balanced",
  excludedApps: defaultExcludedApps,
  language: "hinglish",
  theme: "dark",
  floatingBarEnabled: true,
  wakeWordEnabled: false,
  customWakePhrase: "Hey SkyMate",
  voiceRepliesEnabled: true,
  ttsVoice: DEFAULT_FEMALE_VOICE,
  ttsRate: 1,
  gmailUser: "",
  micDeviceId: "",
  doubleSpaceEnabled: false,
  onboarded: false,
  tasks: defaultTasks,
  workflows: defaultWorkflows,
  secrets: {},
};

const envMap = {
  gemini: "GEMINI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  openai: "OPENAI_API_KEY",
  groq: "GROQ_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  mistral: "MISTRAL_API_KEY",
  vercel: "AI_GATEWAY_API_KEY",
  trustedrouter: "TRUSTEDROUTER_API_KEY",
  custom: "SKYMATE_CUSTOM_API_KEY",
};

function createConfigStore(userDataDir, safeStorage) {
  const filePath = path.join(userDataDir, "config.json");

  function loadRaw() {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return {
        ...defaults,
        ...parsed,
        models: { ...defaultModels(), ...(parsed.models || {}) },
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : structuredClone(defaultTasks),
        workflows: Array.isArray(parsed.workflows) ? parsed.workflows : structuredClone(defaultWorkflows),
        secrets: { ...(parsed.secrets || {}) },
      };
    } catch {
      return structuredClone(defaults);
    }
  }

  function saveRaw(cfg) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2), "utf8");
  }

  function getPublic() {
    const cfg = loadRaw();
    const keysSaved = {};
    for (const id of providerIds) keysSaved[id] = Boolean(cfg.secrets[id]);
    return {
      provider: providerIds.includes(cfg.provider) ? cfg.provider : "gemini",
      models: cfg.models,
      customBaseUrl: cfg.customBaseUrl || "",
      approvalMode: cfg.approvalMode,
      agentFirstMode: cfg.agentFirstMode !== false,
      guideOnly: Boolean(cfg.guideOnly),
      actionPacing: ["fast", "balanced", "deliberate"].includes(cfg.actionPacing) ? cfg.actionPacing : "balanced",
      excludedApps: normalizeExcludedApps(cfg.excludedApps ?? defaultExcludedApps),
      language: cfg.language,
      theme: cfg.theme || "dark",
      floatingBarEnabled: cfg.floatingBarEnabled !== false,
      wakeWordEnabled: Boolean(cfg.wakeWordEnabled),
      customWakePhrase: String(cfg.customWakePhrase || "Hey SkyMate"),
      voiceRepliesEnabled: cfg.voiceRepliesEnabled !== false,
      ttsVoice: isAllowedVoice(cfg.ttsVoice) ? cfg.ttsVoice : DEFAULT_FEMALE_VOICE,
      ttsRate: Number.isFinite(Number(cfg.ttsRate)) ? Number(cfg.ttsRate) : 1,
      gmailUser: String(cfg.gmailUser || ""),
      gmailSmtpReady: Boolean((cfg.gmailUser || process.env.SKYMATE_GMAIL_USER) && (cfg.secrets?.gmail_smtp || process.env.SKYMATE_GMAIL_APP_PASSWORD)),
      micDeviceId: String(cfg.micDeviceId || ""),
      doubleSpaceEnabled: Boolean(cfg.doubleSpaceEnabled),
      onboarded: Boolean(cfg.onboarded),
      tasks: cfg.tasks || defaultTasks,
      workflows: cfg.workflows || defaultWorkflows,
      keysSaved,
      encryptionAvailable: Boolean(safeStorage?.isEncryptionAvailable?.()),
    };
  }

  function getApiKey(provider) {
    const cfg = loadRaw();
    const envName = envMap[provider];
    if (envName && process.env[envName]) return process.env[envName];

    const stored = cfg.secrets[provider];
    if (!stored) return "";
    if (stored.startsWith("enc:")) {
      if (!safeStorage?.isEncryptionAvailable?.()) return "";
      try {
        return safeStorage.decryptString(Buffer.from(stored.slice(4), "base64"));
      } catch {
        return "";
      }
    }
    return stored;
  }

  function saveSettings(input = {}) {
    const cfg = loadRaw();
    if (input.provider && providerIds.includes(input.provider)) {
      cfg.provider = input.provider;
    }
    if (input.models && typeof input.models === "object") {
      for (const p of providerIds) {
        if (typeof input.models[p] === "string" && input.models[p].trim()) {
          cfg.models[p] = input.models[p].trim();
        }
      }
    }
    if (typeof input.customBaseUrl === "string") {
      cfg.customBaseUrl = input.customBaseUrl.trim().replace(/\/+$/, "");
    }
    if (input.approvalMode && ["all", "matters", "never"].includes(input.approvalMode)) {
      cfg.approvalMode = input.approvalMode;
    }
    if (typeof input.agentFirstMode === "boolean") cfg.agentFirstMode = input.agentFirstMode;
    if (typeof input.guideOnly === "boolean") cfg.guideOnly = input.guideOnly;
    if (input.actionPacing && ["fast", "balanced", "deliberate"].includes(input.actionPacing)) {
      cfg.actionPacing = input.actionPacing;
    }
    if (input.excludedApps !== undefined) {
      cfg.excludedApps = normalizeExcludedApps(input.excludedApps);
    }
    if (input.language) {
      const normalized = languageCode(input.language);
      if (coreCodes.includes(normalized)) cfg.language = input.language === "english" ? "en" : input.language === "hindi" ? "hi" : normalized;
    }
    if (input.theme && ["dark", "light", "auto"].includes(input.theme)) {
      cfg.theme = input.theme;
    }
    if (typeof input.floatingBarEnabled === "boolean") cfg.floatingBarEnabled = input.floatingBarEnabled;
    if (typeof input.wakeWordEnabled === "boolean") cfg.wakeWordEnabled = input.wakeWordEnabled;
    if (typeof input.voiceRepliesEnabled === "boolean") cfg.voiceRepliesEnabled = input.voiceRepliesEnabled;
    if (typeof input.customWakePhrase === "string" && input.customWakePhrase.trim()) {
      cfg.customWakePhrase = input.customWakePhrase.trim().slice(0, 40);
    }
    if (input.ttsVoice && isAllowedVoice(input.ttsVoice)) {
      cfg.ttsVoice = input.ttsVoice;
    }
    if (input.ttsRate !== undefined && Number.isFinite(Number(input.ttsRate))) {
      cfg.ttsRate = Math.max(-5, Math.min(5, Math.round(Number(input.ttsRate))));
    }
    if (typeof input.gmailUser === "string") {
      cfg.gmailUser = input.gmailUser.trim().slice(0, 160);
    }
    if (input.clearGmail) {
      cfg.gmailUser = "";
      delete cfg.secrets.gmail_smtp;
    }
    if (typeof input.gmailAppPassword === "string" && input.gmailAppPassword.trim()) {
      const pw = input.gmailAppPassword.replace(/\s+/g, "");
      if (!safeStorage?.isEncryptionAvailable?.()) {
        throw new Error("OS encryption unavailable on this device.");
      }
      cfg.secrets.gmail_smtp = "enc:" + safeStorage.encryptString(pw).toString("base64");
    }
    if (typeof input.micDeviceId === "string") cfg.micDeviceId = input.micDeviceId.trim();
    if (typeof input.doubleSpaceEnabled === "boolean") cfg.doubleSpaceEnabled = input.doubleSpaceEnabled;
    if (typeof input.onboarded === "boolean") cfg.onboarded = input.onboarded;

    if (Array.isArray(input.tasks)) {
      cfg.tasks = input.tasks
        .filter((t) => t && typeof t.name === "string" && typeof t.command === "string" && t.name.trim() && t.command.trim())
        .map((t) => ({
          id: String(t.id || Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
          name: t.name.trim().slice(0, 60),
          command: t.command.trim().slice(0, 300),
        }));
    }

    if (Array.isArray(input.workflows)) {
      cfg.workflows = input.workflows.map(normalizeWorkflow).filter(Boolean);
    }

    if (input.clearKey && providerIds.includes(input.clearKey)) {
      delete cfg.secrets[input.clearKey];
    }

    if (input.apiKey && cfg.provider && providerIds.includes(cfg.provider)) {
      const key = String(input.apiKey).trim();
      if (key) {
        const fmt = validateApiKeyFormat(cfg.provider, key);
        if (!fmt.ok) throw new Error(fmt.error);
        if (!safeStorage?.isEncryptionAvailable?.()) {
          throw new Error("OS encryption unavailable on this device. Set environment variable instead.");
        }
        cfg.secrets[cfg.provider] = "enc:" + safeStorage.encryptString(key).toString("base64");
      }
    }

    saveRaw(cfg);
    return getPublic();
  }

  function getGmailConfig() {
    const cfg = loadRaw();
    const user = String(process.env.SKYMATE_GMAIL_USER || cfg.gmailUser || "").trim();
    let pass = String(process.env.SKYMATE_GMAIL_APP_PASSWORD || "").trim();
    if (!pass && cfg.secrets?.gmail_smtp) {
      const stored = cfg.secrets.gmail_smtp;
      if (stored.startsWith("enc:") && safeStorage?.isEncryptionAvailable?.()) {
        try {
          pass = safeStorage.decryptString(Buffer.from(stored.slice(4), "base64"));
        } catch {
          pass = "";
        }
      }
    }
    return { user, pass, ready: Boolean(user && pass) };
  }

  return { loadRaw, getPublic, getApiKey, getGmailConfig, saveSettings, filePath };
}

module.exports = { createConfigStore, defaults };
