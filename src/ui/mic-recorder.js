// Shared local 16kHz mono PCM WAV recorder for SkyMate renderer windows.
// Works inside Electron without webkitSpeechRecognition ("Mic error: network").
(function () {
  function encodeWav(float32Samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + float32Samples.length * 2);
    const view = new DataView(buffer);
    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + float32Samples.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, float32Samples.length * 2, true);
    let offset = 44;
    for (let i = 0; i < float32Samples.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function createWavRecorder() {
    let stream = null;
    let ctx = null;
    let processor = null;
    let source = null;
    let chunks = [];
    let active = false;
    let autoTimer = null;

    async function start({ maxMs = 7000, onAutoStop } = {}) {
      if (active) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ctx = new AudioContext();
      source = ctx.createMediaStreamSource(stream);
      processor = ctx.createScriptProcessor(4096, 1, 1);
      chunks = [];
      active = true;
      processor.onaudioprocess = (e) => {
        if (!active) return;
        chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      source.connect(processor);
      processor.connect(ctx.destination);
      if (maxMs > 0) {
        autoTimer = setTimeout(() => {
          if (active && onAutoStop) onAutoStop();
        }, maxMs);
      }
    }

    async function stop() {
      if (!active) return null;
      active = false;
      clearTimeout(autoTimer);
      autoTimer = null;
      const sampleRate = ctx?.sampleRate || 48000;
      try { processor?.disconnect(); } catch {}
      try { source?.disconnect(); } catch {}
      try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
      try { await ctx?.close(); } catch {}
      stream = ctx = processor = source = null;

      const totalLen = chunks.reduce((a, b) => a + b.length, 0);
      if (totalLen < sampleRate * 0.25) return null; // Too short

      // Downsample cleanly to 16kHz mono to keep payload tiny & fast
      const ratio = sampleRate / 16000;
      const outLen = Math.floor(totalLen / ratio);
      const merged = new Float32Array(totalLen);
      let pos = 0;
      for (const c of chunks) { merged.set(c, pos); pos += c.length; }
      chunks = [];

      const downsampled = new Float32Array(outLen);
      let peak = 0;
      for (let i = 0; i < outLen; i++) {
        const val = merged[Math.floor(i * ratio)] || 0;
        downsampled[i] = val;
        if (Math.abs(val) > peak) peak = Math.abs(val);
      }
      if (peak < 0.008) return { silent: true, wavBase64: "" };
      return { silent: false, wavBase64: encodeWav(downsampled, 16000) };
    }

    return {
      start,
      stop,
      get active() { return active; },
    };
  }

  window.SkyMic = { createWavRecorder };
})();
