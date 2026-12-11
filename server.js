import 'dotenv/config';
import fs from 'node:fs';
import express from 'express';
import * as yt from './src/youtube.js';
import * as ai from './src/ai.js';
import { specFromFeatures } from './src/heuristic.js';
import { normalizeSpec } from './src/spec-schema.js';
import { rankSongs, explain } from './src/match.js';
import { DEMO_LIBRARY, withSeedLibrary } from './src/demo.js';
import { toPercent, labelFor } from './src/calibrate.js';
import { loadQueue, saveQueue, newJob, runJob, describe, pacificDay } from './src/playlist-queue.js';
import { loadFeedback, saveFeedback, record, applyFeedback, seedKeyOf } from './src/feedback.js';

const PORT = process.env.PORT || 3000;
const DEMO = process.env.DEMO === '1' || !yt.googleConfigured();
const LIB_PATH = 'data/library.json';

// ---------- library storage ----------
function loadLibrary() {
  if (DEMO) return { songs: DEMO_LIBRARY, syncedAt: null };
  return fs.existsSync(LIB_PATH) ? JSON.parse(fs.readFileSync(LIB_PATH, 'utf8')) : { songs: [], syncedAt: null };
}
function saveLibrary(lib) {
  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync(LIB_PATH, JSON.stringify(lib));
}
let library = loadLibrary();
// Songs to match against: your liked songs + the Seedlist 100 (just the 100 in demo mode).
const pool = () => (DEMO ? library.songs : withSeedLibrary(library.songs));
let syncJob = { running: false, step: '', done: 0, total: 0, error: null };

async function syncLibrary() {
  syncJob = { running: true, step: 'Reading your liked videos…', done: 0, total: 0, error: null };
  try {
    const songs = await yt.fetchLikedMusic({
      onProgress: (scanned, found) => Object.assign(syncJob, { step: `Read ${scanned} liked videos, ${found} are music…` }),
    });
    // Keep specs we already made; only new songs cost AI calls.
    const old = new Map(library.songs.map((s) => [s.id, s.spec]));
    for (const s of songs) if (old.get(s.id)) s.spec = old.get(s.id);
    const todo = songs.filter((s) => !s.spec);
    if (todo.length && ai.aiEnabled()) {
      Object.assign(syncJob, { step: 'AI is writing vibe specs…', done: 0, total: todo.length });
      // Save as we go, so a crash halfway doesn't waste finished work.
      const specs = await ai.specsForSongs(todo, (done, total, partial) => {
        Object.assign(syncJob, { done, total });
        for (const s of todo) if (partial[s.id]) s.spec = partial[s.id];
        saveLibrary({ songs, syncedAt: library.syncedAt });
      });
      for (const s of todo) if (specs[s.id]) s.spec = specs[s.id];
    }
    library = { songs, syncedAt: new Date().toISOString() };
    saveLibrary(library);
    Object.assign(syncJob, { running: false, step: 'Done' });
  } catch (e) {
    console.error(e);
    Object.assign(syncJob, { running: false, error: e.message });
  }
}

// ---------- app ----------
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message });
  });
const fail = (status, message) => Object.assign(new Error(message), { status });

app.get('/api/status', (req, res) => {
  const withSpec = library.songs.filter((s) => s.spec).length;
  res.json({
    demo: DEMO,
    googleConfigured: yt.googleConfigured(),
    signedIn: DEMO || yt.isSignedIn(),
    ai: ai.aiEnabled(),
    library: { songs: library.songs.length, withSpec, syncedAt: library.syncedAt },
    sync: syncJob,
  });
});

app.get('/auth/google', (req, res) => res.redirect(yt.authUrl()));
app.get('/oauth2callback', wrap(async (req, res) => {
  if (!req.query.code) throw fail(400, String(req.query.error || 'Sign-in was cancelled'));
  await yt.finishSignIn(String(req.query.code));
  res.redirect('/');
}));
app.post('/auth/logout', (req, res) => { yt.signOut(); res.json({ ok: true }); });

app.post('/api/library/sync', (req, res) => {
  if (DEMO) return res.json({ ok: true, demo: true });
  if (!yt.isSignedIn()) return res.status(401).json({ error: 'Sign in with Google first.' });
  if (!syncJob.running) syncLibrary();
  res.json({ ok: true });
});

// Seed song -> vibe spec
app.post('/api/seed', wrap(async (req, res) => {
  const { type, features, filename, query } = req.body || {};
  if (type === 'audio') {
    if (!features?.tempoBpm) throw fail(400, 'Missing audio measurements.');
    let spec, source = 'ai', note;
    if (ai.aiEnabled()) {
      try { spec = await ai.specFromAudio(features, filename); }
      catch (e) { note = `AI failed (${e.message}); used the audio-only estimate.`; }
    }
    if (!spec) { spec = specFromFeatures(features, filename); source = 'audio-only'; }
    // The measured key is more trustworthy than a guess: use it for Camelot matching.
    if (features.key && features.mode) spec.key = `${features.key} ${features.mode}`;
    return res.json({ spec: normalizeSpec(spec), source, note, features });
  }
  if (type === 'text') {
    const q = String(query || '').trim();
    if (!q) throw fail(400, 'Type a song name or paste a YouTube link.');
    const videoId = yt.videoIdFromLink(q);
    let info = null;
    if (videoId) {
      info = pool().find((s) => s.id === videoId || s.spec?.youtube_id === videoId) || null;
      if (info?.spec) return res.json({ spec: info.spec, source: 'library', excludeId: info.id });
      if (!info && !DEMO && yt.isSignedIn()) info = await yt.fetchVideo(videoId);
      if (!info && !ai.aiEnabled()) throw fail(400, 'Could not read that video.');
    }
    if (!ai.aiEnabled()) {
      // Without AI we can only use songs we already have specs for.
      const hit = pool().find((s) => s.spec && `${s.title} ${s.channel}`.toLowerCase().includes(q.toLowerCase()));
      if (hit) return res.json({ spec: hit.spec, source: 'library', excludeId: hit.id });
      throw fail(400, 'Writing a spec from a song name needs AI. Add an Anthropic key, or upload the audio file instead.');
    }
    const spec = await ai.specFromText(q, info);
    return res.json({ spec, source: 'ai', excludeId: videoId || undefined });
  }
  throw fail(400, 'Unknown seed type.');
}));

// Vibe spec -> ranked songs
app.post('/api/match', wrap(async (req, res) => {
  const { spec: raw, count = 25, useAI = true, excludeId } = req.body || {};
  if (!raw) throw fail(400, 'Missing spec.');
  const seed = normalizeSpec(raw);
  const n = Math.min(100, Math.max(5, Number(count) || 25));
  const seedKey = seedKeyOf(seed);
  const ranked = applyFeedback(feedback, seedKey, rankSongs(seed, pool(), { excludeId }));
  if (!ranked.length) throw fail(400, 'Your library has no songs with vibe specs yet. Sync it first.');

  const shape = (s, reason) => {
    const score = toPercent(s.score);
    return {
      id: s.id, title: s.title, channel: s.channel, thumbnail: s.thumbnail,
      // The real YouTube video, when known. Library songs without one are found by search at playlist time.
      videoId: s.spec.youtube_id || (s.id.startsWith('lib') ? null : s.id),
      score, label: labelFor(score), raw: +s.score.toFixed(3), parts: s.parts, reason, spec: s.spec,
    };
  };
  let picks, method = 'score', note;
  if (useAI && ai.aiEnabled()) {
    try {
      const shortlist = ranked.slice(0, Math.max(40, n * 2));
      const byId = new Map(shortlist.map((s) => [s.id, s]));
      picks = (await ai.aiPick(seed, shortlist, n)).map((p) => shape(byId.get(p.id), p.reason));
      method = 'ai';
    } catch (e) {
      note = `AI pick failed (${e.message}); showing the score ranking.`;
    }
  }
  picks ??= ranked.slice(0, n).map((s) => shape(s, explain(seed, s)));
  res.json({ picks, method, note, seedKey, librarySize: pool().length });
}));

// You removed a song from a list (or kept it in a playlist): remember it, locally.
const feedback = loadFeedback();
app.post('/api/feedback', (req, res) => {
  const { seedKey, songId, kind } = req.body || {};
  if (!seedKey || !songId || !['remove', 'keep'].includes(kind)) return res.status(400).json({ error: 'Need seedKey, songId and kind (remove|keep).' });
  record(feedback, String(seedKey).slice(0, 80), String(songId).slice(0, 40), kind);
  saveFeedback(feedback);
  res.json({ ok: true });
});

// Create a playlist. Songs with a known video id are added directly; the rest are found by search.
// If YouTube's daily limit runs out, the job is saved and finishes the next day.
const queue = loadQueue();
app.post('/api/playlist', wrap(async (req, res) => {
  const { title, description = '', privacy = 'private', items } = req.body || {};
  if (!title || !Array.isArray(items) || !items.length) throw fail(400, 'Need a name and at least one song.');
  if (!['private', 'unlisted', 'public'].includes(privacy)) throw fail(400, 'Bad privacy setting.');
  const clean = items.slice(0, 200).map((it) => ({ videoId: /^[\w-]{11}$/.test(it.videoId || '') ? it.videoId : null, title: String(it.title || '').slice(0, 200), artist: String(it.artist || '').slice(0, 200) }));
  if (DEMO) return res.json({ demo: true, total: clean.length, known: clean.filter((x) => x.videoId).length });
  if (!yt.isSignedIn()) throw fail(401, 'Sign in with Google first.');
  const job = newJob({ title: String(title).slice(0, 150), description: String(description).slice(0, 4000), privacy, items: clean });
  queue.jobs.push(job);
  const r = await runJob(job, queue.quota, yt.queueApi);
  saveQueue(queue);
  res.json({ ...r, jobId: job.id, message: describe(r), url: job.playlistId ? `https://www.youtube.com/playlist?list=${job.playlistId}` : null });
}));

// Unfinished playlists, and finishing them once a new YouTube day starts.
app.get('/api/playlist/pending', (req, res) => {
  res.json({ pending: queue.jobs.filter((j) => !j.done).map((j) => ({ id: j.id, title: j.title, left: j.items.filter((x) => x.status === 'todo').length })) });
});
async function resumePending() {
  if (DEMO || !yt.isSignedIn()) return;
  for (const job of queue.jobs.filter((j) => !j.done)) {
    if (queue.quota.day === pacificDay() && queue.quota.units >= 9500) return;
    try { console.log(`  Playlist "${job.title}": ${describe(await runJob(job, queue.quota, yt.queueApi))}`); }
    catch (e) { console.log(`  Playlist "${job.title}" could not resume: ${e.message}`); }
    saveQueue(queue);
  }
}
setInterval(resumePending, 30 * 60 * 1000).unref();
setTimeout(resumePending, 5000).unref();

app.listen(PORT, () => {
  console.log(`\n  Seedlist running at http://localhost:${PORT}`);
  console.log(`  Mode: ${DEMO ? 'DEMO (sample library)' : 'YouTube'} · AI: ${ai.aiEnabled() ? 'on' : 'off'}\n`);
});
