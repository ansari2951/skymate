const $ = (id) => document.getElementById(id);

let currentConfig = null;

// Tabs
for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
}

function renderLog(entry) {
  const box = $("log-box");
  const div = document.createElement("div");
  div.className = `log-entry ${entry.kind || ""}`;
  div.innerHTML = `<span class="time">${entry.time}</span>`;
  div.appendChild(document.createTextNode(entry.text));
  box.prepend(div);
}

function updateStatus(status) {
  const dot = $("status-dot");
  dot.className = "dot";
  if (status.state === "working" || status.state === "waiting" || status.state === "listening") {
    dot.classList.add("working");
  } else if (status.state === "error") {
    dot.classList.add("error");
  }
  $("status-text").textContent = status.message || "Ready";
}

function syncConnectionForm() {
  if (!currentConfig) return;
  const p = $("provider-select").value;
  $("model-input").value = currentConfig.models[p] || "";
  $("key-state").textContent = currentConfig.keysSaved[p] ? "(Saved securely)" : "(Not set)";
  $("approval-select").value = currentConfig.approvalMode;
}

async function init() {
  currentConfig = await window.awaaz.getConfig();
  $("provider-select").value = currentConfig.provider;
  $("wake-toggle").checked = currentConfig.wakeWordEnabled;
  $("lang-select").value = currentConfig.language;
  syncConnectionForm();

  const logs = await window.awaaz.getLogs();
  if (logs.length) {
    $("log-box").innerHTML = "";
    for (const entry of [...logs].reverse()) renderLog(entry);
  }
}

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
  chip.addEventListener("click", () => {
    window.awaaz.runCommand(chip.dataset.cmd);
  });
}

// Mic via Web Speech API (when supported in Electron Chromium)
let recognition = null;
$("mic-btn").addEventListener("click", () => {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    updateStatus({ state: "error", message: "Is build mein browser speech API unavailable hai. Voice tab se 'Hey SkyMate' wake word on karo." });
    return;
  }
  if (recognition) {
    recognition.stop();
    recognition = null;
    $("mic-btn").textContent = "Mic";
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
    $("mic-btn").textContent = "Listening...";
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
    $("mic-btn").textContent = "Mic";
    recognition = null;
  };
  recognition.start();
});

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
    syncConnectionForm();
    $("conn-msg").textContent = "Settings save ho gayi!";
  } catch (err) {
    $("conn-msg").textContent = `Error: ${err.message}`;
  }
});

$("test-conn-btn").addEventListener("click", async () => {
  $("conn-msg").textContent = "Testing connection...";
  try {
    const provider = $("provider-select").value;
    const model = $("model-input").value.trim();
    const res = await window.awaaz.testConnection({ provider, model });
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
  $("wake-status").textContent = currentConfig.wakeWordEnabled
    ? 'Wake word status: Starting "Hey SkyMate"...'
    : "Wake word status: Off";
});

window.awaaz.onLog(renderLog);
window.awaaz.onStatus(updateStatus);
window.awaaz.onWakeStatus((s) => {
  $("wake-status").textContent = s.active
    ? 'Wake word status: Active ("Hey SkyMate" bol sakte ho)'
    : s.error
    ? `Wake word error: ${s.error}`
    : "Wake word status: Off";
});

init();
