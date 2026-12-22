(async () => {
  const providers = await window.awaaz.listProviders();
  const sel = document.getElementById("setup-provider");
  for (const p of providers) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  }
  const cfg = await window.awaaz.getConfig();
  document.getElementById("setup-lang").value = cfg.language || "hinglish";
  document.getElementById("setup-theme").value = cfg.theme || "dark";
  sel.value = cfg.provider || "gemini";

  document.getElementById("setup-done").addEventListener("click", async () => {
    await window.awaaz.saveConfig({
      language: document.getElementById("setup-lang").value,
      theme: document.getElementById("setup-theme").value,
      provider: sel.value,
      onboarded: true,
    });
    window.close();
  });
})();
