const $ = (id) => document.getElementById(id);

let currentConfig = null;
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
  $("mode-badge").textContent = modeMap[currentConfig.approvalMode] || "Safe mode";
  $("floating-bar-toggle").checked = currentConfig.floatingBarEnabled !== false;
  $("wake-toggle").checked = Boolean(currentConfig.wakeWordEnabled);
  $("lang-select").value = currentConfig.language || "hinglish";
  $("wake-quick-btn").textContent = currentConfig.wakeWordEnabled
    ? '“Hey SkyMate” active'
    : 'Enable “Hey SkyMate”';

  const copy = heroCopy[currentConfig.language] || heroCopy.hinglish;
  $("hero-title").textContent = copy.title;
  $("hero-sub").textContent = copy.sub;
  applyTheme(currentConfig.theme || "dark");
}

function syncConnectionForm() {
  if (!currentConfig) return;
  const p = $("provider-select").value;
  $("model-input").value = currentConfig.models[p] || "";
  $("key-state").textContent = currentConfig.keysSaved[p] ? "(Saved securely)" : "(Not set)";
  $("approval-select").value = currentConfig.approvalMode;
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

async function init() {
  currentConfig = await window.awaaz.getConfig();
  $("provider-select").value = currentConfig.provider;
  updateHeaderAndHero();
  syncConnectionForm();
  renderTasks();

  allLogs = await window.awaaz.getLogs();
  renderLogs();
}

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

// Mic input (Web Speech API)
let recognition = null;
$("mic-btn").addEventListener("click", () => {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    updateStatus({ state: "error", message: "Browser speech API unavailable. Voice tab se 'Hey SkyMate' wake word on karo." });
    return;
  }
  if (recognition) {
    recognition.stop();
    recognition = null;
    $("mic-btn").classList.remove("listening");
    return;
  }
  recognition = new SpeechRec();
  recognition.lang =
    currentConfig?.language === "hindi"
      ? "hi-IN"
      : currentConfig?.language === "roman_urdu"
      ? "ur-PK"
      : "en-IN";
  recognition.interimResults = false;
  recognition.onstart = () => {
    $("mic-btn").classList.add("listening");
    updateStatus({ state: "listening", message: "Bolna shuru karo..." });
  };
  recognition.onresult = (e) => {
    const transcript = e.results?.[0]?.[0]?.transcript || "";
    if (transcript) {
      $("cmd-input").value = transcript;
      submitCommand();
    }
  };
  recognition.onerror = (e) => {
    updateStatus({ state: "error", message: `Mic error: ${e.error}` });
  };
  recognition.onend = () => {
    $("mic-btn").classList.remove("listening");
    recognition = null;
    $("mic-state").textContent = "Mic off";
  };
  recognition.start();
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
      apiKey: apiKey || undefined,
      approvalMode,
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

$("save-voice-btn").addEventListener("click", async () => {
  currentConfig = await window.awaaz.saveConfig({
    wakeWordEnabled: $("wake-toggle").checked,
    language: $("lang-select").value,
  });
  updateHeaderAndHero();
  $("wake-status").textContent = currentConfig.wakeWordEnabled
    ? 'Wake word: Starting “Hey SkyMate”...'
    : "Wake word: Off";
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
