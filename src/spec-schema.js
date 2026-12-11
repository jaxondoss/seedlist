import { z } from 'zod';
import { toCamelot } from './camelot.js';

// The "vibe spec": one shared fingerprint for every song, so any two songs can be compared.
export const SpecSchema = z.object({
  title: z.string().describe('Best guess of the song title'),
  artist: z.string().describe('Best guess of the artist, or "" if unknown'),
  genres: z.array(z.string()).describe('2-4 specific genres, most specific first, lowercase (e.g. "dream pop", "shoegaze")'),
  moods: z.array(z.string()).describe('2-4 emotional moods, lowercase (e.g. "melancholic", "euphoric")'),
  vibe_tags: z.array(z.string()).describe('3-6 vivid listening-context tags, lowercase (e.g. "late-night drive", "gym", "rainy day")'),
  energy: z.number().describe('0 = calm/ambient, 1 = intense/aggressive'),
  valence: z.number().describe('0 = sad/dark, 1 = happy/bright'),
  danceability: z.number().describe('0 = not danceable, 1 = made for dancing'),
  acousticness: z.number().describe('0 = fully electronic/produced, 1 = fully acoustic'),
  instrumentalness: z.number().describe('0 = vocals throughout, 1 = no vocals'),
  tempo_bpm: z.number().describe('Approximate tempo in BPM'),
  era: z.string().describe('Decade of the sound, e.g. "2010s"'),
  vocal_style: z.string().describe('Short description, e.g. "breathy female", "rap", "none"'),
  key: z.string().describe('Musical key as a Camelot code like "8A" (A minor) or "8B" (C major); "" if unsure'),
  instruments: z.array(z.string()).describe('2-5 main sounds, lowercase (e.g. "four-on-the-floor kick", "rhodes", "distorted guitar")'),
  structure: z.string().describe('Shape of the track, e.g. "club: long intro → groove → break → drop → outro" or "verse → chorus → bridge"'),
  summary: z.string().describe('One sentence describing the vibe'),
  confidence: z.number().describe('0-1: how sure you are about this spec'),
});

export const NUMERIC_FIELDS = ['energy', 'valence', 'danceability', 'acousticness', 'instrumentalness'];

const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0.5);
const cleanTags = (arr) => [...new Set((arr ?? []).map((t) => String(t).toLowerCase().trim()).filter(Boolean))].slice(0, 6);

/** Make any spec safe to use: numbers in range, tags lowercase and de-duplicated. */
export function normalizeSpec(spec) {
  const out = { ...spec };
  for (const f of NUMERIC_FIELDS) out[f] = clamp01(Number(spec[f]));
  out.confidence = clamp01(Number(spec.confidence ?? 0.5));
  const bpm = Number(spec.tempo_bpm);
  out.tempo_bpm = Number.isFinite(bpm) && bpm > 30 && bpm < 260 ? Math.round(bpm) : 0;
  out.genres = cleanTags(spec.genres);
  out.moods = cleanTags(spec.moods);
  out.vibe_tags = cleanTags(spec.vibe_tags);
  for (const f of ['title', 'artist', 'era', 'vocal_style', 'summary', 'structure']) out[f] = String(spec[f] ?? '');
  out.key = toCamelot(spec.key) || '';
  out.instruments = cleanTags(spec.instruments);
  out.set_role = SET_ROLES.includes(spec.set_role) ? spec.set_role : setRoleOf(out);
  if (spec.youtube_id) out.youtube_id = String(spec.youtube_id);
  out.emotion = emotionOf(out);
  return out;
}

// Thayer's mood model: energy (calm ↔ intense) × valence (sad ↔ happy) → 4 emotions.
export const EMOTIONS = {
  happy: { label: 'Happy', blurb: 'high energy, positive' },
  angry: { label: 'Angry / tense', blurb: 'high energy, negative' },
  sad: { label: 'Sad', blurb: 'low energy, negative' },
  relaxed: { label: 'Relaxed', blurb: 'low energy, positive' },
};

export function emotionOf({ energy, valence }) {
  if (energy >= 0.5) return valence >= 0.5 ? 'happy' : 'angry';
  return valence >= 0.5 ? 'relaxed' : 'sad';
}

// Where a track fits in a DJ set, from its energy (Mixed In Key's 1-10 scale, ÷10). See docs/research/matching.md §3.
export const SET_ROLES = ['warm-up', 'build', 'peak', 'cool-down'];
export function setRoleOf({ energy }) {
  return energy >= 0.8 ? 'peak' : energy >= 0.55 ? 'build' : 'warm-up';
}
