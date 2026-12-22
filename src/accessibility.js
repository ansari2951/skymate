// Cross-platform accessibility control lookup for SkyMate.
// On Windows, queries UI Automation via scripts/ui-controls.ps1 (zero native compile).

const { execFile } = require("node:child_process");
const path = require("node:path");

function findBestControl(controls, query) {
  if (!Array.isArray(controls) || !query) return null;
  const q = String(query).toLowerCase().trim();
  const exact = controls.find((c) => c.name?.toLowerCase() === q);
  if (exact) return exact;
  return controls.find((c) => c.name?.toLowerCase().includes(q)) || null;
}

function listControls(query = "") {
  if (process.platform !== "win32") return Promise.resolve([]);
  const scriptPath = path.join(__dirname, "..", "scripts", "ui-controls.ps1");
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Query", String(query || "")],
      { windowsHide: true, timeout: 8000 },
      (err, stdout) => {
        if (err) return resolve([]);
        try {
          const parsed = JSON.parse(String(stdout || "[]").trim());
          resolve(Array.isArray(parsed) ? parsed : []);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

module.exports = { findBestControl, listControls };
