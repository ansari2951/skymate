const examples = [
  { cmd: "Notepad kholo", desc: "Launch Notepad (offline)" },
  { cmd: "Chrome khol dein", desc: "Roman Urdu app open" },
  { cmd: "YouTube pe lofi music search karo", desc: "YouTube search" },
  { cmd: "Chrome aur Notepad side by side laga do", desc: "Window tiling" },
  { cmd: "numbers dikhao", desc: "Show 1–16 click overlay" },
  { cmd: "Screenshot lo", desc: "Save PNG in Pictures/SkyMate" },
  { cmd: "awaz barhao", desc: "Roman Urdu volume up" },
  { cmd: "awaz kam karo", desc: "Roman Urdu volume down" },
  { cmd: "Desktop dikhao", desc: "Minimize all / show desktop" },
  { cmd: "Notepad kholo aur likho Salam SkyMate", desc: "Chained command" },
];

const grid = document.getElementById("coach-grid");
for (const ex of examples) {
  const card = document.createElement("div");
  card.className = "coach-item";
  const info = document.createElement("div");
  const code = document.createElement("code");
  code.textContent = ex.cmd;
  const small = document.createElement("small");
  small.textContent = ex.desc;
  info.append(code, small);

  const btn = document.createElement("button");
  btn.className = "secondary";
  btn.textContent = "Try";
  btn.onclick = () => window.awaaz.runCommand(ex.cmd);
  card.append(info, btn);
  grid.appendChild(card);
}
