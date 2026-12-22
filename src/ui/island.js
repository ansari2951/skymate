const dot = document.getElementById("dot");
const label = document.getElementById("label");

document.getElementById("pill").addEventListener("click", () => {
  window.awaaz.openDashboard();
});

window.awaaz.onStatus((s) => {
  dot.className = "dot";
  if (s.state === "working" || s.state === "listening") dot.classList.add("working");
  if (s.state === "error") dot.classList.add("error");
  label.textContent = s.message || "SkyMate Ready";
});
