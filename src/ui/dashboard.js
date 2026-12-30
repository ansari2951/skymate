const $ = (id) => document.getElementById(id);

let currentConfig = null;
let providerList = [];
let workflowList = [];
let currentRegion = null;
let allLogs = [];

const heroCopy = {
  hinglish: {
    title: "What shall we do today?",
    sub: "Speak naturally or type a task — Hindi, English, Hinglish ya Roman Urdu.",
  },
  roman_urdu: {
    title: "Aaj kya karna hai?",
    sub: "Bolein ya command likhein — Roman Urdu mein aasaan control.",
  },
  english: {
    title: "What shall we do today?",
    sub: "Speak naturally or type a task.",
  },
  hindi: {
    title: "Aaj kya kaam karein?",
    sub: "Bolein ya task type karein.",
  },
};

function applyTheme(theme) {
  let effective = theme || "dark";
  if (effective === "auto") {
    effective = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.setAttribute("data-theme", effective);
  for (const btn of document.querySelectorAll(".theme-btn")) {
    btn.classList.toggle("active", btn.dataset.themeChoice === (theme || "dark"));
  }
}

function switchTab(tabName) {
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === `tab-${tabName}`));
}

for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
}

$("mode-badge").addEventListener("click", () => switchTab("connections"));
$("footer-status").addEventListener("click", () => switchTab("activity"));

function updateHeaderAndHero() {
  if (!currentConfig) return;
  $("header-provider").value = currentConfig.provider;
  const modeMap = { matters: "Safe mode", all: "Ask all", never: "Hands-free" };
  $("mode-badge").textContent = currentConfig.guideOnly
    ? "Guide only"
    : modeMap[currentConfig.approvalMode] || "Safe mode";
  $("floating-bar-toggle").checked = currentConfig.floatingBarEnabled !== false;
  $("wake-toggle").checked = Boolean(currentConfig.wakeWordEnabled);
  $("tts-toggle").checked = currentConfig.voiceRepliesEnabled !== false;
  $("double-space-toggle").checked = Boolean(currentConfig.doubleSpaceEnabled);
  $("wake-phrase-input").value = currentConfig.customWakePhrase || "Hey SkyMate";
  $("tts-voice-select").value = currentConfig.ttsVoice || "Aoede";
  $("tts-rate-slider").value = currentConfig.ttsRate ?? 1;
  $("tts-rate-val").textContent = String(currentConfig.ttsRate ?? 1);
  if ($("gmail-user-input")) $("gmail-user-input").value = currentConfig.gmailUser || "";
  if ($("gmail-state")) $("gmail-state").textContent = currentConfig.gmailSmtpReady ? "· Connected (encrypted)" : "· Not set";
  const langLegacy = { english: "en", hindi: "hi", urdu: "ur" };
  $("lang-select").value = langLegacy[currentConfig.language] || currentConfig.language || "roman_urdu";
  if (!$("lang-select").value) $("lang-select").value = "roman_urdu";
  $("wake-quick-btn").textContent = currentConfig.wakeWordEnabled
    ? '“Hey SkyMate” active'
    : 'Enable “Hey SkyMate”';

  const copy = heroCopy[currentConfig.language] || heroCopy.hinglish;
  $("hero-title").textContent = copy.title;
  $("hero-sub").textContent = copy.sub;
  applyTheme(currentConfig.theme || "dark");
}

function populateProviders() {
  const headerSel = $("header-provider");
  const formSel = $("provider-select");
  headerSel.innerHTML = "";
  formSel.innerHTML = "";
  for (const p of providerList) {
    const o1 = document.createElement("option");
    o1.value = p.id;
    o1.textContent = p.name;
    headerSel.appendChild(o1);
    const o2 = document.createElement("option");
    o2.value = p.id;
    o2.textContent = p.name;
    formSel.appendChild(o2);
  }
}

function syncConnectionForm() {
  if (!currentConfig) return;
  const p = $("provider-select").value;
  const info = providerList.find((x) => x.id === p);
  $("model-input").value = currentConfig.models[p] || info?.defaultModel || "";
  $("custom-url-wrap").style.display = info?.isCustom ? "flex" : "none";
  $("custom-url-input").value = currentConfig.customBaseUrl || "";
  $("key-input").placeholder = info?.keyHint || "Paste API key";
  $("key-state").textContent = currentConfig.keysSaved[p]
    ? "(Saved securely)"
    : info?.isLocal
    ? "(No key required)"
    : "(Not set)";
  $("approval-select").value = currentConfig.approvalMode;
  if ($("agent-first-toggle")) $("agent-first-toggle").checked = currentConfig.agentFirstMode !== false;
  $("guide-only-toggle").checked = Boolean(currentConfig.guideOnly);
  $("pacing-select").value = currentConfig.actionPacing || "balanced";
  $("excluded-apps-input").value = (currentConfig.excludedApps || []).join(", ");
}

function renderTasks() {
  const grid = $("task-grid");
  grid.innerHTML = "";
  const tasks = currentConfig?.tasks || [];
  if (!tasks.length) {
    grid.innerHTML = `<div class="note">Abhi koi saved task nahi hai. Neeche se add karo!</div>`;
    return;
  }
  for (const t of tasks) {
    const card = document.createElement("div");
    card.className = "task-card";
    const title = document.createElement("strong");
    title.textContent = t.name;
    const cmd = document.createElement("p");
    cmd.textContent = t.command;
    const actions = document.createElement("div");
    actions.className = "task-actions";
    const run = document.createElement("button");
    run.className = "primary";
    run.textContent = "Run";
    run.onclick = () => {
      switchTab("home");
      window.awaaz.runCommand(t.command);
    };
    const del = document.createElement("button");
    del.className = "secondary";
    del.textContent = "Delete";
    del.onclick = async () => {
      const next = (currentConfig.tasks || []).filter((x) => x.id !== t.id);
      currentConfig = await window.awaaz.saveConfig({ tasks: next });
      renderTasks();
    };
    actions.append(run, del);
    card.append(title, cmd, actions);
    grid.appendChild(card);
  }
}

function renderLogs() {
  const box = $("log-box");
  const filter = ($("log-filter").value || "").toLowerCase().trim();
  box.innerHTML = "";
  const filtered = filter
    ? allLogs.filter((l) => l.text.toLowerCase().includes(filter) || l.kind.toLowerCase().includes(filter))
    : allLogs;
  if (!filtered.length) {
    box.innerHTML = `<div class="log-entry">Koi matching log nahi mila.</div>`;
    return;
  }
  for (const entry of filtered) {
    const div = document.createElement("div");
    div.className = `log-entry ${entry.kind || ""}`;
    div.innerHTML = `<span class="time">${entry.time}</span>`;
    div.appendChild(document.createTextNode(entry.text));
    box.appendChild(div);
  }
}

function updateStatus(status) {
  const wave = $("waveform");
  const el = $("live-status");
  wave.classList.toggle("active", status.state === "working" || status.state === "listening");
  el.className = "live-status";
  if (status.state === "error") el.classList.add("error");
  else if (status.state === "done") el.classList.add("ok");
  el.textContent = status.message || "";
  $("mic-state").textContent = status.state === "listening" ? "Listening..." : "Mic off";
}

function renderRegionPill(region) {
  currentRegion = region || null;
  const btn = $("area-btn");
  if (currentRegion) {
    btn.textContent = `Area ${currentRegion.width}×${currentRegion.height}`;
    btn.style.borderColor = "#52c7a4";
    btn.style.color = "#52c7a4";
    btn.title = "Privacy crop active — click to reselect, right-click to reset to full screen";
  } else {
    btn.textContent = "Full screen";
    btn.style.borderColor = "";
    btn.style.color = "";
    btn.title = "Select screen area for AI capture (privacy crop)";
  }
}

function renderDoctorReport(report) {
  const box = $("doctor-box");
  if (!report || !Array.isArray(report.checks)) return;
  box.style.display = "flex";
  box.innerHTML = "";
  const heading = document.createElement("strong");
  heading.textContent = `System Doctor v${report.version} — ${report.ok ? "ALL CHECKS OK" : "ISSUES FOUND"}`;
  heading.style.color = report.ok ? "var(--accent)" : "var(--err)";
  box.appendChild(heading);
  for (const c of report.checks) {
    const line = document.createElement("div");
    line.className = "note";
    line.textContent = `${c.ok ? "✅" : "❌"} ${c.label}: ${c.detail}`;
    box.appendChild(line);
  }
}

function renderWorkflows() {
  const grid = $("workflow-grid");
  grid.innerHTML = "";
  if (!workflowList.length) {
    grid.innerHTML = `<div class="note">Koi workflow saved nahi hai.</div>`;
    return;
  }
  for (const wf of workflowList) {
    const card = document.createElement("div");
    card.className = "task-card";
    const title = document.createElement("strong");
    title.textContent = `${wf.name} (${wf.id})`;
    const desc = document.createElement("p");
    desc.textContent = wf.steps.join(" → ");
    const argInput = document.createElement("input");
    argInput.type = "text";
    argInput.placeholder = `Args for: workflow ${wf.id} ...`;
    argInput.style.padding = "7px 9px";
    argInput.style.fontSize = "12px";
    const actions = document.createElement("div");
    actions.className = "task-actions";
    const run = document.createElement("button");
    run.className = "primary";
    run.textContent = "Run";
    run.onclick = () => {
      const arg = argInput.value.trim();
      const cmd = arg ? `workflow ${wf.id} ${arg}` : `workflow ${wf.id}`;
      switchTab("home");
      window.awaaz.runCommand(cmd);
    };
    actions.appendChild(run);
    card.append(title, desc);
    if (wf.steps.some((s) => s.includes("{{"))) card.appendChild(argInput);
    card.appendChild(actions);
    grid.appendChild(card);
  }
}

async function refreshMcpPreview() {
  const client = $("mcp-client-select").value || "claude";
  const res = await window.awaaz.getMcpConfig(client);
  $("mcp-preview").textContent = res?.config || "";
}

async function populateMicDevices() {
  const sel = $("mic-device-select");
  if (!sel || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((d) => d.kind === "audioinput");
    sel.innerHTML = `<option value="">System Default Microphone</option>`;
    for (const d of inputs) {
      const opt = document.createElement("option");
      opt.value = d.deviceId;
      opt.textContent = d.label || `Microphone (${d.deviceId.slice(0, 6)})`;
      sel.appendChild(opt);
    }
    sel.value = currentConfig?.micDeviceId || "";
  } catch {}
}

async function populateLanguages() {
  const sel = $("lang-select");
  if (!sel || !window.awaaz.listLanguages) return;
  try {
    const langs = await window.awaaz.listLanguages();
    if (!Array.isArray(langs) || !langs.length) return;
    sel.innerHTML = "";
    for (const l of langs) {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = l.label;
      sel.appendChild(opt);
    }
    if (currentConfig?.language) {
      // Map legacy saved ids ("english" -> "en", "hindi" -> "hi") cleanly
      const legacy = { english: "en", hindi: "hi", urdu: "ur" };
      sel.value = legacy[currentConfig.language] || currentConfig.language;
      if (!sel.value) sel.value = "roman_urdu";
    }
  } catch {}
}

async function populateVoices() {
  const sel = $("tts-voice-select");
  if (!sel || !window.awaaz.listVoices) return;
  try {
    const voices = await window.awaaz.listVoices();
    if (!Array.isArray(voices) || !voices.length) return;
    sel.innerHTML = "";
    for (const v of voices) {
      const opt = document.createElement("option");
      opt.value = v.id;
      opt.textContent = v.label;
      sel.appendChild(opt);
    }
    sel.value = currentConfig?.ttsVoice || "Aoede";
  } catch {}
}

async function init() {
  providerList = await window.awaaz.listProviders();
  populateProviders();
  currentConfig = await window.awaaz.getConfig();
  await populateLanguages();
  await populateVoices();
  workflowList = await window.awaaz.listWorkflows();
  renderRegionPill(await window.awaaz.getRegion());
  $("provider-select").value = currentConfig.provider;
  updateHeaderAndHero();
  syncConnectionForm();
  renderTasks();
  renderWorkflows();
  populateMicDevices().catch(() => {});
  refreshMcpPreview().catch(() => {});

  allLogs = await window.awaaz.getLogs();
  renderLogs();
}

$("open-coach-btn").addEventListener("click", () => window.awaaz.openCoach());
$("toggle-island-btn").addEventListener("click", () => window.awaaz.toggleIsland());
$("area-btn").addEventListener("click", () => window.awaaz.openRegion());
$("area-btn").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  window.awaaz.clearRegion();
});
$("mcp-client-select").addEventListener("change", () => refreshMcpPreview().catch(() => {}));
$("mcp-copy-btn").addEventListener("click", async () => {
  const text = $("mcp-preview").textContent || "";
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    $("mcp-copy-btn").textContent = "Copied!";
    setTimeout(() => { $("mcp-copy-btn").textContent = "Copy MCP Config"; }, 1400);
  } catch {
    $("mcp-copy-btn").textContent = "Copy failed";
  }
});
$("doctor-btn").addEventListener("click", async () => {
  $("doctor-btn").textContent = "Checking...";
  try {
    const report = await window.awaaz.runDoctor();
    renderDoctorReport(report);
  } finally {
    $("doctor-btn").textContent = "Run Doctor";
  }
});

// Theme buttons
for (const btn of document.querySelectorAll(".theme-btn")) {
  btn.addEventListener("click", async () => {
    const theme = btn.dataset.themeChoice;
    currentConfig = await window.awaaz.saveConfig({ theme });
    applyTheme(theme);
  });
}

$("floating-bar-toggle").addEventListener("change", async (e) => {
  currentConfig = await window.awaaz.saveConfig({ floatingBarEnabled: e.target.checked });
});

$("header-provider").addEventListener("change", async (e) => {
  currentConfig = await window.awaaz.saveConfig({ provider: e.target.value });
  $("provider-select").value = e.target.value;
  syncConnectionForm();
});

$("provider-select").addEventListener("change", syncConnectionForm);

async function submitCommand() {
  const text = $("cmd-input").value.trim();
  if (!text) return;
  $("cmd-input").value = "";
  await window.awaaz.runCommand(text);
}

$("run-btn").addEventListener("click", submitCommand);
$("cmd-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitCommand();
});
$("stop-btn").addEventListener("click", () => window.awaaz.stopTask());

for (const chip of document.querySelectorAll(".chip")) {
  chip.addEventListener("click", () => window.awaaz.runCommand(chip.dataset.cmd));
}

$("wake-quick-btn").addEventListener("click", async () => {
  const next = !currentConfig?.wakeWordEnabled;
  currentConfig = await window.awaaz.saveConfig({ wakeWordEnabled: next });
  updateHeaderAndHero();
});

// Smart Multilingual Voice Input:
//   - If Gemini key is saved: records crisp 16kHz WAV -> Gemini transcribes Roman Urdu/Hinglish/Urdu/Hindi/English accurately!
//   - Otherwise: falls back to offline Windows Speech Recognition (scripts/dictate.ps1).
const wavRecorder = window.SkyMic?.createWavRecorder?.();
let isListening = false;

async function finishWavRecording() {
  if (!wavRecorder?.active) return;
  isListening = false;
  $("mic-btn").classList.remove("listening");
  updateStatus({ state: "working", message: "Awaaz samajh raha hoon..." });
  try {
    const rec = await wavRecorder.stop();
    if (!rec || rec.silent) {
      updateStatus({ state: "error", message: "Kuch sunai nahi diya — mic ke paas dobara bolo." });
      return;
    }
    const res = await window.awaaz.runVoiceCommand(rec.wavBase64);
    if (res?.ok && res.transcript) {
      $("cmd-input").value = res.transcript;
    } else if (res?.error === "silent") {
      updateStatus({ state: "idle", message: "Kuch sunai nahi diya — mic ke paas dobara bolo." });
    } else if (res?.error === "no_gemini_key") {
      updateStatus({ state: "error", message: "Gemini API key Connections mein add karo." });
    } else if (res?.error) {
      updateStatus({ state: "error", message: res.error });
    }
  } catch (err) {
    updateStatus({ state: "error", message: `Mic error: ${err.message}` });
  }
}

$("mic-btn").addEventListener("click", async () => {
  if (isListening) {
    if (wavRecorder?.active) {
      await finishWavRecording();
    } else {
      isListening = false;
      $("mic-btn").classList.remove("listening");
      await window.awaaz.stopDictation();
      updateStatus({ state: "idle", message: "Mic off" });
    }
    return;
  }

  // Prefer Gemini multimodal audio when user has saved a Gemini API key (understands Roman Urdu!)
  if (currentConfig?.keysSaved?.gemini && wavRecorder) {
    try {
      isListening = true;
      $("mic-btn").classList.add("listening");
      updateStatus({ state: "listening", message: "Sun rahi hoon... Bol kar ruk jayein (auto-stop)" });
      await wavRecorder.start({
        maxMs: 9500,
        silenceStopMs: 1050,
        noSpeechStopMs: 4500,
        deviceId: currentConfig?.micDeviceId || "",
        onAutoStop: () => finishWavRecording(),
        onLevel: (lvl, heard) => {
          updateStatus({
            state: "listening",
            message: heard
              ? `Sun rahi hoon... (Level ${lvl}%) · Chup hote hi send ho jayega`
              : `Ji, bolna shuru karein... (Level ${lvl}%)`,
          });
        },
      });
      return;
    } catch (err) {
      isListening = false;
      $("mic-btn").classList.remove("listening");
      updateStatus({ state: "error", message: `Mic access error: ${err.message}` });
      return;
    }
  }

  isListening = true;
  $("mic-btn").classList.add("listening");
  updateStatus({ state: "listening", message: "Mic start ho raha hai (offline English)..." });
  try {
    const res = await window.awaaz.dictateOnce();
    isListening = false;
    $("mic-btn").classList.remove("listening");
    if (res?.ok && res.text) {
      $("cmd-input").value = res.text;
      await submitCommand();
    } else if (res?.error && res.error !== "Listening cancelled.") {
      updateStatus({ state: "error", message: res.error });
    } else {
      updateStatus({ state: "idle", message: "" });
    }
  } catch (err) {
    isListening = false;
    $("mic-btn").classList.remove("listening");
    updateStatus({ state: "error", message: `Mic error: ${err.message}` });
  }
});

// 6-second local microphone test
let micTestTimer = null;
$("mic-test-btn").addEventListener("click", async () => {
  if (micTestTimer) return;
  const msg = $("mic-test-msg");
  const meter = $("mic-meter");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let peak = 0;
    const started = Date.now();
    msg.textContent = "Testing... 6 seconds bolte raho";

    const tick = () => {
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const pct = Math.min(100, Math.round((avg / 100) * 100));
      if (pct > peak) peak = pct;
      meter.style.width = `${pct}%`;
      const left = Math.max(0, 6 - Math.floor((Date.now() - started) / 1000));
      if (Date.now() - started >= 6000) {
        clearInterval(micTestTimer);
        micTestTimer = null;
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
        meter.style.width = "0%";
        msg.textContent =
          peak > 8
            ? `Mic working! Peak level: ${peak}%`
            : "Mic open hua lekin awaz bohat halki thi — Windows mic settings check karo.";
      } else {
        msg.textContent = `Testing... ${left}s remaining (Peak: ${peak}%)`;
      }
    };
    micTestTimer = setInterval(tick, 90);
  } catch (err) {
    msg.textContent = `Mic error: ${err.message}`;
  }
});

// Connections save/test/clear
$("save-conn-btn").addEventListener("click", async () => {
  const provider = $("provider-select").value;
  const model = $("model-input").value.trim();
  const apiKey = $("key-input").value.trim();
  const approvalMode = $("approval-select").value;
  try {
    currentConfig = await window.awaaz.saveConfig({
      provider,
      models: { [provider]: model },
      customBaseUrl: $("custom-url-input").value.trim(),
      apiKey: apiKey || undefined,
      approvalMode,
      agentFirstMode: $("agent-first-toggle") ? $("agent-first-toggle").checked : true,
      guideOnly: $("guide-only-toggle").checked,
      actionPacing: $("pacing-select").value,
      excludedApps: $("excluded-apps-input").value,
    });
    $("key-input").value = "";
    updateHeaderAndHero();
    syncConnectionForm();
    $("conn-msg").textContent = "Settings save ho gayi!";
  } catch (err) {
    $("conn-msg").textContent = `Error: ${err.message}`;
  }
});

$("test-conn-btn").addEventListener("click", async () => {
  $("conn-msg").textContent = "Testing connection...";
  try {
    const res = await window.awaaz.testConnection({
      provider: $("provider-select").value,
      model: $("model-input").value.trim(),
      customBaseUrl: $("custom-url-input").value.trim(),
    });
    $("conn-msg").textContent = res.message;
  } catch (err) {
    $("conn-msg").textContent = `Failed: ${err.message}`;
  }
});

$("clear-key-btn").addEventListener("click", async () => {
  const provider = $("provider-select").value;
  currentConfig = await window.awaaz.saveConfig({ clearKey: provider });
  syncConnectionForm();
  $("conn-msg").textContent = `${provider} key hata di gayi.`;
});

$("tts-rate-slider").addEventListener("input", (e) => {
  $("tts-rate-val").textContent = e.target.value;
});

$("save-voice-btn").addEventListener("click", async () => {
  currentConfig = await window.awaaz.saveConfig({
    wakeWordEnabled: $("wake-toggle").checked,
    voiceRepliesEnabled: $("tts-toggle").checked,
    doubleSpaceEnabled: $("double-space-toggle").checked,
    customWakePhrase: $("wake-phrase-input").value.trim() || "Hey SkyMate",
    ttsVoice: $("tts-voice-select").value || "Aoede",
    ttsRate: Number($("tts-rate-slider").value),
    micDeviceId: $("mic-device-select").value || "",
    language: $("lang-select").value,
  });
  updateHeaderAndHero();
  $("wake-status").textContent = currentConfig.wakeWordEnabled
    ? 'Wake word: Starting “Hey SkyMate”...'
    : "Wake word: Off";
});

$("save-gmail-btn")?.addEventListener("click", async () => {
  try {
    const gmailUser = $("gmail-user-input").value.trim();
    const gmailAppPassword = $("gmail-pass-input").value.trim();
    currentConfig = await window.awaaz.saveConfig({ gmailUser, gmailAppPassword });
    $("gmail-pass-input").value = "";
    updateHeaderAndHero();
    $("gmail-msg").textContent = currentConfig.gmailSmtpReady
      ? "Gmail SMTP save ho gaya — ab approve karne par email direct background mein send hogi!"
      : "Gmail address save ho gaya (direct send ke liye 16-letter App Password bhi daalein).";
  } catch (err) {
    $("gmail-msg").textContent = `Error: ${err.message}`;
  }
});

$("clear-gmail-btn")?.addEventListener("click", async () => {
  currentConfig = await window.awaaz.saveConfig({ clearGmail: true });
  $("gmail-user-input").value = "";
  $("gmail-pass-input").value = "";
  updateHeaderAndHero();
  $("gmail-msg").textContent = "Gmail SMTP hata diya gaya (Compose fallback active).";
});

// Native neural female/girl voice audio playback (Blob URL + barge-in cancel + Zira fallback!)
let currentTtsAudio = null;
let currentTtsUrl = null;

function releaseTtsAudio() {
  if (currentTtsAudio) {
    try { currentTtsAudio.pause(); currentTtsAudio.currentTime = 0; } catch {}
    currentTtsAudio = null;
  }
  if (currentTtsUrl) {
    try { URL.revokeObjectURL(currentTtsUrl); } catch {}
    currentTtsUrl = null;
  }
}

function base64ToBlob(base64, mimeType = "audio/wav") {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

window.awaaz.onStopTtsAudio?.(() => releaseTtsAudio());
window.awaaz.onPlayTtsAudio?.(async ({ base64, mimeType, text, rate }) => {
  if (!base64) return;
  releaseTtsAudio();
  try {
    const blob = base64ToBlob(base64, mimeType || "audio/wav");
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = 1.0;
    currentTtsUrl = url;
    currentTtsAudio = audio;
    audio.onended = () => {
      if (currentTtsAudio === audio) releaseTtsAudio();
    };
    audio.onerror = () => {
      if (currentTtsAudio === audio) releaseTtsAudio();
      window.awaaz.reportTtsError?.({ error: "Audio decode/element error", text, rate });
    };
    await audio.play();
  } catch (err) {
    releaseTtsAudio();
    window.awaaz.reportTtsError?.({ error: err?.message || String(err), text, rate });
  }
});

$("test-voice-btn")?.addEventListener("click", async () => {
  const out = $("tts-test-msg");
  const voice = $("tts-voice-select")?.value || "Aoede";
  if (out) out.textContent = `Testing voice: ${voice}...`;
  try {
    const res = await window.awaaz.testVoice(voice);
    if (out) out.textContent = res?.ok ? res.message : `Error: ${res?.error || "failed"}`;
  } catch (err) {
    if (out) out.textContent = `Error: ${err.message}`;
  }
});

// Clear conversation memory
$("clear-memory-btn").addEventListener("click", async () => {
  await window.awaaz.clearMemory();
  updateStatus({ state: "done", message: "Conversation memory clear ho gayi." });
});

// Double-tap Space to toggle local Mic dictation
let lastSpaceTap = 0;
document.addEventListener("keydown", (e) => {
  if (!currentConfig?.doubleSpaceEnabled) return;
  if (e.code !== "Space") return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const now = Date.now();
  if (lastSpaceTap && now - lastSpaceTap <= 380) {
    lastSpaceTap = 0;
    e.preventDefault();
    $("mic-btn").click();
  } else {
    lastSpaceTap = now;
  }
});

// In-app Update Checker
let latestReleaseUrl = null;
$("update-btn").addEventListener("click", async () => {
  if (latestReleaseUrl) {
    await window.awaaz.openExternal(latestReleaseUrl);
    return;
  }
  $("update-btn").textContent = "Checking...";
  const res = await window.awaaz.checkUpdates();
  if (res?.updateAvailable) {
    latestReleaseUrl = res.releaseUrl;
    $("update-btn").textContent = `↓ v${res.latestVersion}`;
    $("update-btn").style.borderColor = "#52c7a4";
    $("update-btn").style.color = "#52c7a4";
    updateStatus({ state: "done", message: `Naya update available: v${res.latestVersion}! Topbar se download karo.` });
  } else {
    $("update-btn").textContent = "↓ Up to date";
    updateStatus({ state: "idle", message: res?.message || "Aap latest version use kar rahe ho!" });
  }
});

// Gemini Live real-time session toggle
let liveActive = false;
$("live-btn").addEventListener("click", async () => {
  if (liveActive) {
    await window.awaaz.stopLive();
    liveActive = false;
    $("live-btn").textContent = "Start Gemini Live";
    return;
  }
  const res = await window.awaaz.startLive();
  if (res?.ok) {
    liveActive = true;
    $("live-btn").textContent = "Stop Gemini Live";
    $("live-session-msg").textContent = "Gemini Live: Connecting...";
  } else {
    $("live-session-msg").textContent = `Gemini Live error: ${res?.error || "Failed"}`;
  }
});

window.awaaz.onLiveStatus((s) => {
  if (s.status === "connected") {
    liveActive = true;
    $("live-btn").textContent = "Stop Gemini Live";
    $("live-session-msg").textContent = "Gemini Live: Connected (live session active)";
  } else if (s.status === "error") {
    $("live-session-msg").textContent = `Gemini Live error: ${s.error || "Unknown"}`;
  } else {
    liveActive = false;
    $("live-btn").textContent = "Start Gemini Live";
    $("live-session-msg").textContent = "Gemini Live: Off";
  }
});

// Tasks
$("add-task-btn").addEventListener("click", async () => {
  const name = $("new-task-name").value.trim();
  const command = $("new-task-cmd").value.trim();
  if (!name || !command) return;
  const next = [...(currentConfig.tasks || []), { id: String(Date.now()), name, command }];
  currentConfig = await window.awaaz.saveConfig({ tasks: next });
  $("new-task-name").value = "";
  $("new-task-cmd").value = "";
  renderTasks();
});

// Activity
$("log-filter").addEventListener("input", renderLogs);
$("clear-logs-btn").addEventListener("click", () => window.awaaz.clearLogs());

window.awaaz.onLog((entry) => {
  allLogs.unshift(entry);
  renderLogs();
});
window.awaaz.onLogsCleared(() => {
  allLogs = [];
  renderLogs();
});
window.awaaz.onConfigUpdated((cfg) => {
  currentConfig = cfg;
  updateHeaderAndHero();
  renderTasks();
});
$("reply-close-btn").addEventListener("click", () => {
  $("reply-card").style.display = "none";
});
$("reply-copy-btn").addEventListener("click", async () => {
  const txt = $("reply-body").textContent || "";
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    $("reply-copy-btn").textContent = "Copied!";
    setTimeout(() => { $("reply-copy-btn").textContent = "Copy"; }, 1200);
  } catch {}
});

window.awaaz.onReply(({ text }) => {
  if (!text) return;
  $("reply-body").textContent = text;
  $("reply-card").style.display = "block";
});

window.awaaz.onBarVisibility((visible) => {
  $("floating-bar-toggle").checked = Boolean(visible);
});

window.awaaz.onRegionUpdated(renderRegionPill);
window.awaaz.onDoctorReport((report) => {
  renderDoctorReport(report);
});
window.awaaz.onStatus(updateStatus);
window.awaaz.onWakeStatus((s) => {
  $("wake-status").textContent = s.active
    ? 'Wake word: Active (“Hey SkyMate” bol sakte ho)'
    : s.error
    ? `Wake word error: ${s.error}`
    : "Wake word: Off";
  $("wake-quick-btn").textContent = s.active ? '“Hey SkyMate” active' : 'Enable “Hey SkyMate”';
});

init();
