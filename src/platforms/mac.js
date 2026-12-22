// macOS platform adapter using open, osascript, and screencapture.

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { shell } = require("electron");

function run(cmd, args, timeout = 10000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message || `${cmd} failed`).trim()));
      else resolve(stdout.trim());
    });
  });
}

const macAppNames = {
  notepad: "TextEdit",
  chrome: "Google Chrome",
  calc: "Calculator",
  explorer: "Finder",
  "ms-settings:": "System Settings",
  code: "Visual Studio Code",
  terminal: "Terminal",
};

async function openApp(appName) {
  const mapped = macAppNames[String(appName).toLowerCase()] || appName;
  await run("open", ["-a", mapped]);
}

async function openUrl(url) {
  await shell.openExternal(url);
}

async function typeText(text) {
  const escaped = String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  await run("osascript", ["-e", `tell application "System Events" to keystroke "${escaped}"`]);
}

async function sendKeys(keys) {
  const map = {
    "^c": `keystroke "c" using command down`,
    "^v": `keystroke "v" using command down`,
    "^z": `keystroke "z" using command down`,
    "^s": `keystroke "s" using command down`,
    "^t": `keystroke "t" using command down`,
    "^w": `keystroke "w" using command down`,
    "{ENTER}": `key code 36`,
    "{VOLUME_UP}": `set volume output volume ((output volume of (get volume settings)) + 10)`,
    "{VOLUME_DOWN}": `set volume output volume ((output volume of (get volume settings)) - 10)`,
    "{VOLUME_MUTE}": `set volume output muted (not (output muted of (get volume settings)))`,
  };
  const stmt = map[keys];
  if (!stmt) return;
  if (keys.startsWith("{VOLUME_")) await run("osascript", ["-e", stmt]);
  else await run("osascript", ["-e", `tell application "System Events" to ${stmt}`]);
}

async function scrollScreen(direction = "down", amount = 5) {
  const key = direction === "up" ? 126 : 125; // up/down arrow fallback
  const n = Math.max(1, Math.min(10, Number(amount) || 5));
  await run("osascript", [
    "-e",
    `tell application "System Events" to repeat ${n} times\nkey code ${key}\nend repeat`,
  ]);
}

async function mouseAction() {
  // Requires cliclick or Accessibility helper on macOS; keep graceful fallback.
  throw new Error("macOS mouse click requires Accessibility helper (cliclick).");
}

async function showDesktop() {
  await run("osascript", ["-e", `tell application "System Events" to key code 103`]);
}

async function arrangeWindow(action) {
  const target = macAppNames[String(action.target || "").toLowerCase()] || action.target;
  if (action.op === "minimize") {
    await run("osascript", [
      "-e",
      `tell application "System Events" to tell process "${target}" to set value of attribute "AXMinimized" of window 1 to true`,
    ]);
  } else if (action.op === "close") {
    await run("osascript", ["-e", `tell application "${target}" to quit`]);
  }
}

async function saveScreenshot(nativeImage) {
  const dir = path.join(os.homedir(), "Pictures", "SkyMate");
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `skymate-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
  fs.writeFileSync(filePath, nativeImage.toPNG());
  return filePath;
}

async function getCursorPos() {
  return { x: 0, y: 0 };
}

module.exports = {
  openApp,
  openUrl,
  mouseAction,
  scrollScreen,
  sendKeys,
  typeText,
  showDesktop,
  saveScreenshot,
  getCursorPos,
  arrangeWindow,
};
