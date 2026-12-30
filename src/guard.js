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
  if (action.type === "lock_screen") {
    return "run";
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

const allowedRouterTypes = new Set([
  "open_app",
  "open_url",
  "play_youtube",
  "arrange_window",
  "type_text",
  "hotkey",
  "press",
  "scroll",
  "show_desktop",
  "screenshot",
  "lock_screen",
  "battery_status",
  "wifi_status",
  "open_folder",
  "latest_screenshot",
  "clipboard_read",
  "clipboard_ai",
  "ai_chat",
  "show_numbers",
  "hide_numbers",
  "click_number",
  "set_reminder",
  "run_doctor",
  "select_region",
  "clear_region",
  "remember_fact",
  "forget_fact",
  "list_memory",
  "clear_memory",
  "teach_alias",
  "run_workflow",
  "use_agent",
  "wait",
  "done",
  "need_screen",
]);

const allowedFolders = new Set(["downloads", "documents", "pictures", "music", "videos", "desktop"]);
const allowedArrangeOps = new Set(["side_by_side", "left", "right", "minimize", "maximize", "restore", "close"]);

function validateRouterStep(step) {
  if (!step || typeof step !== "object" || !allowedRouterTypes.has(step.type)) {
    return { valid: false, error: `Unsupported router step: ${step?.type}` };
  }
  if (step.type === "open_url") {
    try {
      const parsed = new URL(step.url);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return { valid: false, error: "Only http/https URLs are allowed." };
      }
    } catch {
      return { valid: false, error: "Invalid URL." };
    }
  }
  if (step.type === "play_youtube") {
    if (step.index !== undefined) {
      const n = Number(step.index);
      if (!Number.isInteger(n) || n < 1 || n > 10) {
        return { valid: false, error: "YouTube result index must be 1-10." };
      }
    }
    if (step.query !== undefined && typeof step.query !== "string") {
      return { valid: false, error: "play_youtube query must be a string." };
    }
  }
  if (step.type === "open_folder" && !allowedFolders.has(String(step.folder || "").toLowerCase())) {
    return { valid: false, error: `Invalid folder: ${step.folder}` };
  }
  if (step.type === "arrange_window" && !allowedArrangeOps.has(String(step.op || "").toLowerCase())) {
    return { valid: false, error: `Invalid arrange op: ${step.op}` };
  }
  if (step.type === "click_number") {
    const n = Number(step.number);
    if (!Number.isInteger(n) || n < 1 || n > 16) {
      return { valid: false, error: "Badge number must be 1-16." };
    }
  }
  if (step.type === "set_reminder") {
    const ms = Number(step.ms);
    if (!Number.isFinite(ms) || ms < 1000 || ms > 24 * 60 * 60 * 1000) {
      return { valid: false, error: "Reminder ms must be between 1s and 24h." };
    }
  }
  if (step.type === "type_text" && typeof step.text !== "string") {
    return { valid: false, error: "type_text requires text string." };
  }
  return { valid: true };
}

module.exports = { classifyRisk, needsApproval, validateAiAction, validateRouterStep };
