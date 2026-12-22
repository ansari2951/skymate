// Windows OS automation using PowerShell + Win32 user32.dll.
// Zero native npm compilation required.

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { shell } = require("electron");

function runPowerShell(script, timeout = 10000) {
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { windowsHide: true, timeout },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || err.message || "PowerShell error").trim()));
        } else {
          resolve(stdout.trim());
        }
      }
    );
  });
}

function escapePsSingle(str) {
  return String(str).replace(/'/g, "''");
}

function escapeSendKeys(text) {
  // Escape SendKeys special characters: + ^ % ~ ( ) { } [ ]
  return String(text).replace(/([+^%~(){}[\]])/g, "{$1}");
}

async function openApp(appName) {
  const safe = escapePsSingle(appName);
  try {
    await runPowerShell(`Start-Process -FilePath '${safe}'`);
  } catch {
    await runPowerShell(`cmd.exe /c start "" "${safe.replace(/"/g, "")}"`);
  }
}

async function openUrl(url) {
  await shell.openExternal(url);
}

async function mouseAction({ type, x, y }) {
  const hasCoords = Number.isFinite(Number(x)) && Number.isFinite(Number(y));
  const moveLine = hasCoords ? `[WinMouse]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}) | Out-Null;` : "";

  let flags = "0x0002; [WinMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)"; // left down/up
  let repeat = 1;
  if (type === "right_click" || type === "right_click_here") {
    flags = "0x0008; [WinMouse]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)";
  } else if (type === "double_click" || type === "double_click_here") {
    repeat = 2;
  }

  const clickCalls = Array.from({ length: repeat })
    .map(() => `[WinMouse]::mouse_event(${flags}); Start-Sleep -Milliseconds 60;`)
    .join(" ");

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
}
"@
${moveLine}
Start-Sleep -Milliseconds 40;
${clickCalls}
`;
  await runPowerShell(script);
}

async function scrollScreen(direction = "down", amount = 5) {
  const delta = (direction === "up" ? 1 : -1) * 120 * Math.max(1, Math.min(20, Number(amount) || 5));
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinScroll {
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
}
"@
[WinScroll]::mouse_event(0x0800, 0, 0, ${delta}, [UIntPtr]::Zero);
`;
  await runPowerShell(script);
}

async function sendKeys(keys) {
  const mediaVks = {
    "{VOLUME_MUTE}": 0xAD,
    "{VOLUME_DOWN}": 0xAE,
    "{VOLUME_UP}": 0xAF,
  };
  if (Object.hasOwn(mediaVks, keys)) {
    const vk = mediaVks[keys];
    await runPowerShell(`
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
[WinKey]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero);
[WinKey]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero);
`);
    return;
  }
  const safe = escapePsSingle(keys);
  await runPowerShell(`
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${safe}')
`);
}

async function typeText(text) {
  const escaped = escapeSendKeys(text);
  await sendKeys(escaped);
}

async function showDesktop() {
  await runPowerShell(`(New-Object -ComObject Shell.Application).ToggleDesktop()`);
}

async function saveScreenshot(nativeImage) {
  const dir = path.join(os.homedir(), "Pictures", "SkyMate");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(dir, `skymate-${stamp}.png`);
  fs.writeFileSync(filePath, nativeImage.toPNG());
  return filePath;
}

async function getCursorPos() {
  const out = await runPowerShell(`
Add-Type -AssemblyName System.Windows.Forms
$p = [System.Windows.Forms.Cursor]::Position
"$($p.X),$($p.Y)"
`);
  const [x, y] = out.split(",").map(Number);
  return { x: x || 0, y: y || 0 };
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
  escapeSendKeys,
};
