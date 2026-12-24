// OpenSkydive-inspired session policy for SkyMate v1.0.0:
//   1. Mid-Task Revision Counter (stale async AI/step results are discarded)
//   2. Guide-Only Mode (blocks clicks/typing/navigation even if AI proposes them)
//   3. Sensitive App Exclusions (blocks capture/AI upload on excluded apps)
//   4. Action Speed Pacing (fast / balanced / deliberate; Stop is always instant)

const defaultExcludedApps = ["1password", "bitwarden", "keepass", "lastpass"];

const pacingTable = {
  fast: 80,
  balanced: 280,
  deliberate: 900,
};

const safeInGuideMode = new Set([
  "done",
  "wait",
  "screenshot",
  "show_numbers",
  "hide_numbers",
  "battery_status",
  "wifi_status",
  "clipboard_read",
  "ai_chat",
  "set_reminder",
]);

function createRevisionGuard() {
  let revision = 0;

  return {
    next() {
      revision += 1;
      return revision;
    },
    isCurrent(rev) {
      return rev === revision;
    },
    invalidate() {
      revision += 1;
      return revision;
    },
    get current() {
      return revision;
    },
  };
}

function isActionAllowedInGuideMode(action) {
  if (!action || typeof action !== "object") return false;
  return safeInGuideMode.has(action.type);
}

function normalizeExcludedApps(input) {
  const list = Array.isArray(input)
    ? input
    : String(input || "").split(/[,;\n]+/);
  return [...new Set(list.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean))];
}

function isExcludedWindow(windowTitle, excludedApps = defaultExcludedApps) {
  const title = String(windowTitle || "").toLowerCase();
  if (!title) return null;
  for (const app of normalizeExcludedApps(excludedApps)) {
    if (app && title.includes(app)) return app;
  }
  return null;
}

function pacingDelayMs(pacing = "balanced") {
  return Object.hasOwn(pacingTable, pacing) ? pacingTable[pacing] : pacingTable.balanced;
}

module.exports = {
  defaultExcludedApps,
  pacingTable,
  createRevisionGuard,
  isActionAllowedInGuideMode,
  normalizeExcludedApps,
  isExcludedWindow,
  pacingDelayMs,
};
