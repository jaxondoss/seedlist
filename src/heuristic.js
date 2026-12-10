// Rule-based spec from measured audio. Used when AI is off or fails.
// Rough, but honest: confidence is set low so the UI can say so.
import { normalizeSpec } from './spec-schema.js';

const clamp = (x) => Math.min(1, Math.max(0, x));
const scale = (x, lo, hi) => clamp((x - lo) / (hi - lo));

export function guessTitleArtist(filename = '') {
  const base = filename.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').replace(/^\d+[\s.-]+/, '').trim();
  const parts = base.split(/\s+[-–]\s+/);
  return parts.length >= 2 ? { artist: parts[0], title: parts.slice(1).join(' - ') } : { artist: '', title: base };
}

export function specFromFeatures(f, filename) {
  const loud = scale(f.loudnessDb, -30, -8);
  const busy = scale(f.onsetsPerSec, 1, 6);
  const bright = scale(f.brightnessHz, 1000, 3500);
  const energy = clamp(0.45 * loud + 0.35 * busy + 0.2 * bright);
  const tempoDance = f.tempoBpm >= 95 && f.tempoBpm <= 135 ? 1 : f.tempoBpm >= 80 && f.tempoBpm <= 150 ? 0.6 : 0.3;
  const danceability = clamp(0.5 * tempoDance + 0.35 * (f.beatStrength ?? 0.5) + 0.15 * f.bassShare * 2);
  const acousticness = clamp(1 - (0.4 * loud + 0.3 * scale(f.bassShare, 0.2, 0.6) + 0.3 * (1 - scale(f.dynamicRangeDb, 8, 25))));
  const valence = clamp((f.mode === 'major' ? 0.6 : 0.35) + 0.25 * scale(f.tempoBpm, 70, 140) + 0.15 * bright - 0.1);

  const moods = [];
  if (valence > 0.6) moods.push('upbeat'); else if (valence < 0.4) moods.push('melancholic'); else moods.push('bittersweet');
  if (energy > 0.65) moods.push('intense'); else if (energy < 0.35) moods.push('calm');
  const tags = [];
  if (danceability > 0.65) tags.push('dance');
  if (energy < 0.35) tags.push('chill');
  if (energy > 0.7) tags.push('workout');
  if (acousticness > 0.6) tags.push('acoustic');
  if (valence < 0.4 && energy < 0.5) tags.push('late night');
  const genres = [];
  if (acousticness > 0.65) genres.push('acoustic');
  else if (danceability > 0.65 && f.bassShare > 0.4) genres.push('electronic');
  else if (energy > 0.7) genres.push('rock');
  else genres.push('pop');

  const { title, artist } = guessTitleArtist(filename);
  return normalizeSpec({
    title, artist, genres, moods, vibe_tags: tags,
    energy, valence, danceability, acousticness, instrumentalness: 0.3,
    tempo_bpm: f.tempoBpm, era: '', vocal_style: 'unknown',
    summary: `${moods.join(', ')} track around ${Math.round(f.tempoBpm)} BPM in ${f.key} ${f.mode} (estimated from the audio only).`,
    confidence: 0.3,
  });
}
