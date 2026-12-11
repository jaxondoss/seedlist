// A small genre family tree. Closeness = how far apart two genres sit in the tree.
// Each genre names its parent; roots have null. See docs/research/matching.md §4.

const PARENT = {
  // Electronic
  electronic: null, edm: 'electronic', dance: 'electronic', 'electronic dance': 'electronic',
  house: 'electronic', 'electronic house': 'house',
  'deep house': 'house', 'tech house': 'house', 'progressive house': 'house', 'melodic house': 'house',
  'afro house': 'house', 'organic house': 'house', 'french house': 'house', 'disco house': 'house',
  'nu disco': 'house', 'funky house': 'house', 'soulful house': 'house', 'piano house': 'house',
  'chicago house': 'house', 'jackin house': 'house', 'electro house': 'house', 'future house': 'house',
  'bass house': 'house', 'tropical house': 'house', 'slap house': 'house', 'big room': 'house',
  'uk garage': 'house', 'speed garage': 'house', 'acid house': 'house', 'lo-fi house': 'house',
  'minimal house': 'house', 'microhouse': 'house', 'stutter house': 'house',
  techno: 'electronic', 'melodic techno': 'techno', 'minimal techno': 'techno', 'peak time techno': 'techno',
  'hard techno': 'techno', 'acid techno': 'techno', 'detroit techno': 'techno',
  trance: 'electronic', 'progressive trance': 'trance', 'psytrance': 'trance',
  'drum and bass': 'electronic', 'liquid drum and bass': 'drum and bass', jungle: 'drum and bass',
  dubstep: 'electronic', 'future bass': 'electronic', breakbeat: 'electronic', 'uk bass': 'electronic',
  downtempo: 'electronic', ambient: 'electronic', chillwave: 'electronic', idm: 'electronic',
  synthwave: 'electronic', electronica: 'electronic', 'electro': 'electronic', trap: 'hip hop',
  // Pop
  pop: null, 'dance pop': 'pop', electropop: 'pop', synthpop: 'pop', 'synth-pop': 'pop', 'indie pop': 'pop',
  'dream pop': 'pop', 'art pop': 'pop', 'alt pop': 'pop', 'alternative pop': 'pop', 'bedroom pop': 'pop',
  'teen pop': 'pop', 'k-pop': 'pop', 'hyperpop': 'pop', 'pop rap': 'pop', 'latin pop': 'pop',
  // Rock
  rock: null, 'indie rock': 'rock', indie: 'rock', 'alternative rock': 'rock', 'alt rock': 'rock',
  'pop rock': 'rock', 'soft rock': 'rock', 'hard rock': 'rock', 'classic rock': 'rock', 'arena rock': 'rock',
  'garage rock': 'rock', 'psychedelic rock': 'rock', 'folk rock': 'rock', 'dance rock': 'rock',
  punk: 'rock', 'punk rock': 'punk', 'pop punk': 'punk', 'post-punk': 'punk', emo: 'punk',
  grunge: 'rock', 'post-rock': 'rock', shoegaze: 'rock', metal: 'rock', 'alternative metal': 'metal',
  // Other families
  'hip hop': null, rap: 'hip hop', 'conscious hip hop': 'hip hop',
  'r&b': null, soul: 'r&b', funk: 'r&b', 'neo soul': 'r&b', 'alternative r&b': 'r&b',
  disco: null, folk: null, 'indie folk': 'folk', 'singer-songwriter': 'folk', country: null,
  jazz: null, classical: null, latin: null, reggaeton: 'latin', reggae: null, afrobeats: null,
};

// Families that are near each other even though they are different roots.
const BRIDGES = { 'electronic|pop': 0.35, 'pop|rock': 0.3, 'hip hop|r&b': 0.4, 'disco|electronic': 0.45,
  'disco|r&b': 0.4, 'disco|pop': 0.35, 'folk|rock': 0.35, 'electronic|r&b': 0.2, 'afrobeats|electronic': 0.3,
  'hip hop|pop': 0.3, 'pop|r&b': 0.35 };

const KNOWN = Object.keys(PARENT).sort((a, b) => b.length - a.length);
const clean = (g) => g.toLowerCase().replace(/[_]/g, ' ').replace(/\s+/g, ' ').replace('&amp;', '&').trim()
  .replace(/^hip-hop$/, 'hip hop').replace(/^rnb$|^r and b$/, 'r&b').replace(/^dnb$|^drum & bass$|^drum n bass$/, 'drum and bass');

/** Find a genre in the tree: exact name, else the longest known name inside it ("melodic house & techno" → melodic house). */
export function resolveGenre(g) {
  const c = clean(g);
  if (c in PARENT) return c;
  return KNOWN.find((k) => k.length > 3 && c.includes(k)) || null;
}

const path = (g) => { const p = []; for (let x = g; x; x = PARENT[x]) p.push(x); return p; };

const words = (t) => clean(t).split(/[\s\-/&,]+/).filter((x) => x.length > 2);

/**
 * Same name = 1, a shared word ("deep house" / "tech house") = 0.5.
 * When no word is shared, the family tree gives a small score (max 0.3) so "edm" still
 * sits nearer "electro house" than "punk". Benchmarked: the tree alone ranked worse
 * than shared words on the Seedlist 100 (see docs/AUDIT.md), so it is only a fallback.
 */
const pairCache = new Map();
export function genrePairScore(a, b) {
  const k = a + '|' + b;
  let v = pairCache.get(k);
  if (v === undefined) { v = pairScore(a, b); if (pairCache.size < 50000) pairCache.set(k, v); }
  return v;
}
function pairScore(a, b) {
  if (clean(a) === clean(b)) return 1;
  if (words(a).some((x) => words(b).includes(x))) return 0.5;
  return 0.3 * treeScore(a, b);
}

/** 1 same, 0.45 parent/child, 0.3 siblings, then 0.15, 0.1; other families use BRIDGES (unlisted = 0.02). */
export function treeScore(a, b) {
  const ra = resolveGenre(a), rb = resolveGenre(b);
  if (!ra || !rb) return 0;
  if (ra === rb) return 1;
  const pa = path(ra), pb = path(rb);
  const common = pa.find((x) => pb.includes(x));
  if (common) {
    const steps = pa.indexOf(common) + pb.indexOf(common);
    return [1, 0.45, 0.3, 0.15, 0.1][steps] ?? 0.05;
  }
  const roots = [pa.at(-1), pb.at(-1)].sort().join('|');
  return BRIDGES[roots] ?? 0.02;
}

/** Closeness of two genre lists: each genre's best match, averaged both ways. */
export function genreSimilarity(a = [], b = []) {
  if (!a.length || !b.length) return 0;
  const best = (g, list) => Math.max(...list.map((h) => genrePairScore(g, h)));
  const ab = a.reduce((s, g) => s + best(g, b), 0) / a.length;
  const ba = b.reduce((s, g) => s + best(g, a), 0) / b.length;
  return (ab + ba) / 2;
}

/** True when any genre sits under electronic (house, techno, ...): tempo is matched strictly then. */
const elecCache = new Map();
export function isElectronic(genres = []) {
  return genres.some((g) => {
    if (!elecCache.has(g)) { const r = resolveGenre(g); elecCache.set(g, !!r && path(r).includes('electronic')); }
    return elecCache.get(g);
  });
}
