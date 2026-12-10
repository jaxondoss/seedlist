import test from 'node:test';
import assert from 'node:assert/strict';
import { tempoSimilarity, tagSimilarity, rankSongs } from '../src/match.js';
import { normalizeSpec } from '../src/spec-schema.js';
import { specFromFeatures, guessTitleArtist } from '../src/heuristic.js';
import { isMusic, videoIdFromLink, toSong } from '../src/youtube.js';
import { DEMO_LIBRARY } from '../src/demo.js';

const byTitle = (t) => DEMO_LIBRARY.find((s) => s.title === t).spec;
const top = (seed, n) => rankSongs(seed, DEMO_LIBRARY).slice(0, n).map((s) => s.title);

test('tempo: equal is 1, half/double time counts as close, far apart is 0', () => {
  assert.equal(tempoSimilarity(120, 120), 1);
  assert.ok(tempoSimilarity(140, 70) > 0.95);
  assert.equal(tempoSimilarity(60, 180), 0);
});

test('tags: exact > shared word > nothing', () => {
  const exact = tagSimilarity(['dream pop'], ['dream pop']);
  const partial = tagSimilarity(['indie rock'], ['garage rock']);
  const none = tagSimilarity(['ambient'], ['hip hop']);
  assert.ok(exact > partial && partial > none);
});

test('a calm folk seed ranks calm acoustic songs first, not hype songs', () => {
  const t = top(byTitle('Holocene'), 4);
  assert.ok(t.includes('Skinny Love'), t.join(', '));
  assert.ok(!t.includes('Lose Yourself') && !t.includes('HUMBLE.'));
});

test('a workout hip hop seed ranks hip hop first', () => {
  const t = top(byTitle('HUMBLE.'), 3);
  assert.ok(t.includes('Lose Yourself'), t.join(', '));
});

test('a synthwave night-drive seed finds other night-drive synth songs', () => {
  const t = top(byTitle('Nightcall'), 4);
  assert.ok(t.includes('Resonance') || t.includes('Midnight City'), t.join(', '));
});

test('the seed song itself is left out of results', () => {
  const t = rankSongs(byTitle('Holocene'), DEMO_LIBRARY).map((s) => s.title);
  assert.ok(!t.includes('Holocene'));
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
  const seed = { ...byTitle('Holocene'), genres: [] };
  const t = top(seed, 5);
  assert.ok(!t.includes('Blinding Lights') && !t.includes('Lose Yourself'), t.join(', '));
});

test('emotion labels follow the 4-corner mood map', async () => {
  const { emotionOf } = await import('../src/spec-schema.js');
  assert.equal(emotionOf(byTitle('Get Lucky')), 'happy');
  assert.equal(emotionOf(byTitle('Smells Like Teen Spirit')), 'angry');
  assert.equal(emotionOf(byTitle('Holocene')), 'sad');
  assert.equal(emotionOf(byTitle('Banana Pancakes')), 'relaxed');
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
