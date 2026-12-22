const input = document.getElementById("input");
const status = document.getElementById("status");

function submit() {
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  window.awaaz.runCommand(text);
}

document.getElementById("run").addEventListener("click", submit);
document.getElementById("stop").addEventListener("click", () => window.awaaz.stopTask());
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
  status.textContent = s.message || "Ready";
});
