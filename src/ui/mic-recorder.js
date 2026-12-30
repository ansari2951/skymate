// Studio-grade 16kHz mono PCM WAV recorder with Smart VAD Silence Auto-Stop & Silence Trimming.
// Fixes:
//  - 7-second blind wait after speaking (auto-stops ~1.1s after user stops talking!)
//  - trailing-silence word-loop hallucinations (trims dead air before upload!)
//  - quiet laptop mics (auto-gain boost) and stereo headsets (picks stronger channel)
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

    async function start({
      maxMs = 9500,
      silenceStopMs = 1050,
      noSpeechStopMs = 4500,
      deviceId = "",
      onAutoStop,
      onLevel,
    } = {}) {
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
      zeroGain.gain.value = 0;
      chunks = [];
      active = true;

      const startedAt = Date.now();
      let noiseFloor = 0.004;
      let speechStarted = false;
      let lastSpeechAt = 0;
      let vadStopping = false;

      processor.onaudioprocess = (e) => {
        if (!active) return;
        const nCh = e.inputBuffer.numberOfChannels;
        const len = e.inputBuffer.length;
        const mono = new Float32Array(len);
        let framePeak = 0;
        let energySum = 0;

        if (nCh >= 2) {
          const left = e.inputBuffer.getChannelData(0);
          const right = e.inputBuffer.getChannelData(1);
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
            const v = srcCh[i];
            mono[i] = v;
            const a = Math.abs(v);
            if (a > framePeak) framePeak = a;
            energySum += v * v;
          }
        } else {
          const left = e.inputBuffer.getChannelData(0);
          mono.set(left);
          for (let i = 0; i < len; i++) {
            const v = left[i];
            const a = Math.abs(v);
            if (a > framePeak) framePeak = a;
            energySum += v * v;
          }
        }

        const rms = Math.sqrt(energySum / Math.max(1, len));
        chunks.push(mono);

        const now = Date.now();
        const elapsed = now - startedAt;

        // Calibrate room noise floor during first ~300ms
        if (!speechStarted && elapsed < 350) {
          noiseFloor = Math.max(0.002, noiseFloor * 0.65 + rms * 0.35);
        }
        const speechThreshold = Math.max(0.012, noiseFloor * 2.8);
        if (rms >= speechThreshold || framePeak >= speechThreshold * 2.6) {
          speechStarted = true;
          lastSpeechAt = now;
        }

        if (onLevel) {
          onLevel(Math.min(100, Math.round(framePeak * 220)), speechStarted);
        }

        // Smart VAD auto-stop so user doesn't wait 7 seconds after speaking!
        if (!vadStopping && onAutoStop) {
          if (speechStarted && elapsed > 600 && now - lastSpeechAt >= silenceStopMs) {
            vadStopping = true;
            setTimeout(() => { if (active) onAutoStop(); }, 0);
          } else if (!speechStarted && noSpeechStopMs > 0 && elapsed >= noSpeechStopMs) {
            vadStopping = true;
            setTimeout(() => { if (active) onAutoStop(); }, 0);
          }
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

      if (peak < 0.0008) return { silent: true, wavBase64: "", peak };

      // Trim dead leading/trailing silence (keeps 160ms padding so words never clip!)
      const trimThresh = Math.max(0.004, peak * 0.06);
      const pad = Math.floor(16000 * 0.16);
      let startIdx = 0;
      let endIdx = outLen - 1;
      while (startIdx < outLen && Math.abs(downsampled[startIdx]) < trimThresh) startIdx++;
      while (endIdx > startIdx && Math.abs(downsampled[endIdx]) < trimThresh) endIdx--;
      startIdx = Math.max(0, startIdx - pad);
      endIdx = Math.min(outLen - 1, endIdx + pad);

      const trimmed = downsampled.subarray(startIdx, endIdx + 1);
      if (trimmed.length < 16000 * 0.18) return { silent: true, wavBase64: "", peak };

      // Auto-gain normalize quiet mics (up to 14x boost capped safely at 0.78 peak)
      const out = new Float32Array(trimmed.length);
      const gain = peak < 0.75 ? Math.min(14, 0.75 / peak) : 1;
      for (let i = 0; i < trimmed.length; i++) {
        out[i] = Math.max(-0.98, Math.min(0.98, trimmed[i] * gain));
      }

      return { silent: false, wavBase64: encodeWav(out, 16000), peak, durationMs: Math.round((out.length / 16000) * 1000) };
    }

    return {
      start,
      stop,
      get active() { return active; },
    };
  }

  window.SkyMic = { createWavRecorder };
})();
