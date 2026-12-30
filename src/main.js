const { app, BrowserWindow, globalShortcut, ipcMain, desktopCapturer, screen, dialog, Tray, Menu, safeStorage, nativeImage, shell, clipboard, Notification, session } = require("electron");
app.commandLine?.appendSwitch?.("autoplay-policy", "no-user-gesture-required");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const { understandIntent, isConversationalFollowUp } = require("./brain");
const { needsApproval, validateAiAction, validateRouterStep } = require("./guard");
const { createConfigStore } = require("./config");
const { planNextAction, testConnection, askChat, transcribeAudioWithGemini, voiceToCommandWithGemini, routeCommandDetailed } = require("./ai");
const { listLanguages } = require("./languages");
const { searchYouTubeVideos, extractYouTubeSearchQuery } = require("./youtube");
const { callJsonModel } = require("./ai");
const {
  fetchWebpage,
  extractCompanyContacts,
  wikiResearch,
  listDirSafe,
  readFileSafe,
  writeFileSafe,
  createDirSafe,
  findFilesSafe,
  getSystemSnapshot,
  buildGmailComposeUrl,
  formatDraftCard,
  resolveSafeUserPath,
} = require("./agent-tools");
const {
  isAgentGoal,
  shouldRouteToAgentFirst,
  isDraftApprovalCommand,
  isDraftCancelCommand,
  isDraftRevisionCommand,
  runAgentLoop,
} = require("./agent");
const { FEMALE_VOICES, synthesizeFemaleVoice, cleanSpeechText } = require("./tts");
const { sendSmtpEmail } = require("./email");
const { createBrowserAgent } = require("./browser-agent");
const browserAgent = createBrowserAgent();
let ttsPlaySeq = 0;
const { createBrainMemory } = require("./brain-memory");
const { createReminderManager } = require("./reminders");
const { checkForUpdates } = require("./updates");
const { createRealtimeSession } = require("./realtime");
const { listPublicProviders, getProvider } = require("./providers");
const { getPlatformController } = require("./platforms");
const { listControls, findBestControl } = require("./accessibility");
const { createLoopGuard, redactSensitive, frameFingerprint, didFrameChange } = require("./evidence");
const { createTaskPlan } = require("./task-plan");
const {
  createRevisionGuard,
  isActionAllowedInGuideMode,
  isExcludedWindow,
  pacingDelayMs,
  normalizeRegion,
  mapPointFromCapture,
} = require("./session-policy");
const { runDoctor, formatDoctorText } = require("./doctor");
const { defaultWorkflows, parseWorkflowInvocation } = require("./workflows");
const { getPrintConfig } = require("./mcp");
const win = getPlatformController();
const pkg = require("../package.json");

let dashboardWin = null;
let barWin = null;
let overlayWin = null;
let regionWin = null;
let islandWin = null;
let coachWin = null;
let setupWin = null;
let captureRegion = null; // null = full screen; else { x, y, width, height } in logical DIP coords
let tray = null;
let configStore = null;
let wakeProc = null;
let dictateProc = null;
let speakProc = null;
let liveSession = null;
let currentTaskAbort = null;
let isRunning = false;
let memory = createBrainMemory("");
const revisionGuard = createRevisionGuard();
const activityLog = [];
const reminders = createReminderManager({
  onFire: ({ message }) => {
    const text = `Reminder: ${message}`;
    addLog("assistant", text);
    setStatus("done", text);
    speakReply(text);
    try {
      if (Notification.isSupported()) {
        new Notification({ title: "SkyMate Reminder", body: message }).show();
      }
    } catch {
      // Ignore notification errors
    }
  },
});

function emit(channel, payload) {
  for (const w of [dashboardWin, barWin, islandWin, coachWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
  }
}

function addLog(kind, text) {
  const entry = {
    time: new Date().toLocaleTimeString(),
    kind,
    text: String(text),
  };
  activityLog.unshift(entry);
  if (activityLog.length > 60) activityLog.pop();
  emit("log", entry);
}

function setStatus(state, message, extra = {}) {
  emit("status", { state, message, running: isRunning, ...extra });
}

function getAppIcon() {
  const iconPath = path.join(__dirname, "..", "assets", "icon.png");
  const img = nativeImage.createFromPath(iconPath);
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

function registerStopKey() {
  try {
    globalShortcut.register("Escape", () => stopTask());
  } catch {
    // Ignore if unavailable
  }
}

function unregisterStopKey() {
  try {
    globalShortcut.unregister("Escape");
  } catch {
    // Ignore
  }
}

async function yieldFocusToActiveApp(actionType) {
  const needsExternalFocus = [
    "scroll",
    "hotkey",
    "press",
    "type_text",
    "click",
    "double_click",
    "right_click",
    "click_here",
    "double_click_here",
    "right_click_here",
  ].includes(actionType);
  if (!needsExternalFocus) return;

  let yielded = false;
  if (barWin && !barWin.isDestroyed() && barWin.isVisible() && barWin.isFocused()) {
    barWin.hide();
    yielded = true;
  }
  if (dashboardWin && !dashboardWin.isDestroyed() && dashboardWin.isFocused()) {
    dashboardWin.blur();
    yielded = true;
  }
  if (yielded) {
    await new Promise((r) => setTimeout(r, 80));
  }
}

function createDashboard() {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.show();
    dashboardWin.focus();
    return;
  }
  dashboardWin = new BrowserWindow({
    width: 980,
    height: 670,
    minWidth: 800,
    minHeight: 540,
    title: "SkyMate — Desktop Assistant",
    icon: getAppIcon(),
    backgroundColor: "#141417",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  dashboardWin.loadFile(path.join(__dirname, "ui", "dashboard.html"));
  dashboardWin.on("close", (e) => {
    if (!app.isQuiting) {
      e.preventDefault();
      dashboardWin.hide();
    }
  });
}

function createOverlayWindow() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  overlayWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  overlayWin.setIgnoreMouseEvents(true);
  overlayWin.loadFile(path.join(__dirname, "ui", "overlay.html"));
  return overlayWin;
}

function showNumberOverlay() {
  const ov = createOverlayWindow();
  ov.showInactive();
}

function hideNumberOverlay() {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.hide();
}

function numberToPoint(n) {
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  const idx = Math.max(0, Math.min(15, Number(n) - 1));
  const row = Math.floor(idx / 4);
  const col = idx % 4;
  return {
    x: Math.round(x + ((col + 0.5) * width) / 4),
    y: Math.round(y + ((row + 0.5) * height) / 4),
  };
}

function createIslandWindow() {
  if (islandWin && !islandWin.isDestroyed()) return islandWin;
  const { width } = screen.getPrimaryDisplay().workAreaSize;
  islandWin = new BrowserWindow({
    width: 260,
    height: 48,
    x: Math.round((width - 260) / 2),
    y: 4,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  islandWin.loadFile(path.join(__dirname, "ui", "island.html"));
  return islandWin;
}

function toggleIsland() {
  const isl = createIslandWindow();
  if (isl.isVisible()) isl.hide();
  else isl.showInactive();
}

function openRegionSelector() {
  if (regionWin && !regionWin.isDestroyed()) {
    regionWin.show();
    regionWin.focus();
    return;
  }
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  regionWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  regionWin.loadFile(path.join(__dirname, "ui", "region.html"));
  regionWin.on("closed", () => { regionWin = null; });
}

function closeRegionSelector() {
  if (regionWin && !regionWin.isDestroyed()) {
    regionWin.close();
  }
  regionWin = null;
}

function clearCaptureRegion() {
  captureRegion = null;
  emit("region-updated", null);
}

function openCoachWindow() {
  if (coachWin && !coachWin.isDestroyed()) {
    coachWin.show();
    coachWin.focus();
    return;
  }
  coachWin = new BrowserWindow({
    width: 720,
    height: 520,
    title: "SkyMate Coach",
    icon: getAppIcon(),
    backgroundColor: "#141416",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  coachWin.loadFile(path.join(__dirname, "ui", "coach.html"));
}

function openSetupWindow() {
  if (setupWin && !setupWin.isDestroyed()) {
    setupWin.show();
    setupWin.focus();
    return;
  }
  setupWin = new BrowserWindow({
    width: 560,
    height: 480,
    title: "Welcome to SkyMate",
    icon: getAppIcon(),
    backgroundColor: "#141416",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  setupWin.loadFile(path.join(__dirname, "ui", "setup.html"));
}

function createFloatingBar() {
  if (barWin && !barWin.isDestroyed()) return barWin;
  const display = screen.getPrimaryDisplay().workAreaSize;
  barWin = new BrowserWindow({
    width: 600,
    height: 76,
    x: Math.round((display.width - 600) / 2),
    y: 28,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  barWin.loadFile(path.join(__dirname, "ui", "bar.html"));
  return barWin;
}

function toggleFloatingBar() {
  const bar = createFloatingBar();
  if (bar.isVisible()) {
    bar.hide();
    emit("bar-visibility", false);
  } else {
    bar.show();
    bar.focus();
    bar.webContents.send("focus-input");
    emit("bar-visibility", true);
  }
}

function createTray() {
  tray = new Tray(getAppIcon().resize({ width: 16, height: 16 }));
  tray.setToolTip("SkyMate — Ctrl+Space to open bar");
  const menu = Menu.buildFromTemplate([
    { label: "Open SkyMate Dashboard", click: () => createDashboard() },
    { label: "Toggle Floating Bar (Ctrl+Space)", click: () => toggleFloatingBar() },
    { label: "Toggle Island Status Pill", click: () => toggleIsland() },
    { label: "Select Area (Privacy Crop)", click: () => openRegionSelector() },
    { label: "Clear Selected Area", click: () => clearCaptureRegion() },
    { label: "Open Coach (Commands)", click: () => openCoachWindow() },
    { label: "Setup Wizard", click: () => openSetupWindow() },
    { label: "Run System Doctor", click: async () => {
      const report = await runDoctor({ liveChecks: true });
      addLog(report.ok ? "system" : "error", formatDoctorText(report));
      createDashboard();
    } },
    { label: "Stop Current Task (Esc)", click: () => stopTask() },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        app.isQuiting = true;
        stopWakeWord();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("double-click", () => createDashboard());
}

async function captureScreen() {
  const primary = screen.getPrimaryDisplay();
  const scaleFactor = primary.scaleFactor || 1;
  const realW = Math.round(primary.size.width * scaleFactor);
  const realH = Math.round(primary.size.height * scaleFactor);

  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: realW, height: realH },
  });
  if (!sources.length) throw new Error("Screen capture failed.");

  let img = sources[0].thumbnail;
  let originX = 0;
  let originY = 0;
  let regionRealW = realW;
  let regionRealH = realH;

  if (captureRegion) {
    const cropRect = {
      x: Math.max(0, Math.min(realW - 1, Math.round(captureRegion.x * scaleFactor))),
      y: Math.max(0, Math.min(realH - 1, Math.round(captureRegion.y * scaleFactor))),
      width: Math.max(40, Math.round(captureRegion.width * scaleFactor)),
      height: Math.max(40, Math.round(captureRegion.height * scaleFactor)),
    };
    cropRect.width = Math.min(cropRect.width, realW - cropRect.x);
    cropRect.height = Math.min(cropRect.height, realH - cropRect.y);
    if (cropRect.width >= 40 && cropRect.height >= 40) {
      img = img.crop(cropRect);
      originX = cropRect.x;
      originY = cropRect.y;
      regionRealW = cropRect.width;
      regionRealH = cropRect.height;
    }
  }

  const maxW = 1280;
  const curSize = img.getSize();
  if (curSize.width > maxW) {
    const targetH = Math.round((curSize.height / curSize.width) * maxW);
    img = img.resize({ width: maxW, height: targetH, quality: "good" });
  }
  const sz = img.getSize();
  return {
    nativeImage: img,
    jpegBase64: img.toJPEG(62).toString("base64"),
    width: sz.width,
    height: sz.height,
    originX,
    originY,
    scaleX: regionRealW / sz.width,
    scaleY: regionRealH / sz.height,
  };
}

async function askUserApproval(action, risk) {
  const parent = dashboardWin && !dashboardWin.isDestroyed() ? dashboardWin : undefined;
  const summary = [
    `Action: ${action.type}`,
    action.target ? `Target: ${action.target}` : "",
    action.text ? `Text: ${action.text}` : "",
    action.app ? `App: ${action.app}` : "",
    action.url ? `URL: ${action.url}` : "",
    action.reason ? `Reason: ${action.reason}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const { response } = await dialog.showMessageBox(parent, {
    type: "warning",
    title: `SkyMate Approval (${String(risk || "action").toUpperCase()})`,
    message: "Kya SkyMate yeh action execute kare?",
    detail: summary,
    buttons: ["Allow", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  });
  return response === 0;
}

async function executeAction(action) {
  switch (action.type) {
    case "open_app":
      await win.openApp(action.app);
      return `Opened ${action.app}`;
    case "open_url": {
      await win.openUrl(action.url);
      const ytQ = extractYouTubeSearchQuery(action.url);
      if (ytQ) {
        searchYouTubeVideos(ytQ, { limit: 8 })
          .then((videos) => { if (videos.length) memory.setYouTubeResults(ytQ, videos); })
          .catch(() => {});
      }
      return `Opened ${action.url}`;
    }
    case "play_youtube": {
      const idx = Math.max(1, Math.min(10, Number(action.index) || 1));
      const query = String(action.query || "").trim();
      let videos = [];
      if (!query) {
        const cached = memory.getYouTubeResults();
        if (cached.results.length >= idx) {
          const picked = cached.results[idx - 1];
          await win.openUrl(picked.url);
          return `Ji, chala rahi hoon (#${idx}): ${picked.title}`;
        }
        if (cached.query) {
          try {
            videos = await searchYouTubeVideos(cached.query, { limit: 8 });
            if (videos.length) memory.setYouTubeResults(cached.query, videos);
          } catch {}
        } else {
          return "Pehle kisi song ka naam batayein ya YouTube pe search karein.";
        }
      } else {
        try {
          videos = await searchYouTubeVideos(query, { limit: 8 });
          if (videos.length) memory.setYouTubeResults(query, videos);
        } catch (err) {
          const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
          await win.openUrl(fallbackUrl);
          return `YouTube results khol diye (${err.message}).`;
        }
      }
      if (!videos.length) {
        const q = query || memory.lastYoutubeQuery;
        if (q) await win.openUrl(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
        return `YouTube pe "${q || "song"}" ka direct link nahi mila, search khol diya.`;
      }
      const picked = videos[idx - 1] || videos[0];
      await win.openUrl(picked.url);
      return `Ji, chala rahi hoon: ${picked.title}`;
    }
    case "click":
    case "double_click":
    case "right_click":
    case "click_here":
    case "double_click_here":
    case "right_click_here":
      await win.mouseAction(action);
      return `${action.type} done`;
    case "scroll":
      await win.scrollScreen(action.direction, action.amount || 5);
      return `Scrolled ${action.direction}`;
    case "type_text":
      await win.typeText(action.text);
      return `Typed "${action.text.slice(0, 40)}"`;
    case "hotkey":
    case "press":
      await win.sendKeys(action.keys);
      return `Pressed ${action.keys}`;
    case "show_desktop":
      await win.showDesktop();
      return "Toggled desktop";
    case "arrange_window": {
      if (action.op === "side_by_side") {
        // Smart auto-launch: if Chrome/Notepad isn't open yet, open & wait before tiling!
        const ensureOpen = async (name) => {
          if (!name) return;
          const ok = await win.waitForWindow?.(name, 250);
          if (!ok) {
            try {
              await win.openApp(name);
              await win.waitForWindow?.(name, 3500);
            } catch {
              // Keep going to arrange whichever is available
            }
          }
        };
        await ensureOpen(action.target);
        await ensureOpen(action.secondTarget);
      }
      await win.arrangeWindow(action);
      return action.label || "Window arranged";
    }
    case "show_numbers":
      showNumberOverlay();
      return "Numbered badges shown (1-16)";
    case "hide_numbers":
      hideNumberOverlay();
      return "Numbered badges hidden";
    case "select_region":
      openRegionSelector();
      return "Screen area selector khol diya — drag karke area select karo.";
    case "clear_region":
      clearCaptureRegion();
      return "Full screen capture wapas active hai.";
    case "run_doctor": {
      const report = await runDoctor({ liveChecks: true });
      const text = formatDoctorText(report);
      emit("doctor-report", report);
      return text;
    }
    case "set_reminder":
      reminders.schedule({ ms: action.ms, message: action.message });
      return action.label;
    case "battery_status":
      return await win.getBatteryStatus?.() || "Battery status unavailable on this OS.";
    case "wifi_status":
      return await win.getWifiStatus?.() || "Wi-Fi status unavailable on this OS.";
    case "lock_screen":
      await win.lockScreen?.();
      return "Screen locked!";
    case "open_folder": {
      const folderPath = app.getPath(action.folder);
      await shell.openPath(folderPath);
      return `Opened ${folderPath}`;
    }
    case "latest_screenshot": {
      const dir = path.join(os.homedir(), "Pictures", "SkyMate");
      if (!fs.existsSync(dir)) return "Abhi koi screenshot save nahi hai.";
      const files = fs
        .readdirSync(dir)
        .filter((f) => /\.(png|jpg|jpeg)$/i.test(f))
        .map((f) => ({ name: f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (!files.length) return "Abhi koi screenshot save nahi hai.";
      const latest = path.join(dir, files[0].name);
      await shell.openPath(latest);
      return `Opened ${files[0].name}`;
    }
    case "clipboard_read": {
      const text = clipboard.readText().trim();
      if (!text) return "Clipboard khaali hai.";
      speakReply(text);
      return `Clipboard: ${text.slice(0, 180)}`;
    }
    case "remember_fact": {
      const saved = memory.rememberFact(action.fact, action.key);
      return saved ? `Yaad rakh liya: ${saved.text}` : "Kuch valid baat batayein jo yaad rakhni hai.";
    }
    case "forget_fact": {
      const res = memory.forgetFact(action.query);
      return res.removed > 0
        ? `Memory se ${res.removed} item hata diya.`
        : `Memory mein "${action.query}" se milta-julta kuch nahi mila.`;
    }
    case "list_memory":
      return memory.formatMemoryReply();
    case "clear_memory":
      memory.clear("all");
      return "Saari long-term memory clear kar di gayi hai.";
    case "teach_alias": {
      const saved = memory.teachAlias(action.phrase, action.command);
      return saved
        ? `Naya shortcut sikh liya: "${saved.phrase}" -> "${saved.command}"`
        : "Shortcut save nahi ho saka — sahi phrase aur command batayein.";
    }
    case "clipboard_ai": {
      const text = clipboard.readText().trim();
      if (!text) return "Clipboard khaali hai. Pehle koi text copy karo!";
      const cfg = configStore.getPublic();
      const apiKey = configStore.getApiKey(cfg.provider);
      const snap = memory.buildContextSnapshot();
      const ans = await askChat({
        provider: cfg.provider,
        apiKey,
        model: cfg.models[cfg.provider],
        customBaseUrl: cfg.customBaseUrl,
        prompt: `${action.prompt}\n\nClipboard text:\n${text.slice(0, 4000)}`,
        history: snap.chatTurns,
        memoryFacts: snap.facts,
        localTime: snap.localTime,
        language: cfg.language,
      });
      return ans;
    }
    case "ai_chat": {
      const cfg = configStore.getPublic();
      const apiKey = configStore.getApiKey(cfg.provider);
      const snap = memory.buildContextSnapshot();
      const ans = await askChat({
        provider: cfg.provider,
        apiKey,
        model: cfg.models[cfg.provider],
        customBaseUrl: cfg.customBaseUrl,
        prompt: action.prompt,
        history: snap.chatTurns,
        memoryFacts: snap.facts,
        localTime: snap.localTime,
        language: cfg.language,
      });
      return ans;
    }
    case "click_number": {
      hideNumberOverlay();
      await new Promise((r) => setTimeout(r, 120));
      const pt = numberToPoint(action.number);
      await win.mouseAction({ type: "click", x: pt.x, y: pt.y });
      return `Clicked badge ${action.number} (${pt.x}, ${pt.y})`;
    }
    case "screenshot": {
      const wasBarVisible = barWin && !barWin.isDestroyed() && barWin.isVisible();
      if (wasBarVisible) barWin.hide();
      await new Promise((r) => setTimeout(r, 150));
      const shot = await captureScreen();
      if (wasBarVisible) barWin.show();
      const savedPath = await win.saveScreenshot(shot.nativeImage);
      return `Screenshot saved: ${savedPath}`;
    }
    case "wait":
      await new Promise((r) => setTimeout(r, Math.min(4000, Math.max(100, Number(action.ms) || 600))));
      return "Waited";
    case "done":
      return action.reply || "Done!";
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

function cleanTextForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function stopSpeaking() {
  ttsPlaySeq += 1;
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send("stop-tts-audio");
  }
  if (process.platform === "win32" && typeof win.stopSpeakingFast === "function") {
    win.stopSpeakingFast().catch(() => {});
  }
  if (speakProc) {
    try { speakProc.kill(); } catch {}
    speakProc = null;
  }
}

function speakOfflineFemale(clean, rate) {
  if (process.platform !== "win32" || !clean) return;
  if (typeof win.speakAsync === "function") {
    win.speakAsync(clean, rate).then((ok) => {
      if (!ok) {
        const scriptPath = path.join(__dirname, "..", "scripts", "speak.ps1");
        speakProc = spawn(
          "powershell.exe",
          ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Text", clean, "-Rate", String(rate)],
          { windowsHide: true }
        );
        speakProc.on("exit", () => { speakProc = null; });
      }
    }).catch(() => {});
    return;
  }
  const scriptPath = path.join(__dirname, "..", "scripts", "speak.ps1");
  speakProc = spawn(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Text", clean, "-Rate", String(rate)],
    { windowsHide: true }
  );
  speakProc.on("exit", () => { speakProc = null; });
}

function speakReply(text) {
  const cfg = configStore?.getPublic?.();
  if (!cfg?.voiceRepliesEnabled) return;
  const clean = cleanSpeechText(text, 200);
  if (!clean) return;
  stopSpeaking();
  const mySeq = ttsPlaySeq;
  const rate = cfg.ttsRate ?? 1;
  const voice = cfg.ttsVoice || "Aoede";
  const geminiKey = configStore.getApiKey("gemini");

  // Prefer natural neural woman/girl voice (Aoede/Leda/Kore/Zephyr) via Gemini TTS!
  if (voice !== "windows_female" && geminiKey && dashboardWin && !dashboardWin.isDestroyed()) {
    synthesizeFemaleVoice({ apiKey: geminiKey, text: clean, voiceName: voice })
      .then((res) => {
        if (mySeq !== ttsPlaySeq) return; // User interrupted or stopped!
        if (res?.ok && res.base64 && dashboardWin && !dashboardWin.isDestroyed()) {
          dashboardWin.webContents.send("play-tts-audio", {
            base64: res.base64,
            mimeType: res.mimeType,
            text: clean,
            rate,
          });
        } else {
          addLog("system", `Neural voice fallback (${res?.error || "unavailable"}) -> Microsoft Zira`);
          speakOfflineFemale(clean, rate);
        }
      })
      .catch((err) => {
        if (mySeq === ttsPlaySeq) {
          addLog("system", `Neural voice error (${err.message}) -> Microsoft Zira`);
          speakOfflineFemale(clean, rate);
        }
      });
    return;
  }
  // Fallback: offline Microsoft Zira Desktop (Female)
  speakOfflineFemale(clean, rate);
}

function stopTask(silent = false) {
  revisionGuard.invalidate();
  unregisterStopKey();
  stopSpeaking();
  if (currentTaskAbort) {
    currentTaskAbort.abort();
    currentTaskAbort = null;
  }
  if (isRunning) {
    isRunning = false;
    if (!silent) {
      addLog("system", "Task ruk gaya (Stopped).");
      setStatus("idle", "Stopped");
    }
  }
}

async function executeAgentTool(action, args, sessionCfg, signal) {
  const blockedInGuide = new Set([
    "write_file", "create_dir", "open_url", "play_youtube", "open_app",
    "run_shell", "clipboard_write", "browser_click", "browser_fill",
    "desktop_click", "desktop_type", "desktop_hotkey", "desktop_scroll", "arrange_window",
  ]);
  if (sessionCfg.guideOnly && blockedInGuide.has(action)) {
    return { ok: false, error: `Guide-only mode blocked tool "${action}".` };
  }
  switch (action) {
    case "system_info": {
      const snap = getSystemSnapshot();
      let battery = "";
      let wifi = "";
      if (process.platform === "win32") {
        try { battery = await win.getBatteryStatus?.() || ""; } catch {}
        try { wifi = await win.getWifiStatus?.() || ""; } catch {}
      }
      return { ...snap, battery, wifi };
    }
    case "extract_company_contacts":
      return await extractCompanyContacts(args.urlOrDomain || args.url || args.domain || "", { signal });
    case "fetch_webpage":
      return await fetchWebpage(args.url || "", { signal });
    case "wiki_research":
      return await wikiResearch(args.query || "", { signal });
    case "list_dir":
      return listDirSafe(args.dirPath || args.path || "Downloads");
    case "find_files":
      return findFilesSafe(args.query || "", args.dirPath || "");
    case "create_dir":
      return createDirSafe(args.dirPath || args.path || "");
    case "read_file":
      return readFileSafe(args.filePath || args.path || "");
    case "write_file": {
      const target = resolveSafeUserPath(args.filePath || args.path || "");
      if (fs.existsSync(target) && sessionCfg.approvalMode !== "never") {
        const ok = await askUserApproval(
          { type: "write_file", target, reason: "Existing file overwrite confirmation" },
          "delete"
        );
        if (!ok) return { ok: false, error: "User cancelled file overwrite." };
      }
      return writeFileSafe(args.filePath || args.path || "", args.content ?? "");
    }
    case "clipboard_read":
      return { ok: true, text: clipboard.readText().trim().slice(0, 3500) };
    case "clipboard_write":
      clipboard.writeText(String(args.text || ""));
      return { ok: true, length: String(args.text || "").length };
    case "inspect_screen": {
      let fgTitle = "";
      if (process.platform === "win32" && typeof win.getActiveWindowTitle === "function") {
        try { fgTitle = await win.getActiveWindowTitle(); } catch {}
      }
      const blocked = isExcludedWindow(fgTitle, sessionCfg.excludedApps);
      if (blocked) return { ok: false, error: `Sensitive app excluded: "${blocked}"` };
      const shot = await captureScreen();
      let uiControls = [];
      if (process.platform === "win32") {
        try { uiControls = await listControls("", 2500); } catch {}
      }
      const apiKey = configStore.getApiKey(sessionCfg.provider);
      const vision = await planNextAction({
        provider: sessionCfg.provider,
        apiKey,
        model: sessionCfg.models[sessionCfg.provider],
        customBaseUrl: sessionCfg.customBaseUrl,
        goal: args.question || "Describe what is currently visible on screen and identify key buttons.",
        imageBase64: shot.jpegBase64,
        screenWidth: shot.width,
        screenHeight: shot.height,
        activeWindow: fgTitle,
        uiControls,
        language: sessionCfg.language,
        signal,
      });
      return {
        ok: true,
        activeWindow: fgTitle,
        screenSize: { width: shot.width, height: shot.height },
        controls: uiControls.slice(0, 20),
        vision,
      };
    }
    case "desktop_click": {
      let x = Number(args.x);
      let y = Number(args.y);
      if (process.platform === "win32" && args.target && (!Number.isFinite(x) || !Number.isFinite(y))) {
        const ctrls = await listControls(args.target, 2500).catch(() => []);
        const hit = findBestControl(ctrls, args.target);
        if (!hit) return { ok: false, error: `Control "${args.target}" not found on active window.` };
        x = hit.x;
        y = hit.y;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: "Need numeric x,y or matching target name." };
      const clickType = args.button === "double" ? "double_click" : args.button === "right" ? "right_click" : "click";
      const actionObj = { type: clickType, x, y, target: args.target || "" };
      const approval = needsApproval(actionObj, sessionCfg.approvalMode);
      if (approval.ask) {
        const ok = await askUserApproval(actionObj, approval.risk);
        if (!ok) return { ok: false, error: "User denied click action." };
      }
      await yieldFocusToActiveApp(clickType);
      await executeAction(actionObj);
      return { ok: true, clicked: { x, y, target: args.target || "" } };
    }
    case "desktop_type": {
      await yieldFocusToActiveApp("type_text");
      const res = await executeAction({ type: "type_text", text: String(args.text || "") });
      return { ok: true, result: res };
    }
    case "desktop_hotkey": {
      await yieldFocusToActiveApp("hotkey");
      const res = await executeAction({ type: "hotkey", keys: String(args.keys || "") });
      return { ok: true, result: res };
    }
    case "desktop_scroll": {
      await yieldFocusToActiveApp("scroll");
      const res = await executeAction({ type: "scroll", direction: args.direction || "down", amount: args.amount || 5 });
      return { ok: true, result: res };
    }
    case "arrange_window": {
      const res = await executeAction({
        type: "arrange_window",
        op: args.op || "maximize",
        target: args.target || "",
        secondTarget: args.secondTarget || "",
      });
      return { ok: true, result: res };
    }
    case "screenshot": {
      const res = await executeAction({ type: "screenshot" });
      return { ok: true, result: res };
    }
    case "save_email_draft": {
      const draft = memory.saveDraft({
        to: args.to || "",
        subject: args.subject || "",
        body: args.body || "",
        company: args.company || "",
        sourceUrl: args.sourceUrl || "",
      });
      return { ok: true, draft, status: "awaiting_approval" };
    }
    case "list_drafts":
      return { ok: true, drafts: memory.listDrafts(10) };
    case "browser_open":
      return await browserAgent.openUrl(args.url || "");
    case "browser_snapshot":
      return await browserAgent.snapshot();
    case "browser_click":
      return await browserAgent.click(args || {});
    case "browser_fill":
      return await browserAgent.fill(args || {});
    case "browser_scroll":
      return await browserAgent.scroll(args.direction || "down", args.amount || 550);
    case "open_url": {
      if (!/^https?:\/\//i.test(String(args.url || ""))) return { ok: false, error: "Only http/https URLs allowed." };
      await executeAction({ type: "open_url", url: args.url });
      return { ok: true, opened: args.url };
    }
    case "play_youtube": {
      const res = await executeAction({ type: "play_youtube", query: args.query || "", index: args.index || 1 });
      return { ok: true, result: res };
    }
    case "open_app": {
      await executeAction({ type: "open_app", app: args.app });
      return { ok: true, opened: args.app };
    }
    case "remember_fact": {
      const saved = memory.rememberFact(args.fact || "");
      return { ok: Boolean(saved), saved };
    }
    case "forget_fact": {
      const res = memory.forgetFact(args.query || "");
      return { ok: true, ...res };
    }
    case "set_reminder": {
      const ms = Math.max(1000, Math.min(24 * 60 * 60 * 1000, Number(args.ms) || 60000));
      reminders.schedule({ ms, message: args.message || "Reminder" });
      return { ok: true, ms, message: args.message || "Reminder" };
    }
    case "run_shell": {
      const cmd = String(args.command || "").trim();
      if (!cmd) return { ok: false, error: "Empty command." };
      const ok = await askUserApproval(
        { type: "run_shell", text: cmd, reason: "Agent wants to run a shell command" },
        "run"
      );
      if (!ok) return { ok: false, error: "User denied shell command." };
      return await new Promise((resolve) => {
        const { execFile } = require("node:child_process");
        execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd], { windowsHide: true, timeout: 12000 }, (err, stdout, stderr) => {
          resolve({
            ok: !err,
            stdout: redactSensitive(String(stdout || "")).slice(0, 2000),
            stderr: redactSensitive(String(stderr || err?.message || "")).slice(0, 800),
          });
        });
      });
    }
    default:
      return { ok: false, error: `Unknown agent tool: ${action}` };
  }
}

async function runAgentGoal(goal, sessionCfg, signal, myRevision) {
  const providerInfo = getProvider(sessionCfg.provider);
  const apiKey = configStore.getApiKey(sessionCfg.provider);
  if (providerInfo.requiresKey && !apiKey) {
    throw new Error(`${providerInfo.name} API key missing hai. Connections mein jaakar key add karo.`);
  }
  const snap = memory.buildContextSnapshot();
  let activeWindow = "";
  if (process.platform === "win32" && typeof win.getActiveWindowTitle === "function") {
    try { activeWindow = await win.getActiveWindowTitle(); } catch {}
  }
  addLog("system", `Agent mode started: "${goal}"`);
  const result = await runAgentLoop({
    goal,
    maxSteps: 10,
    language: sessionCfg.language,
    memoryFacts: snap.facts,
    localTime: snap.localTime,
    activeWindow,
    signal,
    callModel: ({ systemPrompt, userText, signal: s }) =>
      callJsonModel({
        provider: sessionCfg.provider,
        apiKey,
        model: sessionCfg.models[sessionCfg.provider],
        customBaseUrl: sessionCfg.customBaseUrl,
        systemPrompt,
        userText,
        temperature: 0.15,
        signal: s,
      }),
    executeTool: (action, args) => executeAgentTool(action, args, sessionCfg, signal),
    onStep: ({ step, maxSteps, action, statusMsg }) => {
      if (!revisionGuard.isCurrent(myRevision)) return;
      const msg = `Agent [${step}/${maxSteps}] ${action}: ${statusMsg}`;
      addLog("system", msg);
      setStatus("working", statusMsg || msg, { step, totalSteps: maxSteps });
    },
  });

  if (!revisionGuard.isCurrent(myRevision) || result.aborted) {
    return { ok: false, message: "Cancelled" };
  }

  const cardText = result.lastDraft ? `${result.reply}\n\n${formatDraftCard(result.lastDraft)}` : result.reply;
  memory.record({ command: redactSensitive(goal), reply: redactSensitive(result.reply) });
  addLog("assistant", cardText);
  emit("reply", { text: cardText, kind: result.lastDraft ? "draft" : "done" });
  setStatus(result.needsApproval ? "waiting" : "done", result.reply);
  speakReply(result.reply);
  isRunning = false;
  currentTaskAbort = null;
  unregisterStopKey();
  return { ok: true, mode: "agent", needsApproval: result.needsApproval };
}

async function runCommand(rawInput, preRoutedPlan = null) {
  const input = String(rawInput || "").trim();
  if (!input) return { ok: false, message: "Empty command" };

  if (/^(stop|ruko)$/i.test(input)) {
    stopTask();
    return { ok: true, message: "Stopped" };
  }

  if (isRunning) {
    addLog("system", "Mid-task revision: purana pending step cancel, nayi command apply ho rahi hai.");
    stopTask(true);
  }
  const myRevision = revisionGuard.next();
  isRunning = true;
  registerStopKey();
  currentTaskAbort = new AbortController();
  const { signal } = currentTaskAbort;
  const sessionCfg = configStore.getPublic();
  const stepSpacing = pacingDelayMs(sessionCfg.actionPacing);

  addLog("user", input);
  setStatus("working", `Soch rahi hoon: "${input}"`);

  try {
    // -1. Human-in-the-loop Email Draft Approval / Cancel / Revision state machine!
    const pendingDraft = memory.getPendingDraft();
    if (pendingDraft) {
      if (isDraftCancelCommand(input)) {
        memory.resolvePendingDraft("cancelled");
        const msg = "Draft cancel kar diya gaya.";
        addLog("assistant", msg);
        emit("reply", { text: msg, kind: "done" });
        setStatus("done", msg);
        speakReply(msg);
        isRunning = false;
        currentTaskAbort = null;
        unregisterStopKey();
        return { ok: true, mode: "draft_cancel" };
      }
      if (isDraftApprovalCommand(input)) {
        if (sessionCfg.guideOnly) {
          const msg = "Guide-only mode: Gmail compose kholna block hai. Pehle Guide-only off karein.";
          addLog("system", msg);
          setStatus("done", msg);
          speakReply(msg);
          isRunning = false;
          currentTaskAbort = null;
          unregisterStopKey();
          return { ok: false, message: msg };
        }
        const ok = sessionCfg.approvalMode === "never"
          ? true
          : await askUserApproval(
              {
                type: "open_url",
                target: `Gmail Draft -> ${pendingDraft.to || "(no recipient)"}`,
                reason: `Subject: ${pendingDraft.subject}\n\n${pendingDraft.body.slice(0, 350)}`,
              },
              "send"
            );
        if (!ok || signal.aborted || !revisionGuard.isCurrent(myRevision)) {
          if (revisionGuard.isCurrent(myRevision)) {
            const msg = "Send approval cancelled — draft abhi saved hai.";
            addLog("system", msg);
            setStatus("idle", msg);
          }
          isRunning = false;
          currentTaskAbort = null;
          unregisterStopKey();
          return { ok: false, message: "Cancelled" };
        }
        const gmailCfg = configStore.getGmailConfig();
        let msg = "";
        if (gmailCfg.ready && pendingDraft.to) {
          setStatus("working", `Email bhej rahi hoon: ${pendingDraft.to}...`);
          await sendSmtpEmail({
            user: gmailCfg.user,
            pass: gmailCfg.pass,
            to: pendingDraft.to,
            subject: pendingDraft.subject,
            body: pendingDraft.body,
          });
          memory.resolvePendingDraft("sent");
          msg = `Email ${pendingDraft.to} ko direct background mein send ho gayi!`;
          speakReply(`Email ${pendingDraft.to} ko send ho gayi.`);
        } else {
          const composeUrl = buildGmailComposeUrl(pendingDraft);
          await win.openUrl(composeUrl);
          memory.resolvePendingDraft("approved_opened");
          msg = `Approved! Gmail compose (${pendingDraft.to || "add recipient"}) pre-filled khol diya hai. (Direct auto-send ke liye Connections mein Gmail App Password add karein.)`;
          speakReply("Gmail compose khol diya hai, Send click kar dein.");
        }
        addLog("assistant", msg);
        emit("reply", { text: msg, kind: "done" });
        setStatus("done", msg);
        memory.record({ command: redactSensitive(input), reply: msg });
        isRunning = false;
        currentTaskAbort = null;
        unregisterStopKey();
        return { ok: true, mode: "draft_approved" };
      }
      if (isDraftRevisionCommand(input)) {
        const apiKey = configStore.getApiKey(sessionCfg.provider);
        setStatus("working", "Draft update kar raha hoon...");
        const raw = await callJsonModel({
          provider: sessionCfg.provider,
          apiKey,
          model: sessionCfg.models[sessionCfg.provider],
          customBaseUrl: sessionCfg.customBaseUrl,
          systemPrompt: 'Revise the email draft per user instruction. Return ONLY JSON: {"to":"...","subject":"...","body":"...","reply":"short summary"}',
          userText: `Current draft:\n${JSON.stringify(pendingDraft)}\n\nUser instruction: ${input}`,
          temperature: 0.25,
          signal,
        });
        const patch = JSON.parse(String(raw || "{}").replace(/```(?:json)?|```/gi, "").trim());
        const updated = memory.updatePendingDraft(patch);
        const card = `${patch.reply || "Draft update kar diya."}\n\n${formatDraftCard(updated)}`;
        addLog("assistant", card);
        emit("reply", { text: card, kind: "draft" });
        setStatus("waiting", patch.reply || "Draft updated — approve karke bhejein.");
        speakReply(patch.reply || "Draft update kar diya, dekh kar batayein.");
        memory.record({ command: redactSensitive(input), reply: patch.reply || "Draft updated" });
        isRunning = false;
        currentTaskAbort = null;
        unregisterStopKey();
        return { ok: true, mode: "draft_revised" };
      }
    }

    // 0. Resolve natural follow-ups from conversation memory ("usme lofi search karo", "isko left side laga do")
    let resolvedInput = memory.resolveFollowUp(input);
    if (resolvedInput !== input) {
      addLog("system", `Context: "${resolvedInput}"`);
    }

    // 0a. Autonomous ReAct Agent Mode (research, company emails, outreach drafts, local files!)
    if (preRoutedPlan?.steps?.some((s) => s.type === "use_agent")) {
      const agStep = preRoutedPlan.steps.find((s) => s.type === "use_agent");
      return await runAgentGoal(agStep.goal || resolvedInput, sessionCfg, signal, myRevision);
    }
    if (isAgentGoal(resolvedInput)) {
      return await runAgentGoal(resolvedInput, sessionCfg, signal, myRevision);
    }

    // 0b. Expand parameterized workflows ("workflow yt_search lofi music")
    const savedWorkflows = sessionCfg.workflows || defaultWorkflows;
    const wfMatch = parseWorkflowInvocation(resolvedInput, savedWorkflows);
    if (wfMatch && !wfMatch.found) {
      throw new Error(`Workflow nahi mila: "${wfMatch.requestedId}". Tasks tab mein available workflows dekhein.`);
    }
    let localActions = wfMatch?.found
      ? wfMatch.expandedSteps.flatMap((stepText) => understandIntent(stepText) || [])
      : understandIntent(resolvedInput);
    if (wfMatch?.found) {
      addLog("system", `Workflow "${wfMatch.workflow.name}" (${wfMatch.expandedSteps.length} steps)`);
    }

    // 0b-2. Universal Agent-First routing!
    // Only tiny 0ms reflexes stay local; ANY open-ended, complex, or multi-step goal goes to the 30+ tool ReAct Agent!
    if (!wfMatch?.found && shouldRouteToAgentFirst(resolvedInput, localActions, { agentFirstMode: sessionCfg.agentFirstMode !== false })) {
      return await runAgentGoal(resolvedInput, sessionCfg, signal, myRevision);
    }

    // 0c. Handle repeat_last cleanly without recursion
    if (localActions?.length === 1 && localActions[0].type === "repeat_last") {
      if (localActions[0].kind === "reply") {
        localActions = [{
          type: "done",
          reply: memory.lastReply || "Abhi tak koi pichla jawab nahi hai.",
          label: memory.lastReply || "Abhi tak koi pichla jawab nahi hai.",
        }];
      } else if (memory.lastCommand) {
        addLog("system", `Repeating: "${memory.lastCommand}"`);
        resolvedInput = memory.lastCommand;
        localActions = understandIntent(memory.lastCommand) || [];
      } else {
        localActions = [{ type: "done", reply: "Abhi koi pichli command save nahi hai." }];
      }
    }

    // 0d. Instant multi-turn follow-up chat ("ek example do", "short mein batao", "translate karo")
    if ((!localActions || localActions.length === 0) && isConversationalFollowUp(resolvedInput, memory.lastReply)) {
      localActions = [{ type: "ai_chat", prompt: resolvedInput, label: "Pichli baat ke hisaab se jawab taiyar kar raha hoon..." }];
    }

    // 1b. If offline Brain didn't match, use pre-routed single-call voice plan OR run Smart Router v3.1!
    if (!localActions || localActions.length === 0) {
      const cfg = configStore.getPublic();
      const providerInfo = getProvider(cfg.provider);
      const apiKey = configStore.getApiKey(cfg.provider);
      if (preRoutedPlan || !providerInfo.requiresKey || apiKey) {
        if (!preRoutedPlan) setStatus("working", "Soch rahi hoon...");
        try {
          let planRes = preRoutedPlan;
          if (!planRes) {
            const snap = memory.buildContextSnapshot();
            let activeWindow = "";
            if (process.platform === "win32" && typeof win.getActiveWindowTitle === "function") {
              try { activeWindow = await win.getActiveWindowTitle(); } catch {}
            }
            const clipText = (() => { try { return clipboard.readText().trim(); } catch { return ""; } })();
            planRes = await routeCommandDetailed({
              provider: cfg.provider,
              apiKey,
              model: cfg.models[cfg.provider],
              customBaseUrl: cfg.customBaseUrl,
              command: resolvedInput,
              history: snap.recentHistory,
              memoryFacts: snap.facts,
              aliases: snap.aliases,
              workflows: savedWorkflows,
              activeWindow,
              clipboardInfo: { hasText: Boolean(clipText), length: clipText.length },
              localTime: snap.localTime,
              lastReply: snap.lastReply,
              language: cfg.language,
              signal,
            });
          }
          if (signal.aborted || !revisionGuard.isCurrent(myRevision)) {
            return { ok: false, message: "Cancelled" };
          }
          if (planRes.thought) {
            addLog("system", `Brain (${planRes.intent}): ${planRes.thought}`);
          }
          const rawSteps = Array.isArray(planRes.steps) ? planRes.steps : [];
          if (rawSteps.some((s) => s.type === "use_agent")) {
            const agStep = rawSteps.find((s) => s.type === "use_agent");
            return await runAgentGoal(agStep.goal || resolvedInput, sessionCfg, signal, myRevision);
          }
          if (rawSteps.length > 0 && !rawSteps.some((s) => s.type === "need_screen")) {
            const expanded = [];
            for (const step of rawSteps) {
              const v = validateRouterStep(step);
              if (!v.valid) {
                addLog("system", `Router step blocked: ${v.error}`);
                continue;
              }
              if (step.type === "run_workflow" && step.workflowId) {
                const wfCmd = `workflow ${step.workflowId}${step.args ? ` ${step.args}` : ""}`;
                const inv = parseWorkflowInvocation(wfCmd, savedWorkflows);
                if (inv?.found) {
                  const wfSteps = inv.expandedSteps.flatMap((t) => understandIntent(t) || []);
                  expanded.push(...wfSteps);
                }
              } else {
                expanded.push(step);
              }
            }
            if (expanded.length > 0) localActions = expanded;
          }
        } catch (routeErr) {
          if (routeErr.name === "AbortError") return { ok: false, message: "Cancelled" };
          addLog("system", `Smart router fallback: ${routeErr.message}`);
        }
      }
    }

    if (localActions && localActions.length > 0) {
      let prevType = null;
      const total = localActions.length;
      const plan = createTaskPlan(input, localActions.map((a) => a.label || a.type));
      let lastApp = null;
      let lastSite = null;
      let lastReplyText = "";
      for (let i = 0; i < total; i++) {
        const action = localActions[i];
        if (signal.aborted || !revisionGuard.isCurrent(myRevision)) {
          plan.mark(i, "skipped");
          break;
        }
        if (sessionCfg.guideOnly && !isActionAllowedInGuideMode(action)) {
          const blocked = `Guide-only mode: "${action.type}" block kar diya gaya (click/edit off hai).`;
          plan.mark(i, "skipped");
          addLog("system", blocked);
          setStatus("done", blocked);
          speakReply(blocked);
          break;
        }
        // Enforce safety approvals even on AI-routed steps (lock_screen, terminal, send/delete/pay/run)
        const stepApproval = needsApproval(action, sessionCfg.approvalMode);
        if (stepApproval.ask && ["lock_screen", "open_app", "hotkey", "press", "type_text", "open_url"].includes(action.type) && (action.risk || ["lock_screen"].includes(action.type) || /^(cmd|powershell|wt)$/i.test(action.app || "") || sessionCfg.approvalMode === "all")) {
          setStatus("waiting", `Approval chahiye: ${stepApproval.risk}`);
          const allowed = await askUserApproval(action, stepApproval.risk);
          if (!allowed || signal.aborted || !revisionGuard.isCurrent(myRevision)) {
            plan.mark(i, "skipped");
            if (revisionGuard.isCurrent(myRevision)) {
              addLog("system", "Action cancel kar diya gaya.");
              setStatus("idle", "Cancelled");
            }
            break;
          }
        }
        plan.mark(i, "running");
        emit("task-plan", plan.snapshot());
        // Skip focus yield if previous step just launched a new app
        if (prevType !== "open_app" && prevType !== "open_url") {
          await yieldFocusToActiveApp(action.type);
        }
        const result = await executeAction(action);
        plan.mark(i, "done");
        emit("task-plan", plan.snapshot());
        if (action.type === "open_app") lastApp = action.name || action.app;
        if (action.type === "open_url" && /youtube\.com/i.test(action.url)) lastSite = "youtube";
        if (action.type === "open_url" && /google\.com/i.test(action.url)) lastSite = "google";
        if (action.type === "arrange_window" && action.target) lastApp = action.target;
        const msgText =
          ["battery_status", "wifi_status", "clipboard_read", "clipboard_ai", "ai_chat", "latest_screenshot", "run_doctor", "remember_fact", "forget_fact", "list_memory", "clear_memory", "teach_alias", "play_youtube", "done"].includes(action.type)
            ? result
            : action.label || result;
        lastReplyText = msgText || lastReplyText;
        addLog(["clipboard_ai", "ai_chat", "list_memory", "done"].includes(action.type) ? "assistant" : "action", msgText);
        if (["battery_status", "wifi_status", "clipboard_read", "clipboard_ai", "ai_chat", "list_memory", "remember_fact", "teach_alias", "play_youtube", "done"].includes(action.type)) {
          emit("reply", { text: msgText, kind: action.type });
        }
        setStatus("done", action.type === "run_doctor" ? "System Doctor complete (Activity dekhein)" : msgText, { step: i + 1, totalSteps: total });
        if (i === total - 1 && msgText && !["clipboard_read", "run_doctor"].includes(action.type)) speakReply(msgText);
        prevType = action.type;
        if (total > 1 && i < total - 1) {
          if (action.type === "open_app" && win.waitForWindow) {
            const focused = await win.waitForWindow(action.app || action.name, 3500);
            if (!focused) await new Promise((r) => setTimeout(r, 900));
            else await new Promise((r) => setTimeout(r, 180));
          } else {
            const delayMs = action.type === "open_url" ? 1200 : stepSpacing;
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
      }
      if (revisionGuard.isCurrent(myRevision)) {
        memory.record({
          command: redactSensitive(input),
          reply: redactSensitive(lastReplyText || localActions[localActions.length - 1]?.label || "Done"),
          app: lastApp,
          site: lastSite,
        });
        isRunning = false;
        currentTaskAbort = null;
        unregisterStopKey();
      }
      return { ok: true, mode: "local" };
    }

    // 2. Fall back to Grounded & Self-Verifying AI Vision Agent loop
    const cfg = configStore.getPublic();
    const providerInfo = getProvider(cfg.provider);
    const apiKey = configStore.getApiKey(cfg.provider);
    if (providerInfo.requiresKey && !apiKey) {
      const msg = `${providerInfo.name} API key missing hai. Connections mein jaakar key add karo.`;
      addLog("error", msg);
      setStatus("error", msg);
      isRunning = false;
      currentTaskAbort = null;
      unregisterStopKey();
      return { ok: false, message: msg };
    }

    const snap = memory.buildContextSnapshot();
    const history = [...snap.recentHistory];
    const maxSteps = 10;
    const loopGuard = createLoopGuard({ maxRepeats: 2 });
    let lastCursor = null;
    let prevShotFp = "";
    let prevTitle = "";
    let prevActionDesc = "";

    for (let step = 1; step <= maxSteps; step++) {
      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;

      // App Exclusions: never capture or send screenshots of sensitive apps
      let fgTitle = "";
      if (process.platform === "win32" && typeof win.getActiveWindowTitle === "function") {
        fgTitle = await win.getActiveWindowTitle();
        const blockedApp = isExcludedWindow(fgTitle, cfg.excludedApps);
        if (blockedApp) {
          const msg = `Blocked · Sensitive app excluded: "${blockedApp}" (screenshot upload rok diya).`;
          addLog("system", msg);
          setStatus("error", msg);
          speakReply(msg);
          break;
        }
      }

      // Takeover protection: if user moved the mouse significantly after SkyMate acted, pause safely.
      if (lastCursor && process.platform === "win32") {
        try {
          const cur = await win.getCursorPos();
          const dist = Math.hypot(cur.x - lastCursor.x, cur.y - lastCursor.y);
          if (dist > 45) {
            const pauseMsg = "Paused · Aap ne mouse control le liya.";
            addLog("system", pauseMsg);
            setStatus("idle", pauseMsg);
            speakReply(pauseMsg);
            break;
          }
        } catch {
          // Ignore cursor read errors
        }
      }

      setStatus("working", `Screen dekh rahi hoon (step ${step}/${maxSteps})...`, { step, totalSteps: maxSteps });

      const shot = await captureScreen();
      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;

      // Zero-extra-latency post-action visual verification comparing current frame vs previous frame!
      const curShotFp = frameFingerprint(shot.jpegBase64);
      let lastVerification = "";
      if (prevActionDesc) {
        const changed = didFrameChange(prevShotFp, curShotFp);
        const titleChanged = Boolean(fgTitle && prevTitle && fgTitle !== prevTitle);
        if (changed || titleChanged) {
          lastVerification = `Previous action "${prevActionDesc}" SUCCEEDED (screenChanged=${changed}, window="${prevTitle || "?"}" -> "${fgTitle || "?"}").`;
        } else {
          lastVerification = `WARNING: Previous action "${prevActionDesc}" produced NO visible screen or title change! Do NOT repeat the exact same click; pick another control, scroll, or hotkey.`;
          addLog("system", `Verify: "${prevActionDesc}" se screen change nahi hua — AI strategy badal raha hai.`);
        }
      }

      // Ground Vision with live UI Automation controls (buttons, links, menus, inputs, tabs)
      let uiControls = [];
      if (process.platform === "win32") {
        try {
          uiControls = await listControls("", 2500);
        } catch {
          uiControls = [];
        }
      }
      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;

      const action = await planNextAction({
        provider: cfg.provider,
        apiKey,
        model: cfg.models[cfg.provider],
        customBaseUrl: cfg.customBaseUrl,
        goal: input,
        history,
        imageBase64: shot.jpegBase64,
        screenWidth: shot.width,
        screenHeight: shot.height,
        activeWindow: fgTitle,
        uiControls,
        lastVerification,
        memoryFacts: snap.facts,
        localTime: snap.localTime,
        language: cfg.language,
        signal,
      });

      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;

      const check = validateAiAction(action);
      if (!check.valid) throw new Error(check.error);
      if (action.thought) {
        addLog("system", `Vision thought: ${action.thought}`);
      }

      if (action.type === "done") {
        const reply = action.reply || "Kaam ho gaya!";
        memory.record({ command: redactSensitive(input), reply: redactSensitive(reply) });
        addLog("assistant", reply);
        emit("reply", { text: reply, kind: "done" });
        setStatus("done", reply);
        speakReply(reply);
        break;
      }

      if (cfg.guideOnly && !isActionAllowedInGuideMode(action)) {
        const guideMsg = action.reply || `Guide: "${action.target || action.type}" (${action.reason || "click blocked in Guide-only mode"})`;
        addLog("assistant", guideMsg);
        setStatus("done", guideMsg);
        speakReply(guideMsg);
        break;
      }

      if (["click", "double_click", "right_click"].includes(action.type)) {
        const mapped = mapPointFromCapture(action.x, action.y, shot);
        action.x = mapped.x;
        action.y = mapped.y;
      }

      // Smart UI-Automation snapping using already-fetched controls (fallback lookup if needed)
      if (
        process.platform === "win32" &&
        ["click", "double_click", "right_click"].includes(action.type) &&
        action.target
      ) {
        try {
          let hit = findBestControl(uiControls, action.target);
          if (!hit) {
            const queried = await listControls(action.target, 2500);
            hit = findBestControl(queried, action.target);
          }
          if (hit) {
            action.x = hit.x;
            action.y = hit.y;
            addLog("system", `UI Automation snapped to "${hit.name}" (${hit.x}, ${hit.y})`);
          }
        } catch {
          // Fall back to AI coordinates
        }
      }

      // Anti-loop guard: prevent repeating the exact same ineffective action indefinitely.
      const loopCheck = loopGuard.record(action);
      if (loopCheck.repeated) {
        const msg = "Paused · Same action baar-baar repeat ho raha tha, safely ruk gaya.";
        addLog("system", msg);
        setStatus("idle", msg);
        speakReply(msg);
        break;
      }

      const approval = needsApproval(action, cfg.approvalMode);
      if (approval.ask) {
        setStatus("waiting", `Approval chahiye: ${approval.risk}`);
        const allowed = await askUserApproval(action, approval.risk);
        if (!allowed || signal.aborted || !revisionGuard.isCurrent(myRevision)) {
          if (revisionGuard.isCurrent(myRevision)) {
            addLog("system", "Action cancel kar diya gaya.");
            setStatus("idle", "Cancelled");
          }
          break;
        }
      }

      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;
      await yieldFocusToActiveApp(action.type);
      if (signal.aborted || !revisionGuard.isCurrent(myRevision)) break;
      const resText = await executeAction(action);
      if (process.platform === "win32") {
        try { lastCursor = await win.getCursorPos(); } catch {}
      }
      prevShotFp = curShotFp;
      prevTitle = fgTitle;
      prevActionDesc = `${action.type}${action.target ? ` "${action.target}"` : ""}`;
      const summary = action.reply || resText;
      history.push(`${action.type} -> ${summary}`);
      addLog("action", summary);
      setStatus("working", summary);
      await new Promise((r) => setTimeout(r, stepSpacing));
    }

    if (revisionGuard.isCurrent(myRevision)) {
      isRunning = false;
      currentTaskAbort = null;
      unregisterStopKey();
    }
    return { ok: true, mode: "ai" };
  } catch (err) {
    if (revisionGuard.isCurrent(myRevision)) {
      isRunning = false;
      currentTaskAbort = null;
      unregisterStopKey();
    }
    if (err.name === "AbortError" || !revisionGuard.isCurrent(myRevision)) {
      return { ok: false, message: "Cancelled" };
    }
    const msg = err.message || String(err);
    console.error("[SkyMate]", msg);
    addLog("error", msg);
    setStatus("error", msg);
    return { ok: false, message: msg };
  }
}

function startWakeWord() {
  if (wakeProc || process.platform !== "win32") return;
  const scriptPath = path.join(__dirname, "..", "scripts", "wake.ps1");
  const customPhrase = configStore?.getPublic?.().customWakePhrase || "";
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath];
  if (customPhrase && customPhrase.toLowerCase() !== "hey skymate") {
    args.push("-CustomPhrase", customPhrase);
  }
  wakeProc = spawn("powershell.exe", args, { windowsHide: true });
  let buffer = "";
  wakeProc.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.event === "ready") {
          addLog("system", '"Hey SkyMate" wake word active hai (local).');
          emit("wake-status", { active: true });
        } else if (msg.event === "heard") {
          const text = msg.text || "";
          addLog("system", `Heard: "${text}"`);
          if (/^(hey|hi|hello|okay|ok)\s+(skymate|sky mate)$/i.test(text.trim())) {
            const bar = createFloatingBar();
            bar.show();
            bar.focus();
            emit("bar-visibility", true);
            setStatus("listening", "Sun raha hoon... Boliye!");
            // Hands-free magic: auto-start real Gemini voice recording inside the Floating Bar!
            const triggerWakeAction = () => {
              if (bar.isDestroyed()) return;
              if (configStore?.getPublic?.().keysSaved?.gemini) {
                bar.webContents.send("wake-trigger-mic");
              } else {
                bar.webContents.send("focus-input");
              }
            };
            if (bar.webContents.isLoading()) {
              bar.webContents.once("did-finish-load", triggerWakeAction);
            } else {
              triggerWakeAction();
            }
          } else {
            runCommand(text);
          }
        } else if (msg.event === "error") {
          addLog("error", `Wake word error: ${msg.message}`);
          emit("wake-status", { active: false, error: msg.message });
        }
      } catch {
        // Ignore non-JSON lines
      }
    }
  });
  wakeProc.on("exit", () => {
    wakeProc = null;
    emit("wake-status", { active: false });
  });
}

function stopWakeWord() {
  if (wakeProc) {
    wakeProc.kill();
    wakeProc = null;
    emit("wake-status", { active: false });
  }
}

function stopDictation() {
  if (dictateProc) {
    try { dictateProc.kill(); } catch {}
    dictateProc = null;
  }
}

function dictateOnce() {
  if (process.platform !== "win32") {
    return Promise.resolve({ ok: false, error: "Local dictation currently supports Windows." });
  }
  stopDictation();
  const shouldResumeWake = Boolean(wakeProc);
  if (shouldResumeWake) stopWakeWord();
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, "..", "scripts", "dictate.ps1");
    dictateProc = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      { windowsHide: true }
    );
    let buffer = "";
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      dictateProc = null;
      if (shouldResumeWake && configStore?.getPublic?.().wakeWordEnabled) {
        startWakeWord();
      }
      resolve(res);
    };

    dictateProc.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.event === "ready") {
            setStatus("listening", "Sun raha hoon... Boliye!");
          } else if (msg.event === "result") {
            finish({ ok: true, text: msg.text });
          } else if (msg.event === "empty") {
            finish({ ok: false, error: "Kuch sunai nahi diya — dobara try karo." });
          } else if (msg.event === "error") {
            finish({ ok: false, error: msg.message || "Mic error" });
          }
        } catch {
          // Ignore non-JSON output
        }
      }
    });

    dictateProc.on("error", (err) => finish({ ok: false, error: err.message }));
    dictateProc.on("exit", () => finish({ ok: false, error: "Listening cancelled." }));
  });
}

app.whenReady().then(() => {
  // Always grant local microphone access for SkyMate's own file:// renderer pages!
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    const url = wc?.getURL?.() || "";
    if (url.startsWith("file://") && (permission === "media" || permission === "audioCapture" || permission === "clipboard-read")) {
      callback(true);
      return;
    }
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => {
    const url = wc?.getURL?.() || "";
    if (url.startsWith("file://") && (permission === "media" || permission === "audioCapture" || permission === "clipboard-read")) {
      return true;
    }
    return false;
  });

  configStore = createConfigStore(app.getPath("userData"), safeStorage);
  memory = createBrainMemory(app.getPath("userData"));
  win.warmup?.().catch(() => {});
  createTray();
  createDashboard();
  createFloatingBar();

  globalShortcut.register("CommandOrControl+Space", toggleFloatingBar);

  const pubCfg = configStore.getPublic();
  if (pubCfg.floatingBarEnabled) {
    barWin.showInactive();
  }
  if (pubCfg.wakeWordEnabled) {
    startWakeWord();
  }

  ipcMain.handle("get-config", () => configStore.getPublic());
  ipcMain.handle("list-providers", () => listPublicProviders());
  ipcMain.handle("list-languages", () => listLanguages());
  ipcMain.handle("list-voices", () => FEMALE_VOICES);
  ipcMain.handle("tts-playback-failed", (_e, payload) => {
    addLog("system", `Audio playback fallback (${payload?.error || "error"}) -> Microsoft Zira`);
    if (payload?.text) speakOfflineFemale(cleanSpeechText(payload.text, 200), Number(payload.rate) || 1);
    return { ok: true };
  });
  ipcMain.handle("test-voice", async (_e, requestedVoice) => {
    const cfg = configStore.getPublic();
    const voice = requestedVoice || cfg.ttsVoice || "Aoede";
    const sample = "Assalam-o-Alaikum Faizan bhai! Alhamdulillah main bilkul theek hoon. Bataiye, InshaAllah main aapki kya madad karoon?";
    stopSpeaking();
    if (voice === "windows_female") {
      speakOfflineFemale(sample, cfg.ttsRate ?? 1);
      return { ok: true, message: "Playing Microsoft Zira (Offline Female)..." };
    }
    const geminiKey = configStore.getApiKey("gemini");
    if (!geminiKey) {
      speakOfflineFemale(sample, cfg.ttsRate ?? 1);
      return { ok: true, message: "Gemini key missing — playing Microsoft Zira (Offline Female)..." };
    }
    const res = await synthesizeFemaleVoice({ apiKey: geminiKey, text: sample, voiceName: voice });
    if (res?.ok && res.base64 && dashboardWin && !dashboardWin.isDestroyed()) {
      dashboardWin.webContents.send("play-tts-audio", {
        base64: res.base64,
        mimeType: res.mimeType,
        text: sample,
        rate: cfg.ttsRate ?? 1,
      });
      return { ok: true, message: `Playing ${res.voiceName} (${Math.round(res.base64.length / 1024)} KB · ${res.model})` };
    }
    speakOfflineFemale(sample, cfg.ttsRate ?? 1);
    return { ok: true, message: `Gemini TTS (${res?.error}) unavailable — playing Microsoft Zira instead.` };
  });
  ipcMain.handle("open-coach", () => openCoachWindow());
  ipcMain.handle("open-setup", () => openSetupWindow());
  ipcMain.handle("toggle-island", () => toggleIsland());
  ipcMain.handle("list-workflows", () => configStore.getPublic().workflows || defaultWorkflows);
  ipcMain.handle("run-doctor", async () => {
    const report = await runDoctor({ liveChecks: true });
    addLog(report.ok ? "system" : "error", formatDoctorText(report));
    emit("doctor-report", report);
    return report;
  });
  ipcMain.handle("get-mcp-config", (_e, client) => ({
    client: client || "claude",
    config: getPrintConfig(client || "claude"),
  }));
  ipcMain.handle("get-region", () => captureRegion);
  ipcMain.handle("open-region", () => openRegionSelector());
  ipcMain.handle("clear-region", () => {
    clearCaptureRegion();
    addLog("system", "Selected area clear kar diya — full screen active hai.");
    return { ok: true };
  });
  ipcMain.handle("apply-region", (_e, rect) => {
    const bounds = screen.getPrimaryDisplay().bounds;
    const normalized = normalizeRegion(rect, bounds);
    closeRegionSelector();
    if (normalized) {
      captureRegion = normalized;
      emit("region-updated", captureRegion);
      const msg = `Privacy area selected: ${captureRegion.width}×${captureRegion.height}px`;
      addLog("system", msg);
      setStatus("done", msg);
    }
    return captureRegion;
  });
  ipcMain.handle("cancel-region", () => {
    closeRegionSelector();
    return { ok: true };
  });
  ipcMain.handle("get-logs", () => activityLog);
  ipcMain.handle("clear-logs", () => {
    activityLog.length = 0;
    emit("logs-cleared", {});
    return { ok: true };
  });
  ipcMain.handle("clear-memory", () => {
    memory.clear();
    addLog("system", "Conversation memory clear kar di gayi.");
    return { ok: true };
  });
  ipcMain.handle("check-updates", async () => {
    return await checkForUpdates({ currentVersion: pkg.version });
  });
  ipcMain.handle("open-external", async (_e, url) => {
    if (typeof url === "string" && /^https:\/\//i.test(url)) {
      await shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false };
  });
  ipcMain.handle("start-live", async () => {
    const cfg = configStore.getPublic();
    const apiKey = configStore.getApiKey("gemini");
    if (!apiKey) return { ok: false, error: "Gemini API key missing hai." };
    try {
      // Check if this Gemini key has any bidiGenerateContent Live model enabled before connecting
      const checkRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if (checkRes.ok) {
        const data = await checkRes.json();
        const liveModels = (data.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("bidiGenerateContent"));
        if (!liveModels.length) {
          return {
            ok: false,
            error: "Aapki Gemini API key par Live WebSocket (bidi) model enabled nahi hai. Home ya Floating Bar ka Mic button use karein — woh Gemini Voice (Roman Urdu) se full working hai!",
          };
        }
      }
      if (liveSession) liveSession.stop();
      liveSession = createRealtimeSession({
        apiKey,
        language: cfg.language,
        onStatus: (s) => emit("live-status", { status: s }),
        onMessage: (text) => {
          addLog("assistant", text);
          setStatus("done", text);
          speakReply(text);
        },
        onError: (msg) => {
          addLog("error", `Gemini Live: ${msg}`);
          emit("live-status", { status: "error", error: msg });
        },
      });
      liveSession.start();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle("stop-live", () => {
    if (liveSession) {
      liveSession.stop();
      liveSession = null;
    }
    emit("live-status", { status: "closed" });
    return { ok: true };
  });
  ipcMain.handle("send-live", (_e, text) => {
    if (!liveSession?.active) return { ok: false };
    return { ok: liveSession.sendText(text) };
  });
  ipcMain.handle("save-config", (_e, input) => {
    const updated = configStore.saveSettings(input);
    if (typeof input.wakeWordEnabled === "boolean") {
      if (input.wakeWordEnabled) startWakeWord();
      else stopWakeWord();
    }
    if (typeof input.floatingBarEnabled === "boolean") {
      const bar = createFloatingBar();
      if (input.floatingBarEnabled) {
        bar.showInactive();
      } else {
        bar.hide();
      }
    }
    emit("config-updated", updated);
    return updated;
  });
  ipcMain.handle("test-connection", async (_e, { provider, model, customBaseUrl }) => {
    const cfg = configStore.getPublic();
    const targetProvider = provider || cfg.provider;
    const apiKey = configStore.getApiKey(targetProvider);
    const targetModel = model || cfg.models[targetProvider];
    return await testConnection({
      provider: targetProvider,
      apiKey,
      model: targetModel,
      customBaseUrl: customBaseUrl ?? cfg.customBaseUrl,
    });
  });
  ipcMain.handle("run-command", (_e, text) => runCommand(text));
  ipcMain.handle("stop-task", () => {
    stopTask();
    stopDictation();
    return { ok: true };
  });
  ipcMain.handle("dictate-once", () => dictateOnce());
  ipcMain.handle("stop-dictation", () => {
    stopDictation();
    return { ok: true };
  });
  ipcMain.handle("run-voice-command", async (_e, wavBase64) => {
    const cfg = configStore.getPublic();
    const apiKey = configStore.getApiKey("gemini");
    if (!apiKey) return { ok: false, error: "no_gemini_key" };
    stopSpeaking();
    const resumeWake = Boolean(wakeProc);
    if (resumeWake) stopWakeWord();
    setStatus("working", "Samajh rahi hoon...");
    try {
      const model = cfg.models?.gemini || "gemini-3.5-flash-lite";
      const snap = memory.buildContextSnapshot();
      let activeWindow = "";
      if (process.platform === "win32" && typeof win.getActiveWindowTitle === "function") {
        try { activeWindow = await win.getActiveWindowTitle(); } catch {}
      }
      const clipText = (() => { try { return clipboard.readText().trim(); } catch { return ""; } })();
      const planRes = await voiceToCommandWithGemini({
        apiKey,
        model,
        wavBase64,
        language: cfg.language,
        history: snap.recentHistory,
        memoryFacts: snap.facts,
        aliases: snap.aliases,
        workflows: cfg.workflows || defaultWorkflows,
        activeWindow,
        clipboardInfo: { hasText: Boolean(clipText), length: clipText.length },
        localTime: snap.localTime,
        lastReply: snap.lastReply,
      });
      if (!planRes.transcript || planRes.intent === "silent") {
        setStatus("idle", "Kuch sunai nahi diya — dobara bolo.");
        return { ok: false, error: "silent" };
      }
      await runCommand(planRes.transcript, planRes);
      return { ok: true, transcript: planRes.transcript, intent: planRes.intent };
    } catch (err) {
      setStatus("error", err.message);
      return { ok: false, error: err.message };
    } finally {
      if (resumeWake && configStore?.getPublic?.().wakeWordEnabled) startWakeWord();
    }
  });
  ipcMain.handle("transcribe-audio", async (_e, wavBase64) => {
    const cfg = configStore.getPublic();
    const apiKey = configStore.getApiKey("gemini");
    if (!apiKey) {
      return { ok: false, error: "no_gemini_key" };
    }
    const resumeWake = Boolean(wakeProc);
    if (resumeWake) stopWakeWord();
    try {
      const model = cfg.models?.gemini || "gemini-3.5-flash-lite";
      const text = await transcribeAudioWithGemini({
        apiKey,
        model,
        wavBase64,
        language: cfg.language,
      });
      if (!text) return { ok: false, error: "Kuch sunai nahi diya — dobara bolo." };
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      if (resumeWake && configStore?.getPublic?.().wakeWordEnabled) startWakeWord();
    }
  });
  ipcMain.handle("hide-bar", () => {
    if (barWin && !barWin.isDestroyed()) barWin.hide();
    emit("bar-visibility", false);
  });
  ipcMain.handle("open-dashboard", () => createDashboard());
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  stopWakeWord();
  stopDictation();
  stopSpeaking();
  reminders.clearAll();
  win.shutdown?.();
  browserAgent.close?.();
  if (liveSession) liveSession.stop();
  hideNumberOverlay();
  closeRegionSelector();
});

app.on("window-all-closed", (e) => {
  // Keep alive in tray on Windows
  if (!app.isQuiting) e.preventDefault?.();
});
