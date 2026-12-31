// Anti-Mistake Verification & Honesty Guard for SkyMate Agent (v6.1.0)
// 1. Validates & normalizes tool arguments BEFORE execution (catches hallucinations early).
// 2. Verifies disk/memory side effects AFTER execution (never blindly trusts "ok: true").
// 3. Blocks unverified finish claims (fabricated emails, unsaved files, unapproved "email sent" claims)
//    and forces the Agent to fix the mistake or report honestly!

const fs = require("node:fs");
const { isSafePublicUrl, normalizeUrlOrDomain, extractEmailsFromText } = require("./agent-tools");
const { isValidEmail } = require("./email");
const { parseOrdinalIndex } = require("./youtube");

const KNOWN_TOOLS = new Set([
  "system_info",
  "extract_company_contacts",
  "fetch_webpage",
  "wiki_research",
  "browser_open",
  "browser_snapshot",
  "browser_click",
  "browser_fill",
  "browser_scroll",
  "list_dir",
  "find_files",
  "create_dir",
  "read_file",
  "write_file",
  "clipboard_read",
  "clipboard_write",
  "inspect_screen",
  "desktop_click",
  "desktop_type",
  "desktop_hotkey",
  "desktop_scroll",
  "arrange_window",
  "open_app",
  "open_url",
  "play_youtube",
  "screenshot",
  "save_email_draft",
  "list_drafts",
  "remember_fact",
  "forget_fact",
  "set_reminder",
  "run_shell",
  "finish",
  "done",
]);

function validateAndNormalizeToolCall(action, rawArgs = {}) {
  const act = String(action || "").trim();
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};

  if (!act || act === "finish" || act === "done") {
    return { valid: true, action: "finish", args };
  }
  if (!KNOWN_TOOLS.has(act)) {
    return {
      valid: false,
      error: `Unknown tool "${act}". Use ONLY one of: ${[...KNOWN_TOOLS].filter((t) => t !== "done").join(", ")}`,
    };
  }

  switch (act) {
    case "extract_company_contacts": {
      const target = args.urlOrDomain || args.url || args.domain || args.website || "";
      const norm = normalizeUrlOrDomain(target);
      if (!norm || !isSafePublicUrl(norm)) {
        return { valid: false, error: `Invalid or unsafe company domain/URL: "${target}". Pass a public domain like "iana.org".` };
      }
      args.urlOrDomain = norm;
      break;
    }
    case "fetch_webpage":
    case "browser_open":
    case "open_url": {
      const norm = normalizeUrlOrDomain(args.url || args.href || "");
      if (!norm || !isSafePublicUrl(norm)) {
        return { valid: false, error: `Invalid or unsafe URL: "${args.url || ""}". Must be a public http/https URL.` };
      }
      args.url = norm;
      break;
    }
    case "wiki_research": {
      const q = String(args.query || "").trim();
      if (!q) return { valid: false, error: "wiki_research requires a non-empty query." };
      args.query = q;
      break;
    }
    case "play_youtube": {
      let idx = args.index;
      if (typeof idx === "string") {
        idx = Number(idx) || parseOrdinalIndex(idx) || 1;
      }
      args.index = Math.max(1, Math.min(10, Number.isInteger(Number(idx)) ? Number(idx) : 1));
      args.query = String(args.query || "").trim();
      break;
    }
    case "write_file": {
      const fp = String(args.filePath || args.path || "").trim();
      if (!fp) return { valid: false, error: "write_file requires filePath." };
      if (args.content === undefined || args.content === null || String(args.content).trim() === "") {
        return { valid: false, error: "write_file requires non-empty content (refusing to write empty file)." };
      }
      args.filePath = fp;
      args.content = String(args.content);
      break;
    }
    case "read_file": {
      const fp = String(args.filePath || args.path || "").trim();
      if (!fp) return { valid: false, error: "read_file requires filePath." };
      args.filePath = fp;
      break;
    }
    case "create_dir": {
      const dp = String(args.dirPath || args.path || "").trim();
      if (!dp) return { valid: false, error: "create_dir requires dirPath." };
      args.dirPath = dp;
      break;
    }
    case "save_email_draft": {
      const to = String(args.to || "").trim();
      if (to && !isValidEmail(to)) {
        return { valid: false, error: `Invalid recipient email format "${to}". Pass empty "" if no verified email was found.` };
      }
      if (!String(args.subject || "").trim()) return { valid: false, error: "save_email_draft requires subject." };
      if (!String(args.body || "").trim()) return { valid: false, error: "save_email_draft requires body." };
      args.to = to;
      args.subject = String(args.subject).trim();
      args.body = String(args.body).trim();
      break;
    }
    case "browser_click": {
      const hasTarget = Number(args.index) > 0 || String(args.selector || "").trim() || String(args.text || "").trim();
      if (!hasTarget) return { valid: false, error: "browser_click requires index, selector, or text." };
      break;
    }
    case "browser_fill": {
      if (args.value === undefined || args.value === null) {
        return { valid: false, error: "browser_fill requires value." };
      }
      break;
    }
    case "desktop_click": {
      const hasCoords = Number.isFinite(Number(args.x)) && Number.isFinite(Number(args.y));
      const hasName = String(args.target || "").trim().length > 0;
      if (!hasCoords && !hasName) return { valid: false, error: "desktop_click requires numeric (x, y) or target button name." };
      break;
    }
    case "desktop_hotkey": {
      if (!String(args.keys || "").trim()) return { valid: false, error: "desktop_hotkey requires keys." };
      break;
    }
    case "set_reminder": {
      const ms = Number(args.ms);
      if (!Number.isFinite(ms) || ms < 1000) return { valid: false, error: "set_reminder requires ms >= 1000." };
      args.ms = Math.min(24 * 60 * 60 * 1000, Math.round(ms));
      break;
    }
    case "run_shell": {
      if (!String(args.command || "").trim()) return { valid: false, error: "run_shell requires command." };
      break;
    }
    default:
      break;
  }

  return { valid: true, action: act, args };
}

function verifyToolObservation(action, obs) {
  if (!obs || typeof obs !== "object") return { verified: false, note: "Empty tool observation." };
  if (obs.ok === false) return { verified: false, note: obs.error || "Tool reported failure." };

  if (action === "write_file" && obs.path) {
    try {
      const exists = fs.existsSync(obs.path);
      const size = exists ? fs.statSync(obs.path).size : 0;
      if (!exists || size <= 0) return { verified: false, note: "File write check failed: file missing or empty on disk." };
      return { verified: true, note: `Verified on disk (${size} bytes).` };
    } catch (err) {
      return { verified: false, note: `Disk verify error: ${err.message}` };
    }
  }
  if (action === "create_dir" && obs.dir) {
    const exists = fs.existsSync(obs.dir);
    return exists
      ? { verified: true, note: "Folder verified on disk." }
      : { verified: false, note: "Folder missing on disk after create_dir." };
  }
  if (action === "save_email_draft") {
    const ok = Boolean(obs.draft?.id && obs.draft?.status === "awaiting_approval");
    return ok
      ? { verified: true, note: `Draft ${obs.draft.id} verified in awaiting_approval state.` }
      : { verified: false, note: "Draft record missing after save_email_draft." };
  }
  return { verified: true };
}

function checkHonestFinish({ goal = "", reply = "", trace = [], lastDraft = null }) {
  const r = String(reply || "");

  // 1. Agent can NEVER claim an email was already sent (sending requires post-finish user approval!)
  if (/\b(?:email|mail)\b[^.!?]{0,40}\b(?:bhej di|send ho gayi|has been sent|sent successfully|successfully sent)\b/i.test(r)) {
    return {
      ok: false,
      reason: "HONESTY_CHECK: You cannot claim an email was sent! Always call save_email_draft and ask the user for approval first.",
    };
  }

  // 2. Claiming a file/report was saved requires a verified write_file step!
  const claimsFileSaved =
    /\b(?:file|report|checklist|notes?)\b[^.!?]{0,50}\b(?:save(?:d)?|save kar di|save ho gayi|likh di|bana di|created)\b/i.test(r) &&
    !/\b(?:nahi|couldn't|could not|failed|error|block|cannot|save nahi)\b/i.test(r);
  if (claimsFileSaved) {
    const wroteVerified = trace.some(
      (t) => t.action === "write_file" && t.observation.includes('"ok":true') && !t.observation.includes('"verified":false')
    );
    if (!wroteVerified) {
      return {
        ok: false,
        reason: "HONESTY_CHECK: You claimed a file was saved, but no verified write_file succeeded! Call write_file properly or explain the failure honestly.",
      };
    }
  }

  // 3. Claiming an email draft is ready requires a saved draft!
  const claimsDraftReady =
    /\bdraft\b[^.!?]{0,40}\b(?:ready|tayar|taiyaar|save(?:d)?|bana diya|bana di|tayyar)\b/i.test(r) &&
    !/\b(?:nahi|failed|error|cannot|bata sakti hoon|bana sakti hoon|kar sakti hoon)\b/i.test(r);
  if (claimsDraftReady && !lastDraft) {
    return {
      ok: false,
      reason: "HONESTY_CHECK: You claimed an email draft is ready, but save_email_draft was not called or failed! Call save_email_draft first.",
    };
  }

  // 4. Every email address mentioned in final reply MUST come from user goal or tool observations (anti-hallucination!)
  const claimedEmails = extractEmailsFromText(r);
  if (claimedEmails.length > 0) {
    const trustedText = [
      goal,
      lastDraft?.to || "",
      ...trace.map((t) => t.observation || ""),
    ].join(" ").toLowerCase();
    const fabricated = claimedEmails.filter((e) => !trustedText.includes(e.toLowerCase()));
    if (fabricated.length > 0) {
      return {
        ok: false,
        reason: `HONESTY_CHECK: Email(s) ${fabricated.join(", ")} were NEVER returned by any tool! Never invent emails — call extract_company_contacts / browser_snapshot or state honestly that no email was found.`,
      };
    }
  }

  return { ok: true };
}

module.exports = {
  KNOWN_TOOLS,
  validateAndNormalizeToolCall,
  verifyToolObservation,
  checkHonestFinish,
};
