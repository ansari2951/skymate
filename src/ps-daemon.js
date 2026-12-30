// Persistent warm PowerShell daemon manager for ultra-low-latency Windows control.
// Cuts per-action execution time from ~800ms down to ~10ms.

const { spawn } = require("node:child_process");
const path = require("node:path");

function createPsDaemon() {
  let proc = null;
  let ready = false;
  let readyPromise = null;
  let buffer = "";
  let nextId = 1;
  const pending = new Map();

  function start() {
    if (process.platform !== "win32") return Promise.resolve(false);
    if (readyPromise) return readyPromise;

    readyPromise = new Promise((resolve) => {
      const scriptPath = path.join(__dirname, "..", "scripts", "worker.ps1");
      proc = spawn(
        "powershell.exe",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
        { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }
      );
      proc.stdout.setEncoding("utf8");

      const readyTimer = setTimeout(() => {
        if (!ready) resolve(false);
      }, 6000);
      readyTimer.unref?.();

      proc.stdout.on("data", (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.event === "ready") {
              ready = true;
              clearTimeout(readyTimer);
              resolve(true);
              continue;
            }
            const handler = pending.get(msg.id);
            if (handler) {
              pending.delete(msg.id);
              clearTimeout(handler.timer);
              if (msg.ok) handler.resolve(msg.data);
              else handler.reject(new Error(msg.error || "Worker error"));
            }
          } catch {
            // Ignore non-JSON lines
          }
        }
      });

      proc.on("exit", () => {
        ready = false;
        proc = null;
        readyPromise = null;
        for (const [, h] of pending) {
          clearTimeout(h.timer);
          h.reject(new Error("Worker exited"));
        }
        pending.clear();
      });
    });

    return readyPromise;
  }

  async function call(op, params = {}, timeoutMs = 4000) {
    const ok = await start();
    if (!ok || !proc || !proc.stdin.writable) {
      throw new Error("Warm worker unavailable");
    }
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Worker timeout: ${op}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(JSON.stringify({ id, op, ...params }) + "\n");
    });
  }

  function stop() {
    ready = false;
    readyPromise = null;
    if (proc) {
      try { proc.kill(); } catch {}
      proc = null;
    }
    for (const [, h] of pending) {
      clearTimeout(h.timer);
      h.reject(new Error("Worker stopped"));
    }
    pending.clear();
  }

  return {
    start,
    call,
    stop,
    get isReady() { return ready; },
  };
}

module.exports = { createPsDaemon };
