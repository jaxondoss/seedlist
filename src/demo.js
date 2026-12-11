// The Seedlist 100: a hand-labeled library (house, electronic house, pop, rock) used in demo mode
// and mixed into your own liked songs. Built by library/build-library.mjs.
import fs from 'node:fs';
import { normalizeSpec } from './spec-schema.js';

const raw = JSON.parse(fs.readFileSync(new URL('../library/seedlist-100.json', import.meta.url), 'utf8'));
export const SEED_LIBRARY = raw.map((s) => ({ ...s, spec: normalizeSpec(s.spec) }));
export const DEMO_LIBRARY = SEED_LIBRARY;

const key = (s) => `${s.title} ${s.channel}`.toLowerCase().replace(/\(.*?\)|[^a-z0-9]/g, '');

/** Your songs plus any Seedlist-100 songs you don't already have. */
export function withSeedLibrary(songs) {
  const have = new Set(songs.flatMap((s) => [s.id, key(s)]));
  return [...songs, ...SEED_LIBRARY.filter((s) => !have.has(s.spec.youtube_id) && !have.has(key(s)))];
}
