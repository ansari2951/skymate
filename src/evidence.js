// Action evidence & anti-loop guard for SkyMate's AI vision loop.
// Stops the agent from endlessly repeating the exact same ineffective click/action.

function actionSignature(action) {
  if (!action || typeof action !== "object") return "";
  if (action.type === "click" || action.type === "double_click" || action.type === "right_click") {
    const rx = Math.round((Number(action.x) || 0) / 15) * 15;
    const ry = Math.round((Number(action.y) || 0) / 15) * 15;
    return `${action.type}:${rx},${ry}:${String(action.target || "").toLowerCase()}`;
  }
  return `${action.type}:${String(action.text || action.keys || action.url || action.app || "").slice(0, 60)}`;
}

function createLoopGuard({ maxRepeats = 2 } = {}) {
  const seen = new Map();

  function record(action) {
    const sig = actionSignature(action);
    if (!sig) return { repeated: false, count: 0 };
    const next = (seen.get(sig) || 0) + 1;
    seen.set(sig, next);
    return { repeated: next > maxRepeats, count: next, sig };
  }

  function reset() {
    seen.clear();
  }

  return { record, reset };
}

// Redact common secret patterns before persisting conversation history.
function redactSensitive(text) {
  return String(text || "")
    .replace(/\b(sk-[a-zA-Z0-9_-]{12,}|AIza[a-zA-Z0-9_-]{20,}|gsk_[a-zA-Z0-9_-]{12,}|vck_[a-zA-Z0-9_-]{12,})\b/g, "[REDACTED_KEY]")
    .replace(/\b\d{13,19}\b/g, "[REDACTED_NUMBER]");
}

module.exports = { actionSignature, createLoopGuard, redactSensitive };
