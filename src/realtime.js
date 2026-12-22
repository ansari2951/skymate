// Gemini Live real-time WebSocket client for SkyMate.
// Uses Node 22+/24 built-in WebSocket (zero external dependencies).

function buildGeminiLiveUrl(apiKey) {
  return (
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" +
    encodeURIComponent(String(apiKey || ""))
  );
}

function buildSetupPayload({ model = "models/gemini-2.5-flash-native-audio-preview-09-2025", language = "hinglish" } = {}) {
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
        responseModalities: ["TEXT"],
      },
      systemInstruction: {
        parts: [
          {
            text: `You are SkyMate, a helpful Windows desktop voice assistant. ${langPrompt}`,
          },
        ],
      },
    },
  };
}

function createRealtimeSession({ apiKey, model, language = "hinglish", onMessage, onStatus, onError }) {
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
      ws.send(JSON.stringify(buildSetupPayload({ model, language })));
      onStatus?.("connected");
    });

    ws.addEventListener("message", async (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : await event.data.text();
        const msg = JSON.parse(raw);
        const text = msg?.serverContent?.modelTurn?.parts
          ?.map((p) => p.text)
          .filter(Boolean)
          .join("");
        if (text) onMessage?.(text, msg);
      } catch {
        // Ignore non-text/binary frames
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
    stop,
    get active() { return active; },
  };
}

module.exports = { buildGeminiLiveUrl, buildSetupPayload, createRealtimeSession };
