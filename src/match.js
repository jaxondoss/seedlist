// Scores how close each library song is to the seed song's vibe spec.
import { NUMERIC_FIELDS } from './spec-schema.js';
import { genreSimilarity, isElectronic } from './genres.js';
import { keySimilarity, toCamelot } from './camelot.js';

const WEIGHTS = { energy: 3, valence: 2.5, danceability: 2, acousticness: 1.5, instrumentalness: 1 };

// Tempo tolerance by genre (docs/research/matching.md §2): [perfect within, zero at], as a share of the BPM.
const TEMPO_TOL = { strict: [0.025, 0.08], loose: [0.05, 0.25] };

/**
 * 1 when close enough to mix. House/electronic is strict (±3 BPM at 124 is perfect, ±8% is 0);
 * pop/rock is loose. Half/double time still counts, at 0.8 (tempo detectors often get this wrong).
 */
export function tempoSimilarity(a, b, strict = false) {
  if (!a || !b) return 0.5;
  const [full, zero] = TEMPO_TOL[strict ? 'strict' : 'loose'];
  const score = (x) => {
    const d = Math.abs(a - x) / a;
    return d <= full ? 1 : Math.max(0, 1 - (d - full) / (zero - full));
  };
  return Math.max(score(b), 0.8 * score(b * 2), 0.8 * score(b / 2));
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
    tempo: tempoSimilarity(seed.tempo_bpm, spec.tempo_bpm, isElectronic(seed.genres) && isElectronic(spec.genres)),
    genre: genreSimilarity(seed.genres, spec.genres),
    mood: tagSimilarity([...seed.moods, ...seed.vibe_tags], [...spec.moods, ...spec.vibe_tags]),
    emotion: emotionSimilarity(seed, spec),
    key: keySimilarity(seed.key, spec.key),
  };
  // Skip any part the seed (or, for key, either song) has no info for. Weights: docs/research/matching.md.
  const w = {
    sound: 0.35,
    tempo: seed.tempo_bpm ? 0.1 : 0,
    genre: seed.genres.length ? 0.25 : 0,
    mood: seed.moods.length + seed.vibe_tags.length ? 0.1 : 0,
    emotion: 0.1,
    key: parts.key === null ? 0 : 0.1,
  };
  let total = 0, score = 0;
  for (const k in w) { total += w[k]; score += w[k] * parts[k]; }
  score /= total;
  return { score, parts };
}

/**
 * Same emotion corner = 1, shares one side (e.g. both calm) = 0.4, opposite corner = 0.
 * A song within 0.1 of a dividing line counts as being on both sides of it,
 * so borderline songs aren't punished for a tiny difference.
 */
export function emotionSimilarity(a, b) {
  const near = (x) => Math.abs(x - 0.5) < 0.1;
  const sameSide = (x, y) => near(x) || near(y) || (x >= 0.5) === (y >= 0.5);
  const e = sameSide(a.energy, b.energy), v = sameSide(a.valence, b.valence);
  return e && v ? 1 : e || v ? 0.4 : 0;
}

const norm = (s) => s.toLowerCase().replace(/\(.*?\)|\[.*?\]|official|video|audio|lyrics?|[^a-z0-9]/g, '');

const artistOf = (s) => (s.spec.artist || s.channel || '').toLowerCase().replace(/\s*-\s*topic$|vevo$/g, '').trim();

/**
 * Rank library songs by similarity, leaving out the seed song itself.
 * Variety: after an artist's first `maxPerArtist` songs, their other songs move below everyone else's.
 */
export function rankSongs(seed, songs, { excludeId, maxPerArtist = 2 } = {}) {
  const seedTitle = seed.title ? norm(seed.title) : null;
  const ranked = songs
    .filter((s) => s.spec && s.id !== excludeId && !(seedTitle && seedTitle.length > 3 && norm(s.title).includes(seedTitle)))
    .map((s) => ({ ...s, ...similarity(seed, s.spec) }))
    .sort((a, b) => b.score - a.score);
  if (!maxPerArtist) return ranked;
  const seen = {}, main = [], extra = [];
  for (const s of ranked) {
    const a = artistOf(s);
    seen[a] = (seen[a] || 0) + 1;
    (a && seen[a] > maxPerArtist ? extra : main).push(s);
  }
  return [...main, ...extra];
}

/** A short plain-English reason, used when AI picking is off. */
export function explain(seed, song) {
  const shared = song.spec.genres.filter((g) => seed.genres.includes(g));
  const sharedMood = [...song.spec.moods, ...song.spec.vibe_tags].filter((m) => [...seed.moods, ...seed.vibe_tags].includes(m));
  const bits = [];
  if (shared.length) bits.push(shared.slice(0, 2).join(' / '));
  if (sharedMood.length) bits.push(sharedMood.slice(0, 2).join(', '));
  if (Math.abs(seed.energy - song.spec.energy) < 0.12) bits.push('same energy');
  const k = keySimilarity(seed.key, song.spec.key);
  if (k >= 0.85) bits.push(`key ${toCamelot(song.spec.key)}`);
  if (seed.tempo_bpm && song.spec.tempo_bpm && Math.abs(seed.tempo_bpm - song.spec.tempo_bpm) <= 3) bits.push(`${Math.round(song.spec.tempo_bpm)} BPM`);
  return bits.length ? `Shares: ${bits.join(' · ')}` : 'Similar overall sound';
}
