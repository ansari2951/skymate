// SkyMate Offline Intent Brain (src/brain.js)
// Understands typos, Roman Urdu / Hinglish slang, mixed English-Urdu word order,
// and short commands WITHOUT needing an API key or brittle exact phrases.

const { parseCommand } = require("./commands");
const { parseReminder } = require("./reminders");

function levenshtein(a, b) {
  const s = String(a || "");
  const t = String(b || "");
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const dp = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const tmp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[t.length];
}

function fuzzyMatch(word, candidates, maxDist = 2) {
  const w = String(word || "").toLowerCase();
  if (!w) return null;
  if (candidates.includes(w)) return w;
  if (w.length <= 3) return null;
  let best = null;
  let bestDist = maxDist + 1;
  for (const c of candidates) {
    if (c.length <= 2) continue;
    const d = levenshtein(w, c);
    if (d < bestDist && d <= Math.min(maxDist, Math.floor(c.length / 2.2))) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

const appAliases = [
  { app: "notepad", name: "Notepad", keys: ["notepad", "notepd", "notpad", "note", "notes", "editor"] },
  { app: "chrome", name: "Chrome", keys: ["chrome", "chrom", "crome", "browser", "googlechrome"] },
  { app: "calc", name: "Calculator", keys: ["calculator", "calc", "calclator", "calculater", "hisab"] },
  { app: "explorer", name: "File Explorer", keys: ["explorer", "files", "mycomputer", "folders"] },
  { app: "ms-settings:", name: "Settings", keys: ["settings", "setting", "seting", "setings"] },
  { app: "code", name: "VS Code", keys: ["vscode", "code", "vsc"] },
  { app: "mspaint", name: "Paint", keys: ["paint", "mspaint", "drawing"] },
  { app: "msedge", name: "Edge", keys: ["edge", "msedge"] },
];

const siteAliases = [
  { url: "https://www.youtube.com/", name: "YouTube", keys: ["youtube", "utube", "yt", "you"] },
  { url: "https://www.google.com/", name: "Google", keys: ["google", "gogle", "googl"] },
  { url: "https://github.com/", name: "GitHub", keys: ["github", "githb"] },
  { url: "https://mail.google.com/", name: "Gmail", keys: ["gmail", "mail", "email"] },
  { url: "https://web.whatsapp.com/", name: "WhatsApp", keys: ["whatsapp", "watsapp", "whtsapp", "wa"] },
  { url: "https://www.instagram.com/", name: "Instagram", keys: ["instagram", "insta", "ig"] },
  { url: "https://chatgpt.com/", name: "ChatGPT", keys: ["chatgpt", "gpt"] },
  { url: "https://gemini.google.com/", name: "Gemini", keys: ["gemini"] },
];

const openWords = new Set(["khol", "kholo", "khole", "open", "opn", "launch", "start", "chala", "chalao", "lagao", "krdo", "karde", "dein"]);
const stopWords = new Set(["yaar", "yar", "bhai", "bro", "plz", "please", "zara", "mera", "mere", "ko", "pe", "par", "mein", "me", "pr", "karo", "kr", "krdo", "kar", "do", "de", "dein", "lo", "le", "na", "ab", "phir", "fir", "ok", "hey", "hi", "skymate"]);

function understandIntent(rawInput) {
  const raw = String(rawInput || "").trim();
  if (!raw) return null;

  // 1. First try the exact structured parser (supports chained commands, tiling, typing, exact Urdu/Hindi)
  const exact = parseCommand(raw);
  if (exact && exact.length > 0) return exact;

  const lower = raw.toLowerCase().replace(/[.!?।,]+/gu, " ").trim();
  const tokens = lower.split(/\s+/).filter(Boolean);
  const meaningful = tokens.filter((t) => !stopWords.has(t));

  // 1b. Timers & Reminders ("10 minute baad chai ka yaad dila dena")
  if (/\b(timer|reminder|remind|yaad|baad)\b/i.test(lower) && /\d+\s*(sec|second|min|minute|hour|hr|ghant|s|m|h)\b/i.test(lower)) {
    const rem = parseReminder(raw);
    if (rem) return [{ type: "set_reminder", ...rem }];
  }

  // 1c. System Info, Diagnostics, Region & Lock
  if (/\b(doctor|diagnostic|diagnostics|health check|system check)\b/i.test(lower)) {
    return [{ type: "run_doctor", label: "System Doctor check chala raha hoon" }];
  }
  if (/\b(clear area|clear region|full screen share|region clear|reset area)\b/i.test(lower)) {
    return [{ type: "clear_region", label: "Full screen capture wapas set kar diya" }];
  }
  if (/\b(select area|select region|area select|region select|crop screen|crop area)\b/i.test(lower)) {
    return [{ type: "select_region", label: "Screen area selector khol raha hoon" }];
  }
  if (/\b(battery|charge|charging)\b/i.test(lower)) {
    return [{ type: "battery_status", label: "Battery check kar raha hoon" }];
  }
  if (/\b(wifi|wi-fi|internet status|network status)\b/i.test(lower)) {
    return [{ type: "wifi_status", label: "Wi-Fi status check kar raha hoon" }];
  }
  if (/\b(lock screen|screen lock|pc lock|lock pc|laptop lock|lock karo)\b/i.test(lower)) {
    return [{ type: "lock_screen", label: "Screen lock kar raha hoon" }];
  }

  // 1d. Quick Folders & Latest Screenshot
  if (/\b(latest screenshot|last screenshot|aakhri screenshot|pichla screenshot)\b/i.test(lower)) {
    return [{ type: "latest_screenshot", label: "Latest screenshot khol raha hoon" }];
  }
  const folderMap = {
    downloads: "downloads",
    download: "downloads",
    documents: "documents",
    document: "documents",
    pictures: "pictures",
    photos: "pictures",
    music: "music",
    videos: "videos",
    "desktop folder": "desktop",
  };
  for (const [k, v] of Object.entries(folderMap)) {
    if (lower.includes(k) && /\b(khol|kholo|open|dikhao|show|folder)\b/i.test(lower)) {
      return [{ type: "open_folder", folder: v, label: `${v} folder khol diya` }];
    }
  }

  // 1e. Clipboard Assistant ("jo copy kiya hai summarize karo", "clipboard translate karo", "clipboard padh ke sunao")
  if (/\b(clipboard|copy kiya|copied text|jo copy)\b/i.test(lower)) {
    if (/\b(padh|read|sunao|speak)\b/i.test(lower)) {
      return [{ type: "clipboard_read", label: "Clipboard padh raha hoon" }];
    }
    return [{ type: "clipboard_ai", prompt: raw, label: "Clipboard analyze kar raha hoon" }];
  }

  // 2. Greetings / Help / Identity
  if (/\b(salam|salaam|slm|assalam|aoa|hi|hello|hey|haal|kaise|who are you|tum kaun|apna naam)\b/i.test(lower)) {
    return [{ type: "done", reply: "Walaikum Assalam! Main SkyMate hoon — aapka AI desktop assistant. Boliye kya kaam karna hai?" }];
  }
  if (/\b(time|waqt|kitne baje)\b/i.test(lower)) {
    return [{ type: "done", reply: `Abhi time hai: ${new Date().toLocaleTimeString()}` }];
  }
  if (/\b(date|tareekh|aaj ki date)\b/i.test(lower)) {
    return [{ type: "done", reply: `Aaj ki date hai: ${new Date().toLocaleDateString()}` }];
  }
  if (/\b(help|madad|kya kar sakte)\b/i.test(lower)) {
    return [{
      type: "done",
      reply: "Main apps khol sakta hoon (Chrome, Notepad), YouTube/Google search, window side-by-side, screenshot, volume, numbers overlay aur AI screen tasks kar sakta hoon!",
    }];
  }

  // 3. Screenshot (with typo tolerance)
  if (meaningful.some((t) => fuzzyMatch(t, ["screenshot", "screnshot", "scrnshot", "snap", "tasveer", "photo"], 2))) {
    return [{ type: "screenshot", label: "Screenshot save ho gaya" }];
  }

  // 4. Desktop show / minimize all
  if (meaningful.some((t) => fuzzyMatch(t, ["desktop", "dsktop", "desk"], 2))) {
    return [{ type: "show_desktop", label: "Desktop dikha raha hoon" }];
  }

  // 5. Volume / Mute intent (Roman Urdu + Hinglish + English)
  if (meaningful.some((t) => fuzzyMatch(t, ["volume", "volum", "awaz", "awaaz", "awz", "sound"], 1))) {
    if (meaningful.some((t) => ["mute", "band", "chup", "off", "silenc", "silent"].includes(t))) {
      return [{ type: "hotkey", keys: "{VOLUME_MUTE}", label: "Awaz mute/unmute kar di" }];
    }
    if (meaningful.some((t) => ["kam", "down", "low", "decrease", "ghatao", "neeche"].includes(t))) {
      return [{ type: "hotkey", keys: "{VOLUME_DOWN}", label: "Awaz kam kar di" }];
    }
    if (meaningful.some((t) => ["badhao", "barhao", "up", "high", "increase", "tez", "zyada", "upar"].includes(t))) {
      return [{ type: "hotkey", keys: "{VOLUME_UP}", label: "Awaz barha di" }];
    }
  }
  if (/\b(chup|mute|awaz band)\b/i.test(lower)) {
    return [{ type: "hotkey", keys: "{VOLUME_MUTE}", label: "Awaz mute/unmute kar di" }];
  }

  // 6. Scroll intent (with typo tolerance)
  if (meaningful.some((t) => ["niche", "neeche", "neechy", "down", "nichay"].includes(t))) {
    return [{ type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" }];
  }
  if (meaningful.some((t) => ["upar", "upr", "up", "ooper"].includes(t))) {
    return [{ type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" }];
  }

  // 7. YouTube / Google search with messy phrasing ("yt pe song lgao", "google pr weather")
  const ytMatch = /\b(?:youtube|utube|yt)\s+(?:pe|par|pr|mein|me|for|pay)?\s*(.+)$/i.exec(raw.replace(/[.!?]+$/, ""));
  if (ytMatch) {
    const q = ytMatch[1]
      .replace(/\b(?:yaar|yar|bhai|zara|plz|please|search|karo|krdo|kr|do|dein|chalao|chala|lagao|lgao|play|dikhao|kholo|khol|open)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (q) {
      return [{
        type: "open_url",
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        label: `YouTube pe "${q}" search kar raha hoon`,
      }];
    }
  }

  const gMatch = /\b(?:google|gogle|googl)\s+(?:pe|par|pr|mein|me|for|pay)?\s*(.+)$/i.exec(raw.replace(/[.!?]+$/, ""));
  if (gMatch) {
    const q = gMatch[1]
      .replace(/\b(?:yaar|yar|bhai|zara|plz|please|search|karo|krdo|kr|do|dein|dikhao|batao|dhundo|kholo|khol|open)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (q && !/^(?:chrome|chrom)$/i.test(q)) {
      return [{
        type: "open_url",
        url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
        label: `Google pe "${q}" search kar raha hoon`,
      }];
    }
  }

  // 8. Fuzzy site open ("watsapp khol dy", "insta open", "yt chala")
  const hasOpenVerb = tokens.some((t) => openWords.has(t)) || meaningful.length === 1;
  if (hasOpenVerb) {
    for (const site of siteAliases) {
      if (meaningful.some((t) => fuzzyMatch(t, site.keys, 2))) {
        return [{ type: "open_url", url: site.url, label: `${site.name} khol diya` }];
      }
    }
    // 9. Fuzzy local app open ("notepd open krdo", "chrom khol dy", "calc")
    for (const entry of appAliases) {
      if (meaningful.some((t) => fuzzyMatch(t, entry.keys, 2))) {
        return [{ type: "open_app", app: entry.app, name: entry.name, label: `${entry.name} khol diya` }];
      }
    }
  }

  // 10. Smart Chat / Q&A Mode (after offline commands so "date batao" / "time" stay instant & offline!)
  if (
    /\b(email|draft|essay|story|poem|translate|summarize|summary|explain|samjhao|batao|kya hota|matlab|meaning|grammar|fix|rewrite|code likh|python|javascript)\b/i.test(lower) &&
    !/\b(click|scroll|notepad|chrome|youtube|screenshot|window|side by side|minimize|maximize|band)\b/i.test(lower)
  ) {
    return [{ type: "ai_chat", prompt: raw, label: "Jawab taiyar kar raha hoon..." }];
  }

  // Unknown / complex visual task -> hand over to AI Vision Brain
  return null;
}

module.exports = { understandIntent, fuzzyMatch, levenshtein };
