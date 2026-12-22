// Lightweight GitHub Releases update checker for SkyMate.
// Checks latest release tag without heavy background polling.

function compareVersions(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function checkForUpdates({
  currentVersion,
  repo = "ansari2951/skymate",
  fetchFn = globalThis.fetch,
} = {}) {
  try {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `SkyMate/${currentVersion || "0.0.0"}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, updateAvailable: false, currentVersion, message: "No published update yet." };
    }
    const data = await res.json();
    const latestTag = String(data.tag_name || "").trim();
    const updateAvailable = Boolean(latestTag && compareVersions(latestTag, currentVersion) > 0);
    return {
      ok: true,
      updateAvailable,
      currentVersion,
      latestVersion: latestTag.replace(/^v/i, ""),
      releaseUrl: data.html_url || `https://github.com/${repo}/releases`,
      notes: String(data.body || "").slice(0, 400),
    };
  } catch (err) {
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      message: err.message || "Update check failed.",
    };
  }
}

module.exports = { compareVersions, checkForUpdates };
