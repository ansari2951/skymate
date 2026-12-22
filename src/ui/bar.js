const input = document.getElementById("input");
const wave = document.getElementById("wave");
const dots = [...document.querySelectorAll("#dots span")];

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

window.awaaz.onFocusInput(() => {
  input.focus();
  input.select();
});

window.awaaz.onStatus((s) => {
  wave.classList.toggle("active", s.state === "working" || s.state === "listening");
  if (s.message) input.placeholder = s.message;

  const total = s.totalSteps || dots.length;
  const current = s.step || 1;
  const lit = Math.max(1, Math.min(dots.length, Math.round((current / total) * dots.length)));
  dots.forEach((d, idx) => d.classList.toggle("active", idx < lit));
});
