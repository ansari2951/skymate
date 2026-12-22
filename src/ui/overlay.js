const grid = document.getElementById("grid");
for (let i = 1; i <= 16; i++) {
  const cell = document.createElement("div");
  cell.className = "cell";
  const badge = document.createElement("div");
  badge.className = "badge";
  badge.textContent = String(i);
  cell.appendChild(badge);
  grid.appendChild(cell);
}
