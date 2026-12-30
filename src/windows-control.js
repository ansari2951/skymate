// Windows OS automation using PowerShell + Win32 user32.dll.
// Zero native npm compilation required.

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { shell } = require("electron");
const { createPsDaemon } = require("./ps-daemon");

const daemon = createPsDaemon();

function warmup() {
  return daemon.start();
}

function shutdown() {
  daemon.stop();
}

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
  if (daemon.isReady || process.platform === "win32") {
    try {
      await daemon.call("click", {
        kind: type,
        x: hasCoords ? Math.round(x) : null,
        y: hasCoords ? Math.round(y) : null,
      });
      return;
    } catch {
      // Fallback below
    }
  }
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
  if (process.platform === "win32") {
    try {
      await daemon.call("scroll", { delta });
      return;
    } catch {
      // Fallback below
    }
  }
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
    try {
      await daemon.call("vk", { vk });
      return;
    } catch {
      // Fallback below
    }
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
  try {
    await daemon.call("keys", { keys });
    return;
  } catch {
    // Fallback below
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
  try {
    await daemon.call("desktop");
    return;
  } catch {
    await runPowerShell(`(New-Object -ComObject Shell.Application).ToggleDesktop()`);
  }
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
  try {
    const out = await daemon.call("cursor");
    const [x, y] = String(out).split(",").map(Number);
    return { x: x || 0, y: y || 0 };
  } catch {
    const out = await runPowerShell(`
Add-Type -AssemblyName System.Windows.Forms
$p = [System.Windows.Forms.Cursor]::Position
"$($p.X),$($p.Y)"
`);
    const [x, y] = out.split(",").map(Number);
    return { x: x || 0, y: y || 0 };
  }
}

async function arrangeWindow(action) {
  const { op, target, secondTarget } = action;
  try {
    await daemon.call("arrange", { mode: op, target: target || "", secondTarget: secondTarget || "" });
    return;
  } catch (err) {
    if (String(err.message || "").includes("Window nahi mili")) throw err;
    // Fallback below
  }
  const safeTarget = escapePsSingle(target || "");
  const safeSecond = escapePsSingle(secondTarget || "");

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinTile {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@
Add-Type -AssemblyName System.Windows.Forms
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
function Find-AppWindow([string]$name) {
  if (-not $name) { return $null }
  $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$name*" -or $_.MainWindowTitle -like "*$name*") }
  if ($procs) { return ($procs | Select-Object -First 1) }
  return $null
}
$op = '${escapePsSingle(op)}'
if ($op -eq 'side_by_side') {
  $p1 = Find-AppWindow '${safeTarget}'
  $p2 = Find-AppWindow '${safeSecond}'
  $half = [int]($wa.Width / 2)
  if ($p1) {
    [WinTile]::ShowWindow($p1.MainWindowHandle, 9) | Out-Null
    [WinTile]::MoveWindow($p1.MainWindowHandle, $wa.X, $wa.Y, $half, $wa.Height, $true) | Out-Null
  }
  if ($p2) {
    [WinTile]::ShowWindow($p2.MainWindowHandle, 9) | Out-Null
    [WinTile]::MoveWindow($p2.MainWindowHandle, $wa.X + $half, $wa.Y, $half, $wa.Height, $true) | Out-Null
  }
  if (-not $p1 -and -not $p2) { throw 'Window nahi mili' }
  exit 0
}
$p = Find-AppWindow '${safeTarget}'
if (-not $p) { throw "Window nahi mili: ${safeTarget}" }
$h = $p.MainWindowHandle
$half = [int]($wa.Width / 2)
switch ($op) {
  'left'     { [WinTile]::ShowWindow($h, 9) | Out-Null; [WinTile]::MoveWindow($h, $wa.X, $wa.Y, $half, $wa.Height, $true) | Out-Null; [WinTile]::SetForegroundWindow($h) | Out-Null }
  'right'    { [WinTile]::ShowWindow($h, 9) | Out-Null; [WinTile]::MoveWindow($h, $wa.X + $half, $wa.Y, $half, $wa.Height, $true) | Out-Null; [WinTile]::SetForegroundWindow($h) | Out-Null }
  'maximize' { [WinTile]::ShowWindow($h, 3) | Out-Null; [WinTile]::SetForegroundWindow($h) | Out-Null }
  'minimize' { [WinTile]::ShowWindow($h, 6) | Out-Null }
  'restore'  { [WinTile]::ShowWindow($h, 9) | Out-Null; [WinTile]::SetForegroundWindow($h) | Out-Null }
  'close'    { [WinTile]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
}
`;
  await runPowerShell(script);
}

async function getBatteryStatus() {
  const out = await runPowerShell(`
$b = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $b) { Write-Output 'Desktop PC (no battery detected)'; exit 0 }
$status = if ($b.BatteryStatus -eq 2) { 'charging' } else { 'on battery' }
Write-Output "Battery: $($b.EstimatedChargeRemaining)% ($status)"
`);
  return out || "Battery status unavailable.";
}

async function getWifiStatus() {
  const out = await runPowerShell(`
$w = netsh wlan show interfaces | Select-String -Pattern 'State|SSID|Signal' | Select-Object -First 3
if ($w) { ($w | ForEach-Object { $_.Line.Trim() }) -join ' · ' } else { Write-Output 'Wi-Fi info unavailable (Ethernet or disconnected).' }
`);
  return out || "Wi-Fi status unavailable.";
}

async function lockScreen() {
  await runPowerShell(`rundll32.exe user32.dll,LockWorkStation`);
}

async function waitForWindow(target, timeoutMs = 3500) {
  if (process.platform !== "win32" || !target) return false;
  try {
    await daemon.call("waitwin", { target: String(target), timeoutMs }, timeoutMs + 1500);
    return true;
  } catch {
    return false;
  }
}

async function getActiveWindowTitle() {
  if (process.platform !== "win32") return "";
  try {
    return String(await daemon.call("fgtitle", {}, 1500) || "").trim();
  } catch {
    // Cold fallback if daemon isn't ready yet
  }
  try {
    return await runPowerShell(`
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class SkyFGTitle {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
}
"@
$h = [SkyFGTitle]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[void][SkyFGTitle]::GetWindowText($h, $sb, 256)
$sb.ToString()
`, 4000);
  } catch {
    return "";
  }
}

async function speakAsync(text, rate = 1) {
  if (process.platform !== "win32" || !text) return false;
  try {
    await daemon.call("speak", { text: String(text), rate: Number(rate) || 1 }, 2000);
    return true;
  } catch {
    return false;
  }
}

async function stopSpeakingFast() {
  if (process.platform !== "win32") return false;
  try {
    await daemon.call("stopspeak", {}, 1500);
    return true;
  } catch {
    return false;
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
  escapeSendKeys,
  arrangeWindow,
  getBatteryStatus,
  getWifiStatus,
  lockScreen,
  waitForWindow,
  getActiveWindowTitle,
  speakAsync,
  stopSpeakingFast,
  warmup,
  shutdown,
};
