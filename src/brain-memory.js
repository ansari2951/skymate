// SkyMate Persistent Long-Term Brain Memory (src/brain-memory.js) — v3.0
// Stores user facts/preferences, teachable custom aliases, recent exchanges, and
// usage habits on disk (with secret redaction) so SkyMate gets smarter over time.

const fs = require("node:fs");
const path = require("node:path");
const { redactSensitive } = require("./evidence");

function normalizePhrase(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[.!?।,]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function createBrainMemory(userDataDir = "", { maxEntries = 24, maxFacts = 40, maxAliases = 40, contextTtlMs = 4 * 60 * 60 * 1000 } = {}) {
  const filePath = userDataDir ? path.join(userDataDir, "brain-memory.json") : null;

  let state = {
    facts: [],   // [{ key, value, text, updatedAt }]
    aliases: [], // [{ phrase, command, uses, updatedAt }]
    entries: [], // [{ command, reply, app, site, at }]
    stats: [],   // [{ command, count, lastAt }]
    lastApp: null,
    lastSite: null,
    lastYoutubeQuery: "",
    lastYoutubeResults: [],
    drafts: [],
    pendingDraftId: null,
    lastCommand: "",
    lastReply: "",
    lastUpdatedAt: 0,
  };

  function load() {
    if (!filePath) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (parsed && typeof parsed === "object") {
        state = {
          facts: Array.isArray(parsed.facts) ? parsed.facts.slice(-maxFacts) : [],
          aliases: Array.isArray(parsed.aliases) ? parsed.aliases.slice(-maxAliases) : [],
          entries: Array.isArray(parsed.entries) ? parsed.entries.slice(-maxEntries) : [],
          stats: Array.isArray(parsed.stats) ? parsed.stats.slice(0, 30) : [],
          lastApp: parsed.lastApp || null,
          lastSite: parsed.lastSite || null,
          lastYoutubeQuery: String(parsed.lastYoutubeQuery || ""),
          lastYoutubeResults: Array.isArray(parsed.lastYoutubeResults) ? parsed.lastYoutubeResults.slice(0, 8) : [],
          drafts: Array.isArray(parsed.drafts) ? parsed.drafts.slice(-25) : [],
          pendingDraftId: parsed.pendingDraftId || null,
          lastCommand: String(parsed.lastCommand || ""),
          lastReply: String(parsed.lastReply || ""),
          lastUpdatedAt: Number(parsed.lastUpdatedAt) || 0,
        };
      }
    } catch {
      // Missing or unreadable file starts fresh safely
    }
  }

  function save() {
    if (!filePath) return;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
    } catch {
      // Ignore write failures in restricted environments
    }
  }

  function prune() {
    const cutoff = Date.now() - contextTtlMs;
    state.entries = state.entries.filter((e) => (e.at || 0) >= cutoff);
    if (state.lastUpdatedAt && state.lastUpdatedAt < cutoff) {
      state.lastApp = null;
      state.lastSite = null;
    }
  }

  load();
  prune();

  function rememberFact(rawText, explicitKey = "") {
    const clean = redactSensitive(String(rawText || "").trim()).slice(0, 220);
    if (!clean) return null;

    let key = String(explicitKey || "").trim().toLowerCase();
    let value = clean;

    const nameMatch = /^(?:mera naam|my name is|main|i am)\s+([a-zA-Z\u0600-\u06FF\u0900-\u097F][a-zA-Z\u0600-\u06FF\u0900-\u097F\s.'-]{0,40})(?:\s+hai)?$/i.exec(clean);
    if (!key && nameMatch) {
      key = "user_name";
      value = nameMatch[1].trim();
    }
    const cityMatch = /^(?:main|i live in|mera shehar|my city is)\s+([a-zA-Z\s'-]{2,35})(?:\s+mein rehta hoon|\s+se hoon|\s+hai)?$/i.exec(clean);
    if (!key && cityMatch) {
      key = "user_city";
      value = cityMatch[1].trim();
    }
    if (!key) {
      key = normalizePhrase(clean).split(" ").slice(0, 5).join("_").slice(0, 40) || `fact_${Date.now()}`;
    }

    const entry = {
      key,
      value,
      text: key === "user_name" ? `User ka naam ${value} hai` : key === "user_city" ? `User ka shehar ${value} hai` : clean,
      updatedAt: Date.now(),
    };
    const idx = state.facts.findIndex((f) => f.key === key || normalizePhrase(f.text) === normalizePhrase(entry.text));
    if (idx !== -1) state.facts[idx] = entry;
    else state.facts.push(entry);
    if (state.facts.length > maxFacts) state.facts = state.facts.slice(-maxFacts);
    save();
    return entry;
  }

  function forgetFact(query) {
    const q = normalizePhrase(query);
    if (!q) return { removed: 0 };
    const beforeFacts = state.facts.length;
    const beforeAliases = state.aliases.length;
    state.facts = state.facts.filter(
      (f) => !normalizePhrase(f.text).includes(q) && !normalizePhrase(f.key).includes(q) && !normalizePhrase(f.value).includes(q)
    );
    state.aliases = state.aliases.filter(
      (a) => !normalizePhrase(a.phrase).includes(q) && !normalizePhrase(a.command).includes(q)
    );
    const removed = (beforeFacts - state.facts.length) + (beforeAliases - state.aliases.length);
    if (removed > 0) save();
    return { removed };
  }

  function teachAlias(phrase, command) {
    const cleanPhrase = normalizePhrase(phrase).slice(0, 80);
    const cleanCmd = redactSensitive(String(command || "").trim()).slice(0, 220);
    if (!cleanPhrase || !cleanCmd) return null;
    if (cleanPhrase === normalizePhrase(cleanCmd)) return null;

    const existing = state.aliases.find((a) => a.phrase === cleanPhrase);
    const item = {
      phrase: cleanPhrase,
      command: cleanCmd,
      uses: existing ? (existing.uses || 0) : 0,
      updatedAt: Date.now(),
    };
    if (existing) Object.assign(existing, item);
    else state.aliases.push(item);
    if (state.aliases.length > maxAliases) state.aliases = state.aliases.slice(-maxAliases);
    save();
    return item;
  }

  function matchAlias(rawInput) {
    const norm = normalizePhrase(rawInput);
    if (!norm) return null;
    const hit = state.aliases.find((a) => a.phrase === norm);
    if (!hit) return null;
    hit.uses = (hit.uses || 0) + 1;
    hit.updatedAt = Date.now();
    save();
    return { ...hit };
  }

  function record({ command, reply = "", app = null, site = null }) {
    prune();
    const safeCmd = redactSensitive(String(command || "").trim()).slice(0, 300);
    const safeReply = redactSensitive(String(reply || "").trim()).slice(0, 500);
    if (app) state.lastApp = String(app).toLowerCase();
    if (site) state.lastSite = String(site).toLowerCase();
    if (safeCmd && !/^(dobara|phir se|repeat|wahi karo)/i.test(safeCmd)) {
      state.lastCommand = safeCmd;
      const norm = normalizePhrase(safeCmd);
      if (norm && norm.length >= 3) {
        const st = state.stats.find((s) => normalizePhrase(s.command) === norm);
        if (st) {
          st.count += 1;
          st.lastAt = Date.now();
        } else {
          state.stats.push({ command: safeCmd, count: 1, lastAt: Date.now() });
        }
        state.stats.sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);
        state.stats = state.stats.slice(0, 30);
      }
    }
    if (safeReply) state.lastReply = safeReply;
    state.lastUpdatedAt = Date.now();

    state.entries.push({
      command: safeCmd,
      reply: safeReply,
      app: app || state.lastApp,
      site: site || state.lastSite,
      at: Date.now(),
    });
    if (state.entries.length > maxEntries) state.entries = state.entries.slice(-maxEntries);
    save();
  }

  function resolveFollowUp(raw) {
    prune();
    const text = String(raw || "").trim();
    if (!text) return text;
    const norm = normalizePhrase(text);

    // 1. Custom teachable alias ("work mode" -> "Chrome aur Notepad side by side laga do")
    const alias = matchAlias(norm);
    if (alias) return alias.command;

    // 2. Site follow-ups ("usme naat search karo", "wahan highlights chalao")
    if (state.lastSite) {
      const siteFollow =
        /^(?:ab\s+)?(?:usme(?:in)?|wahan|is\s*mein|isme|uss\s*mein)\s+(.+?)(?:\s+(?:search\s*(?:karo|kar\s*do|kar\s*dein)|chalao|chala\s*do|dikhao|dhundo|lagao|lgao))?[.!?।]?$/i.exec(
          text
        );
      if (siteFollow) {
        const q = siteFollow[1].replace(/^search\s+(?:for\s+)?/i, "").trim();
        if (q) return `${state.lastSite} pe ${q} search karo`;
      }
    }

    // 3. App/window follow-ups ("isko left side laga do", "isse minimize karo", "usko band karo")
    if (state.lastApp) {
      const appFollow =
        /^(?:ab\s+)?(?:isko|isse|use|usko|ye\s*window|yeh\s*window|is\s*ko)\s+(left|right|minimize|maximize|restore|band|close)(.*)$/i.exec(
          text
        );
      if (appFollow) {
        const op = appFollow[1].toLowerCase() === "close" ? "band" : appFollow[1];
        return `${state.lastApp} ${op}${appFollow[2]}`;
      }
    }

    return text;
  }

  function summaryForAi(limit = 6) {
    prune();
    return state.entries
      .slice(-limit)
      .map((e) => `User: ${e.command}${e.reply ? ` | SkyMate: ${e.reply}` : ""}`);
  }

  function chatTurnsForAi(limit = 6) {
    prune();
    const turns = [];
    for (const e of state.entries.slice(-limit)) {
      if (e.command) turns.push({ role: "user", text: e.command });
      if (e.reply) turns.push({ role: "assistant", text: e.reply });
    }
    return turns;
  }

  function getFactsSummary(limit = 15) {
    return state.facts.slice(-limit).map((f) => f.text);
  }

  function getAliasesSummary(limit = 15) {
    return state.aliases.slice(-limit).map((a) => `"${a.phrase}" -> "${a.command}"`);
  }

  function formatMemoryReply() {
    const parts = [];
    if (state.facts.length) {
      parts.push("Yaad rakhi gayi baatein:\n" + state.facts.map((f, i) => `${i + 1}. ${f.text}`).join("\n"));
    }
    if (state.aliases.length) {
      parts.push("Sikhe hue shortcuts:\n" + state.aliases.map((a, i) => `${i + 1}. "${a.phrase}" -> ${a.command}`).join("\n"));
    }
    if (!parts.length) return "Abhi memory khaali hai. Aap keh sakte hain: 'yaad rakho ...' ya 'jab main work mode boloon to Chrome kholo'.";
    return parts.join("\n\n");
  }

  function buildContextSnapshot() {
    prune();
    const now = new Date();
    return {
      localTime: `${now.toLocaleDateString()} ${now.toLocaleTimeString()}`,
      facts: getFactsSummary(15),
      aliases: getAliasesSummary(15),
      recentHistory: summaryForAi(6),
      chatTurns: chatTurnsForAi(6),
      lastApp: state.lastApp,
      lastSite: state.lastSite,
      lastCommand: state.lastCommand,
      lastReply: state.lastReply,
    };
  }

  function clear(scope = "all") {
    if (scope === "context") {
      state.entries = [];
      state.lastApp = null;
      state.lastSite = null;
      state.lastReply = "";
    } else {
      state = {
        facts: [],
        aliases: [],
        entries: [],
        stats: [],
        lastApp: null,
        lastSite: null,
        lastYoutubeQuery: "",
        lastYoutubeResults: [],
        drafts: [],
        pendingDraftId: null,
        lastCommand: "",
        lastReply: "",
        lastUpdatedAt: 0,
      };
    }
    save();
  }

  function getPublic() {
    prune();
    return {
      facts: state.facts.map((f) => ({ ...f })),
      aliases: state.aliases.map((a) => ({ ...a })),
      stats: state.stats.slice(0, 8).map((s) => ({ ...s })),
      lastApp: state.lastApp,
      lastSite: state.lastSite,
      recentCount: state.entries.length,
    };
  }

  function setYouTubeResults(query, results = []) {
    state.lastYoutubeQuery = String(query || "").trim();
    state.lastYoutubeResults = Array.isArray(results)
      ? results.slice(0, 8).map((r) => ({
          id: String(r.id || ""),
          title: String(r.title || "").slice(0, 140),
          channel: String(r.channel || "").slice(0, 80),
          url: String(r.url || ""),
        })).filter((r) => /^https:\/\/www\.youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}$/.test(r.url))
      : [];
    state.lastSite = "youtube";
    state.lastUpdatedAt = Date.now();
    save();
  }

  function getYouTubeResults() {
    return {
      query: state.lastYoutubeQuery || "",
      results: Array.isArray(state.lastYoutubeResults) ? state.lastYoutubeResults.map((r) => ({ ...r })) : [],
    };
  }

  function saveDraft({ to = "", subject = "", body = "", company = "", sourceUrl = "" } = {}) {
    const id = `draft_${Date.now()}`;
    const draft = {
      id,
      to: String(to || "").trim().slice(0, 160),
      subject: String(subject || "").trim().slice(0, 180),
      body: redactSensitive(String(body || "").trim()).slice(0, 4000),
      company: String(company || "").trim().slice(0, 100),
      sourceUrl: String(sourceUrl || "").trim().slice(0, 300),
      status: "awaiting_approval",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    state.drafts.push(draft);
    if (state.drafts.length > 25) state.drafts = state.drafts.slice(-25);
    state.pendingDraftId = id;
    save();
    return { ...draft };
  }

  function getPendingDraft() {
    if (!state.pendingDraftId) return null;
    const found = state.drafts.find((d) => d.id === state.pendingDraftId);
    return found ? { ...found } : null;
  }

  function updatePendingDraft(patch = {}) {
    if (!state.pendingDraftId) return null;
    const d = state.drafts.find((x) => x.id === state.pendingDraftId);
    if (!d) return null;
    if (typeof patch.to === "string" && patch.to.trim()) d.to = patch.to.trim().slice(0, 160);
    if (typeof patch.subject === "string" && patch.subject.trim()) d.subject = patch.subject.trim().slice(0, 180);
    if (typeof patch.body === "string" && patch.body.trim()) d.body = redactSensitive(patch.body.trim()).slice(0, 4000);
    d.updatedAt = Date.now();
    save();
    return { ...d };
  }

  function resolvePendingDraft(status = "approved_opened") {
    if (!state.pendingDraftId) return null;
    const d = state.drafts.find((x) => x.id === state.pendingDraftId);
    state.pendingDraftId = null;
    if (d) {
      d.status = status;
      d.updatedAt = Date.now();
    }
    save();
    return d ? { ...d } : null;
  }

  function listDrafts(limit = 10) {
    return state.drafts.slice(-limit).reverse().map((d) => ({ ...d }));
  }

  return {
    rememberFact,
    forgetFact,
    teachAlias,
    matchAlias,
    record,
    resolveFollowUp,
    summaryForAi,
    chatTurnsForAi,
    getFactsSummary,
    getAliasesSummary,
    formatMemoryReply,
    buildContextSnapshot,
    setYouTubeResults,
    getYouTubeResults,
    saveDraft,
    getPendingDraft,
    updatePendingDraft,
    resolvePendingDraft,
    listDrafts,
    clear,
    getPublic,
    get lastSite() { prune(); return state.lastSite; },
    get lastApp() { prune(); return state.lastApp; },
    get lastYoutubeQuery() { return state.lastYoutubeQuery; },
    get lastCommand() { prune(); return state.lastCommand; },
    get lastReply() { prune(); return state.lastReply; },
    get size() { prune(); return state.entries.length; },
    get factCount() { return state.facts.length; },
    get aliasCount() { return state.aliases.length; },
  };
}

module.exports = { createBrainMemory, normalizePhrase };
