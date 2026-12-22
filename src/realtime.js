// Gemini Live real-time bidirectional WebSocket client for SkyMate.
// Supports both text turns AND streaming PCM audio chunks (16kHz mono base64).
// Uses Node 22+/24 built-in WebSocket (zero external dependencies).

function buildGeminiLiveUrl(apiKey) {
  return (
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" +
    encodeURIComponent(String(apiKey || ""))
  );
}

function buildSetupPayload({
  model = "models/gemini-2.5-flash-native-audio-preview-09-2025",
  language = "hinglish",
  audioReply = false,
} = {}) {
  const normalizedModel = model.startsWith("models/") ? model : `models/${model}`;
  const langPrompt =
    language === "roman_urdu"
      ? "Reply concisely in natural Roman Urdu (Latin letters)."
      : language === "hindi"
      ? "Reply concisely in natural Hindi."
      : language === "english"
      ? "Reply concisely in English."
      : "Reply concisely in natural Hinglish (Latin letters).";

  return {
    setup: {
      model: normalizedModel,
      generationConfig: {
        responseModalities: audioReply ? ["AUDIO", "TEXT"] : ["TEXT"],
      },
      systemInstruction: {
        parts: [
          {
            text: `You are SkyMate, a helpful desktop voice assistant. ${langPrompt}`,
          },
        ],
      },
    },
  };
}

function buildAudioChunkPayload(base64Pcm, mimeType = "audio/pcm;rate=16000") {
  return {
    realtimeInput: {
      mediaChunks: [{ mimeType, data: String(base64Pcm || "") }],
    },
  };
}

function createRealtimeSession({
  apiKey,
  model,
  language = "hinglish",
  audioReply = false,
  onMessage,
  onAudio,
  onStatus,
  onError,
}) {
  if (!apiKey) throw new Error("Gemini API key required for Live session.");
  if (typeof WebSocket !== "function") {
    throw new Error("WebSocket is unavailable in this Node/Electron runtime.");
  }

  let ws = null;
  let active = false;

  function start() {
    if (active) return;
    active = true;
    onStatus?.("connecting");
    ws = new WebSocket(buildGeminiLiveUrl(apiKey));

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify(buildSetupPayload({ model, language, audioReply })));
      onStatus?.("connected");
    });

    ws.addEventListener("message", async (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : await event.data.text();
        const msg = JSON.parse(raw);
        const parts = msg?.serverContent?.modelTurn?.parts || [];
        const text = parts.map((p) => p.text).filter(Boolean).join("");
        if (text) onMessage?.(text, msg);
        for (const p of parts) {
          if (p.inlineData?.data && String(p.inlineData.mimeType || "").startsWith("audio/")) {
            onAudio?.(p.inlineData.data, p.inlineData.mimeType);
          }
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    ws.addEventListener("error", (err) => {
      onError?.(err?.message || "Gemini Live WebSocket error.");
    });

    ws.addEventListener("close", () => {
      active = false;
      ws = null;
      onStatus?.("closed");
    });
  }

  function sendText(text) {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: "user", parts: [{ text: String(text || "") }] }],
          turnComplete: true,
        },
      })
    );
    return true;
  }

  function sendAudioChunk(base64Pcm, mimeType = "audio/pcm;rate=16000") {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(buildAudioChunkPayload(base64Pcm, mimeType)));
    return true;
  }

  function stop() {
    active = false;
    if (ws) {
      try { ws.close(); } catch {}
      ws = null;
    }
    onStatus?.("closed");
  }

  return {
    start,
    sendText,
    sendAudioChunk,
    stop,
    get active() { return active; },
  };
}

module.exports = {
  buildGeminiLiveUrl,
  buildSetupPayload,
  buildAudioChunkPayload,
  createRealtimeSession,
};
