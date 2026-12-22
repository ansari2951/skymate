// Optional double-tap Space detector for quick voice listening toggle.

function createDoubleSpaceDetector({ windowMs = 380, onTrigger } = {}) {
  let lastTap = 0;

  function tap(now = Date.now()) {
    if (lastTap && now - lastTap <= windowMs) {
      lastTap = 0;
      onTrigger?.();
      return true;
    }
    lastTap = now;
    return false;
  }

  function reset() {
    lastTap = 0;
  }

  return { tap, reset };
}

module.exports = { createDoubleSpaceDetector };
