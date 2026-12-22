// Offline OCR wrapper for SkyMate.
// Uses built-in Windows Media OCR (scripts/ocr.ps1) with zero external downloads.

const { execFile } = require("node:child_process");
const path = require("node:path");

function extractTextFromImage(imagePath) {
  if (process.platform !== "win32") {
    return Promise.resolve({ ok: false, text: "", error: "Built-in OCR currently supports Windows 10/11." });
  }
  const scriptPath = path.join(__dirname, "..", "scripts", "ocr.ps1");
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-ImagePath", String(imagePath)],
      { windowsHide: true, timeout: 15000 },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, text: "", error: err.message });
        } else {
          resolve({ ok: true, text: String(stdout || "").trim() });
        }
      }
    );
  });
}

module.exports = { extractTextFromImage };
