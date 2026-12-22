// Conversation & desktop context memory for SkyMate.
// Keeps the last 16 exchanges in memory so follow-up commands work naturally:
//   "YouTube kholo"  -> "usme lofi search karo"
//   "Chrome kholo"   -> "isko left side laga do" / "minimize karo" / "band karo"

function createContextMemory({ maxEntries = 16, ttlMs = 30 * 60 * 1000 } = {}) {
  const entries = [];
  let lastSite = null; // "youtube" | "google"
  let lastApp = null;  // "chrome" | "notepad" | ...

  function prune() {
    const cutoff = Date.now() - ttlMs;
    while (entries.length && entries[0].at < cutoff) {
      entries.shift();
    }
  }

  function record({ command, reply = "", app = null, site = null }) {
    prune();
    if (app) lastApp = String(app).toLowerCase();
    if (site) lastSite = String(site).toLowerCase();
    entries.push({
      command: String(command || "").trim(),
      reply: String(reply || "").trim(),
      app: app || lastApp,
      site: site || lastSite,
      at: Date.now(),
    });
    if (entries.length > maxEntries) entries.shift();
  }

  // Rewrite pronoun follow-ups into concrete commands using recent memory.
  function resolveFollowUp(raw) {
    prune();
    const text = String(raw || "").trim();
    if (!text) return text;

    // "usme naat search karo" / "usme X search kar dein" / "wahan X search karo"
    if (lastSite) {
      const siteFollow =
        /^(?:ab\s+)?(?:usme(?:in)?|wahan|is\s*mein|isme)\s+(.+?)(?:\s+(?:search\s*(?:karo|kar\s*do|kar\s*dein)|chalao|dikhao|dhundo))?[.!?।]?$/i.exec(
          text
        );
      if (siteFollow) {
        const q = siteFollow[1].replace(/^search\s+(?:for\s+)?/i, "").trim();
        if (q) return `${lastSite} pe ${q} search karo`;
      }
    }

    // "isko left side laga do" / "isse minimize karo" / "isko band karo"
    if (lastApp) {
      const appFollow =
        /^(?:ab\s+)?(?:isko|isse|use|usko|ye\s*window)\s+(left|right|minimize|maximize|restore|band)(.*)$/i.exec(
          text
        );
      if (appFollow) {
        return `${lastApp} ${appFollow[1]}${appFollow[2]}`;
      }
    }

    return text;
  }

  function summaryForAi(limit = 5) {
    prune();
    return entries
      .slice(-limit)
      .map((e) => `User: ${e.command}${e.reply ? ` | SkyMate: ${e.reply}` : ""}`);
  }

  function clear() {
    entries.length = 0;
    lastSite = null;
    lastApp = null;
  }

  return {
    record,
    resolveFollowUp,
    summaryForAi,
    clear,
    get lastSite() { return lastSite; },
    get lastApp() { return lastApp; },
    get size() { prune(); return entries.length; },
  };
}

module.exports = { createContextMemory };
