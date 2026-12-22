// Simple Devanagari -> Hinglish (Latin) romanizer so spoken/AI Hindi replies
// display cleanly in Latin script: "ठीक है, क्रोम खोल दिया" -> "theek hai, Chrome khol diya".

const consonants = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h",
};

const nukta = {
  क: "q", ख: "kh", ग: "gh", ज: "z", ड: "r", ढ: "rh", फ: "f", य: "y",
};

const vowels = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo",
  ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e",
};

const signs = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};

const commonWords = new Map(Object.entries({
  है: "hai", हैं: "hain", मैं: "main", में: "mein",
  नहीं: "nahi", नही: "nahi", हूँ: "hoon", हूं: "hoon",
  हाँ: "haan", हां: "haan", क्या: "kya", यह: "yeh", वह: "woh",
  और: "aur", भी: "bhi", ही: "hi", तो: "to",
  कि: "ki", की: "ki", के: "ke", का: "ka", को: "ko",
  से: "se", पर: "par", अब: "ab", अभी: "abhi",
  ठीक: "theek", आप: "aap", हम: "hum", मुझे: "mujhe",
  कर: "kar", करो: "karo", दिया: "diya", किया: "kiya",
  गया: "gaya", गई: "gayi", हो: "ho", रहा: "raha", रही: "rahi",
  खोलो: "kholo", खोल: "khol", दो: "do", बंद: "band",
  क्लिक: "click", स्क्रीन: "screen", यूट्यूब: "YouTube",
  सर्च: "search", बटन: "button", ओपन: "open", टाइप: "type",
  क्रोम: "Chrome", विंडो: "window", गूगल: "Google",
  सेटिंग्स: "settings", फाइल: "file", फ़ाइल: "file",
  फोल्डर: "folder", ऐप: "app", पेज: "page", टैब: "tab",
  मैसेज: "message", ईमेल: "email", डाउनलोड: "download",
  नोटपैड: "Notepad", कैलकुलेटर: "Calculator", स्क्रीनशॉट: "screenshot",
}));

function romanizeWord(word) {
  const nfc = word.normalize("NFC");
  if (commonWords.has(nfc)) return commonWords.get(nfc);

  const units = [];
  for (const ch of nfc) {
    const last = units[units.length - 1];
    if (consonants[ch]) {
      units.push({ raw: ch, c: consonants[ch], v: "a", implicit: true });
    } else if (vowels[ch]) {
      units.push({ c: "", v: vowels[ch], implicit: false });
    } else if (ch === "़" && last?.raw && nukta[last.raw]) {
      last.c = nukta[last.raw];
    } else if (signs[ch] && last?.c) {
      last.v = signs[ch];
      last.implicit = false;
    } else if (ch === "्" && last?.c) {
      last.v = "";
      last.implicit = false;
    } else if ((ch === "ं" || ch === "ँ") && last) {
      last.nasal = true;
    }
  }

  // Hindi schwa deletion at word end
  if (units.length > 1) {
    const end = units[units.length - 1];
    if (end.implicit && !end.nasal) end.v = "";
  }

  return units
    .map((u) => u.c + u.v + (u.nasal ? "n" : ""))
    .join("");
}

function romanize(text) {
  if (typeof text !== "string" || !/[\u0900-\u097F]/.test(text)) return text;
  return text
    .normalize("NFC")
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[।॥]/g, ".")
    .replace(/[\u0900-\u097F\u200C\u200D]+/g, (w) =>
      romanizeWord(w.replace(/[\u200C\u200D]/g, ""))
    );
}

module.exports = { romanize };
