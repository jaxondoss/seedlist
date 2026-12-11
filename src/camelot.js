// Musical key matching on the Camelot wheel. See docs/research/matching.md §1.
// A = minor ring, B = major ring. Numbers 1-12 go round like a clock.

const NOTES = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11, cb: 11 };
// Pitch class → Camelot number.
const MAJOR = { 11: 1, 6: 2, 1: 3, 8: 4, 3: 5, 10: 6, 5: 7, 0: 8, 7: 9, 2: 10, 9: 11, 4: 12 };
const MINOR = { 8: 1, 3: 2, 10: 3, 5: 4, 0: 5, 7: 6, 2: 7, 9: 8, 4: 9, 11: 10, 6: 11, 1: 12 };

/** "8A", "A minor", "Am", "F#m", "C major", "Db" → "8A"-style code, or null. */
export function toCamelot(key) {
  if (!key || typeof key !== 'string') return null;
  const k = key.trim().toLowerCase().replace('♯', '#').replace('♭', 'b');
  const cam = k.match(/^(1[0-2]|[1-9])\s*([ab])$/);
  if (cam) return cam[1] + cam[2].toUpperCase();
  const m = k.match(/^([a-g])([#b]?)\s*(m|min|minor|maj|major)?$/);
  if (!m) return null;
  const pc = NOTES[m[1] + m[2]];
  if (pc === undefined) return null;
  const minor = m[3] && m[3].startsWith('m') && !m[3].startsWith('maj');
  return minor ? MINOR[pc] + 'A' : MAJOR[pc] + 'B';
}

/**
 * Same key = 1. One step round the wheel, or the relative major/minor = 0.85.
 * Diagonal (one step + ring switch) or two steps = 0.5. Anything else = 0.15.
 * Returns null when either key is unknown, so the key part is skipped.
 */
export function keySimilarity(a, b) {
  const x = toCamelot(a), y = toCamelot(b);
  if (!x || !y) return null;
  const n1 = parseInt(x), n2 = parseInt(y);
  const d = Math.min(Math.abs(n1 - n2), 12 - Math.abs(n1 - n2));
  const sameRing = x.at(-1) === y.at(-1);
  if (d === 0 && sameRing) return 1;
  if ((d === 1 && sameRing) || (d === 0 && !sameRing)) return 0.85;
  if ((d === 1 && !sameRing) || (d === 2 && sameRing)) return 0.5;
  return 0.15;
}
