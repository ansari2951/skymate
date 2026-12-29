// Unified AI provider registry for SkyMate (11 providers: cloud + local + custom).

const providers = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    kind: "gemini",
    defaultModel: "gemini-3.5-flash-lite",
    requiresKey: true,
    keyHint: "AIza... (Google AI Studio)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    kind: "openai",
    defaultModel: "google/gemini-2.5-flash",
    requiresKey: true,
    keyHint: "sk-or-... (:free models supported)",
    baseUrl: "https://openrouter.ai/api/v1",
    headers: { "X-Title": "SkyMate Desktop Assistant" },
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    kind: "openai",
    defaultModel: "gpt-4o-mini",
    requiresKey: true,
    keyHint: "sk-...",
    baseUrl: "https://api.openai.com/v1",
  },
  groq: {
    id: "groq",
    name: "Groq (Ultra-Fast)",
    kind: "openai",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    requiresKey: true,
    keyHint: "gsk_...",
    baseUrl: "https://api.groq.com/openai/v1",
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    kind: "openai",
    defaultModel: "deepseek-chat",
    requiresKey: true,
    keyHint: "sk-...",
    baseUrl: "https://api.deepseek.com/v1",
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    kind: "openai",
    defaultModel: "pixtral-12b-2409",
    requiresKey: true,
    keyHint: "Mistral API key",
    baseUrl: "https://api.mistral.ai/v1",
  },
  vercel: {
    id: "vercel",
    name: "Vercel AI Gateway",
    kind: "openai",
    defaultModel: "openai/gpt-4o-mini",
    requiresKey: true,
    keyHint: "vck_...",
    baseUrl: "https://ai-gateway.vercel.sh/v1",
  },
  trustedrouter: {
    id: "trustedrouter",
    name: "TrustedRouter",
    kind: "openai",
    defaultModel: "anthropic/claude-sonnet-4",
    requiresKey: true,
    keyHint: "sk-tr-v1-...",
    baseUrl: "https://api.trustedrouter.com/v1",
  },
  ollama: {
    id: "ollama",
    name: "Ollama (Local · Free)",
    kind: "openai",
    defaultModel: "qwen2.5vl:3b",
    requiresKey: false,
    keyHint: "No key needed (localhost:11434)",
    baseUrl: "http://127.0.0.1:11434/v1",
  },
  lmstudio: {
    id: "lmstudio",
    name: "LM Studio (Local · Free)",
    kind: "openai",
    defaultModel: "local-model",
    requiresKey: false,
    keyHint: "No key needed (localhost:1234)",
    baseUrl: "http://127.0.0.1:1234/v1",
  },
  custom: {
    id: "custom",
    name: "Custom OpenAI-Compatible API",
    kind: "openai",
    defaultModel: "gpt-4o-mini",
    requiresKey: false,
    keyHint: "Optional API key",
    baseUrl: "",
  },
};

const providerIds = Object.keys(providers);

function getProvider(id) {
  return Object.hasOwn(providers, id) ? providers[id] : providers.gemini;
}

function defaultModels() {
  return Object.fromEntries(providerIds.map((id) => [id, providers[id].defaultModel]));
}

function listPublicProviders() {
  return providerIds.map((id) => ({
    id,
    name: providers[id].name,
    defaultModel: providers[id].defaultModel,
    requiresKey: providers[id].requiresKey,
    keyHint: providers[id].keyHint,
    isCustom: id === "custom",
    isLocal: id === "ollama" || id === "lmstudio",
  }));
}

function validateApiKeyFormat(providerId, key) {
  const k = String(key || "").trim();
  if (!k) return { ok: true };
  if (providerId === "openrouter" && !k.startsWith("sk-or-")) {
    return { ok: false, error: "OpenRouter key usually starts with sk-or-." };
  }
  if (providerId === "trustedrouter" && !k.startsWith("sk-tr-v1-")) {
    return { ok: false, error: "TrustedRouter key usually starts with sk-tr-v1-." };
  }
  if (providerId === "vercel" && !/^vck[_-]/.test(k)) {
    return { ok: false, error: "Vercel AI Gateway key usually starts with vck_." };
  }
  if (providerId === "gemini" && k.startsWith("sk-")) {
    return { ok: false, error: "Gemini API key Google AI Studio se lein (sk- se start nahi hoti)." };
  }
  return { ok: true };
}

module.exports = {
  providers,
  providerIds,
  getProvider,
  defaultModels,
  listPublicProviders,
  validateApiKeyFormat,
};
