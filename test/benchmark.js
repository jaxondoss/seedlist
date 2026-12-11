// How good is the ranking? Run: node test/benchmark.js
//
// Each group below is a set of songs a DJ would agree belong in the same set.
// For every song in a group we rank the whole library and count how many of the
// top 5 / top 10 are from its own group. Old engine vs new engine vs random.
// Caveat: the same person (Claude) labeled the songs and picked the groups, so this
// measures consistency with expert-style judgement, not real listener taste.
import { rankSongs as rankNew } from '../src/match.js';
import { rankSongs as rankOld } from './fixtures/match-v1.js';
import { DEMO_LIBRARY as LIB } from '../src/demo.js';

export const GROUPS = {
  'peak-time tech house': ['Losing It', 'You Little Beauty', 'Rhyme Dust', 'Ferrari', 'Saving Up', 'San Frandisco', 'Deep End'],
  'disco pop': ['Levitating', "Don't Start Now", 'Dance The Night', 'Flowers', 'Dynamite', 'Espresso', 'Houdini', "Can't Stop the Feeling!"],
  'festival big room / progressive': ['Animals', 'Tsunami', 'Greyhound', 'Levels', "Don't You Worry Child", 'Titanium', 'Clarity', 'The Nights', 'Wake Me Up'],
  'melodic / emotional house': ['Innerbloom', 'On My Knees', 'Alive', 'Where You Are', 'Escape', 'Moth To A Flame', 'Strobe', 'Opus'],
  'garage & indie rock riffs': ['Do I Wanna Know?', 'R U Mine?', 'Seven Nation Army', 'Lonely Boy', 'I Bet You Look Good on the Dancefloor', 'Take Me Out', 'Mr. Brightside'],
  'stadium pop-rock': ['Believer', 'Thunder', 'High Hopes', "Beggin'", 'Uprising'],
  'afro house': ['Baianá', 'Jerusalema', 'Mwaki'],
  'french & disco house': ['Lady (Hear Me Tonight)', 'Music Sounds Better with You', 'Afraid To Feel', 'Body Funk', 'Hypnotized', 'Shooting Stars'],
  'vocal radio house': ['Lose Control', 'Piece of Your Heart', 'Head & Heart', "You Don't Know Me", 'Need U (100%)', 'Gecko (Overdrive)', 'Body', 'Breaking Me', 'Roses (Imanbek Remix)'],
  '80s synth pop': ['Blinding Lights', 'Physical', 'Cruel Summer', 'Anti-Hero', 'As It Was', 'Little Dark Age'],
};

const byTitle = new Map(LIB.map((s) => [s.title, s]));
for (const [g, titles] of Object.entries(GROUPS)) for (const t of titles) if (!byTitle.has(t)) throw new Error(`${g}: "${t}" not in library`);

function shuffle(a, seed = 1) {
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return [...a].sort(() => r() - 0.5);
}

/** Precision at k: share of the top k that come from the seed's own group (capped at group size − 1). */
export function evaluate(rank) {
  const res = { p5: 0, p10: 0, n: 0, perGroup: {} };
  for (const [g, titles] of Object.entries(GROUPS)) {
    let gp5 = 0;
    for (const t of titles) {
      const seed = byTitle.get(t);
      const top = rank(seed.spec, LIB, { excludeId: seed.id }).map((s) => s.title);
      const hits = (k) => top.slice(0, k).filter((x) => titles.includes(x)).length / Math.min(k, titles.length - 1);
      res.p5 += hits(5); res.p10 += hits(10); res.n++; gp5 += hits(5);
    }
    res.perGroup[g] = gp5 / titles.length;
  }
  res.p5 /= res.n; res.p10 /= res.n;
  return res;
}

function speed(rank, songs, runs = 20) {
  const seed = songs[0].spec;
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) rank(seed, songs);
  return (performance.now() - t0) / runs;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const engines = {
    random: (seed, songs, { excludeId } = {}) => shuffle(songs.filter((s) => s.id !== excludeId), seed.tempo_bpm),
    'old (v1)': rankOld,
    'new (v2)': rankNew,
  };
  const big = Array.from({ length: 50 }, (_, i) => LIB.map((s) => ({ ...s, id: s.id + '_' + i, channel: s.channel + i }))).flat();
  const pct = (x) => (x * 100).toFixed(1) + '%';
  const rows = Object.entries(engines).map(([name, rank]) => {
    const e = evaluate(rank);
    return { name, ...e, ms100: speed(rank, LIB), ms5000: speed(rank, big, 5) };
  });
  console.log('\nRanking accuracy on', Object.keys(GROUPS).length, 'expert groups,', rows[0].n, 'seeds\n');
  console.log('| Engine | Top-5 precision | Top-10 precision | ms / ranking (100 songs) | ms / ranking (5,000 songs) |');
  console.log('|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.name} | ${pct(r.p5)} | ${pct(r.p10)} | ${r.ms100.toFixed(2)} | ${r.ms5000.toFixed(1)} |`);
  console.log('\nTop-5 precision by group (old → new):\n');
  console.log('| Group | Old | New |');
  console.log('|---|---|---|');
  const [, o, n] = rows;
  for (const g of Object.keys(GROUPS)) console.log(`| ${g} | ${pct(o.perGroup[g])} | ${pct(n.perGroup[g])} |`);
}
