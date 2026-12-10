import { analyzeFile } from './audio-features.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const busy = (text) => `<span class="spinner"></span>${esc(text)}`;

let status = null;
let seed = null;       // { spec, source, features, excludeId }
let picks = [];

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function setMsg(el, html, kind = '') {
  el.className = `msg ${kind}`;
  el.innerHTML = html;
}

// ---------- status + library ----------
async function refreshStatus() {
  status = await api('/api/status');
  const pills = [];
  pills.push(status.demo ? '<span class="pill warn">Demo mode: sample library</span>' : status.signedIn ? '<span class="pill ok">Signed in to YouTube</span>' : '<span class="pill">Not signed in</span>');
  pills.push(status.ai ? '<span class="pill ok">AI specs on</span>' : '<span class="pill warn">AI off: audio-only estimates</span>');
  $('status').innerHTML = pills.join('');

  const lib = status.library, sync = status.sync;
  let html;
  if (status.demo) {
    html = `<p>Using a sample library of <b>${lib.songs}</b> songs. Add your Google keys to <code>.env</code> to use your own likes (see README).</p>`;
  } else if (!status.signedIn) {
    html = `<p>Sign in so the app can read your liked music and create playlists.</p><a href="/auth/google"><button class="primary">Sign in with Google</button></a>`;
  } else if (sync.running) {
    const pct = sync.total ? ` (${sync.done}/${sync.total})` : '';
    html = `<p>${busy(sync.step + pct)}</p>`;
    setTimeout(refreshStatus, 1500);
  } else {
    html = `<p><b>${lib.songs}</b> liked songs, <b>${lib.withSpec}</b> with vibe specs${lib.syncedAt ? ` · synced ${new Date(lib.syncedAt).toLocaleString()}` : ''}.</p>
      ${sync.error ? `<p class="msg err">Last sync failed: ${esc(sync.error)}</p>` : ''}
      <div class="row"><button class="primary" id="syncBtn">${lib.songs ? 'Re-sync library' : 'Load my liked music'}</button>
      <button id="logoutBtn">Sign out</button></div>
      <p class="msg">First sync reads all your likes and has AI write a spec for each song. Later syncs only do new songs.</p>`;
  }
  $('libraryBody').innerHTML = html;
  $('syncBtn')?.addEventListener('click', async () => { await api('/api/library/sync', {}); refreshStatus(); });
  $('logoutBtn')?.addEventListener('click', async () => { await api('/auth/logout', {}); refreshStatus(); });
}

// ---------- seed ----------
document.querySelectorAll('.tab').forEach((t) =>
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $('tab-upload').hidden = t.dataset.tab !== 'upload';
    $('tab-text').hidden = t.dataset.tab !== 'text';
  }),
);

const drop = $('drop');
['dragenter', 'dragover'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((e) => drop.addEventListener(e, () => drop.classList.remove('over')));
drop.addEventListener('drop', (ev) => { ev.preventDefault(); if (ev.dataTransfer.files[0]) handleFile(ev.dataTransfer.files[0]); });
$('file').addEventListener('change', () => {
  const f = $('file').files[0];
  $('file').value = ''; // so picking the same file again still triggers a new analysis
  if (f) handleFile(f);
});

async function handleFile(file) {
  const msg = $('seedMsg');
  try {
    setMsg(msg, busy(`Listening to ${file.name}…`));
    const features = await analyzeFile(file);
    setMsg(msg, busy(status.ai ? 'AI is writing the vibe spec…' : 'Estimating the vibe…'));
    const data = await api('/api/seed', { type: 'audio', features, filename: file.name });
    showSeed(data);
    setMsg(msg, data.note ? esc(data.note) : '', data.note ? 'err' : '');
  } catch (e) {
    setMsg(msg, esc(e.message.includes('decode') ? "Couldn't read that audio file. Try an MP3 or WAV." : e.message), 'err');
  }
}

$('textForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const msg = $('seedMsg');
  try {
    setMsg(msg, busy('Working out the vibe…'));
    showSeed(await api('/api/seed', { type: 'text', query: $('query').value }));
    setMsg(msg, '');
  } catch (e) {
    setMsg(msg, esc(e.message), 'err');
  }
});

const SLIDERS = [
  ['energy', 'Energy'], ['valence', 'Happiness'], ['danceability', 'Danceability'],
  ['acousticness', 'Acoustic'], ['instrumentalness', 'Instrumental'],
];
const EMO = { happy: 'Happy', angry: 'Angry / tense', sad: 'Sad', relaxed: 'Relaxed' };
const emotionOf = ({ energy, valence }) => (energy >= 0.5 ? (valence >= 0.5 ? 'happy' : 'angry') : valence >= 0.5 ? 'relaxed' : 'sad');

// Thayer mood map: left→right = sad→happy, bottom→top = calm→intense
function moodMap(s) {
  const e = emotionOf(s);
  return `<div class="moodmap" aria-label="Mood: ${EMO[e]}">
    <span class="q angry ${e === 'angry' ? 'on' : ''}">Angry / tense</span><span class="q happy ${e === 'happy' ? 'on' : ''}">Happy</span>
    <span class="q sad ${e === 'sad' ? 'on' : ''}">Sad</span><span class="q relaxed ${e === 'relaxed' ? 'on' : ''}">Relaxed</span>
    <i class="dot" style="left:${s.valence * 100}%;bottom:${s.energy * 100}%"></i>
  </div>`;
}

const SOURCE = { ai: 'written by AI', 'audio-only': 'estimated from the audio only', library: 'from your library' };

function showSeed(data) {
  seed = data;
  const s = data.spec;
  const chips = (arr, cls) => arr.map((x) => `<span class="chip ${cls}">${esc(x)}</span>`).join('');
  const f = data.features;
  $('specSource').textContent = `· ${SOURCE[data.source] || ''}${s.confidence < 0.5 ? ' · low confidence' : ''}`;
  $('spec').innerHTML = `
    <p class="summary">${esc(s.summary)}</p>
    <div class="meta">${esc([s.title, s.artist].filter(Boolean).join(' — '))}${s.tempo_bpm ? ` · ${s.tempo_bpm} BPM` : ''}${s.era ? ` · ${esc(s.era)}` : ''}${s.vocal_style ? ` · vocals: ${esc(s.vocal_style)}` : ''}</div>
    <div class="chips">${chips(s.genres, 'g')}${chips(s.moods, 'm')}${chips(s.vibe_tags, '')}</div>
    <div class="moodrow"><div id="moodmap">${moodMap(s)}</div>
      <p class="moodtext">Feels <b id="emoLabel">${EMO[emotionOf(s)]}</b>.<br>The dot shows energy (up = intense) and happiness (right = happy). Songs in the same corner get a bonus.</p></div>
    <div class="sliders">${SLIDERS.map(([k, label]) => `
      <label class="slider">${label}<input type="range" min="0" max="1" step="0.01" value="${s[k]}" data-k="${k}"><output>${Math.round(s[k] * 100)}</output></label>`).join('')}
    </div>
    ${f ? `<div class="measured">Measured: ${f.tempoBpm} BPM · ${f.key} ${f.mode} · ${f.loudnessDb} dB · brightness ${f.brightnessHz} Hz · ${f.onsetsPerSec} hits/s</div>` : ''}
    <p class="msg">Drag the sliders to nudge the vibe before matching.</p>`;
  $('spec').querySelectorAll('input[type=range]').forEach((r) =>
    r.addEventListener('input', () => {
      seed.spec[r.dataset.k] = Number(r.value);
      r.nextElementSibling.textContent = Math.round(r.value * 100);
      $('moodmap').innerHTML = moodMap(seed.spec);
      $('emoLabel').textContent = EMO[emotionOf(seed.spec)];
    }),
  );
  $('useAI').disabled = !status.ai;
  $('useAI').checked = status.ai;
  $('specCard').hidden = false;
  $('results').hidden = true;
  $('plName').value = `More like ${s.title || 'this'}`;
  $('specCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- match ----------
$('matchBtn').addEventListener('click', async () => {
  const btn = $('matchBtn');
  btn.disabled = true;
  const old = btn.textContent;
  btn.innerHTML = busy($('useAI').checked ? 'AI is picking…' : 'Matching…');
  try {
    const data = await api('/api/match', { spec: seed.spec, count: Number($('count').value), useAI: $('useAI').checked, excludeId: seed.excludeId });
    picks = data.picks.map((p) => ({ ...p, on: true }));
    $('resultInfo').textContent = `· ${picks.length} of ${data.librarySize} songs · ${data.method === 'ai' ? 'picked by AI' : 'ranked by score'}`;
    renderList();
    $('results').hidden = false;
    setMsg($('createMsg'), data.note ? esc(data.note) : '', data.note ? 'err' : '');
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    alert(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
});

function renderList() {
  $('list').innerHTML = picks.map((p, i) => `
    <li class="${p.on ? '' : 'off'}">
      <input type="checkbox" data-i="${i}" ${p.on ? 'checked' : ''} aria-label="Include ${esc(p.title)}">
      ${p.thumbnail ? `<img class="thumb" src="${esc(p.thumbnail)}" alt="">` : '<div class="thumb"></div>'}
      <div><div class="t">${esc(p.title)}</div><div class="a">${esc(p.channel)} · <span class="emo ${emotionOf(p.spec)}">${EMO[emotionOf(p.spec)]}</span></div><div class="why">${esc(p.reason)}</div></div>
      <div class="score" title="Vibe match">${p.score}%</div>
    </li>`).join('');
  $('list').querySelectorAll('input[type=checkbox]').forEach((c) =>
    c.addEventListener('change', () => { picks[c.dataset.i].on = c.checked; renderList(); }),
  );
}

$('createBtn').addEventListener('click', async () => {
  const msg = $('createMsg');
  const videoIds = picks.filter((p) => p.on).map((p) => p.id);
  const btn = $('createBtn');
  btn.disabled = true;
  setMsg(msg, busy(`Creating playlist with ${videoIds.length} songs…`));
  try {
    const r = await api('/api/playlist', {
      title: $('plName').value || 'Seedlist',
      description: `Made by Seedlist from: ${seed.spec.summary}`,
      privacy: $('privacy').value,
      videoIds,
    });
    if (r.demo) setMsg(msg, `Demo mode: a real playlist with ${r.added} songs would be created on YouTube here.`, 'ok');
    else setMsg(msg, `Done: added ${r.added} songs${r.failed?.length ? `, ${r.failed.length} failed` : ''}. <a href="${esc(r.url)}" target="_blank" rel="noopener">Open on YouTube</a>`, 'ok');
  } catch (e) {
    setMsg(msg, esc(e.message), 'err');
  } finally {
    btn.disabled = false;
  }
});

refreshStatus().catch((e) => setMsg($('seedMsg'), esc(e.message), 'err'));
