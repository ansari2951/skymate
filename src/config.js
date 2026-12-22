// Secure config storage for Awaaz.
// API keys are encrypted with Electron safeStorage (OS DPAPI on Windows)
// and never stored in plain text when OS encryption is available.

const fs = require("node:fs");
const path = require("node:path");

const defaultTasks = [
  { id: "study", name: "Study Mode", command: "Notepad kholo aur YouTube pe lofi music search karo" },
  { id: "work", name: "Side by Side", command: "Chrome aur Notepad side by side laga do" },
  { id: "note", name: "Quick Note", command: "Notepad kholo aur likho Today's notes:" },
  { id: "snap", name: "Take Screenshot", command: "Screenshot lo" },
];

const defaults = {
  provider: "gemini",
  models: {
    gemini: "gemini-2.5-flash",
    openrouter: "google/gemini-2.5-flash",
    openai: "gpt-4o-mini",
  },
  approvalMode: "matters", // "all" | "matters" | "never"
  language: "hinglish",    // "hinglish" | "roman_urdu" | "english" | "hindi"
  theme: "dark",           // "dark" | "light" | "auto"
  floatingBarEnabled: true,
  wakeWordEnabled: false,
  voiceRepliesEnabled: true,
  doubleSpaceEnabled: false,
  tasks: defaultTasks,
  secrets: {},
};

function createConfigStore(userDataDir, safeStorage) {
  const filePath = path.join(userDataDir, "config.json");

  function loadRaw() {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return {
        ...defaults,
        ...parsed,
        models: { ...defaults.models, ...(parsed.models || {}) },
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : structuredClone(defaultTasks),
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
    return {
      provider: cfg.provider,
      models: cfg.models,
      approvalMode: cfg.approvalMode,
      language: cfg.language,
      theme: cfg.theme || "dark",
      floatingBarEnabled: cfg.floatingBarEnabled !== false,
      wakeWordEnabled: Boolean(cfg.wakeWordEnabled),
      voiceRepliesEnabled: cfg.voiceRepliesEnabled !== false,
      doubleSpaceEnabled: Boolean(cfg.doubleSpaceEnabled),
      tasks: cfg.tasks || defaultTasks,
      keysSaved: {
        gemini: Boolean(cfg.secrets.gemini),
        openrouter: Boolean(cfg.secrets.openrouter),
        openai: Boolean(cfg.secrets.openai),
      },
      encryptionAvailable: Boolean(safeStorage?.isEncryptionAvailable?.()),
    };
  }

  function getApiKey(provider) {
    const cfg = loadRaw();
    const envMap = {
      gemini: process.env.GEMINI_API_KEY,
      openrouter: process.env.OPENROUTER_API_KEY,
      openai: process.env.OPENAI_API_KEY,
    };
    if (envMap[provider]) return envMap[provider];

    const stored = cfg.secrets[provider];
    if (!stored) return "";
    if (stored.startsWith("enc:")) {
      if (!safeStorage?.isEncryptionAvailable?.()) return "";
      return safeStorage.decryptString(Buffer.from(stored.slice(4), "base64"));
    }
    return stored;
  }

  function saveSettings(input) {
    const cfg = loadRaw();
    if (input.provider && ["gemini", "openrouter", "openai"].includes(input.provider)) {
      cfg.provider = input.provider;
    }
    if (input.models && typeof input.models === "object") {
      for (const p of ["gemini", "openrouter", "openai"]) {
        if (typeof input.models[p] === "string" && input.models[p].trim()) {
          cfg.models[p] = input.models[p].trim();
        }
      }
    }
    if (input.approvalMode && ["all", "matters", "never"].includes(input.approvalMode)) {
      cfg.approvalMode = input.approvalMode;
    }
    if (input.language && ["hinglish", "roman_urdu", "english", "hindi"].includes(input.language)) {
      cfg.language = input.language;
    }
    if (input.theme && ["dark", "light", "auto"].includes(input.theme)) {
      cfg.theme = input.theme;
    }
    if (typeof input.floatingBarEnabled === "boolean") {
      cfg.floatingBarEnabled = input.floatingBarEnabled;
    }
    if (Array.isArray(input.tasks)) {
      cfg.tasks = input.tasks
        .filter((t) => t && typeof t.name === "string" && typeof t.command === "string" && t.name.trim() && t.command.trim())
        .map((t) => ({
          id: String(t.id || Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
          name: t.name.trim().slice(0, 60),
          command: t.command.trim().slice(0, 300),
        }));
    }
    if (typeof input.wakeWordEnabled === "boolean") {
      cfg.wakeWordEnabled = input.wakeWordEnabled;
    }
    if (typeof input.voiceRepliesEnabled === "boolean") {
      cfg.voiceRepliesEnabled = input.voiceRepliesEnabled;
    }
    if (typeof input.doubleSpaceEnabled === "boolean") {
      cfg.doubleSpaceEnabled = input.doubleSpaceEnabled;
    }
    if (input.clearKey && ["gemini", "openrouter", "openai"].includes(input.clearKey)) {
      delete cfg.secrets[input.clearKey];
    }
    if (input.apiKey && input.provider && ["gemini", "openrouter", "openai"].includes(input.provider)) {
      const key = String(input.apiKey).trim();
      if (key) {
        if (!safeStorage?.isEncryptionAvailable?.()) {
          throw new Error("OS encryption is unavailable on this device. Set environment variable instead.");
        }
        cfg.secrets[input.provider] = "enc:" + safeStorage.encryptString(key).toString("base64");
      }
    }
    saveRaw(cfg);
    return getPublic();
  }

  return { loadRaw, getPublic, getApiKey, saveSettings, filePath };
}

module.exports = { createConfigStore, defaults };
