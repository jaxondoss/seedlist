// Measures a song's sound from raw audio samples.
// Pure functions: runs in the browser (on an uploaded file) and in Node (in tests).

const FRAME = 2048;
const HOP = 512;
const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Krumhansl-Kessler key profiles
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// In-place radix-2 FFT
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

function correlate(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db || 1);
}

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** Pick the section to analyse: up to 60 s starting a quarter of the way in (skips intros). */
export function pickSegment(samples, sampleRate, seconds = 60) {
  const len = Math.min(samples.length, Math.floor(seconds * sampleRate));
  const start = samples.length > len ? Math.floor(Math.min(samples.length * 0.25, samples.length - len)) : 0;
  return samples.subarray(start, start + len);
}

export function estimateTempo(flux, frameRate) {
  // Onset strength: remove slow trend, keep only rises
  const w = 16;
  const env = flux.map((v, i) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(flux.length - 1, i + w); k++) { s += flux[k]; c++; }
    return Math.max(0, v - s / c);
  });
  const minLag = Math.floor((60 / 200) * frameRate);
  const maxLag = Math.ceil((60 / 60) * frameRate);
  const ac = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += env[i] * env[i + lag];
    ac[lag] = s / (env.length - lag);
  }
  // Prefer tempos near 120 BPM (log-scale bell curve) so we don't pick half/double time
  let best = minLag, bestVal = -Infinity, sum = 0, count = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * frameRate) / lag;
    const weighted = ac[lag] * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    sum += ac[lag]; count++;
    if (weighted > bestVal) { bestVal = weighted; best = lag; }
  }
  // Parabolic interpolation for a finer tempo
  let lag = best;
  if (best > minLag && best < maxLag) {
    const a = ac[best - 1], b = ac[best], c = ac[best + 1];
    const d = a - 2 * b + c;
    if (d !== 0) lag = best + (0.5 * (a - c)) / d;
  }
  const mean = sum / count || 1;
  return { bpm: round((60 * frameRate) / lag, 1), beatStrength: round(Math.min(1, (ac[best] / mean - 1) / 4)) };
}

export function estimateKey(chroma) {
  let best = { score: -Infinity };
  for (let k = 0; k < 12; k++) {
    for (const [mode, profile] of [['major', MAJOR], ['minor', MINOR]]) {
      const rotated = profile.map((_, i) => profile[(i - k + 12) % 12]);
      const score = correlate(chroma, rotated);
      if (score > best.score) best = { key: KEYS[k], mode, score };
    }
  }
  return { key: best.key, mode: best.mode, keyConfidence: round(Math.max(0, best.score)) };
}

/**
 * Analyse mono samples. Returns plain numbers that describe the sound.
 * @param {Float32Array} samples mono audio, -1..1
 * @param {number} sampleRate
 * @param {number} [durationSec] full track length, if known
 */
export function analyzeSamples(samples, sampleRate, durationSec) {
  const seg = pickSegment(samples, sampleRate);
  const frames = Math.floor((seg.length - FRAME) / HOP) + 1;
  if (frames < 32) throw new Error('Audio is too short to analyse (need a few seconds).');

  const window = new Float32Array(FRAME).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
  const binHz = sampleRate / FRAME;
  const half = FRAME / 2;
  const pitchClass = new Int8Array(half).fill(-1);
  for (let b = 1; b < half; b++) {
    const f = b * binHz;
    if (f >= 55 && f <= 5000) pitchClass[b] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12 + 9) % 12;
  }

  const re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  let prev = new Float64Array(half);
  const rmsDb = [], centroid = [], flux = [], zcr = [];
  const chroma = new Array(12).fill(0);
  let low = 0, mid = 0, high = 0;

  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    let sq = 0, crossings = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = seg[off + i];
      sq += s * s;
      if (i && (s >= 0) !== (seg[off + i - 1] >= 0)) crossings++;
      re[i] = s * window[i];
      im[i] = 0;
    }
    rmsDb.push(10 * Math.log10(sq / FRAME + 1e-10));
    zcr.push(crossings / FRAME);
    fft(re, im);
    const mag = new Float64Array(half);
    let wsum = 0, msum = 0, fl = 0;
    for (let b = 1; b < half; b++) {
      const m = Math.hypot(re[b], im[b]);
      mag[b] = m;
      const hz = b * binHz;
      wsum += hz * m; msum += m;
      const lm = Math.log1p(100 * m), lp = Math.log1p(100 * prev[b]);
      if (lm > lp) fl += lm - lp;
      const e = m * m;
      if (hz < 250) low += e; else if (hz < 4000) mid += e; else high += e;
      if (pitchClass[b] >= 0) chroma[pitchClass[b]] += m;
    }
    centroid.push(msum ? wsum / msum : 0);
    flux.push(fl);
    prev = mag;
  }

  const frameRate = sampleRate / HOP;
  const { bpm, beatStrength } = estimateTempo(flux, frameRate);
  const key = estimateKey(chroma);

  // Onsets (drum hits, note starts): clear peaks in flux, at least 70 ms apart
  const sortedFlux = [...flux].sort((a, b) => a - b);
  const med = pct(sortedFlux, 0.5), top = pct(sortedFlux, 0.99);
  const thresh = med + 0.25 * (top - med) + 1e-9;
  const minGap = Math.round(0.07 * frameRate);
  let onsets = 0, last = -Infinity;
  for (let i = 1; i < flux.length - 1; i++) {
    if (flux[i] > thresh && flux[i] >= flux[i - 1] && flux[i] > flux[i + 1] && i - last >= minGap) { onsets++; last = i; }
  }

  const loud = [...rmsDb].sort((a, b) => a - b);
  const total = low + mid + high || 1;
  const avgCentroid = centroid.reduce((s, x) => s + x, 0) / centroid.length;

  return {
    durationSec: round(durationSec ?? samples.length / sampleRate, 1),
    analysedSec: round(seg.length / sampleRate, 1),
    tempoBpm: bpm,
    beatStrength,                                     // 0..1, how steady/pronounced the beat is
    key: key.key,
    mode: key.mode,
    keyConfidence: key.keyConfidence,
    loudnessDb: round(pct(loud, 0.5), 1),              // median frame loudness, dBFS
    dynamicRangeDb: round(pct(loud, 0.95) - pct(loud, 0.1), 1),
    brightnessHz: Math.round(avgCentroid),            // spectral centroid: higher = brighter / harsher
    onsetsPerSec: round(onsets / (seg.length / sampleRate)),
    bassShare: round(low / total),
    midShare: round(mid / total),
    trebleShare: round(high / total),
    noisiness: round(zcr.reduce((s, x) => s + x, 0) / zcr.length, 3),
  };
}

/** Browser only: decode an uploaded File and analyse it. */
export async function analyzeFile(file) {
  const buf = await file.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const audio = await ctx.decodeAudioData(buf);
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const ch = audio.getChannelData(c);
      for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / audio.numberOfChannels;
    }
    return analyzeSamples(mono, audio.sampleRate, audio.duration);
  } finally {
    ctx.close();
  }
}
