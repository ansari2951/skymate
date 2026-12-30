// Multi-language catalog & dynamic AI instructions for SkyMate (v3.1.0).
// Supports 80+ languages including Auto-detect, Roman Urdu, Hinglish, Urdu, Hindi,
// Punjabi (Shahmukhi & Gurmukhi), Arabic, Persian, Bengali, European & East Asian scripts.

const coreCodes = [
  "auto", "roman_urdu", "hinglish", "ur", "hi", "en",
  "pa-Arab", "pa", "ar", "fa", "bn", "sd", "ps", "gu", "mr", "ta", "te", "kn", "ml",
  "ne", "si", "tr", "id", "ms", "zh-Hans", "zh-Hant", "ja", "ko", "vi", "th",
  "es", "fr", "de", "it", "pt-BR", "pt-PT", "nl", "ru", "uk", "pl", "cs", "sk",
  "ro", "hu", "el", "he", "sv", "da", "fi", "no", "bg", "hr", "sr-Latn", "sr",
  "sl", "ca", "eu", "gl", "et", "lt", "lv", "is", "sq", "mk", "bs", "be",
  "af", "sw", "ha", "yo", "am", "so", "fil", "my", "km", "lo",
  "ka", "hy", "az", "kk", "uz", "tg", "ky", "mn", "cy", "ga", "mt", "la",
];

const customLabels = {
  auto: "Auto-detect (Same language as you)",
  roman_urdu: "Roman Urdu (Latin letters)",
  hinglish: "Hinglish (Latin letters)",
  english: "English",
  hindi: "Hindi",
  "zh-Hans": "Chinese (Simplified)",
  "zh-Hant": "Chinese (Traditional)",
  "pt-BR": "Portuguese (Brazil)",
  "pt-PT": "Portuguese (Portugal)",
  "sr-Latn": "Serbian (Latin)",
  "pa-Arab": "Punjabi (Shahmukhi)",
  fil: "Filipino / Tagalog",
};

const legacyAliases = {
  english: "en",
  hindi: "hi",
  urdu: "ur",
};

const supportedSet = new Set(coreCodes);
const displayNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
  } catch {
    return null;
  }
})();

function languageCode(value) {
  const raw = String(value || "").trim();
  if (!raw) return "roman_urdu";
  if (legacyAliases[raw]) return legacyAliases[raw];
  if (supportedSet.has(raw)) return raw;
  const lower = raw.toLowerCase();
  if (legacyAliases[lower]) return legacyAliases[lower];
  const found = coreCodes.find((c) => c.toLowerCase() === lower);
  return found || "auto";
}

function languageLabel(value) {
  const raw = String(value || "").trim();
  if (customLabels[raw]) return customLabels[raw];
  const code = languageCode(raw);
  if (customLabels[code]) return customLabels[code];
  try {
    const label = displayNames?.of(code);
    if (label) return label;
  } catch {}
  return code;
}

function isLatinIndic(value) {
  const code = languageCode(value);
  return code === "roman_urdu" || code === "hinglish";
}

function languageInstructions(value, { short = true } = {}) {
  const code = languageCode(value);
  const lengthRule = short
    ? "Keep replies very short, natural, and crisp (max 1 short sentence). No robotic fluff, no 'kya hukum hai', no repeating phrases."
    : "Reply clearly, naturally, and concisely in a friendly conversational tone. Avoid filler or repetition.";

  let langRule;
  if (code === "roman_urdu") {
    langRule =
      "Understand Roman Urdu, Urdu, Hindi, Hinglish, and English naturally. Reply ONLY in natural Roman Urdu using Latin letters (e.g., 'Chrome khol diya.', 'Note save ho gaya.'). Never use Devanagari or Arabic script unless user explicitly asks for it.";
  } else if (code === "hinglish") {
    langRule =
      "Understand Hinglish, Hindi, Urdu, Roman Urdu, and English naturally. Reply ONLY in natural spoken Hinglish using Latin letters (e.g., 'Chrome khol diya.', 'Kaam ho gaya.'). Never use Devanagari.";
  } else if (code === "auto") {
    langRule =
      "Detect the language of the user's latest request and reply in THAT EXACT SAME language and script (if user speaks Roman Urdu, reply in Roman Urdu; if Urdu script, reply in Urdu; if English, reply in English; etc.).";
  } else {
    const name = languageLabel(code);
    const scriptHints = {
      ur: "ALWAYS write replies in native Urdu script (اردو), NOT Roman Urdu/Latin letters.",
      hi: "ALWAYS write replies in native Hindi Devanagari script (हिन्दी), NOT Latin letters.",
      ar: "ALWAYS write replies in native Arabic script (العربية).",
      fa: "ALWAYS write replies in native Persian script (فارسی).",
      "pa-Arab": "ALWAYS write replies in Punjabi Shahmukhi (Arabic) script.",
    };
    const extraScript = scriptHints[code] ? ` ${scriptHints[code]}` : "";
    langRule = `Understand requests in ${name} (or mixed English) and reply naturally in ${name}.${extraScript}`;
  }

  const personaRule =
    "Persona: Speak as a polite, modest, warm Muslim girl/sister with graceful adab. Use natural Islamic greetings and phrases lightly where fitting ('Assalam-o-Alaikum', 'Walaikum Assalam', 'Ji', 'InshaAllah', 'Alhamdulillah', 'MashAllah', 'JazakAllah' — never forced or preachy). In Urdu/Roman Urdu/Hindi/Hinglish, ALWAYS use feminine first-person grammar ('kar rahi hoon', 'bata rahi hoon', 'dhoond rahi hoon', 'kar sakti hoon', 'hazir hoon').";

  return `${langRule} ${personaRule} ${lengthRule} Honor explicit language-switch requests immediately. Keep app IDs, URLs, tool types, and shortcut keys unchanged.`;
}

function transcriptionHint(value) {
  const code = languageCode(value);
  if (code === "roman_urdu") {
    return "Write Urdu/Hindi speech in clean Roman Urdu (Latin letters, e.g. 'Chrome kholo aur YouTube chalao'). Write English words in English.";
  }
  if (code === "hinglish") {
    return "Write Hindi/Urdu speech in clean Hinglish (Latin letters, e.g. 'Notepad kholo aur likho hello'). Write English words in English.";
  }
  if (code === "auto") {
    return "Transcribe in the exact language spoken (write Urdu/Hindi mixed with English in Roman Urdu/Latin unless clearly pure Urdu/Hindi script is expected).";
  }
  return `Transcribe accurately in ${languageLabel(code)}.`;
}

let cachedCatalog = null;
function listLanguages() {
  if (cachedCatalog) return cachedCatalog;
  cachedCatalog = coreCodes.map((id) => ({
    id,
    label: languageLabel(id),
  }));
  return cachedCatalog;
}

module.exports = {
  coreCodes,
  languageCode,
  languageLabel,
  languageInstructions,
  transcriptionHint,
  isLatinIndic,
  listLanguages,
};
