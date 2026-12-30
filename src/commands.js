// Local Hindi / English / Hinglish command parser.
// Works completely offline with zero API key required.

const wakePrefix = /^(?:(?:hey|hi|hello|okay|ok)\s+)?(?:skymate|sky\s*mate|awaaz|jiwa)[,\s]+/i;
const fillerPrefix = /^(?:(?:yaar|yar|bhai|bro|please|plz|zara|kindly|ab|phir|acha|suno|listen)\s+)+/i;
const fillerSuffix = /\s+(?:yaar|yar|bhai|bro|please|plz|na|zara|jaldi|abhi)$/i;

function stripFillers(s) {
  return String(s || "")
    .trim()
    .replace(wakePrefix, "")
    .replace(fillerPrefix, "")
    .replace(fillerSuffix, "")
    .trim();
}

const exactActions = {
  "neeche karo": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },
  "neeche kar dein": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },
  "neeche scroll karo": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },
  "niche scroll karo": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },
  "scroll down": { type: "scroll", direction: "down", label: "Scrolling down" },
  "scroll down karo": { type: "scroll", direction: "down", label: "Scrolling down" },
  "नीचे करो": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },
  "नीचे स्क्रॉल करो": { type: "scroll", direction: "down", label: "Neeche scroll kar raha hoon" },

  "upar karo": { type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" },
  "upar kar dein": { type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" },
  "upar scroll karo": { type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" },
  "scroll up": { type: "scroll", direction: "up", label: "Scrolling up" },
  "scroll up karo": { type: "scroll", direction: "up", label: "Scrolling up" },
  "ऊपर करो": { type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" },
  "ऊपर स्क्रॉल करो": { type: "scroll", direction: "up", label: "Upar scroll kar raha hoon" },

  "naya tab": { type: "hotkey", keys: "^t", label: "Naya tab khol diya" },
  "naya tab kholo": { type: "hotkey", keys: "^t", label: "Naya tab khol diya" },
  "naya tab khol dein": { type: "hotkey", keys: "^t", label: "Naya tab khol diya" },
  "new tab": { type: "hotkey", keys: "^t", label: "Opened new tab" },
  "tab band karo": { type: "hotkey", keys: "^w", label: "Tab band kar diya" },
  "tab band kar dein": { type: "hotkey", keys: "^w", label: "Tab band kar diya" },
  "close tab": { type: "hotkey", keys: "^w", label: "Closed tab" },
  "agla tab": { type: "hotkey", keys: "^{TAB}", label: "Agla tab" },
  "agla tab kholo": { type: "hotkey", keys: "^{TAB}", label: "Agla tab" },
  "next tab": { type: "hotkey", keys: "^{TAB}", label: "Next tab" },
  "pichla tab": { type: "hotkey", keys: "^+{TAB}", label: "Pichla tab" },
  "pichla tab kholo": { type: "hotkey", keys: "^+{TAB}", label: "Pichla tab" },
  "previous tab": { type: "hotkey", keys: "^+{TAB}", label: "Previous tab" },

  "click karo": { type: "click_here", label: "Clicked" },
  "left click": { type: "click_here", label: "Left clicked" },
  "left click karo": { type: "click_here", label: "Left clicked" },
  "double click": { type: "double_click_here", label: "Double clicked" },
  "double click karo": { type: "double_click_here", label: "Double clicked" },
  "right click": { type: "right_click_here", label: "Right clicked" },
  "right click karo": { type: "right_click_here", label: "Right clicked" },

  "desktop dikhao": { type: "show_desktop", label: "Desktop dikha raha hoon" },
  "desktop dikha do": { type: "show_desktop", label: "Desktop dikha raha hoon" },
  "desktop dikha dein": { type: "show_desktop", label: "Desktop dikha raha hoon" },
  "show desktop": { type: "show_desktop", label: "Showing desktop" },
  "show the desktop": { type: "show_desktop", label: "Showing desktop" },
  "sab minimize karo": { type: "show_desktop", label: "Sab minimize kar diya" },
  "sab chhota karo": { type: "show_desktop", label: "Sab minimize kar diya" },

  "screenshot lo": { type: "screenshot", label: "Screenshot save ho gaya" },
  "screenshot le lo": { type: "screenshot", label: "Screenshot save ho gaya" },
  "screenshot le dein": { type: "screenshot", label: "Screenshot save ho gaya" },
  "tasveer lo": { type: "screenshot", label: "Screenshot save ho gaya" },
  "take screenshot": { type: "screenshot", label: "Screenshot saved" },
  "take a screenshot": { type: "screenshot", label: "Screenshot saved" },
  "screenshot": { type: "screenshot", label: "Screenshot saved" },

  "volume badhao": { type: "hotkey", keys: "{VOLUME_UP}", label: "Volume badha diya" },
  "volume barhao": { type: "hotkey", keys: "{VOLUME_UP}", label: "Volume barha diya" },
  "awaz barhao": { type: "hotkey", keys: "{VOLUME_UP}", label: "Awaz barha di" },
  "awaz badhao": { type: "hotkey", keys: "{VOLUME_UP}", label: "Awaz barha di" },
  "volume kam karo": { type: "hotkey", keys: "{VOLUME_DOWN}", label: "Volume kam kar diya" },
  "awaz kam karo": { type: "hotkey", keys: "{VOLUME_DOWN}", label: "Awaz kam kar di" },
  "mute karo": { type: "hotkey", keys: "{VOLUME_MUTE}", label: "Mute toggle kar diya" },
  "awaz band karo": { type: "hotkey", keys: "{VOLUME_MUTE}", label: "Awaz band/mute kar di" },

  "copy karo": { type: "hotkey", keys: "^c", label: "Copy ho gaya" },
  "paste karo": { type: "hotkey", keys: "^v", label: "Paste ho gaya" },
  "undo karo": { type: "hotkey", keys: "^z", label: "Undo ho gaya" },
  "save karo": { type: "hotkey", keys: "^s", label: "Save ho gaya" },

  "numbers dikhao": { type: "show_numbers", label: "Numbers dikha diye (1-16)" },
  "show numbers": { type: "show_numbers", label: "Showing numbered badges (1-16)" },
  "numbers band karo": { type: "hide_numbers", label: "Numbers chhupa diye" },
  "hide numbers": { type: "hide_numbers", label: "Hidden numbered badges" },

  "salam": { type: "done", reply: "Walaikum Assalam! Main SkyMate hoon, ji bataiye kya madad karoon?" },
  "assalam o alaikum": { type: "done", reply: "Walaikum Assalam! Main SkyMate hoon, InshaAllah aapki madad kar sakti hoon." },
  "assalamualaikum": { type: "done", reply: "Walaikum Assalam! Ji bataiye kya kaam hai?" },
  "hello": { type: "done", reply: "Assalam-o-Alaikum! Main SkyMate hoon, ji bataiye kya karoon?" },
  "hi": { type: "done", reply: "Assalam-o-Alaikum! Main SkyMate hoon, ji bataiye kya kaam hai?" },
  "kya haal hai": { type: "done", reply: "Alhamdulillah bilkul theek hoon! Aap batayein, kya madad karoon?" },
  "kaise ho": { type: "done", reply: "Alhamdulillah bilkul theek hoon! Ji bataiye, aaj kya kaam karna hai?" },
};

const appMap = {
  notepad: "notepad",
  "नोटपैड": "notepad",
  chrome: "chrome",
  "google chrome": "chrome",
  "क्रोम": "chrome",
  "गूगल क्रोम": "chrome",
  calculator: "calc",
  calc: "calc",
  "कैलकुलेटर": "calc",
  settings: "ms-settings:",
  "सेटिंग्स": "ms-settings:",
  explorer: "explorer",
  "file explorer": "explorer",
  files: "explorer",
  cmd: "cmd",
  terminal: "wt",
  powershell: "powershell",
  paint: "mspaint",
  vscode: "code",
  "vs code": "code",
  edge: "msedge",
};

const joiner = /,?\s+(?:aur phir|aur fir|and then|uske baad|iske baad|aur|and|phir|fir|then|और फिर|उसके बाद|और|फिर)\s+/i;

function splitCommand(input) {
  const cleaned = String(input || "").trim().replace(wakePrefix, "");
  if (!cleaned) return [];
  if (/^(?:type|likho|likh dein|likh do|लिखो|type karo)\s+/i.test(cleaned)) return [cleaned];
  if (/side\s*by\s*side/i.test(cleaned)) return [cleaned];

  const parts = [];
  let remaining = cleaned;
  for (let i = 0; i < 6; i++) {
    const match = joiner.exec(remaining);
    if (!match || !match.index) {
      parts.push(remaining.trim());
      break;
    }
    const left = remaining.slice(0, match.index).trim();
    const right = remaining.slice(match.index + match[0].length).trim();
    if (!left || !right) {
      parts.push(remaining.trim());
      break;
    }
    parts.push(left);
    remaining = right;
    if (/^(?:type|likho|लिखो|type karo|usme(?:in)?\s+(?:likho|type))\s+/i.test(remaining)) {
      parts.push(remaining);
      break;
    }
  }
  return parts.filter(Boolean);
}

function parseSingle(raw) {
  const text = stripFillers(raw);
  if (!text) return null;

  // Preserve original casing for typed text
  const typeMatch = /^(?:usme(?:in)?\s+)?(?:type karo|type|likho|likh dein|likh do|लिखो)\s+(.+)$/i.exec(text);
  if (typeMatch) {
    return { type: "type_text", text: typeMatch[1], label: `Typing: "${typeMatch[1].slice(0, 40)}"` };
  }

  const clean = text.toLowerCase().replace(/[.!?।]+$/u, "").replace(fillerSuffix, "").trim();

  if (Object.hasOwn(exactActions, clean)) {
    return { ...exactActions[clean] };
  }

  // Open URL directly
  const urlMatch = /^(?:open\s+)?(https?:\/\/\S+)$/i.exec(text);
  if (urlMatch) {
    return { type: "open_url", url: urlMatch[1], label: `Opening ${urlMatch[1]}` };
  }

  // YouTube / Google home or search
  const ytHome = /^(?:open\s+|launch\s+)?youtube(?:\s+(?:ko\s+)?(?:kholo|khol do|open karo|खोलो))?$/i.exec(clean);
  if (ytHome) {
    return { type: "open_url", url: "https://www.youtube.com/", label: "YouTube khol diya" };
  }
  const gHome = /^(?:open\s+|launch\s+)?google(?:\s+(?:ko\s+)?(?:kholo|khol do|open karo|खोलो))?$/i.exec(clean);
  if (gHome) {
    return { type: "open_url", url: "https://www.google.com/", label: "Google khol diya" };
  }

  const ytSearch =
    /^(?:youtube\s+(?:par|pe|mein|me)\s+(.+?)(?:\s+(?:search karo|search kar do|chalao|play karo|dikhao|dhundo))?|search\s+(?:for\s+)?(.+?)\s+on\s+youtube)$/i.exec(text.replace(/[.!?।]+$/u, "").trim());
  if (ytSearch) {
    const q = (ytSearch[1] || ytSearch[2] || "").replace(/^search\s+(?:for\s+)?/i, "").trim();
    if (q) {
      return {
        type: "open_url",
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        label: `YouTube pe "${q}" search kar raha hoon`,
      };
    }
  }

  const gSearch =
    /^(?:google\s+(?:par|pe|mein|me)\s+(.+?)(?:\s+(?:search karo|search kar do|dikhao|dhundo))?|search\s+(?:for\s+)?(.+?)\s+on\s+google)$/i.exec(text.replace(/[.!?।]+$/u, "").trim());
  if (gSearch) {
    const q = (gSearch[1] || gSearch[2] || "").replace(/^search\s+(?:for\s+)?/i, "").trim();
    if (q) {
      return {
        type: "open_url",
        url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
        label: `Google pe "${q}" search kar raha hoon`,
      };
    }
  }

  // Window arrangement: "Chrome aur Notepad side by side laga do"
  const sideBySide = /^([a-z0-9 ]+?)\s+(?:aur|and)\s+([a-z0-9 ]+?)\s+(?:ko\s+)?side\s*by\s*side(?:\s+(?:laga do|laga dein|rakh do|karo|set karo))?$/i.exec(clean);
  if (sideBySide) {
    const a = sideBySide[1].trim();
    const b = sideBySide[2].trim();
    return {
      type: "arrange_window",
      op: "side_by_side",
      target: a,
      secondTarget: b,
      label: `${a} aur ${b} side by side laga diya`,
    };
  }

  // "Chrome ko left side mein laga do" / "Notepad right side"
  const snapSide = /^([a-z0-9 ]+?)\s+(?:ko\s+)?(left|right)(?:\s+side)?(?:\s+(?:mein|me|par|pe))?(?:\s+(?:laga do|laga dein|rakh do|move karo|snap karo|karo))?$/i.exec(clean);
  if (snapSide && !["click", "left", "right"].includes(snapSide[1].trim())) {
    const target = snapSide[1].trim();
    const side = snapSide[2].toLowerCase();
    return {
      type: "arrange_window",
      op: side,
      target,
      label: `${target} ${side} side mein laga diya`,
    };
  }

  // "Chrome minimize karo" / "Notepad maximize karo" / "Chrome band karo"
  const winOp = /^([a-z0-9 ]+?)\s+(?:ko\s+)?(minimize|maximize|restore|band)\s*(?:karo|kar do|kar dein|kardo)?$/i.exec(clean);
  if (winOp && !["tab", "awaz", "volume", "sab"].includes(winOp[1].trim())) {
    const target = winOp[1].trim();
    const rawOp = winOp[2].toLowerCase();
    const op = rawOp === "band" ? "close" : rawOp;
    return {
      type: "arrange_window",
      op,
      target,
      label: `${target} ${op === "close" ? "band kar diya" : op + " kar diya"}`,
    };
  }

  // Click numbered badge: "5 pe click karo" / "click 5"
  const numClick = /^(?:click\s+(\d{1,2})|(\d{1,2})\s+(?:pe|par)\s+click(?:\s+karo|\s+kar\s+dein)?)$/i.exec(clean);
  if (numClick) {
    const n = Number(numClick[1] || numClick[2]);
    if (n >= 1 && n <= 16) {
      return { type: "click_number", number: n, label: `Number ${n} pe click kar raha hoon` };
    }
  }

  // Open local Windows apps: "notepad kholo", "open chrome", "calculator khol", "chrome khol dein"
  const openFront = /^(?:open|launch|start|kholo|khol|chala|chalao)\s+(.+)$/i.exec(clean);
  const openBack = /^(.+?)\s+(?:ko\s+|को\s+)?(?:kholo|khol|khol lo|khol do|khol de|khol dein|khol dain|open karo|open kar do|open kar dein|open|launch|start|खोलो|खोल दो)$/i.exec(clean);
  const appQuery = (openFront?.[1] || openBack?.[1] || "").trim();
  if (appQuery && Object.hasOwn(appMap, appQuery)) {
    return {
      type: "open_app",
      app: appMap[appQuery],
      name: appQuery,
      label: `${appQuery} khol diya`,
    };
  }

  // Common site shortcuts: "github kholo", "gmail kholo", "whatsapp kholo"
  const sites = {
    github: "https://github.com/",
    gmail: "https://mail.google.com/",
    whatsapp: "https://web.whatsapp.com/",
    instagram: "https://www.instagram.com/",
    chatgpt: "https://chatgpt.com/",
    gemini: "https://gemini.google.com/",
  };
  if (appQuery && Object.hasOwn(sites, appQuery)) {
    return {
      type: "open_url",
      url: sites[appQuery],
      label: `${appQuery} khol diya`,
    };
  }

  return null;
}

function parseCommand(input) {
  const parts = splitCommand(input);
  if (!parts.length) return [];
  const actions = [];
  for (const part of parts) {
    const parsed = parseSingle(part);
    if (!parsed) return null; // Fall back to AI when any part isn't a known local command
    actions.push(parsed);
  }
  return actions;
}

module.exports = { parseCommand, parseSingle, splitCommand, wakePrefix };
