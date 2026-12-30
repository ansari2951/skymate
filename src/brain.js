// SkyMate Offline Intent Brain (src/brain.js) — v3.0
// Zero-latency intelligence for Roman Urdu, Hinglish, Urdu, Hindi, and English:
//  - Safe arithmetic evaluator (NO eval!) + unit conversions
//  - Persistent memory intents ("yaad rakho", "mera naam ... hai", "bhool jao", "kya yaad hai")
//  - Teachable custom aliases ("jab main X boloon to Y karo")
//  - Browser/editor shortcuts, repeat last, conversational follow-up detection
//  - Strict v2.0 anti-trap rules (never turns "kholo" -> screenshot or "lofi music" -> Music folder)
// Anything complex or visual cleanly returns null so Gemini Smart Router v3.0 / Grounded Vision handles it.

const { parseCommand } = require("./commands");
const { parseReminder } = require("./reminders");
const { parseOrdinalIndex } = require("./youtube");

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
  "yaad", "rakho", "bhool", "jao", "boloon", "bolo", "dobara", "repeat",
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

// Safe recursive-descent arithmetic evaluator (zero eval / zero Function).
function safeEvalMath(expr) {
  const tokens = String(expr || "").match(/\d+(?:\.\d+)?|[+\-*/()%]/g);
  if (!tokens || !tokens.length) return null;
  if (tokens.join("").replace(/\s+/g, "") !== String(expr || "").replace(/\s+/g, "")) return null;
  let idx = 0;

  function parseExpression() {
    let val = parseTerm();
    while (tokens[idx] === "+" || tokens[idx] === "-") {
      const op = tokens[idx++];
      const rhs = parseTerm();
      if (val === null || rhs === null) return null;
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm() {
    let val = parseFactor();
    while (tokens[idx] === "*" || tokens[idx] === "/" || tokens[idx] === "%") {
      const op = tokens[idx++];
      const rhs = parseFactor();
      if (val === null || rhs === null) return null;
      if (op === "/") {
        if (rhs === 0) return null;
        val /= rhs;
      } else if (op === "%") {
        if (rhs === 0) return null;
        val %= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  }

  function parseFactor() {
    const tok = tokens[idx];
    if (!tok) return null;
    if (tok === "-") {
      idx++;
      const v = parseFactor();
      return v === null ? null : -v;
    }
    if (tok === "+") {
      idx++;
      return parseFactor();
    }
    if (tok === "(") {
      idx++;
      const v = parseExpression();
      if (tokens[idx] !== ")") return null;
      idx++;
      return v;
    }
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      idx++;
      return Number(tok);
    }
    return null;
  }

  const result = parseExpression();
  if (idx !== tokens.length || !Number.isFinite(result)) return null;
  return Number.isInteger(result) ? result : Math.round(result * 10000) / 10000;
}

function tryMathOrConversion(raw) {
  const clean = String(raw || "")
    .toLowerCase()
    .replace(/[.!?।]+$/gu, "")
    .replace(/\b(kitna hota hai|kitna hai|kitne hote hain|kitna|calculate|compute|what is|equals|batao|btao|yaar|bhai|zara|plz|please)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Percentage: "500 ka 18%" or "18% of 500"
  const pctUrdu = /^(\d+(?:\.\d+)?)\s*(?:ka|ke|ki)\s*(\d+(?:\.\d+)?)\s*(?:%|percent|feesad)$/.exec(clean);
  if (pctUrdu) {
    const base = Number(pctUrdu[1]);
    const pct = Number(pctUrdu[2]);
    const ans = Math.round(((base * pct) / 100) * 10000) / 10000;
    return `${base} ka ${pct}% = ${ans}`;
  }
  const pctEn = /^(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)$/.exec(clean);
  if (pctEn) {
    const pct = Number(pctEn[1]);
    const base = Number(pctEn[2]);
    const ans = Math.round(((base * pct) / 100) * 10000) / 10000;
    return `${pct}% of ${base} = ${ans}`;
  }

  // Unit conversions (longest unit names first so "m" never shadows "mb"/"min")
  const unitGroup = "(?:kilometers?|km|miles?|mi|meters?|feet|foot|ft|cm|inches|inch|pounds?|lbs?|kg|grams?|celsius|fahrenheit|hours?|hrs?|minutes?|mins?|seconds?|secs?|tb|gb|mb|kb|m|g|c|f)";
  const conv = new RegExp(`^(-?\\d+(?:\\.\\d+)?)\\s*(${unitGroup})\\s+(?:to|in|mein|me)\\s+(${unitGroup})$`).exec(clean);
  if (conv) {
    const v = Number(conv[1]);
    const normUnit = (u) => {
      if (/^(km|kilometers?)$/.test(u)) return "km";
      if (/^(mi|miles?)$/.test(u)) return "mi";
      if (/^(ft|feet|foot)$/.test(u)) return "ft";
      if (/^(m|meters?)$/.test(u)) return "m";
      if (u === "cm") return "cm";
      if (/^inch(es)?$/.test(u)) return "in";
      if (u === "kg") return "kg";
      if (/^(lbs?|pounds?)$/.test(u)) return "lb";
      if (/^(g|grams?)$/.test(u)) return "g";
      if (/^(c|celsius)$/.test(u)) return "c";
      if (/^(f|fahrenheit)$/.test(u)) return "f";
      if (u === "tb") return "tb";
      if (u === "gb") return "gb";
      if (u === "mb") return "mb";
      if (u === "kb") return "kb";
      if (/^(hours?|hrs?)$/.test(u)) return "hr";
      if (/^(minutes?|mins?)$/.test(u)) return "min";
      if (/^(seconds?|secs?)$/.test(u)) return "sec";
      return u;
    };
    const from = normUnit(conv[2]);
    const to = normUnit(conv[3]);
    const table = {
      "km->mi": (x) => x * 0.621371,
      "mi->km": (x) => x * 1.60934,
      "km->m": (x) => x * 1000,
      "m->km": (x) => x / 1000,
      "m->ft": (x) => x * 3.28084,
      "ft->m": (x) => x / 3.28084,
      "in->cm": (x) => x * 2.54,
      "cm->in": (x) => x / 2.54,
      "kg->lb": (x) => x * 2.20462,
      "lb->kg": (x) => x / 2.20462,
      "kg->g": (x) => x * 1000,
      "g->kg": (x) => x / 1000,
      "c->f": (x) => (x * 9) / 5 + 32,
      "f->c": (x) => ((x - 32) * 5) / 9,
      "tb->gb": (x) => x * 1024,
      "gb->tb": (x) => x / 1024,
      "gb->mb": (x) => x * 1024,
      "mb->gb": (x) => x / 1024,
      "mb->kb": (x) => x * 1024,
      "kb->mb": (x) => x / 1024,
      "hr->min": (x) => x * 60,
      "min->hr": (x) => x / 60,
      "min->sec": (x) => x * 60,
      "hr->sec": (x) => x * 3600,
    };
    const fn = table[`${from}->${to}`];
    if (fn) {
      const out = Math.round(fn(v) * 1000) / 1000;
      return `${v} ${from} = ${out} ${to}`;
    }
  }

  // Spoken arithmetic: "12 x 12", "100 divided by 4", "25 plus 15", "50 minus 8"
  const expr = clean
    .replace(/\b(multiplied by|times|guna|zarb|x)\b/g, "*")
    .replace(/\b(divided by|taqseem)\b/g, "/")
    .replace(/\b(plus|jama)\b/g, "+")
    .replace(/\b(minus|tafreeq)\b/g, "-")
    .replace(/\s+/g, "");
  if (/[+\-*/%]/.test(expr) && /^[\d+\-*/().%]+$/.test(expr) && /\d/.test(expr)) {
    const val = safeEvalMath(expr);
    if (val !== null) return `${expr} = ${val}`;
  }
  return null;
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

function isConversationalFollowUp(rawInput, lastReply = "") {
  if (!lastReply) return false;
  const lower = String(rawInput || "").toLowerCase().trim();
  if (!lower || lower.split(/\s+/).length > 10) return false;
  return /^(?:aur\s+detail|more\s+detail|detail\s+mein|thoda\s+aur|short\s+mein|chhota\s+karo|summarize|isko\s+short|isko\s+explain|samjhao|roman\s+urdu\s+mein|english\s+mein|urdu\s+mein|hindi\s+mein|translate|ek\s+example|example\s+do|give\s+an\s+example|why\??$|kyun\??$|kaise\??$|aur\s+batao|tell\s+me\s+more)/i.test(lower);
}

function understandIntent(rawInput) {
  const raw = String(rawInput || "").trim().replace(/[.!?।]+$/u, "").trim();
  if (!raw) return null;

  const lower = raw.toLowerCase().replace(/[.!?।,]+/gu, " ").replace(/\s+/g, " ").trim();

  // If the user explicitly asks about what's ON THE SCREEN, NEVER hijack locally -> hand over to Grounded Vision!
  if (/\b(on screen|on the screen|is screen|screen pe|screen par|screen pr|what is on|what's on|yeh error|ye error|is error|this error|yeh button|ye button|this page|is page|yeh window|ye window|look at|read this|kya dikh|kya likha|kahan hai)\b/i.test(lower)) {
    return null;
  }

  // 0. Teachable Custom Aliases ("jab main work mode boloon to Chrome aur Notepad side by side laga do")
  const teachUrdu = /^(?:jab\s+main|agar\s+main)\s+["']?(.+?)["']?\s+(?:boloon|bolu|kahoon|kahu|likhoon|likhu)\s+(?:to|toh|phir)\s+(.+)$/i.exec(raw);
  const teachEn = /^(?:when\s+i\s+say|whenever\s+i\s+say)\s+["']?(.+?)["']?\s*(?:,|then|do)\s+(.+)$/i.exec(raw);
  const teach = teachUrdu || teachEn;
  if (teach) {
    const phrase = teach[1].trim();
    const command = teach[2].trim().replace(/[.!?।]+$/u, "");
    if (phrase && command) {
      return [{ type: "teach_alias", phrase, command, label: `Shortcut yaad kar liya: "${phrase}" -> "${command}"` }];
    }
  }

  // 0b. Long-Term Memory Intents ("yaad rakho ...", "mera naam Faizan hai", "kya yaad hai", "bhool jao ...")
  if (/^(?:memory\s+clear(?:\s+karo)?|clear\s+memory|sab\s+bhool\s+jao|forget\s+everything)$/i.test(lower)) {
    return [{ type: "clear_memory", label: "Brain memory clear kar di" }];
  }
  if (/^(?:kya\s+yaad\s+hai|memory\s+dikhao|show\s+memory|list\s+memory|what\s+do\s+you\s+remember|apni\s+memory\s+batao|mere\s+baare\s+mein\s+kya\s+pata\s+hai)$/i.test(lower)) {
    return [{ type: "list_memory", label: "Memory check kar raha hoon" }];
  }
  const forgetMatch = /^(?:bhool\s+jao|forget(?:\s+about)?)\s+(?:ke\s+|that\s+)?(.+)$/i.exec(raw);
  if (forgetMatch) {
    return [{ type: "forget_fact", query: forgetMatch[1].trim(), label: `Memory se hata raha hoon: "${forgetMatch[1].trim()}"` }];
  }
  const rememberMatch = /^(?:yaad\s+rakho|remember(?:\s+that)?|note\s+kar\s+lo\s+ke)\s+(?:ke\s+|ki\s+|that\s+)?(.+)$/i.exec(raw);
  if (rememberMatch) {
    return [{ type: "remember_fact", fact: rememberMatch[1].trim(), label: "Yaad rakh liya!" }];
  }
  if (/^(?:mera\s+naam|my\s+name\s+is)\s+[a-zA-Z\u0600-\u06FF\u0900-\u097F][a-zA-Z\u0600-\u06FF\u0900-\u097F\s.'-]{1,35}(?:\s+hai)?$/i.test(raw)) {
    return [{ type: "remember_fact", fact: raw, label: "Aapka naam yaad rakh liya!" }];
  }

  // 0c. Repeat Last Action / Reply
  if (/^(?:dobara\s+karo|phir\s+se\s+karo|wahi\s+karo|wahi\s+dobara|repeat|repeat\s+last|do\s+that\s+again)$/i.test(lower)) {
    return [{ type: "repeat_last", kind: "command", label: "Pichli command dobara chala raha hoon" }];
  }
  if (/^(?:dobara\s+bolo|phir\s+se\s+bolo|repeat\s+reply|say\s+that\s+again|kya\s+kaha)$/i.test(lower)) {
    return [{ type: "repeat_last", kind: "reply", label: "Pichla jawab dobara suna raha hoon" }];
  }

  // 0d. Instant Offline Math & Unit Conversions
  const mathAns = tryMathOrConversion(raw);
  if (mathAns) {
    return [{ type: "done", reply: mathAns, label: mathAns }];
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

  // 1c-2. Fast Editor & Browser Keyboard Shortcuts
  const shortcutMap = [
    [/^(?:refresh|reload|page\s+refresh|page\s+reload)(?:\s+karo|\s+kar\s+do)?$/i, "{F5}", "Page refresh kar diya"],
    [/^(?:select\s+all|sab\s+select(?:\s+karo)?)$/i, "^a", "Sab select kar liya"],
    [/^(?:redo|redo\s+karo|wapas\s+laao)$/i, "^y", "Redo kar diya"],
    [/^(?:cut|cut\s+karo)$/i, "^x", "Cut kar diya"],
    [/^(?:find|page\s+pe\s+find|search\s+in\s+page)(?:\s+karo)?$/i, "^f", "Find box khol diya"],
    [/^(?:print|print\s+karo)$/i, "^p", "Print dialog khol diya"],
    [/^(?:zoom\s+in|bada\s+karo)$/i, "^{ADD}", "Zoom in kar diya"],
    [/^(?:zoom\s+out|chhota\s+karo)$/i, "^{SUBTRACT}", "Zoom out kar diya"],
    [/^(?:full\s*screen|fullscreen)(?:\s+karo)?$/i, "{F11}", "Fullscreen toggle kar diya"],
    [/^(?:history\s+kholo|browser\s+history|history\s+dikhao)$/i, "^h", "Browser history khol di"],
    [/^(?:back\s+jao|piche\s+jao|go\s+back)$/i, "%{LEFT}", "Piche ja raha hoon"],
    [/^(?:forward\s+jao|aage\s+jao|go\s+forward)$/i, "%{RIGHT}", "Aage ja raha hoon"],
  ];
  for (const [re, keys, label] of shortcutMap) {
    if (re.test(lower)) return [{ type: "hotkey", keys, label }];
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
  if (tokens.length <= 5 && /^(?:salam|salaam|slm|assalam|assalamualaikum|aoa|hi|hello|hey|kya haal hai|kaise ho|kaisi ho|who are you|tum kaun ho)/i.test(lower)) {
    return [{ type: "done", reply: "Walaikum Assalam! Main SkyMate hoon — Alhamdulillah theek hoon, ji bataiye kya madad karoon?" }];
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
      reply: "Assalam-o-Alaikum! Main apps khol sakti hoon, YouTube songs direct play kar sakti hoon, company emails dhoond kar draft bana sakti hoon (aapki approval ke baad send), Chrome automate kar sakti hoon, math/conversions, reminders, aur 88 languages mein madad kar sakti hoon!",
    }];
  }

  // 3. Direct YouTube PLAYBACK vs SEARCH ("song lagao" / "dosre number wala open karo" -> play_youtube!)
  const hasPlayVerb = /\b(lagao|lgao|laga\s*do|lga\s*do|chala|chalao|chala\s*do|play|sunao)\b/i.test(lower);
  const ordinalIdx = parseOrdinalIndex(lower);
  const hasMediaWord = /\b(song|songs|gaana|gana|music|video|naat|nasheed|qawwali|track|viral)\b/i.test(lower);
  const hasExplicitSearchOnly = /\bsearch\b/i.test(lower) && !hasPlayVerb;

  // 3a. "barbad song ke dusre number wala open karo, laga do" / "dosre number wala viral song open karo"
  if (ordinalIdx && (hasMediaWord || (hasPlayVerb && !/\b(tab|window|button|link|number\s+overlay)\b/i.test(lower)))) {
    const cleanedQuery = raw
      .replace(/\b(?:yaar|yar|bhai|bro|zara|plz|please|main|mein|tumhe|keh|raha|hoon|ke|ka|ki|wala|wali|number|no\.?|pehla|pehle|pahla|pahle|dusra|dosra|dusre|dosre|doosra|doosre|teesra|teesre|tisra|tisre|chautha|chauthe|panchwa|panchwe|first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|open|karo|krdo|kr|do|dein|lagao|lgao|laga|chala|chalao|play|par|pe|youtube|utube|yt|aur|and|ab)\b/gi, " ")
      .replace(/[.!?।,]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const meaningfulQuery = /^(?:song|songs|gaana|gana|video|music|track)$/i.test(cleanedQuery) ? "" : cleanedQuery;
    return [{
      type: "play_youtube",
      query: meaningfulQuery,
      index: ordinalIdx,
      label: meaningfulQuery
        ? `Ji, YouTube pe "${meaningfulQuery}" ka #${ordinalIdx} chala rahi hoon`
        : `Ji, YouTube result #${ordinalIdx} chala rahi hoon`,
    }];
  }

  // 3b. "barbad song lagao" / "lofi music chalao" / "play Kesariya" -> actually PLAY video #1!
  if (!hasExplicitSearchOnly && hasPlayVerb && (hasMediaWord || /\byoutube|utube|yt\b/i.test(lower))) {
    const cleanedQuery = raw
      .replace(/\b(?:yaar|yar|bhai|bro|zara|plz|please|youtube|utube|yt|pe|par|pr|mein|me|for|pay|lagao|lgao|laga|chala|chalao|play|sunao|karo|krdo|kr|do|dein|open|kholo|khol|ab|zra)\b/gi, " ")
      .replace(/[.!?।,]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleanedQuery && !/^(?:song|songs|gaana|gana|video|music|track)$/i.test(cleanedQuery)) {
      return [{
        type: "play_youtube",
        query: cleanedQuery,
        index: 1,
        label: `Ji, YouTube pe "${cleanedQuery}" chala rahi hoon`,
      }];
    }
  }

  // 3c. Explicit YouTube / Google search — handles BOTH "yt pe lofi song lgao" AND "open chrome and search youtube for lofi music"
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
        label: `YouTube pe "${q}" search kar rahi hoon`,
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
        label: `Google pe "${q}" search kar rahi hoon`,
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

  // Hand over to Gemini Smart Intent Router v3.0 (and then Grounded Vision if need_screen)
  return null;
}

module.exports = { understandIntent, fuzzyMatch, levenshtein, safeEvalMath, tryMathOrConversion, isConversationalFollowUp };
