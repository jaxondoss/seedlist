import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSamples } from '../public/audio-features.js';

const SR = 22050;

// Synthetic song: kick-like click on every beat + a sustained chord
function makeSong({ bpm, notesHz, seconds = 30 }) {
  const out = new Float32Array(SR * seconds);
  const beat = Math.round((60 / bpm) * SR);
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (const f of notesHz) s += Math.sin((2 * Math.PI * f * i) / SR) * 0.15;
    const t = i % beat;
    if (t < 1500) s += Math.sin((2 * Math.PI * 60 * t) / SR) * Math.exp(-t / 300) * 0.8;
    out[i] = s;
  }
  return out;
}

test('finds tempo of a 128 BPM track', () => {
  const f = analyzeSamples(makeSong({ bpm: 128, notesHz: [261.63, 329.63, 392.0] }), SR);
  assert.ok(Math.abs(f.tempoBpm - 128) < 3, `got ${f.tempoBpm}`);
});

test('finds tempo of a 90 BPM track', () => {
  const f = analyzeSamples(makeSong({ bpm: 90, notesHz: [220, 261.63, 329.63] }), SR);
  assert.ok(Math.abs(f.tempoBpm - 90) < 3, `got ${f.tempoBpm}`);
});

test('C major chord reads as C major', () => {
  const f = analyzeSamples(makeSong({ bpm: 120, notesHz: [261.63, 329.63, 392.0, 523.25] }), SR);
  assert.equal(`${f.key} ${f.mode}`, 'C major');
});

test('A minor chord reads as A minor', () => {
  const f = analyzeSamples(makeSong({ bpm: 120, notesHz: [220, 261.63, 329.63, 440] }), SR);
  assert.equal(`${f.key} ${f.mode}`, 'A minor');
});

test('louder track measures louder', () => {
  const quiet = makeSong({ bpm: 100, notesHz: [440] }).map((x) => x * 0.1);
  const loud = makeSong({ bpm: 100, notesHz: [440] });
  assert.ok(analyzeSamples(loud, SR).loudnessDb > analyzeSamples(quiet, SR).loudnessDb + 10);
});

test('counts drum hits per second correctly (120 BPM = 2 hits/s)', () => {
  const f = analyzeSamples(makeSong({ bpm: 120, notesHz: [261.63, 329.63, 392.0] }), SR);
  assert.ok(f.onsetsPerSec > 1.6 && f.onsetsPerSec < 2.6, `got ${f.onsetsPerSec}`);
});

test('rejects audio that is too short', () => {
  assert.throws(() => analyzeSamples(new Float32Array(1000), SR), /too short/);
});
