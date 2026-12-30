// Autonomous Tool Suite for SkyMate v4.0.0 (Antigravity-style ReAct Agent)
// Zero external dependencies, SSRF-safe, secret-safe, human-in-the-loop approvals!

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { redactSensitive } = require("./evidence");

const BLOCKED_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1\]?|172\.(1[6-9]|2\d|3[01])\.)/i;
const BLOCKED_EMAIL_DOMAINS = /(example\.com|sentry\.io|wixpress\.com|googleapis\.com|w3\.org|schema\.org|wordpress\.org|cloudflare\.com|domain\.com)$/i;
const BLOCKED_FILE_RE = /(^|[\\/])(\.env(\.|$)|id_rsa|id_ed25519|\.ssh|credentials\.json|secrets\.json|config\.json|brain-memory\.json|cookies|login data)/i;

function isSafePublicUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (!["http:", "https:"].includes(u.protocol)) return false;
    if (BLOCKED_HOST_RE.test(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function normalizeUrlOrDomain(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) return `https://${s}`;
  return "";
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTitle(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html || ""));
  return m ? stripHtml(m[1]).slice(0, 140) : "";
}

function extractMetaDescription(html) {
  const m = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i.exec(String(html || ""))
    || /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i.exec(String(html || ""));
  return m ? stripHtml(m[1]).slice(0, 260) : "";
}

function extractEmailsFromText(text) {
  const raw = String(text || "");
  const found = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const cleaned = [];
  const seen = new Set();
  for (const e of found) {
    const low = e.toLowerCase();
    if (seen.has(low)) continue;
    if (/\.(png|jpe?g|gif|svg|webp|css|js|ico|woff2?)$/i.test(low)) continue;
    const domain = low.split("@")[1] || "";
    if (!domain || BLOCKED_EMAIL_DOMAINS.test(domain)) continue;
    seen.add(low);
    cleaned.push(low);
  }
  return cleaned.slice(0, 12);
}

function extractSocialLinks(html) {
  const raw = String(html || "");
  const links = {};
  const patterns = [
    ["linkedin", /https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9._%-]+\/?/i],
    ["twitter", /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[a-zA-Z0-9_]+\/?/i],
    ["instagram", /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._]+\/?/i],
    ["youtube", /https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[a-zA-Z0-9._-]+\/?/i],
  ];
  for (const [k, re] of patterns) {
    const m = re.exec(raw);
    if (m) links[k] = m[0];
  }
  return links;
}

async function safeFetchText(url, { timeoutMs = 6500, fetchFn = fetch, signal } = {}) {
  if (!isSafePublicUrl(url)) throw new Error(`Unsafe or invalid URL: ${url}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener?.("abort", onAbort, { once: true });
  try {
    const res = await fetchFn(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onAbort);
  }
}

async function fetchWebpage(url, opts = {}) {
  const full = normalizeUrlOrDomain(url);
  if (!isSafePublicUrl(full)) return { ok: false, error: `Invalid or blocked URL: ${url}` };
  try {
    const html = await safeFetchText(full, opts);
    return {
      ok: true,
      url: full,
      title: extractTitle(html),
      description: extractMetaDescription(html),
      emails: extractEmailsFromText(html),
      socials: extractSocialLinks(html),
      text: stripHtml(html).slice(0, 3800),
    };
  } catch (err) {
    return { ok: false, url: full, error: err.message };
  }
}

async function extractCompanyContacts(urlOrDomain, opts = {}) {
  const baseUrl = normalizeUrlOrDomain(urlOrDomain);
  if (!isSafePublicUrl(baseUrl)) {
    return { ok: false, error: `Please give a valid domain/URL (e.g. company.com), got: "${urlOrDomain}"` };
  }
  const origin = new URL(baseUrl).origin;
  const candidateUrls = [
    baseUrl,
    `${origin}/contact`,
    `${origin}/contact-us`,
    `${origin}/about`,
    `${origin}/privacy-policy`,
  ];
  const uniqueUrls = [...new Set(candidateUrls)];
  const pages = await Promise.all(
    uniqueUrls.map(async (u) => {
      try {
        const html = await safeFetchText(u, { ...opts, timeoutMs: 5500 });
        return { url: u, html };
      } catch {
        return null;
      }
    })
  );
  const validPages = pages.filter(Boolean);
  if (!validPages.length) {
    return { ok: false, url: baseUrl, error: "Could not reach website pages (blocked or offline)." };
  }
  const emails = new Set();
  const socials = {};
  const checkedUrls = [];
  let title = "";
  let description = "";
  let summary = "";

  for (const p of validPages) {
    checkedUrls.push(p.url);
    if (!title) title = extractTitle(p.html);
    if (!description) description = extractMetaDescription(p.html);
    if (!summary) summary = stripHtml(p.html).slice(0, 1200);
    for (const e of extractEmailsFromText(p.html)) emails.add(e);
    Object.assign(socials, extractSocialLinks(p.html), socials);
  }

  return {
    ok: true,
    website: origin,
    title,
    description,
    checkedUrls,
    emails: [...emails].slice(0, 10),
    socials,
    summary,
  };
}

async function wikiResearch(query, { fetchFn = fetch, signal } = {}) {
  const q = String(query || "").trim();
  if (!q) return { ok: false, error: "Empty research query." };
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=3`;
    const res = await fetchFn(searchUrl, { headers: { "User-Agent": "SkyMate/4.0" }, signal });
    if (!res.ok) return { ok: false, error: `Wikipedia HTTP ${res.status}` };
    const data = await res.json();
    const hits = (data.query?.search || []).map((s) => ({
      title: s.title,
      snippet: stripHtml(s.snippet),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(s.title).replace(/\s+/g, "_"))}`,
    }));
    return { ok: true, query: q, results: hits };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function resolveSafeUserPath(rawPath) {
  const home = os.homedir();
  const input = String(rawPath || "").trim();
  if (!input) return path.join(home, "SkyMate-Files");
  const norm = input.replace(/\\/g, "/").replace(/^\.\//, "");
  const lower = norm.toLowerCase();
  const topFolders = [
    ["desktop", "Desktop"],
    ["documents", "Documents"],
    ["downloads", "Downloads"],
    ["pictures", "Pictures"],
    ["skymate-files", "SkyMate-Files"],
  ];
  for (const [key, real] of topFolders) {
    if (lower === key) return path.join(home, real);
    if (lower.startsWith(key + "/")) return path.resolve(home, real, norm.slice(key.length + 1));
  }
  const expanded = input.startsWith("~") ? path.join(home, input.slice(1)) : input;
  return path.resolve(path.isAbsolute(expanded) ? expanded : path.join(home, "SkyMate-Files", expanded));
}

function isAllowedUserPath(fullPath) {
  const resolved = path.resolve(fullPath);
  if (BLOCKED_FILE_RE.test(resolved)) return false;
  const home = os.homedir().toLowerCase();
  const allowedRoots = [
    path.join(home, "desktop"),
    path.join(home, "documents"),
    path.join(home, "downloads"),
    path.join(home, "pictures"),
    path.join(home, "skymate-files"),
  ];
  const low = resolved.toLowerCase();
  return allowedRoots.some((root) => low === root || low.startsWith(root + path.sep));
}

function listDirSafe(dirPath) {
  const target = resolveSafeUserPath(dirPath || "Downloads");
  if (!isAllowedUserPath(target)) return { ok: false, error: "Access allowed only inside Desktop, Documents, Downloads, Pictures, or SkyMate-Files." };
  if (!fs.existsSync(target)) return { ok: false, error: `Folder not found: ${target}` };
  try {
    const items = fs.readdirSync(target, { withFileTypes: true }).slice(0, 40).map((d) => ({
      name: d.name,
      type: d.isDirectory() ? "dir" : "file",
    }));
    return { ok: true, dir: target, items };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function readFileSafe(filePath) {
  const target = resolveSafeUserPath(filePath);
  if (!isAllowedUserPath(target)) return { ok: false, error: "File blocked or outside allowed user folders." };
  if (!fs.existsSync(target)) return { ok: false, error: `File not found: ${target}` };
  try {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) return { ok: false, error: "Target is a directory; use list_dir instead." };
    if (stat.size > 512 * 1024) return { ok: false, error: "File too large (>512KB) for direct read." };
    const text = redactSensitive(fs.readFileSync(target, "utf8")).slice(0, 5000);
    return { ok: true, path: target, content: text };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function writeFileSafe(filePath, content) {
  const target = resolveSafeUserPath(filePath);
  if (!isAllowedUserPath(target)) return { ok: false, error: "Can only write inside Desktop, Documents, Downloads, Pictures, or SkyMate-Files." };
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(content ?? ""), "utf8");
    return { ok: true, path: target, bytes: Buffer.byteLength(String(content ?? ""), "utf8") };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function createDirSafe(dirPath) {
  const target = resolveSafeUserPath(dirPath);
  if (!isAllowedUserPath(target)) return { ok: false, error: "Can only create folders inside Desktop, Documents, Downloads, Pictures, or SkyMate-Files." };
  try {
    fs.mkdirSync(target, { recursive: true });
    return { ok: true, dir: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function findFilesSafe(query, dirPath = "", { maxResults = 25, maxDepth = 3 } = {}) {
  const q = String(query || "").toLowerCase().trim();
  const roots = dirPath
    ? [resolveSafeUserPath(dirPath)]
    : ["Desktop", "Documents", "Downloads", "Pictures", "SkyMate-Files"].map(resolveSafeUserPath);
  const matches = [];

  function walk(dir, depth) {
    if (depth > maxDepth || matches.length >= maxResults) return;
    if (!isAllowedUserPath(dir) || !fs.existsSync(dir)) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (matches.length >= maxResults) break;
      const full = path.join(dir, ent.name);
      if (BLOCKED_FILE_RE.test(full)) continue;
      if (ent.isDirectory()) {
        if (!/^(node_modules|\.git|dist|build)$/i.test(ent.name)) walk(full, depth + 1);
      } else {
        if (!q || ent.name.toLowerCase().includes(q)) {
          try {
            const st = fs.statSync(full);
            matches.push({ path: full, name: ent.name, sizeKB: Math.round(st.size / 1024) });
          } catch {
            matches.push({ path: full, name: ent.name });
          }
        }
      }
    }
  }

  for (const r of roots) walk(r, 0);
  return { ok: true, query: q, count: matches.length, files: matches };
}

function getSystemSnapshot() {
  const totalGb = (os.totalmem() / (1024 ** 3)).toFixed(1);
  const freeGb = (os.freemem() / (1024 ** 3)).toFixed(1);
  const cpus = os.cpus() || [];
  let disk = null;
  try {
    const driveRoot = process.platform === "win32" ? `${os.homedir().slice(0, 2)}\\` : "/";
    const st = fs.statfsSync?.(driveRoot);
    if (st) {
      disk = {
        drive: driveRoot,
        totalGb: ((st.blocks * st.bsize) / (1024 ** 3)).toFixed(1),
        freeGb: ((st.bavail * st.bsize) / (1024 ** 3)).toFixed(1),
      };
    }
  } catch {}
  return {
    ok: true,
    platform: `${os.platform()} ${os.release()}`,
    hostname: os.hostname(),
    username: os.userInfo?.().username || "",
    cpuModel: cpus[0]?.model || "unknown",
    cpuCores: cpus.length,
    ramTotalGb: totalGb,
    ramFreeGb: freeGb,
    uptimeHours: (os.uptime() / 3600).toFixed(1),
    disk,
  };
}

function buildGmailComposeUrl({ to = "", subject = "", body = "" }) {
  const params = new URLSearchParams();
  params.set("view", "cm");
  params.set("fs", "1");
  if (to) params.set("to", String(to).trim());
  if (subject) params.set("su", String(subject).trim());
  if (body) params.set("body", String(body).trim());
  return `https://mail.google.com/mail/?${params.toString()}`;
}

function formatDraftCard(draft) {
  if (!draft) return "No pending draft.";
  return [
    `📧 Email Draft [${draft.status || "awaiting_approval"}]`,
    `To: ${draft.to || "(email not found — please specify)"}`,
    `Subject: ${draft.subject || ""}`,
    draft.company ? `Company: ${draft.company}` : "",
    "",
    draft.body || "",
    "",
    '✅ Approve karke Gmail mein kholne ke liye bolein: "haan bhej do" (ya "cancel" likhein / "short karo" bolein).',
  ].filter((l) => l !== null).join("\n");
}

module.exports = {
  isSafePublicUrl,
  normalizeUrlOrDomain,
  stripHtml,
  extractEmailsFromText,
  extractSocialLinks,
  fetchWebpage,
  extractCompanyContacts,
  wikiResearch,
  resolveSafeUserPath,
  isAllowedUserPath,
  listDirSafe,
  readFileSafe,
  writeFileSafe,
  createDirSafe,
  findFilesSafe,
  getSystemSnapshot,
  buildGmailComposeUrl,
  formatDraftCard,
};
