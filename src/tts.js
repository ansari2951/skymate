// Neural Female/Girl Voice TTS Engine for SkyMate (v5.0.0)
// Primary: Gemini native TTS (gemini-3.8-flash-lite-tts, natural Urdu/Roman Urdu/Hindi/English woman/girl voices!)
// Fallback: Offline Windows Microsoft Zira Desktop (Female) inside warm worker.ps1 daemon.

const FEMALE_VOICES = [
  { id: "Aoede", label: "Aoede — Warm Girl (Neural)" },
  { id: "Leda", label: "Leda — Young Girl (Neural)" },
  { id: "Kore", label: "Kore — Calm Woman (Neural)" },
  { id: "Zephyr", label: "Zephyr — Bright Woman (Neural)" },
  { id: "windows_female", label: "Microsoft Zira — Female (Offline)" },
];

const DEFAULT_FEMALE_VOICE = "Aoede";
const TTS_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"];

function isAllowedVoice(voiceId) {
  return FEMALE_VOICES.some((v) => v.id === voiceId);
}

function cleanSpeechText(text, maxChars = 220) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[📧✅⚠️❌•*_#>|]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

async function synthesizeFemaleVoice({
  apiKey,
  text,
  voiceName = DEFAULT_FEMALE_VOICE,
  signal,
  fetchFn = fetch,
}) {
  if (!apiKey) return { ok: false, error: "no_gemini_key" };
  const clean = cleanSpeechText(text);
  if (!clean) return { ok: false, error: "empty_text" };
  const safeVoice = isAllowedVoice(voiceName) && voiceName !== "windows_female"
    ? voiceName
    : DEFAULT_FEMALE_VOICE;

  let lastErr = "";
  for (const model of TTS_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: clean }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice },
              },
            },
          },
        }),
        signal,
      });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        if (![429, 502, 503, 504].includes(res.status)) break;
        continue;
      }
      const data = await res.json();
      const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (inline?.data) {
        return {
          ok: true,
          mimeType: inline.mimeType || "audio/wav",
          base64: inline.data,
          voiceName: safeVoice,
          model,
        };
      }
      lastErr = "empty_audio";
    } catch (err) {
      if (err.name === "AbortError") return { ok: false, error: "aborted" };
      lastErr = err.message;
    }
  }
  return { ok: false, error: lastErr || "tts_failed" };
}

module.exports = {
  FEMALE_VOICES,
  DEFAULT_FEMALE_VOICE,
  isAllowedVoice,
  cleanSpeechText,
  synthesizeFemaleVoice,
};
