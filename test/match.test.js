import test from 'node:test';
import assert from 'node:assert/strict';
import { tempoSimilarity, tagSimilarity, rankSongs, similarity } from '../src/match.js';
import { genreSimilarity, genrePairScore, treeScore, isElectronic, resolveGenre } from '../src/genres.js';
import { toCamelot, keySimilarity } from '../src/camelot.js';
import { normalizeSpec } from '../src/spec-schema.js';
import { specFromFeatures, guessTitleArtist } from '../src/heuristic.js';
import { isMusic, videoIdFromLink, toSong } from '../src/youtube.js';
import { DEMO_LIBRARY } from '../src/demo.js';

const byTitle = (t) => DEMO_LIBRARY.find((s) => s.title === t).spec;
const top = (seed, n) => rankSongs(seed, DEMO_LIBRARY).slice(0, n).map((s) => s.title);

test('tempo: equal is 1, half/double time counts at 0.8, far apart is 0', () => {
  assert.equal(tempoSimilarity(120, 120), 1);
  assert.equal(tempoSimilarity(140, 70), 0.8);
  assert.equal(tempoSimilarity(60, 180), 0);
});

test('tempo: house is strict, pop is loose', () => {
  assert.equal(tempoSimilarity(124, 126, true), 1);          // ±2 BPM: mixes cleanly
  assert.ok(tempoSimilarity(124, 128, true) > 0.8);          // +4 BPM still mixes
  assert.equal(tempoSimilarity(124, 134, true), 0);          // +10 BPM is too far for house
  assert.ok(tempoSimilarity(124, 134, false) > 0.8);         // ...but fine for pop
});

test('tags: exact > shared word > nothing', () => {
  const exact = tagSimilarity(['dream pop'], ['dream pop']);
  const partial = tagSimilarity(['indie rock'], ['garage rock']);
  const none = tagSimilarity(['ambient'], ['hip hop']);
  assert.ok(exact > partial && partial > none);
});

const styleOf = (t) => DEMO_LIBRARY.find((s) => s.title === t).style;

test('a tech house seed ranks house first, never rock', () => {
  const t = top(byTitle('Losing It'), 8);
  assert.ok(t.every((x) => ['house', 'electronic house'].includes(styleOf(x))), t.join(', '));
});

test('a disco-pop seed finds disco-pop and nu disco, not festival big room', () => {
  const t = top(byTitle('Levitating'), 6);
  assert.ok(t.some((x) => ['Dance The Night', "Don't Start Now", 'Flowers', 'Dynamite'].includes(x)), t.join(', '));
  assert.ok(!t.includes('Animals') && !t.includes('Tsunami'), t.join(', '));
});

test('a brooding indie rock seed ranks rock first', () => {
  const t = top(byTitle('Do I Wanna Know?'), 5);
  assert.ok(t.filter((x) => styleOf(x) === 'rock').length >= 3, t.join(', '));
});

test('the seed song itself is left out of results', () => {
  const t = rankSongs(byTitle('Cola'), DEMO_LIBRARY).map((s) => s.title);
  assert.ok(!t.includes('Cola'));
});

test('normalizeSpec clamps numbers and cleans tags', () => {
  const s = normalizeSpec({ energy: 5, valence: -1, genres: ['Dream Pop', 'dream pop', ' '], tempo_bpm: 999 });
  assert.equal(s.energy, 1);
  assert.equal(s.valence, 0);
  assert.deepEqual(s.genres, ['dream pop']);
  assert.equal(s.tempo_bpm, 0);
});

test('audio-only estimate: loud fast track = high energy, quiet slow = low energy', () => {
  const loud = specFromFeatures({ loudnessDb: -7, onsetsPerSec: 6, brightnessHz: 3200, tempoBpm: 128, beatStrength: 0.8, mode: 'major', bassShare: 0.5, dynamicRangeDb: 6, key: 'C' });
  const quiet = specFromFeatures({ loudnessDb: -28, onsetsPerSec: 1, brightnessHz: 1100, tempoBpm: 70, beatStrength: 0.2, mode: 'minor', bassShare: 0.15, dynamicRangeDb: 24, key: 'A' });
  assert.ok(loud.energy > 0.7 && quiet.energy < 0.3, `${loud.energy} / ${quiet.energy}`);
  assert.ok(quiet.acousticness > loud.acousticness);
});

test('filename → artist and title', () => {
  assert.deepEqual(guessTitleArtist('03 - M83 - Midnight City.mp3'), { artist: 'M83', title: 'Midnight City' });
  assert.deepEqual(guessTitleArtist('my_song.wav'), { artist: '', title: 'my song' });
});

test('YouTube helpers: music filter, link parsing, " - Topic" channels', () => {
  assert.ok(isMusic({ snippet: { categoryId: '10' } }));
  assert.ok(isMusic({ snippet: { categoryId: '22' }, topicDetails: { topicCategories: ['https://en.wikipedia.org/wiki/Pop_music'] } }));
  assert.ok(!isMusic({ snippet: { categoryId: '20' }, topicDetails: { topicCategories: ['https://en.wikipedia.org/wiki/Video_game_culture'] } }));
  assert.equal(videoIdFromLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(videoIdFromLink('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(videoIdFromLink('Midnight City M83'), null);
  const s = toSong({ id: 'x', snippet: { title: 'T', channelTitle: 'M83 - Topic' }, topicDetails: { topicCategories: ['https://en.wikipedia.org/wiki/Electronic_music'] } });
  assert.equal(s.channel, 'M83');
  assert.deepEqual(s.topics, ['Electronic music']);
});

test('a seed with no genres is matched on sound and mood only', () => {
  const seed = { ...byTitle('Way Down We Go'), genres: [] };
  const t = top(seed, 5);
  assert.ok(!t.includes('Animals') && !t.includes('Losing It'), t.join(', '));
});

test('emotion labels follow the 4-corner mood map', async () => {
  const { emotionOf } = await import('../src/spec-schema.js');
  assert.equal(emotionOf(byTitle('Uptown Funk')), 'happy');
  assert.equal(emotionOf(byTitle('Animals')), 'angry');
  assert.equal(emotionOf(byTitle('Way Down We Go')), 'sad');
  assert.equal(emotionOf(byTitle('Sunflower')), 'relaxed');
});

test('emotion: same corner scores 1, neighbour 0.4, opposite 0', async () => {
  const { emotionSimilarity } = await import('../src/match.js');
  assert.equal(emotionSimilarity({ energy: 0.8, valence: 0.8 }, { energy: 0.7, valence: 0.9 }), 1);
  assert.equal(emotionSimilarity({ energy: 0.8, valence: 0.8 }, { energy: 0.2, valence: 0.8 }), 0.4);
  assert.equal(emotionSimilarity({ energy: 0.8, valence: 0.8 }, { energy: 0.2, valence: 0.2 }), 0);
});

test('emotion: borderline songs are not punished for a tiny difference', async () => {
  const { emotionSimilarity } = await import('../src/match.js');
  assert.equal(emotionSimilarity({ energy: 0.55, valence: 0.35 }, { energy: 0.45, valence: 0.6 }), 1);
});

test('camelot: reads Camelot codes and key names', () => {
  assert.equal(toCamelot('8a'), '8A');
  assert.equal(toCamelot('A minor'), '8A');
  assert.equal(toCamelot('Am'), '8A');
  assert.equal(toCamelot('C major'), '8B');
  assert.equal(toCamelot('F#m'), '11A');
  assert.equal(toCamelot('Db'), '3B');
  assert.equal(toCamelot('banana'), null);
});

test('camelot: same > neighbour/relative > diagonal > clash; unknown is skipped', () => {
  assert.equal(keySimilarity('8A', '8A'), 1);
  assert.equal(keySimilarity('8A', '9A'), 0.85);
  assert.equal(keySimilarity('12A', '1A'), 0.85);            // wraps round the clock
  assert.equal(keySimilarity('8A', '8B'), 0.85);             // A minor ↔ C major
  assert.equal(keySimilarity('8A', '9B'), 0.5);
  assert.equal(keySimilarity('8A', '2B'), 0.15);
  assert.equal(keySimilarity('8A', ''), null);
});

test('genre tree: same > parent > siblings > cousins > other family', () => {
  const same = treeScore('tech house', 'tech house');
  const parent = treeScore('tech house', 'house');
  const sib = treeScore('tech house', 'deep house');
  const cousin = treeScore('tech house', 'melodic techno');
  const far = treeScore('tech house', 'punk');
  assert.ok(same > parent && parent > sib && sib > cousin && cousin > far, [same, parent, sib, cousin, far].join(' '));
});

test('genre: shared words lead, the tree only breaks ties when no word is shared', () => {
  assert.equal(genrePairScore('dream pop', 'dream pop'), 1);
  assert.equal(genrePairScore('nu disco', 'disco'), 0.5);
  assert.ok(genrePairScore('edm', 'electro house') > genrePairScore('edm', 'punk'));
  assert.ok(genrePairScore('edm', 'electro house') <= 0.3);
});

test('genre tree: finds genres inside longer names and knows electronic', () => {
  assert.equal(resolveGenre('Melodic House & Techno'), 'melodic house');
  assert.equal(resolveGenre('Hip-Hop'), 'hip hop');
  assert.ok(isElectronic(['afro house']) && !isElectronic(['indie rock']));
  assert.ok(genreSimilarity(['deep house'], ['house', 'nu disco']) > genreSimilarity(['deep house'], ['indie rock']));
});

test('key only counts when both songs have one', () => {
  const base = normalizeSpec({ title: 'x', artist: 'y', genres: ['house'], moods: ['warm'], vibe_tags: [], energy: 0.7, valence: 0.6, danceability: 0.8, acousticness: 0.1, instrumentalness: 0.3, tempo_bpm: 124, confidence: 0.9 });
  const withKey = (k) => ({ ...base, key: k });
  assert.ok(similarity(withKey('8A'), withKey('8A')).score > similarity(withKey('8A'), withKey('2B')).score);
  assert.equal(similarity(base, withKey('8A')).parts.key, null);
});

test('variety: no more than 2 songs per artist near the top', () => {
  const mk = (id, artist, e) => ({ id, title: id, channel: artist, spec: normalizeSpec({ title: id, artist, genres: ['house'], moods: [], vibe_tags: [], energy: e, valence: 0.5, danceability: 0.8, acousticness: 0.1, instrumentalness: 0.5, tempo_bpm: 124, confidence: 1 }) });
  const songs = [mk('a1', 'A', 0.70), mk('a2', 'A', 0.71), mk('a3', 'A', 0.72), mk('b1', 'B', 0.4)];
  const out = rankSongs({ ...songs[0].spec, title: 'seed' }, songs).map((s) => s.id);
  assert.equal(out.filter((id) => id.startsWith('a')).length, 3);
  assert.equal(out.at(-1)[0], 'a', out.join(','));          // A's third song drops to the bottom
  assert.ok(out.indexOf('b1') < 3, out.join(','));
});

test('the Seedlist 100 is complete and labeled', async () => {
  const { withSeedLibrary } = await import('../src/demo.js');
  assert.equal(DEMO_LIBRARY.length, 100);
  for (const s of DEMO_LIBRARY) {
    assert.ok(s.spec.tempo_bpm > 0 && s.spec.genres.length && s.spec.instruments.length && s.spec.structure && s.spec.summary, s.title);
    assert.ok(['warm-up', 'build', 'peak', 'cool-down'].includes(s.spec.set_role), s.title);
  }
  // Your own copy of a song wins; the library copy is not added twice.
  const mine = [{ id: '4NRXx6U8ABQ', title: 'Blinding Lights', channel: 'The Weeknd', spec: byTitle('Blinding Lights') }];
  assert.equal(withSeedLibrary(mine).length, 100);
});

test('calibration: random pair ~40%, group-mate ~80%, labels in order', async () => {
  const { toPercent, labelFor } = await import('../src/calibrate.js');
  assert.equal(toPercent(0.545), 40);
  assert.ok(toPercent(0.76) >= 75 && toPercent(0.76) <= 82);
  assert.equal(toPercent(1), 100);
  assert.equal(toPercent(-1), 0);
  for (let r = 0; r < 1; r += 0.05) assert.ok(toPercent(r + 0.05) >= toPercent(r), 'never goes down');
  assert.deepEqual([95, 85, 70, 30].map(labelFor), ['Twin', 'Close', 'Cousin', 'Distant']);
});

test('feedback: removing a song pushes it down for that seed, keeping lifts it', async () => {
  const { record, applyFeedback, adjustment } = await import('../src/feedback.js');
  const fb = { pairs: {}, songs: {} };
  const ranked = [{ id: 'a', score: 0.8 }, { id: 'b', score: 0.78 }];
  record(fb, 'seed1', 'a', 'remove');
  assert.deepEqual(applyFeedback(fb, 'seed1', ranked).map((s) => s.id), ['b', 'a']);
  assert.ok(adjustment(fb, 'other', 'a') < 0 && adjustment(fb, 'other', 'a') > -0.01, 'small effect on other seeds');
  for (let i = 0; i < 10; i++) record(fb, 'seed1', 'b', 'keep');
  assert.equal(fb.pairs['seed1|b'], 3, 'capped');
});
