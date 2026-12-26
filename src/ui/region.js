const selection = document.getElementById("selection");
const badge = document.getElementById("size-badge");

let startX = 0;
let startY = 0;
let dragging = false;

function updateBox(x1, y1, x2, y2) {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  selection.style.display = "block";
  selection.style.left = `${left}px`;
  selection.style.top = `${top}px`;
  selection.style.width = `${width}px`;
  selection.style.height = `${height}px`;
  badge.textContent = `${Math.round(width)} × ${Math.round(height)}`;
  return { x: Math.round(left), y: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

document.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  dragging = true;
  startX = e.clientX;
  startY = e.clientY;
  updateBox(startX, startY, startX, startY);
});

document.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  updateBox(startX, startY, e.clientX, e.clientY);
});

document.addEventListener("mouseup", (e) => {
  if (!dragging) return;
  dragging = false;
  const rect = updateBox(startX, startY, e.clientX, e.clientY);
  if (rect.width >= 40 && rect.height >= 40) {
    window.awaaz.applyRegion(rect);
  } else {
    window.awaaz.cancelRegion();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    window.awaaz.cancelRegion();
  }
});
