// SkyMate Offline Intent Brain (src/brain.js) — v2.0
// Strictly avoids false-positive fuzzy matches (e.g. never maps "kholo" -> "photo" screenshot
// or "search YouTube for lofi music" -> Music folder).
// Anything complex or multi-step cleanly returns null so Gemini Smart Router handles it!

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

// Common Urdu/Hinglish/English verbs & fillers must NEVER fuzzy-match app/action names.
const reservedWords = new Set([
  "kholo", "khol", "kholna", "kholdo", "kholde", "kholdein",
  "karo", "kar", "kardo", "karde", "krdo", "krde", "karna",
  "chalo", "chala", "chalao", "chal", "lagao", "lgao", "laga",
  "batao", "btao", "bata", "likho", "likh", "likhna", "bana", "banao",
  "dikhao", "dikha", "dekho", "dekh", "sunao", "suno", "padho", "padh",
  "band", "roko", "ruko", "stop", "open", "close", "play", "search",
  "find", "show", "make", "tell", "give", "what", "where", "how", "kya",
  "hai", "hain", "mera", "meri", "mere", "uska", "usme", "isko", "yahan",
  "wahan", "par", "pe", "pr", "mein", "me", "aur", "and", "then", "phir",
  "for", "the", "this", "that", "from", "with", "about", "please", "plz",
  "yaar", "yar", "bhai", "bro", "zara", "thoda", "abhi", "jaldi",
]);

function fuzzyMatch(word, candidates, maxDist = 2) {
  const w = String(word || "").toLowerCase();
  if (!w) return null;
  if (candidates.includes(w)) return w;
  if (w.length <= 3 || reservedWords.has(w)) return null;
  let best = null;
  let bestDist = maxDist + 1;
  for (const c of candidates) {
    if (c.length <= 3) continue;
    const d = levenshtein(w, c);
    if (d < bestDist && d <= Math.min(maxDist, Math.floor(c.length / 3))) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

const appAliases = [
  { app: "notepad", name: "Notepad", keys: ["notepad", "notepd", "notpad"] },
  { app: "chrome", name: "Chrome", keys: ["chrome", "chrom", "crome", "googlechrome"] },
  { app: "calc", name: "Calculator", keys: ["calculator", "calc", "calclator", "calculater", "hisab"] },
  { app: "explorer", name: "File Explorer", keys: ["explorer", "mycomputer"] },
  { app: "ms-settings:", name: "Settings", keys: ["settings", "setting", "seting", "setings"] },
  { app: "code", name: "VS Code", keys: ["vscode", "vsc"] },
  { app: "mspaint", name: "Paint", keys: ["paint", "mspaint"] },
  { app: "msedge", name: "Edge", keys: ["msedge"] },
];

const siteAliases = [
  { url: "https://www.youtube.com/", name: "YouTube", keys: ["youtube", "utube", "yt"] },
  { url: "https://www.google.com/", name: "Google", keys: ["google", "gogle", "googl"] },
  { url: "https://github.com/", name: "GitHub", keys: ["github", "githb"] },
  { url: "https://mail.google.com/", name: "Gmail", keys: ["gmail"] },
  { url: "https://web.whatsapp.com/", name: "WhatsApp", keys: ["whatsapp", "watsapp", "whtsapp"] },
  { url: "https://www.instagram.com/", name: "Instagram", keys: ["instagram", "insta"] },
  { url: "https://chatgpt.com/", name: "ChatGPT", keys: ["chatgpt"] },
  { url: "https://gemini.google.com/", name: "Gemini", keys: ["gemini"] },
];

const openWords = new Set(["khol", "kholo", "khole", "open", "opn", "launch", "start", "chala", "chalao", "lagao", "krdo", "karde", "dein"]);
const stopWords = new Set(["yaar", "yar", "bhai", "bro", "plz", "please", "zara", "mera", "mere", "ko", "pe", "par", "mein", "me", "pr", "karo", "kr", "krdo", "kar", "do", "de", "dein", "lo", "le", "na", "ab", "phir", "fir", "ok", "hey", "hi", "skymate", "the", "a", "an"]);

function understandIntent(rawInput) {
  const raw = String(rawInput || "").trim().replace(/[.!?।]+$/u, "").trim();
  if (!raw) return null;

  const lower = raw.toLowerCase().replace(/[.!?।,]+/gu, " ").replace(/\s+/g, " ").trim();

  // If the user explicitly asks about what's ON THE SCREEN, NEVER hijack locally -> hand over to Vision!
  if (/\b(on screen|on the screen|is screen|screen pe|screen par|screen pr|what is on|what's on|yeh error|ye error|is error|this error|yeh button|ye button|this page|is page|yeh window|ye window|look at|read this|kya dikh|kya likha|kahan hai)\b/i.test(lower)) {
    return null;
  }

  // 1. First try the exact structured parser (supports chained commands, tiling, typing, exact Urdu/Hindi)
  const exact = parseCommand(raw);
  if (exact && exact.length > 0) return exact;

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

  // 1d. Quick Folders & Latest Screenshot (STRICT — never hijack YouTube/Google searches containing "music"/"videos"!)
  if (/\b(latest screenshot|last screenshot|aakhri screenshot|pichla screenshot)\b/i.test(lower)) {
    return [{ type: "latest_screenshot", label: "Latest screenshot khol raha hoon" }];
  }
  const hasWebSearch = /\b(youtube|yt|google|search|song|gaana|gana|lofi|play|chalao|lagao|lgao)\b/i.test(lower);
  if (!hasWebSearch) {
    const folderPatterns = [
      ["downloads", /^(?:open |kholo |khol )?(?:my |mera )?downloads?(?: folder)?(?: khol(?:o| do| dein)?)?$/i],
      ["documents", /^(?:open |kholo |khol )?(?:my |mera )?documents?(?: folder)?(?: khol(?:o| do| dein)?)?$/i],
      ["pictures", /^(?:open |kholo |khol )?(?:my |mera )?(?:pictures|photos)(?: folder)?(?: khol(?:o| do| dein)?)?$/i],
      ["music", /^(?:open |kholo |khol )?(?:my |mera )?music(?: folder)?(?: khol(?:o| do| dein)?)?$/i],
      ["videos", /^(?:open |kholo |khol )?(?:my |mera )?videos?(?: folder)?(?: khol(?:o| do| dein)?)?$/i],
      ["desktop", /^(?:open |kholo |khol )?(?:my |mera )?desktop folder(?: khol(?:o| do| dein)?)?$/i],
    ];
    for (const [folder, re] of folderPatterns) {
      if (re.test(lower)) {
        return [{ type: "open_folder", folder, label: `${folder} folder khol diya` }];
      }
    }
  }

  // 1e. Clipboard Assistant
  if (/\b(clipboard|copy kiya|copied text|jo copy)\b/i.test(lower)) {
    if (/\b(padh|read|sunao|speak)\b/i.test(lower)) {
      return [{ type: "clipboard_read", label: "Clipboard padh raha hoon" }];
    }
    return [{ type: "clipboard_ai", prompt: raw, label: "Clipboard analyze kar raha hoon" }];
  }

  const tokens = lower.split(/\s+/).filter(Boolean);
  const meaningful = tokens.filter((t) => !stopWords.has(t));

  // 2. Greetings / Time / Date / Help (short commands only)
  if (tokens.length <= 5 && /^(?:salam|salaam|slm|assalam|assalamualaikum|aoa|hi|hello|hey|kya haal hai|kaise ho|who are you|tum kaun ho)/i.test(lower)) {
    return [{ type: "done", reply: "Walaikum Assalam! Main SkyMate hoon — boliye kya kaam karna hai?" }];
  }
  if (/\b(time kya|what time|current time|waqt kya|kitne baje)\b/i.test(lower) || lower === "time") {
    return [{ type: "done", reply: `Abhi time hai: ${new Date().toLocaleTimeString()}` }];
  }
  if (/\b(date batao|aaj ki date|what date|today date|tareekh)\b/i.test(lower) || lower === "date") {
    return [{ type: "done", reply: `Aaj ki date hai: ${new Date().toLocaleDateString()}` }];
  }
  if (/^(?:help|madad|kya kar sakte ho)$/i.test(lower)) {
    return [{
      type: "done",
      reply: "Main apps khol sakta hoon (Chrome, Notepad), YouTube/Google search, window side-by-side, screenshot, volume, reminders, clipboard, numbers overlay aur AI screen tasks kar sakta hoon!",
    }];
  }

  // 3. YouTube / Google search — handles BOTH "yt pe lofi song lgao" AND "open chrome and search youtube for lofi music"
  const ytEnglish = /\bsearch\s+(?:youtube|yt)\s+(?:for\s+)?(.+)$/i.exec(raw);
  const ytHindi = /\b(?:youtube|utube|yt)\s+(?:pe|par|pr|mein|me|for|pay)\s*(.+)$/i.exec(raw);
  const ytRaw = ytEnglish?.[1] || ytHindi?.[1];
  if (ytRaw) {
    const q = ytRaw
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

  const gEnglish = /\bsearch\s+(?:google)\s+(?:for\s+)?(.+)$/i.exec(raw);
  const gHindi = /\b(?:google|gogle|googl)\s+(?:pe|par|pr|mein|me|for|pay)\s*(.+)$/i.exec(raw);
  const gRaw = gEnglish?.[1] || gHindi?.[1];
  if (gRaw) {
    const q = gRaw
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

  // Never let loose fuzzy matching hijack multi-clause / compound commands!
  const isCompound = /\b(aur|and|then|phir|fir|usme|usmein|wahan|ke baad)\b/i.test(lower);
  if (isCompound || meaningful.length > 4) {
    return null;
  }

  // 4. Screenshot (strict — NO "photo" fuzzy trap!)
  if (meaningful.some((t) => fuzzyMatch(t, ["screenshot", "screnshot", "scrnshot", "tasveer"], 2))) {
    return [{ type: "screenshot", label: "Screenshot save ho gaya" }];
  }

  // 5. Desktop show / minimize all
  if (meaningful.some((t) => fuzzyMatch(t, ["desktop", "dsktop"], 2))) {
    return [{ type: "show_desktop", label: "Desktop dikha raha hoon" }];
  }

  // 6. Volume / Mute intent
  if (meaningful.some((t) => fuzzyMatch(t, ["volume", "volum", "awaz", "awaaz", "awz", "sound"], 1))) {
    if (meaningful.some((t) => ["mute", "band", "chup", "off", "silent"].includes(t))) {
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

  // 7. Scroll intent (short commands only)
  if (meaningful.some((t) => ["niche", "neeche", "neechy", "down", "nichay"].includes(t))) {
    return [{ type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" }];
  }
  if (meaningful.some((t) => ["upar", "upr", "up", "ooper"].includes(t))) {
    return [{ type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" }];
  }

  // 8. Fuzzy single site/app open
  const hasOpenVerb = tokens.some((t) => openWords.has(t)) || meaningful.length === 1;
  if (hasOpenVerb) {
    for (const site of siteAliases) {
      if (meaningful.some((t) => fuzzyMatch(t, site.keys, 2))) {
        return [{ type: "open_url", url: site.url, label: `${site.name} khol diya` }];
      }
    }
    for (const entry of appAliases) {
      if (meaningful.some((t) => fuzzyMatch(t, entry.keys, 2))) {
        return [{ type: "open_app", app: entry.app, name: entry.name, label: `${entry.name} khol diya` }];
      }
    }
  }

  // 9. Standalone Chat / Draft mode (only when no desktop/screen keywords)
  if (
    /\b(email|draft|essay|story|poem|translate|summarize|summary|grammar|rewrite|code likh|python|javascript)\b/i.test(lower) &&
    !/\b(click|scroll|notepad|chrome|youtube|screenshot|window|side by side|minimize|maximize|band)\b/i.test(lower)
  ) {
    return [{ type: "ai_chat", prompt: raw, label: "Jawab taiyar kar raha hoon..." }];
  }

  // Hand over to Gemini Smart Intent Router (and then AI Vision if need_screen)
  return null;
}

module.exports = { understandIntent, fuzzyMatch, levenshtein };
