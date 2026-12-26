// SkyMate System Doctor (src/doctor.js)
// Read-only health check inspired by Open Skydive's doctor tool.
// NEVER captures the screen or prints API keys / secrets.

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { providerIds } = require("./providers");
const { createPsDaemon } = require("./ps-daemon");
const pkg = require("../package.json");

const rootDir = path.join(__dirname, "..");

const requiredScripts = [
  "worker.ps1",
  "wake.ps1",
  "dictate.ps1",
  "speak.ps1",
  "ui-controls.ps1",
  "ocr.ps1",
];

const envKeyNames = [
  "GEMINI_API_KEY",
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "GROQ_API_KEY",
  "DEEPSEEK_API_KEY",
  "MISTRAL_API_KEY",
  "AI_GATEWAY_API_KEY",
  "TRUSTEDROUTER_API_KEY",
  "SKYMATE_CUSTOM_API_KEY",
];

function checkSpeechRecognizers() {
  if (process.platform !== "win32") {
    return Promise.resolve({ available: false, cultures: [], reason: "Windows Speech is win32 only" });
  }
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Add-Type -AssemblyName System.Speech; $r = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers(); ($r | ForEach-Object { $_.Culture.Name }) -join ','",
      ],
      { windowsHide: true, timeout: 6000 },
      (err, stdout) => {
        if (err) {
          return resolve({ available: false, cultures: [], reason: "Failed to query System.Speech" });
        }
        const cultures = String(stdout || "")
          .trim()
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        resolve({ available: cultures.length > 0, cultures });
      }
    );
  });
}

function checkPowerShellScripts() {
  const dir = path.join(rootDir, "scripts");
  const scripts = {};
  let allPresent = true;
  for (const name of requiredScripts) {
    const exists = fs.existsSync(path.join(dir, name));
    scripts[name] = exists;
    if (!exists) allPresent = false;
  }
  return { allPresent, scripts };
}

function checkElectronBinary() {
  const candidates = [
    path.join(rootDir, "node_modules", "electron", "dist", "electron.exe"),
    path.join(rootDir, "node_modules", "electron", "dist", "Electron.app"),
    path.join(rootDir, "node_modules", "electron", "dist", "electron"),
  ];
  return candidates.some((p) => fs.existsSync(p));
}

function checkEnvKeys() {
  const configured = [];
  for (const name of envKeyNames) {
    if (process.env[name]) configured.push(name);
  }
  return configured;
}

function checkLocalModules() {
  const modules = [
    "./ai",
    "./brain",
    "./commands",
    "./config",
    "./context-memory",
    "./double-space",
    "./evidence",
    "./guard",
    "./hinglish",
    "./ocr",
    "./providers",
    "./ps-daemon",
    "./realtime",
    "./reminders",
    "./session-policy",
    "./task-plan",
    "./updates",
    "./workflows",
    "./accessibility",
  ];
  const failed = [];
  for (const mod of modules) {
    try {
      require(mod);
    } catch (err) {
      failed.push({ module: mod, error: err.message });
    }
  }
  return { total: modules.length, ok: failed.length === 0, failed };
}

async function checkWarmDaemon() {
  if (process.platform !== "win32") {
    return { available: false, reason: "Warm PowerShell daemon is win32 only" };
  }
  const daemon = createPsDaemon();
  try {
    const t0 = Date.now();
    const ok = await daemon.start();
    if (!ok) return { available: false, reason: "Daemon failed to become ready" };
    const warmupMs = Date.now() - t0;
    const p0 = Date.now();
    const pong = await daemon.call("ping", {}, 3000);
    const pingMs = Date.now() - p0;
    return {
      available: pong === "pong",
      warmupMs,
      pingMs,
    };
  } catch (err) {
    return { available: false, reason: err.message };
  } finally {
    daemon.stop();
  }
}

async function runDoctor({ liveChecks = true } = {}) {
  const nodeMajor = Number(process.versions.node.split(".")[0] || 0);
  const scriptStatus = checkPowerShellScripts();
  const electronInstalled = checkElectronBinary();
  const modules = checkLocalModules();
  const envKeys = checkEnvKeys();
  const speech = liveChecks
    ? await checkSpeechRecognizers()
    : { available: null, cultures: [], skipped: true };
  const daemon = liveChecks
    ? await checkWarmDaemon()
    : { available: null, skipped: true };

  const checks = [
    {
      id: "node",
      label: "Node.js runtime (>=22)",
      ok: nodeMajor >= 22,
      detail: `v${process.versions.node}`,
    },
    {
      id: "electron",
      label: "Electron binary",
      ok: electronInstalled,
      detail: electronInstalled ? "Installed" : "Run npm install",
    },
    {
      id: "modules",
      label: "Core modules load",
      ok: modules.ok,
      detail: modules.ok
        ? `${modules.total}/${modules.total} loaded`
        : `${modules.failed.length} failed`,
    },
    {
      id: "scripts",
      label: "Windows PowerShell scripts",
      ok: scriptStatus.allPresent,
      detail: `${Object.values(scriptStatus.scripts).filter(Boolean).length}/${requiredScripts.length} present`,
    },
    {
      id: "speech",
      label: "Offline Speech Recognizer",
      ok: speech.skipped ? true : speech.available,
      detail: speech.skipped
        ? "Skipped"
        : speech.available
        ? speech.cultures.join(", ")
        : speech.reason || "Not installed",
    },
    {
      id: "daemon",
      label: "Warm Win32 Worker Daemon",
      ok: daemon.skipped ? true : daemon.available,
      detail: daemon.skipped
        ? "Skipped"
        : daemon.available
        ? `Ready (warmup ${daemon.warmupMs}ms, ping ${daemon.pingMs}ms)`
        : daemon.reason || "Unavailable",
    },
    {
      id: "providers",
      label: "AI providers registry",
      ok: providerIds.length >= 11,
      detail: `${providerIds.length} providers configured (${envKeys.length} env keys detected)`,
    },
  ];

  const allOk = checks.every((c) => c.ok);
  return {
    name: "SkyMate",
    version: pkg.version,
    platform: process.platform,
    arch: process.arch,
    ok: allOk,
    checks,
    envKeysConfigured: envKeys,
    privacy: {
      screenCaptured: false,
      secretsPrinted: false,
    },
    timestamp: new Date().toISOString(),
  };
}

function formatDoctorText(report) {
  const lines = [
    `SkyMate Doctor v${report.version} (${report.platform}/${report.arch})`,
    "=".repeat(52),
  ];
  for (const c of report.checks) {
    const icon = c.ok ? "[OK]" : "[FAIL]";
    lines.push(`${icon} ${c.label}: ${c.detail}`);
  }
  lines.push("=".repeat(52));
  lines.push(report.ok ? "Status: READY (all checks passed)" : "Status: ISSUES FOUND");
  return lines.join("\n");
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const jsonMode = args.has("--json");
  const fastMode = args.has("--fast");
  runDoctor({ liveChecks: !fastMode }).then((report) => {
    console.log(jsonMode ? JSON.stringify(report, null, 2) : formatDoctorText(report));
    process.exit(report.ok ? 0 : 1);
  });
}

module.exports = {
  runDoctor,
  formatDoctorText,
  checkPowerShellScripts,
  checkLocalModules,
  checkEnvKeys,
};
