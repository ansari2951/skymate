// Timers & Reminders manager for SkyMate.
// Parses Roman Urdu / Hinglish / English timers like:
//   "10 minute baad chai ka yaad dila dena"
//   "30 second timer lagao"
//   "reminder 5 min meeting"

function parseReminder(raw) {
  const text = String(raw || "").trim();
  const match =
    /(\d+)\s*(sec|secs|second|seconds|s|min|mins|minute|minutes|m|hour|hours|hr|hrs|ghanta|ghante|h)\b/i.exec(text);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 720) return null;

  const unit = match[2].toLowerCase();
  let multiplier = 60 * 1000;
  let unitLabel = "minute";
  if (/^(s|sec)/.test(unit)) {
    multiplier = 1000;
    unitLabel = "second";
  } else if (/^(h|hr|hour|ghant)/.test(unit)) {
    multiplier = 3600 * 1000;
    unitLabel = "hour";
  }

  let message = text
    .replace(match[0], "")
    .replace(/\b(?:yaar|yar|bhai|please|plz|zara|baad|mein|me|ka|ki|ke|ko|yaad|dila|dila\s*dena|dein|dena|lagao|laga\s*do|set|timer|reminder|remind|after|for|a|an|in)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!message) message = "Timer complete!";
  return {
    ms: amount * multiplier,
    amount,
    unitLabel,
    message,
    label: `${amount} ${unitLabel} ka reminder lag gaya: "${message}"`,
  };
}

function createReminderManager({ onFire } = {}) {
  const active = new Map();
  let seq = 1;

  function schedule({ ms, message }) {
    const id = String(seq++);
    const endsAt = Date.now() + ms;
    const handle = setTimeout(() => {
      active.delete(id);
      onFire?.({ id, message });
    }, ms);
    handle.unref?.();
    active.set(id, { id, message, endsAt, handle });
    return { id, message, endsAt };
  }

  function clearAll() {
    for (const item of active.values()) clearTimeout(item.handle);
    active.clear();
  }

  function list() {
    return [...active.values()].map(({ id, message, endsAt }) => ({ id, message, endsAt }));
  }

  return { schedule, clearAll, list, get count() { return active.size; } };
}

module.exports = { parseReminder, createReminderManager };
