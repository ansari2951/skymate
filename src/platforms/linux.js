// Linux platform adapter using xdg-open, xdotool, wmctrl, and pactl.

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

const linuxAppNames = {
  notepad: "gedit",
  chrome: "google-chrome",
  calc: "gnome-calculator",
  explorer: "nautilus",
  code: "code",
  terminal: "x-terminal-emulator",
};

async function openApp(appName) {
  const mapped = linuxAppNames[String(appName).toLowerCase()] || appName;
  await run("sh", ["-c", `nohup ${mapped} >/dev/null 2>&1 &`]);
}

async function openUrl(url) {
  await shell.openExternal(url);
}

async function typeText(text) {
  await run("xdotool", ["type", "--delay", "12", String(text)]);
}

async function sendKeys(keys) {
  const map = {
    "^c": "ctrl+c",
    "^v": "ctrl+v",
    "^z": "ctrl+z",
    "^s": "ctrl+s",
    "^t": "ctrl+t",
    "^w": "ctrl+w",
    "{ENTER}": "Return",
  };
  if (keys === "{VOLUME_UP}") return run("pactl", ["set-sink-volume", "@DEFAULT_SINK@", "+5%"]);
  if (keys === "{VOLUME_DOWN}") return run("pactl", ["set-sink-volume", "@DEFAULT_SINK@", "-5%"]);
  if (keys === "{VOLUME_MUTE}") return run("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "toggle"]);
  if (map[keys]) await run("xdotool", ["key", map[keys]]);
}

async function scrollScreen(direction = "down", amount = 5) {
  const btn = direction === "up" ? "4" : "5";
  await run("xdotool", ["click", "--repeat", String(Math.max(1, Number(amount) || 5)), btn]);
}

async function mouseAction({ type, x, y }) {
  if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
    await run("xdotool", ["mousemove", String(Math.round(x)), String(Math.round(y))]);
  }
  const btn = type === "right_click" || type === "right_click_here" ? "3" : "1";
  const count = type === "double_click" || type === "double_click_here" ? 2 : 1;
  await run("xdotool", ["click", "--repeat", String(count), btn]);
}

async function showDesktop() {
  await run("wmctrl", ["-k", "on"]);
}

async function arrangeWindow(action) {
  if (action.op === "close") await run("wmctrl", ["-c", action.target]);
  else if (action.op === "minimize") await run("xdotool", ["getactivewindow", "windowminimize"]);
}

async function saveScreenshot(nativeImage) {
  const dir = path.join(os.homedir(), "Pictures", "SkyMate");
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `skymate-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
  fs.writeFileSync(filePath, nativeImage.toPNG());
  return filePath;
}

async function getCursorPos() {
  try {
    const out = await run("xdotool", ["getmouselocation", "--shell"]);
    const x = Number((out.match(/X=(\d+)/) || [])[1] || 0);
    const y = Number((out.match(/Y=(\d+)/) || [])[1] || 0);
    return { x, y };
  } catch {
    return { x: 0, y: 0 };
  }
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
