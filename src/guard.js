// Safety & approval classifier for AI-proposed desktop actions.
// Keeps risky actions (pay, delete, send, run terminal commands) behind user confirmation.

const riskPatterns = {
  pay: /\b(pay|payment|buy|purchase|checkout|subscribe|donate|transfer|place order|confirm order)\b|भुगतान|खरीद/iu,
  delete: /\b(delete|remove|erase|trash|discard|uninstall|wipe|destroy|empty trash|format drive)\b|हटाएं|मिटाएं/iu,
  send: /\b(send|post|publish|submit|tweet|invite|email)\b|भेजें/iu,
  run: /\b(powershell|cmd|bash|rm\s+-rf|del\s+|format\s+|reg\s+delete|shutdown|restart)\b/iu,
};

function classifyRisk(action) {
  if (!action || typeof action !== "object") return null;
  if (action.risk && ["pay", "delete", "send", "run"].includes(action.risk)) {
    return action.risk;
  }

  const textToCheck = [
    action.reason || "",
    action.target || "",
    action.text || "",
    action.app || "",
    action.url || "",
  ].join(" ");

  for (const [level, pattern] of Object.entries(riskPatterns)) {
    if (pattern.test(textToCheck)) return level;
  }

  if (action.type === "press" && /\+enter$/i.test(action.keys || "")) {
    return "send";
  }
  if (action.type === "open_app" && /^(cmd|powershell|wt)$/i.test(action.app || "")) {
    return "run";
  }
  return null;
}

// approvalMode: "all" | "matters" (default) | "never" (hands-free)
function needsApproval(action, approvalMode = "matters") {
  if (!action || action.type === "done" || action.type === "screenshot") {
    return { ask: false, risk: null };
  }
  const mode = ["all", "matters", "never"].includes(approvalMode) ? approvalMode : "matters";
  const risk = classifyRisk(action);

  if (mode === "never") return { ask: false, risk };
  if (mode === "all") return { ask: true, risk: risk || "action" };
  return { ask: Boolean(risk), risk };
}

function validateAiAction(action) {
  const allowed = new Set([
    "click",
    "double_click",
    "right_click",
    "type_text",
    "press",
    "scroll",
    "open_app",
    "open_url",
    "screenshot",
    "wait",
    "done",
  ]);
  if (!action || typeof action !== "object" || !allowed.has(action.type)) {
    return { valid: false, error: `Unsupported action type: ${action?.type}` };
  }
  if (["click", "double_click", "right_click"].includes(action.type)) {
    if (!Number.isFinite(Number(action.x)) || !Number.isFinite(Number(action.y))) {
      return { valid: false, error: "Click action requires numeric x and y coordinates." };
    }
  }
  if (action.type === "open_url") {
    try {
      const parsed = new URL(action.url);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return { valid: false, error: "Only http/https URLs are allowed." };
      }
    } catch {
      return { valid: false, error: "Invalid URL." };
    }
  }
  return { valid: true };
}

module.exports = { classifyRisk, needsApproval, validateAiAction };
