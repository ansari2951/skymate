// Zero-dependency TLS SMTP email sender for SkyMate (v5.0.0).
// Supports Gmail App Password (smtp.gmail.com:465) and custom TLS SMTP servers.
// Never logs credentials or sends without explicit caller approval.

const tls = require("node:tls");

function encodeHeaderUtf8(text) {
  const s = String(text || "").replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}

function isValidEmail(addr) {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(String(addr || "").trim());
}

function dotStuffBody(body) {
  return String(body || "")
    .replace(/\r?\n/g, "\r\n")
    .replace(/^\./gm, "..");
}

function formatRfcMessage({ from, to, subject, body }) {
  const cleanFrom = String(from || "").trim();
  const cleanTo = String(to || "").trim();
  const dateStr = new Date().toUTCString();
  const bodyB64 = Buffer.from(String(body || "").replace(/\r?\n/g, "\r\n"), "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n")
    .trimEnd();

  return [
    `From: ${cleanFrom}`,
    `To: ${cleanTo}`,
    `Subject: ${encodeHeaderUtf8(subject || "(No subject)")}`,
    `Date: ${dateStr}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    dotStuffBody(bodyB64),
    "",
  ].join("\r\n");
}

function sendSmtpEmail({
  host = "smtp.gmail.com",
  port = 465,
  user,
  pass,
  to,
  subject,
  body,
  timeoutMs = 15000,
  connectFn = tls.connect,
}) {
  const cleanUser = String(user || "").trim();
  const cleanPass = String(pass || "").replace(/\s+/g, "");
  const cleanTo = String(to || "").trim();

  if (!isValidEmail(cleanUser)) return Promise.reject(new Error("Valid Gmail address set nahi hai (Connections mein add karein)."));
  if (!cleanPass) return Promise.reject(new Error("Gmail App Password missing hai (Connections mein add karein)."));
  if (!isValidEmail(cleanTo)) return Promise.reject(new Error(`Invalid recipient email: "${cleanTo}"`));

  const message = formatRfcMessage({ from: cleanUser, to: cleanTo, subject, body });

  return new Promise((resolve, reject) => {
    let done = false;
    let buffer = "";
    let step = 0;

    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket.end(); socket.destroy(); } catch {}
      if (err) reject(err);
      else resolve(val);
    };

    const socket = connectFn({ host, port, servername: host });
    const timer = setTimeout(() => finish(new Error("SMTP connection timeout.")), timeoutMs);

    const write = (line) => {
      socket.write(line + "\r\n");
    };

    socket.on("error", (err) => finish(new Error(`SMTP error: ${err.message}`)));
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line) continue;
        // Wait until final line of multi-line SMTP response (code followed by space)
        if (!/^\d{3} /.test(line)) continue;
        const code = Number(line.slice(0, 3));

        if (code >= 400) {
          const hint = code === 535 ? " (Gmail App Password galat ho sakta hai — 16-letter App Password use karein.)" : "";
          return finish(new Error(`SMTP ${code}: ${line.slice(4)}${hint}`));
        }

        if (step === 0 && code === 220) {
          step = 1;
          write("EHLO skymate.local");
        } else if (step === 1 && code === 250) {
          step = 2;
          write("AUTH LOGIN");
        } else if (step === 2 && code === 334) {
          step = 3;
          write(Buffer.from(cleanUser, "utf8").toString("base64"));
        } else if (step === 3 && code === 334) {
          step = 4;
          write(Buffer.from(cleanPass, "utf8").toString("base64"));
        } else if (step === 4 && code === 235) {
          step = 5;
          write(`MAIL FROM:<${cleanUser}>`);
        } else if (step === 5 && code === 250) {
          step = 6;
          write(`RCPT TO:<${cleanTo}>`);
        } else if (step === 6 && code === 250) {
          step = 7;
          write("DATA");
        } else if (step === 7 && code === 354) {
          step = 8;
          socket.write(message + "\r\n.\r\n");
        } else if (step === 8 && code === 250) {
          step = 9;
          write("QUIT");
          return finish(null, { ok: true, to: cleanTo, response: line });
        }
      }
    });
  });
}

module.exports = {
  isValidEmail,
  encodeHeaderUtf8,
  formatRfcMessage,
  sendSmtpEmail,
};
