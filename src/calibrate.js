// Turns the engine's raw score (0-1) into the % the user sees, plus a word label.
// Anchors come from the Seedlist 100 (node test/benchmark.js): a random pair scores ~0.55 raw,
// a song from the same DJ group ~0.76, and above ~0.85 about half the pairs are true group-mates.
const POINTS = [[0, 0], [0.36, 10], [0.545, 40], [0.7, 70], [0.8, 85], [0.9, 95], [1, 100]];

/** Raw score → whole-number percent, by straight lines between the anchor points. */
export function toPercent(raw) {
  const x = Math.min(1, Math.max(0, raw));
  for (let i = 1; i < POINTS.length; i++) {
    const [x0, y0] = POINTS[i - 1], [x1, y1] = POINTS[i];
    if (x <= x1) return Math.round(y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
  }
  return 100;
}

export const LABELS = [[92, 'Twin'], [80, 'Close'], [62, 'Cousin'], [0, 'Distant']];
/** Twin = could mix straight in, Close = same set, Cousin = same family, Distant = different world. */
export const labelFor = (pct) => LABELS.find(([min]) => pct >= min)[1];
