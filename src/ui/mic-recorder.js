// Studio-grade 16kHz mono PCM WAV recorder for SkyMate renderer windows.
// Fixes quiet laptop mics (auto-gain boost) and stereo headsets (picks active channel).
// Works 100% natively in Electron without broken webkitSpeechRecognition.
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
    let zeroGain = null;
    let chunks = [];
    let active = false;
    let autoTimer = null;

    async function start({ maxMs = 7000, deviceId = "", onAutoStop, onLevel } = {}) {
      if (active) return;
      const audioConstraint = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      if (deviceId) audioConstraint.deviceId = { exact: deviceId };

      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      } catch {
        // Fallback to default device if selected mic was unplugged
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      }

      ctx = new AudioContext();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      source = ctx.createMediaStreamSource(stream);
      processor = ctx.createScriptProcessor(4096, 2, 1);
      zeroGain = ctx.createGain();
      zeroGain.gain.value = 0; // Prevent speaker feedback while keeping graph alive
      chunks = [];
      active = true;

      processor.onaudioprocess = (e) => {
        if (!active) return;
        const nCh = e.inputBuffer.numberOfChannels;
        const len = e.inputBuffer.length;
        const mono = new Float32Array(len);
        let framePeak = 0;
        if (nCh >= 2) {
          const left = e.inputBuffer.getChannelData(0);
          const right = e.inputBuffer.getChannelData(1);
          // Pick whichever channel carries stronger signal (fixes L-only/R-only headsets)
          let lp = 0;
          let rp = 0;
          for (let i = 0; i < len; i++) {
            const al = Math.abs(left[i]);
            const ar = Math.abs(right[i]);
            if (al > lp) lp = al;
            if (ar > rp) rp = ar;
          }
          const srcCh = rp > lp * 1.4 ? right : left;
          for (let i = 0; i < len; i++) {
            mono[i] = srcCh[i];
            const a = Math.abs(srcCh[i]);
            if (a > framePeak) framePeak = a;
          }
        } else {
          const left = e.inputBuffer.getChannelData(0);
          mono.set(left);
          for (let i = 0; i < len; i++) {
            const a = Math.abs(left[i]);
            if (a > framePeak) framePeak = a;
          }
        }
        chunks.push(mono);
        if (onLevel) {
          onLevel(Math.min(100, Math.round(framePeak * 220)));
        }
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);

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
      try { zeroGain?.disconnect(); } catch {}
      try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
      try { await ctx?.close(); } catch {}
      stream = ctx = processor = source = zeroGain = null;

      const totalLen = chunks.reduce((a, b) => a + b.length, 0);
      if (totalLen < sampleRate * 0.2) return null;

      const merged = new Float32Array(totalLen);
      let pos = 0;
      for (const c of chunks) { merged.set(c, pos); pos += c.length; }
      chunks = [];

      // Downsample cleanly to 16kHz mono
      const ratio = sampleRate / 16000;
      const outLen = Math.floor(totalLen / ratio);
      const downsampled = new Float32Array(outLen);
      let peak = 0;
      for (let i = 0; i < outLen; i++) {
        const val = merged[Math.floor(i * ratio)] || 0;
        downsampled[i] = val;
        const a = Math.abs(val);
        if (a > peak) peak = a;
      }

      if (peak < 0.0005) return { silent: true, wavBase64: "", peak };

      // Auto-gain normalize quiet mics (up to 14x boost capped safely at 0.78 peak)
      if (peak < 0.75) {
        const gain = Math.min(14, 0.75 / peak);
        for (let i = 0; i < outLen; i++) {
          downsampled[i] = Math.max(-0.98, Math.min(0.98, downsampled[i] * gain));
        }
      }

      return { silent: false, wavBase64: encodeWav(downsampled, 16000), peak };
    }

    return {
      start,
      stop,
      get active() { return active; },
    };
  }

  window.SkyMic = { createWavRecorder };
})();
