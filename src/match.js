// Scores how close each library song is to the seed song's vibe spec.
import { NUMERIC_FIELDS } from './spec-schema.js';

const WEIGHTS = { energy: 3, valence: 2.5, danceability: 2, acousticness: 1.5, instrumentalness: 1 };

/** 1 when equal; allows half/double time (a 70 BPM ballad "feels" like 140). */
export function tempoSimilarity(a, b) {
  if (!a || !b) return 0.5;
  const diff = Math.min(...[b, b * 2, b / 2].map((x) => Math.abs(a - x) / a));
  return Math.max(0, 1 - diff / 0.25);
}

const words = (t) => t.split(/[\s\-/&,]+/).filter((w) => w.length > 2);

/** Overlap between two tag lists. Exact tag = 1, sharing a word ("indie rock" vs "rock") = 0.5. */
export function tagSimilarity(a = [], b = []) {
  if (!a.length || !b.length) return 0;
  const best = (t, list) =>
    Math.max(...list.map((u) => (t === u ? 1 : words(t).some((w) => words(u).includes(w)) ? 0.5 : 0)));
  const ab = a.reduce((s, t) => s + best(t, b), 0) / a.length;
  const ba = b.reduce((s, t) => s + best(t, a), 0) / b.length;
  return (ab + ba) / 2;
}

export function similarity(seed, spec) {
  let num = 0, wsum = 0;
  for (const f of NUMERIC_FIELDS) {
    num += WEIGHTS[f] * (1 - Math.abs(seed[f] - spec[f]));
    wsum += WEIGHTS[f];
  }
  const parts = {
    sound: num / wsum,
    tempo: tempoSimilarity(seed.tempo_bpm, spec.tempo_bpm),
    genre: tagSimilarity(seed.genres, spec.genres),
    mood: tagSimilarity([...seed.moods, ...seed.vibe_tags], [...spec.moods, ...spec.vibe_tags]),
  };
  const score = 0.45 * parts.sound + 0.1 * parts.tempo + 0.25 * parts.genre + 0.2 * parts.mood;
  return { score, parts };
}

const norm = (s) => s.toLowerCase().replace(/\(.*?\)|\[.*?\]|official|video|audio|lyrics?|[^a-z0-9]/g, '');

/** Rank library songs by similarity, leaving out the seed song itself. */
export function rankSongs(seed, songs, { excludeId } = {}) {
  const seedTitle = seed.title ? norm(seed.title) : null;
  return songs
    .filter((s) => s.spec && s.id !== excludeId && !(seedTitle && seedTitle.length > 3 && norm(s.title).includes(seedTitle)))
    .map((s) => ({ ...s, ...similarity(seed, s.spec) }))
    .sort((a, b) => b.score - a.score);
}

/** A short plain-English reason, used when AI picking is off. */
export function explain(seed, song) {
  const shared = song.spec.genres.filter((g) => seed.genres.includes(g));
  const sharedMood = [...song.spec.moods, ...song.spec.vibe_tags].filter((m) => [...seed.moods, ...seed.vibe_tags].includes(m));
  const bits = [];
  if (shared.length) bits.push(shared.slice(0, 2).join(' / '));
  if (sharedMood.length) bits.push(sharedMood.slice(0, 2).join(', '));
  if (Math.abs(seed.energy - song.spec.energy) < 0.12) bits.push('same energy');
  return bits.length ? `Shares: ${bits.join(' · ')}` : 'Similar overall sound';
}
