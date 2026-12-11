// Learns from you, locally. Removing a song from a seed's list pushes it down next time
// for that seed (and a little for every seed); keeping it in a playlist nudges it up.
// Stored in data/feedback.json, never sent anywhere.
import fs from 'node:fs';

const FILE = 'data/feedback.json';
const empty = () => ({ pairs: {}, songs: {} });

export function loadFeedback(file = FILE) {
  try { return { ...empty(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return empty(); }
}
export function saveFeedback(fb, file = FILE) {
  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync(file, JSON.stringify(fb));
}

export const seedKeyOf = (seed) => `${seed.title} ${seed.artist}`.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80) || 'unknown';
const clamp = (x, a) => Math.max(-a, Math.min(a, x));

/** kind: 'remove' (−1) or 'keep' (+1). */
export function record(fb, seedKey, songId, kind) {
  const d = kind === 'remove' ? -1 : 1;
  const pk = `${seedKey}|${songId}`;
  fb.pairs[pk] = clamp((fb.pairs[pk] || 0) + d, 3);
  fb.songs[songId] = clamp((fb.songs[songId] || 0) + d, 5);
  return fb;
}

/** Score change for one song: up to ±0.15 for this exact seed, ±0.04 across all seeds. */
export function adjustment(fb, seedKey, songId) {
  const pair = fb.pairs[`${seedKey}|${songId}`] || 0;
  const song = fb.songs[songId] || 0;
  return 0.05 * pair + 0.008 * song;
}

/** Apply feedback to a ranked list and re-sort. */
export function applyFeedback(fb, seedKey, ranked) {
  if (!Object.keys(fb.songs).length) return ranked;
  return ranked
    .map((s) => ({ ...s, score: Math.min(1, Math.max(0, s.score + adjustment(fb, seedKey, s.id))) }))
    .sort((a, b) => b.score - a.score);
}
