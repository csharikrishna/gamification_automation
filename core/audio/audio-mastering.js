// Internal component; loaded before its consumer in the browser and required in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createAudioMastering = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (clamp) {
  'use strict';
  function applyRestrainedMastering(outL, outR, sampleRate, options = {}) {
      const targetLufs = typeof options.targetLufs === 'number' ? options.targetLufs : -13.0;
      const ceiling = typeof options.ceiling === 'number' ? clamp(options.ceiling, 0.5, 0.95) : 0.891;
      const knee = ceiling * 0.84;

      const pre = analyzeLoudness([outL, outR], sampleRate);
      let gainDb = 0;

      if (Number.isFinite(pre.integratedLufs) && pre.integratedLufs > -45) {
        const rawDeltaDb = targetLufs - pre.integratedLufs;
        const maxMakeupDb = pre.activeBlockRatio >= 0.25 ? 9.5 : 3.0;
        gainDb = clamp(rawDeltaDb, -12.0, maxMakeupDb);
      }

      const gain = Math.pow(10, gainDb / 20);
      const n = outL.length;
      for (let s = 0; s < n; s++) {
        let l = outL[s] * gain;
        let r = outR[s] * gain;
        const m = Math.max(Math.abs(l), Math.abs(r));
        if (m > knee) {
          // Linked stereo soft-knee limiting so L/R balance is preserved
          const excess = m - knee;
          const span = Math.max(1e-6, ceiling - knee);
          const compressed = knee + span * Math.tanh(excess / span);
          const scale = Math.min(1, compressed / m);
          l *= scale;
          r *= scale;
        }
        // Hard safety ceiling strictly < 1.0 (zero Int16 clipping)
        if (Math.abs(l) > 0.95) l = Math.sign(l) * 0.95;
        if (Math.abs(r) > 0.95) r = Math.sign(r) * 0.95;
        outL[s] = l;
        outR[s] = r;
      }

      const post = analyzeLoudness([outL, outR], sampleRate);
      return {
        ...post,
        gainAppliedDb: Number(gainDb.toFixed(2)),
        targetLufs
      };
    }

    /**
     * ITU-R BS.1770-4 K-weighted integrated LUFS, peak, dynamic range, and stereo balance analyzer.
     * Accepts [Float32Array, Float32Array] or a 16-bit stereo WAV Buffer.
     */
  function analyzeLoudness(input, sampleRate = 48000) {
      let chL;
      let chR;
      let sr = sampleRate;

      if (typeof Buffer !== 'undefined' && Buffer.isBuffer(input)) {
        sr = input.readUInt32LE(24);
        const channels = input.readUInt16LE(22);
        const dataBytes = input.length - 44;
        const frames = Math.floor(dataBytes / (channels * 2));
        chL = new Float32Array(frames);
        chR = new Float32Array(frames);
        let o = 44;
        for (let i = 0; i < frames; i++) {
          const l = input.readInt16LE(o) / 32768;
          const r = channels > 1 ? input.readInt16LE(o + 2) / 32768 : l;
          chL[i] = l;
          chR[i] = r;
          o += channels * 2;
        }
      } else if (Array.isArray(input) && input.length >= 2) {
        chL = input[0];
        chR = input[1];
      } else {
        throw new Error('AudioDirector.analyzeLoudness expects [Float32Array, Float32Array] or WAV Buffer');
      }

      const n = chL.length;
      if (n === 0) {
        return {
          integratedLufs: -Infinity,
          peak: 0,
          peakDb: -Infinity,
          rmsDb: -Infinity,
          dynamicRangeDb: 0,
          stereoBalanceDb: 0,
          activeBlockRatio: 0
        };
      }

      // Stage 1: ITU-R BS.1770-4 high-shelf pre-filter (+4 dB @ ~1682 Hz)
      const f1 = 1681.974450955533;
      const g1 = 3.999843853973347;
      const q1 = 0.7071752369554196;
      const k1 = Math.tan((Math.PI * f1) / sr);
      const vh = Math.pow(10, g1 / 20);
      const vb = Math.pow(vh, 0.4996667741545416);
      const a0_1 = 1 + k1 / q1 + k1 * k1;
      const s1b0 = (vh + (vb * k1) / q1 + k1 * k1) / a0_1;
      const s1b1 = (2 * (k1 * k1 - vh)) / a0_1;
      const s1b2 = (vh - (vb * k1) / q1 + k1 * k1) / a0_1;
      const s1a1 = (2 * (k1 * k1 - 1)) / a0_1;
      const s1a2 = (1 - k1 / q1 + k1 * k1) / a0_1;

      // Stage 2: RLB high-pass filter (~38.14 Hz)
      const f2 = 38.13547087602444;
      const q2 = 0.5003270373238773;
      const k2 = Math.tan((Math.PI * f2) / sr);
      const a0_2 = 1 + k2 / q2 + k2 * k2;
      const s2b0 = 1 / a0_2;
      const s2b1 = -2 / a0_2;
      const s2b2 = 1 / a0_2;
      const s2a1 = (2 * (k2 * k2 - 1)) / a0_2;
      const s2a2 = (1 - k2 / q2 + k2 * k2) / a0_2;

      const kwL = new Float32Array(n);
      const kwR = new Float32Array(n);
      let l1x1 = 0, l1x2 = 0, l1y1 = 0, l1y2 = 0;
      let l2x1 = 0, l2x2 = 0, l2y1 = 0, l2y2 = 0;
      let r1x1 = 0, r1x2 = 0, r1y1 = 0, r1y2 = 0;
      let r2x1 = 0, r2x2 = 0, r2y1 = 0, r2y2 = 0;

      let peak = 0;
      let sumSqL = 0;
      let sumSqR = 0;

      for (let i = 0; i < n; i++) {
        const xl = chL[i];
        const xr = chR[i];
        const al = Math.abs(xl);
        const ar = Math.abs(xr);
        if (al > peak) peak = al;
        if (ar > peak) peak = ar;
        sumSqL += xl * xl;
        sumSqR += xr * xr;

        const y1L = s1b0 * xl + s1b1 * l1x1 + s1b2 * l1x2 - s1a1 * l1y1 - s1a2 * l1y2;
        l1x2 = l1x1; l1x1 = xl; l1y2 = l1y1; l1y1 = y1L;
        const y2L = s2b0 * y1L + s2b1 * l2x1 + s2b2 * l2x2 - s2a1 * l2y1 - s2a2 * l2y2;
        l2x2 = l2x1; l2x1 = y1L; l2y2 = l2y1; l2y1 = y2L;
        kwL[i] = y2L;

        const y1R = s1b0 * xr + s1b1 * r1x1 + s1b2 * r1x2 - s1a1 * r1y1 - s1a2 * r1y2;
        r1x2 = r1x1; r1x1 = xr; r1y2 = r1y1; r1y1 = y1R;
        const y2R = s2b0 * y1R + s2b1 * r2x1 + s2b2 * r2x2 - s2a1 * r2y1 - s2a2 * r2y2;
        r2x2 = r2x1; r2x1 = y1R; r2y2 = r2y1; r2y1 = y2R;
        kwR[i] = y2R;
      }

      // 400ms gated loudness blocks with 100ms step
      const win = Math.max(1, Math.floor(0.4 * sr));
      const step = Math.max(1, Math.floor(0.1 * sr));
      const blockEnergies = [];
      if (n <= win) {
        let e = 0;
        for (let i = 0; i < n; i++) e += kwL[i] * kwL[i] + kwR[i] * kwR[i];
        blockEnergies.push(e / n);
      } else {
        for (let start = 0; start + win <= n; start += step) {
          let e = 0;
          for (let i = start; i < start + win; i++) e += kwL[i] * kwL[i] + kwR[i] * kwR[i];
          blockEnergies.push(e / win);
        }
      }

      const absGateThresh = Math.pow(10, (-70 + 0.691) / 10);
      const absGated = blockEnergies.filter((e) => e >= absGateThresh);
      let integratedLufs = -Infinity;
      if (absGated.length > 0) {
        const absMean = absGated.reduce((a, b) => a + b, 0) / absGated.length;
        const absLufs = -0.691 + 10 * Math.log10(absMean);
        const relThresh = Math.pow(10, (absLufs - 10 + 0.691) / 10);
        const relGated = absGated.filter((e) => e >= relThresh);
        const finalMean = relGated.length > 0
          ? relGated.reduce((a, b) => a + b, 0) / relGated.length
          : absMean;
        integratedLufs = -0.691 + 10 * Math.log10(Math.max(1e-12, finalMean));
      }

      const rmsL = Math.sqrt(sumSqL / n);
      const rmsR = Math.sqrt(sumSqR / n);
      const rms = Math.sqrt((sumSqL + sumSqR) / (2 * n));
      const peakDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
      const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
      const dynamicRangeDb = Number.isFinite(peakDb) && Number.isFinite(rmsDb) ? Math.max(0, peakDb - rmsDb) : 0;
      const stereoBalanceDb = (rmsL > 1e-9 && rmsR > 1e-9) ? 20 * Math.log10(rmsL / rmsR) : 0;
      const activeBlockRatio = blockEnergies.length > 0 ? absGated.length / blockEnergies.length : 0;

      return {
        integratedLufs: Number.isFinite(integratedLufs) ? Number(integratedLufs.toFixed(2)) : -Infinity,
        peak: Number(peak.toFixed(4)),
        peakDb: Number.isFinite(peakDb) ? Number(peakDb.toFixed(2)) : -Infinity,
        rmsDb: Number.isFinite(rmsDb) ? Number(rmsDb.toFixed(2)) : -Infinity,
        dynamicRangeDb: Number(dynamicRangeDb.toFixed(2)),
        stereoBalanceDb: Number(stereoBalanceDb.toFixed(2)),
        activeBlockRatio: Number(activeBlockRatio.toFixed(3))
      };
    }
  return { applyRestrainedMastering, analyzeLoudness };
});
