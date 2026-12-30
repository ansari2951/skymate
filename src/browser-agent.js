// Zero-dependency Chrome DevTools Protocol (CDP) Browser Automation Agent for SkyMate (v5.0.0).
// Drives the user's already-installed Google Chrome / Edge using built-in WebSocket!
// Supports real DOM snapshots, clicking, React-compatible form filling, SPA email extraction,
// and CAPTCHA detection (never solves or bypasses CAPTCHAs — stops and asks the user!).

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { isSafePublicUrl, extractEmailsFromText, extractSocialLinks } = require("./agent-tools");

const DEFAULT_PORT = 9222;

function findBrowserExecutable() {
  const candidates = process.platform === "win32"
    ? [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      ]
    : process.platform === "darwin"
    ? [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      ]
    : [
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
      ];
  return candidates.find((p) => p && fs.existsSync(p)) || "";
}

function detectCaptchaSignal(text = "", url = "") {
  const hay = `${url} ${text}`.toLowerCase();
  return /\b(verify you are human|i'm not a robot|recaptcha|hcaptcha|cloudflare turnstile|captcha challenge|sorry\/index)\b/.test(hay);
}

function createBrowserAgent({ port = DEFAULT_PORT, profileDir } = {}) {
  const userDir = profileDir || path.join(os.homedir(), ".skymate", "chrome-profile");
  let proc = null;
  let lastSnapshot = [];

  async function listTargets() {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(`CDP HTTP ${res.status}`);
    return await res.json();
  }

  async function ensureBrowser() {
    try {
      const targets = await listTargets();
      if (Array.isArray(targets)) return true;
    } catch {
      // Not running yet — launch Chrome with isolated SkyMate profile
    }
    const exe = findBrowserExecutable();
    if (!exe) {
      throw new Error("Google Chrome ya Microsoft Edge nahi mila is PC par.");
    }
    fs.mkdirSync(userDir, { recursive: true });
    proc = spawn(
      exe,
      [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${userDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        "about:blank",
      ],
      { detached: true, stdio: "ignore", windowsHide: false }
    );
    proc.unref?.();

    const deadline = Date.now() + 9000;
    while (Date.now() < deadline) {
      try {
        await listTargets();
        return true;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    throw new Error("Chrome CDP port 9222 start nahi ho saka.");
  }

  async function getPageTarget() {
    await ensureBrowser();
    let targets = await listTargets();
    let page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    if (!page) {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      page = await res.json();
    }
    if (!page?.webSocketDebuggerUrl) throw new Error("No controllable browser tab found.");
    return page;
  }

  async function withPageCdp(fn) {
    const target = await getPageTarget();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("CDP WebSocket connect timeout")), 5000);
      ws.addEventListener("open", () => { clearTimeout(t); resolve(); }, { once: true });
      ws.addEventListener("error", (e) => { clearTimeout(t); reject(new Error(e?.message || "CDP WebSocket error")); }, { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    ws.addEventListener("message", (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        const h = pending.get(msg.id);
        if (h) {
          pending.delete(msg.id);
          clearTimeout(h.timer);
          if (msg.error) h.reject(new Error(msg.error.message || "CDP command error"));
          else h.resolve(msg.result);
        }
      } catch {}
    });

    const send = (method, params = {}, timeoutMs = 10000) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.text || "Page script error");
      }
      return r.result?.value;
    };

    try {
      await send("Page.enable");
      await send("Runtime.enable");
      return await fn({ send, evaluate });
    } finally {
      for (const [, h] of pending) clearTimeout(h.timer);
      pending.clear();
      try { ws.close(); } catch {}
    }
  }

  async function openUrl(url) {
    if (!isSafePublicUrl(url)) return { ok: false, error: `Unsafe or invalid URL: ${url}` };
    return await withPageCdp(async ({ send, evaluate }) => {
      await send("Page.navigate", { url });
      // Wait cleanly for document ready
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 350));
        try {
          const state = await evaluate("document.readyState");
          if (state === "complete") break;
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 350));
      const info = await evaluate(`({
        title: document.title || "",
        url: location.href || "",
        text: (document.body?.innerText || "").slice(0, 2600),
        html: (document.documentElement?.outerHTML || "").slice(0, 120000)
      })`);
      const captcha = detectCaptchaSignal(info.text, info.url);
      if (captcha) {
        return { ok: false, captchaDetected: true, url: info.url, title: info.title, error: "CAPTCHA/anti-bot check detected. Please complete it directly in the Chrome window." };
      }
      return {
        ok: true,
        url: info.url,
        title: info.title,
        emails: extractEmailsFromText(info.html),
        socials: extractSocialLinks(info.html),
        text: info.text,
      };
    });
  }

  async function snapshot() {
    return await withPageCdp(async ({ evaluate }) => {
      const data = await evaluate(`(() => {
        const els = [...document.querySelectorAll('a[href], button, input, textarea, select, [role="button"]')];
        const visible = [];
        const list = [];
        for (const el of els) {
          if (list.length >= 45) break;
          const r = el.getBoundingClientRect();
          if (r.width < 10 || r.height < 10) continue;
          if (r.bottom < 0 || r.top > window.innerHeight * 2.5) continue;
          const tag = el.tagName.toLowerCase();
          const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').replace(/\\s+/g, ' ').trim().slice(0, 65);
          if (!text && tag !== 'input' && tag !== 'textarea') continue;
          const id = list.length + 1;
          el.setAttribute('data-skymate-idx', String(id));
          list.push({ index: id, tag, text, href: tag === 'a' ? (el.href || '').slice(0, 120) : '', type: el.type || '' });
          visible.push(id);
        }
        return {
          title: document.title || '',
          url: location.href || '',
          text: (document.body?.innerText || '').slice(0, 2800),
          html: (document.documentElement?.outerHTML || '').slice(0, 120000),
          elements: list,
        };
      })()`);

      if (detectCaptchaSignal(data.text, data.url)) {
        return { ok: false, captchaDetected: true, url: data.url, error: "CAPTCHA detected — please complete it directly in Chrome." };
      }
      lastSnapshot = data.elements || [];
      return {
        ok: true,
        url: data.url,
        title: data.title,
        emails: extractEmailsFromText(data.html),
        socials: extractSocialLinks(data.html),
        elements: lastSnapshot,
        text: data.text,
      };
    });
  }

  async function click({ index, selector, text } = {}) {
    return await withPageCdp(async ({ evaluate }) => {
      const payload = JSON.stringify({ index: Number(index) || 0, selector: String(selector || ""), text: String(text || "").toLowerCase() });
      const res = await evaluate(`(() => {
        const arg = ${payload};
        let el = null;
        if (arg.index > 0) el = document.querySelector('[data-skymate-idx="' + arg.index + '"]');
        if (!el && arg.selector) el = document.querySelector(arg.selector);
        if (!el && arg.text) {
          const all = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"]')];
          el = all.find(x => (x.innerText || x.value || x.getAttribute('aria-label') || '').toLowerCase().includes(arg.text));
        }
        if (!el) return { ok: false, error: 'Element not found' };
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        el.click();
        return { ok: true, clicked: (el.innerText || el.value || el.tagName).slice(0, 80), url: location.href };
      })()`);
      await new Promise((r) => setTimeout(r, 450));
      return res;
    });
  }

  async function fill({ index, selector, value, pressEnter = false } = {}) {
    return await withPageCdp(async ({ evaluate }) => {
      const payload = JSON.stringify({ index: Number(index) || 0, selector: String(selector || ""), value: String(value ?? ""), pressEnter: Boolean(pressEnter) });
      return await evaluate(`(() => {
        const arg = ${payload};
        let el = null;
        if (arg.index > 0) el = document.querySelector('[data-skymate-idx="' + arg.index + '"]');
        if (!el && arg.selector) el = document.querySelector(arg.selector);
        if (!el) el = document.querySelector('input:not([type="hidden"]), textarea');
        if (!el) return { ok: false, error: 'Input element not found' };
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        el.focus();
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, arg.value);
        else el.value = arg.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (arg.pressEnter) {
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          if (el.form && typeof el.form.requestSubmit === 'function') {
            try { el.form.requestSubmit(); } catch {}
          }
        }
        return { ok: true, filled: el.name || el.id || el.placeholder || el.tagName, length: arg.value.length };
      })()`);
    });
  }

  async function scroll(direction = "down", amount = 550) {
    const dy = (String(direction).toLowerCase() === "up" ? -1 : 1) * Math.max(100, Math.min(2000, Number(amount) || 550));
    return await withPageCdp(async ({ evaluate }) => {
      return await evaluate(`(() => { window.scrollBy(0, ${dy}); return { ok: true, scrollY: Math.round(window.scrollY), maxScroll: Math.round(document.documentElement.scrollHeight) }; })()`);
    });
  }

  async function close() {
    if (proc) {
      try { proc.kill(); } catch {}
      proc = null;
    }
  }

  return { ensureBrowser, openUrl, snapshot, click, fill, scroll, close };
}

module.exports = {
  findBrowserExecutable,
  detectCaptchaSignal,
  createBrowserAgent,
};
