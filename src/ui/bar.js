const input = document.getElementById("input");
const wave = document.getElementById("wave");
const micBtn = document.getElementById("bar-mic");
const dots = [...document.querySelectorAll("#dots span")];

const wavRecorder = window.SkyMic?.createWavRecorder?.();
let hasGeminiKey = false;
let micDeviceId = "";
let micActive = false;

window.awaaz.getConfig?.().then((cfg) => {
  hasGeminiKey = Boolean(cfg?.keysSaved?.gemini);
  micDeviceId = cfg?.micDeviceId || "";
}).catch(() => {});

window.awaaz.onConfigUpdated?.((cfg) => {
  hasGeminiKey = Boolean(cfg?.keysSaved?.gemini);
  micDeviceId = cfg?.micDeviceId || "";
});

function submit() {
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  input.placeholder = text;
  window.awaaz.runCommand(text);
}

document.getElementById("close").addEventListener("click", () => window.awaaz.hideBar());
document.getElementById("open-dash").addEventListener("click", () => window.awaaz.openDashboard());

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submit();
  if (e.key === "Escape") window.awaaz.hideBar();
});

async function finishBarWav() {
  if (!wavRecorder?.active) return;
  micActive = false;
  micBtn.classList.remove("listening");
  input.placeholder = "Soch raha hoon...";
  try {
    const rec = await wavRecorder.stop();
    if (!rec || rec.silent) {
      wave.classList.remove("active");
      input.placeholder = "Kuch sunai nahi diya...";
      return;
    }
    const res = await window.awaaz.runVoiceCommand(rec.wavBase64);
    wave.classList.remove("active");
    if (res?.ok && res.transcript) {
      input.placeholder = res.transcript;
    } else if (res?.error === "silent") {
      input.placeholder = "Kuch sunai nahi diya...";
    } else if (res?.error && res.error !== "no_gemini_key") {
      input.placeholder = res.error;
    } else {
      input.placeholder = "Hey SkyMate, Chrome kholo...";
    }
  } catch (err) {
    wave.classList.remove("active");
    input.placeholder = err.message;
  }
}

micBtn.addEventListener("click", async () => {
  if (micActive) {
    if (wavRecorder?.active) {
      await finishBarWav();
    } else {
      micActive = false;
      micBtn.classList.remove("listening");
      wave.classList.remove("active");
      await window.awaaz.stopDictation();
    }
    return;
  }

  if (hasGeminiKey && wavRecorder) {
    try {
      micActive = true;
      micBtn.classList.add("listening");
      wave.classList.add("active");
      input.placeholder = "Sun raha hoon... (Auto-stop on silence)";
      await wavRecorder.start({
        maxMs: 9500,
        silenceStopMs: 1050,
        noSpeechStopMs: 4500,
        deviceId: micDeviceId,
        onAutoStop: () => finishBarWav(),
        onLevel: (lvl, heard) => {
          input.placeholder = heard ? `Sun raha hoon... (${lvl}%)` : `Bolna shuru karein... (${lvl}%)`;
        },
      });
      return;
    } catch (err) {
      micActive = false;
      micBtn.classList.remove("listening");
      wave.classList.remove("active");
      input.placeholder = `Mic error: ${err.message}`;
      return;
    }
  }

  micActive = true;
  micBtn.classList.add("listening");
  wave.classList.add("active");
  input.placeholder = "Sun raha hoon... Boliye!";
  try {
    const res = await window.awaaz.dictateOnce();
    micActive = false;
    micBtn.classList.remove("listening");
    wave.classList.remove("active");
    if (res?.ok && res.text) {
      input.value = "";
      input.placeholder = res.text;
      await window.awaaz.runCommand(res.text);
    } else {
      input.placeholder = res?.error || "Hey SkyMate, Chrome kholo...";
    }
  } catch (err) {
    micActive = false;
    micBtn.classList.remove("listening");
    wave.classList.remove("active");
    input.placeholder = err.message;
  }
});

window.awaaz.onFocusInput(() => {
  input.focus();
  input.select();
});

window.awaaz.onWakeTriggerMic?.(() => {
  if (!micActive) micBtn.click();
});

window.awaaz.onStatus((s) => {
  wave.classList.toggle("active", s.state === "working" || s.state === "listening");
  if (s.message) input.placeholder = s.message;

  const total = s.totalSteps || dots.length;
  const current = s.step || 1;
  const lit = Math.max(1, Math.min(dots.length, Math.round((current / total) * dots.length)));
  dots.forEach((d, idx) => d.classList.toggle("active", idx < lit));
});
