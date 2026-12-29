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
  "select_region",
  "clear_region",
  "run_doctor",
  "list_memory",
  "remember_fact",
  "forget_fact",
  "clear_memory",
  "teach_alias",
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

// Privacy crop region math (inspired by Open Skydive's Select Area).
// Clamps a selected logical region into display bounds and maps AI image coords -> screen coords.
function normalizeRegion(region, displayBounds) {
  if (!region || !displayBounds) return null;
  const maxW = Math.max(1, Number(displayBounds.width) || 1);
  const maxH = Math.max(1, Number(displayBounds.height) || 1);
  const x = Math.max(0, Math.min(maxW - 1, Math.round(Number(region.x) || 0)));
  const y = Math.max(0, Math.min(maxH - 1, Math.round(Number(region.y) || 0)));
  const width = Math.max(0, Math.min(maxW - x, Math.round(Number(region.width) || 0)));
  const height = Math.max(0, Math.min(maxH - y, Math.round(Number(region.height) || 0)));
  if (width < 40 || height < 40) return null;
  return { x, y, width, height };
}

function mapPointFromCapture(x, y, { originX = 0, originY = 0, scaleX = 1, scaleY = 1 } = {}) {
  return {
    x: Math.round(originX + (Number(x) || 0) * scaleX),
    y: Math.round(originY + (Number(y) || 0) * scaleY),
  };
}

module.exports = {
  defaultExcludedApps,
  pacingTable,
  createRevisionGuard,
  isActionAllowedInGuideMode,
  normalizeExcludedApps,
  isExcludedWindow,
  pacingDelayMs,
  normalizeRegion,
  mapPointFromCapture,
};
