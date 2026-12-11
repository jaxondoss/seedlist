import { analyzeFile } from './audio-features.js';
import { createShard, emotionOf, EMOTIONS, COLORS, CENTER, W, H } from './shard.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NAMES = { happy: 'Happy', angry: 'Angry / tense', sad: 'Sad', relaxed: 'Relaxed' };
const IDLE_WORDS = {
  happy: [['HAPPY', 'box'], ['DISCO', ''], ['FUNK', 'box'], ['SUMMER', ''], ['PARTY', 'faint'], ['GROOVY', '']],
  angry: [['ANGRY', 'box'], ['TECH HOUSE', ''], ['BIG ROOM', 'faint'], ['ROCK', 'box'], ['HYPE', '']],
  sad: [['SAD', 'box'], ['BALLAD', ''], ['RAINY DAY', 'box'], ['BLUES', 'faint'], ['BLUE', '']],
  relaxed: [['RELAXED', 'box'], ['DEEP HOUSE', ''], ['ACOUSTIC', 'faint'], ['SOUL', 'box'], ['SUNDAY', '']],
};
const SHARD_LABELS = 5; // only the best few are written on the glass; the full list is on the side

let status = null, seed = null, picks = [], seedKey = null, playing = null;
const removed = new Set();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- fit the 1890x1076 stage into its box ----------
const stage = $('stage'), box = $('stageBox');
const phone = matchMedia('(max-width: 800px)');
const VISIBLE_W = 1300; // the shards only use the middle of the 1890-wide stage, so crop the empty sides
function fit() {
  const k = Math.min(box.clientWidth / VISIBLE_W, box.clientHeight / H);
  stage.style.transform = `scale(${k}) translate(-50%, -50%)`;
  // On a phone the well would be too small inside the scaled stage, so it moves to the top of the list.
  const well = $('well');
  if (phone.matches && well.parentElement === stage) $('panel').prepend(well);
  if (!phone.matches && well.parentElement !== stage) stage.append(well);
  const msg = $('msg');
  if (phone.matches && msg.parentElement === stage) well.after(msg);
  if (!phone.matches && msg.parentElement !== stage) stage.append(msg);
}
addEventListener('resize', fit);
fit();

// ---------- the shard object ----------
const shard = createShard(stage, {
  hover: showTooltip,
  labelClick(label) { if (label.data) toggleRemoved(label.data.id); },
  seedMove(mood) {
    setMsg(`Drag to nudge the vibe: <b>${NAMES[emotionOf(mood)]}</b> · energy ${Math.round(mood.energy * 100)} · happiness ${Math.round(mood.valence * 100)}`);
  },
  seedDrop(mood) {
    if (!seed) return;
    Object.assign(seed.spec, mood);
    shard.setSeedInfo(seedInfo());
    runMatch(`Re-matching for a more <b>${NAMES[emotionOf(mood)]}</b> vibe…`);
  },
});
const applyMotion = () => shard.setReducedMotion(reducedMotion.matches);
reducedMotion.addEventListener?.('change', applyMotion);
applyMotion();
shard.setLabels(Object.fromEntries(EMOTIONS.map((e) => [e, IDLE_WORDS[e].map(([text, style]) => ({ text, style }))])));

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const setMsg = (html, err = false) => { $('msg').innerHTML = html; $('msg').className = `hud msg${err ? ' err' : ''}`; };

// ---------- tooltip on the glass ----------
function showTooltip(item, x, y) {
  const tip = $('tooltip');
  let html = '';
  if (item?.seed && item.info) html = item.info;
  else if (item?.label?.data) {
    const p = item.label.data;
    html = `<b>${esc(p.title)}</b><div class="sub">${esc(p.channel)} · ${p.score}% · ${p.label}</div>
      <div class="why">${esc(p.reason)}</div>
      <div class="hint">${removed.has(p.id) ? 'Removed. Click to add it back' : 'Click to remove from the playlist'}</div>`;
  }
  if (!html) { tip.hidden = true; return; }
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.left = `${Math.min(x + 22, W - 360)}px`;
  tip.style.top = `${Math.min(y + 18, H - 200)}px`;
}

const specLine = (s) => [s.tempo_bpm && `${s.tempo_bpm} BPM`, s.key && `key ${s.key}`, s.set_role].filter(Boolean).join(' · ');
function seedInfo() {
  const s = seed.spec, f = seed.features;
  const tags = [...s.genres, ...s.moods, ...s.vibe_tags].map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  return `<b>${esc(s.title || 'Your song')}</b><div class="sub">${esc(s.artist)}${s.tempo_bpm ? ` · ${s.tempo_bpm} BPM` : ''}${f ? ` · ${f.key} ${f.mode}` : s.key ? ` · ${s.key}` : ''}</div>
    <div class="why">${esc(s.summary)}</div><div>${tags}</div>
    <div class="hint">Feels ${NAMES[emotionOf(s)]}. Drag me to nudge the vibe.</div>`;
}

// ---------- status + library ----------
async function refreshStatus() {
  status = await api('/api/status');
  $('status').innerHTML = [
    status.demo ? '<span class="pill warn">Demo library</span>' : status.signedIn ? '<span class="pill ok">YouTube connected</span>' : '<span class="pill">Not signed in</span>',
    status.ai ? '<span class="pill ok">AI on</span>' : '<span class="pill warn">AI off</span>',
  ].join('');
  const lib = status.library, sync = status.sync;
  let html;
  if (status.demo) html = `The Seedlist 100 (${lib.songs} songs)`;
  else if (!status.signedIn) html = '<a href="/auth/google"><button>Sign in with Google</button></a>';
  else if (sync.running) { html = `${esc(sync.step)}${sync.total ? ` (${sync.done}/${sync.total})` : ''}`; setTimeout(refreshStatus, 1500); }
  else html = `${lib.withSpec} of ${lib.songs} liked songs + the Seedlist 100 ${sync.error ? `· <span style="color:#ff6b8a">sync failed: ${esc(sync.error)}</span>` : ''}
    <button id="syncBtn">${lib.songs ? 'Re-sync' : 'Load my liked music'}</button><button id="logoutBtn" class="ghost">Sign out</button>`;
  $('library').innerHTML = html;
  $('syncBtn')?.addEventListener('click', async () => { await api('/api/library/sync', {}); refreshStatus(); });
  $('logoutBtn')?.addEventListener('click', async () => { await api('/auth/logout', {}); refreshStatus(); });
  $('useAI').disabled = !status.ai;
  $('useAI').checked = status.ai;
}

// ---------- history of seeds (this browser only) ----------
const HIST_KEY = 'seedlist.history';
const history = () => { try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch { return []; } };
function remember(q, spec) {
  if (!q) return;
  const h = [{ q, title: spec.title || q }, ...history().filter((x) => x.q.toLowerCase() !== q.toLowerCase())].slice(0, 20);
  localStorage.setItem(HIST_KEY, JSON.stringify(h));
  showHistory();
}
function showHistory() {
  const h = history();
  $('history').innerHTML = h.map((x) => `<option value="${esc(x.q)}"></option>`).join('');
  $('recent').innerHTML = h.slice(0, 5).map((x) => `<button type="button" data-q="${esc(x.q)}">${esc(x.title)}</button>`).join('');
}
$('recent').addEventListener('click', (e) => {
  const q = e.target.closest('button')?.dataset.q;
  if (q) { $('query').value = q; plantText(q); }
});
showHistory();

// ---------- planting a seed: into the centre of the shards ----------
$('uploadBtn').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (f) plantFile(f);
});
stage.addEventListener('dragover', (e) => { e.preventDefault(); $('dropHint').hidden = false; });
stage.addEventListener('dragleave', (e) => { if (e.target === stage || !stage.contains(e.relatedTarget)) $('dropHint').hidden = true; });
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  $('dropHint').hidden = true;
  const f = e.dataTransfer.files[0];
  const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (f) plantFile(f);
  else if (text) { $('query').value = text.trim(); plantText(text.trim()); }
});

async function plantFile(file) {
  try {
    sow();
    setMsg(`Listening to <b>${esc(file.name)}</b>…`);
    const features = await analyzeFile(file);
    setMsg(status?.ai ? 'AI is writing the vibe spec…' : 'Reading the vibe…');
    await plant(await api('/api/seed', { type: 'audio', features, filename: file.name }));
  } catch (e) {
    unsow();
    setMsg(esc(/decode/i.test(e.message) ? "Couldn't read that audio file. Try an MP3 or WAV." : e.message), true);
  }
}

$('well').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (q) plantText(q);
});

async function plantText(q) {
  try {
    sow();
    setMsg(`Working out the vibe of <b>${esc(q)}</b>…`);
    const data = await api('/api/seed', { type: 'text', query: q });
    remember(q, data.spec);
    await plant(data);
  } catch (err) {
    unsow();
    setMsg(esc(err.message), true);
  }
}

// The seed goes in: the well tucks away and a liquid ripple runs out through the glass.
function sow() {
  $('well').classList.add('tucked');
  shard.setBusy(true);
  shard.ripple(CENTER.x, CENTER.y);
}
function unsow() {
  shard.setBusy(false);
  if (!seed) $('well').classList.remove('tucked');
}
$('newSeedBtn').addEventListener('click', () => {
  $('well').classList.remove('tucked');
  $('query').value = '';
  $('query').focus();
});

async function plant(data) {
  seed = data;
  removed.clear();
  stopPlayer();
  shard.setSeed(seed.spec, seedInfo());
  const s = seed.spec;
  $('seedLine').innerHTML = `${esc(s.title || 'Your song')}${s.artist ? ` <span class="dim">— ${esc(s.artist)}</span>` : ''}
    <span class="sub">${NAMES[emotionOf(s)]}${specLine(s) ? ` · ${esc(specLine(s))}` : ''}</span>`;
  $('newSeedBtn').hidden = false;
  $('plName').value = `More like ${s.title || 'this'}`;
  await runMatch(`Feels <b>${NAMES[emotionOf(s)]}</b>: ${esc(s.summary)} · finding matches…`);
}

// ---------- matching ----------
const styleFor = (p) => (removed.has(p.id) ? 'faint' : 'box');
const short = (t) => { const s = t.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim(); return s.length > 22 ? `${s.slice(0, 21)}…` : s; };

/** DJ flow: rise from the calmest songs to the peak, then come back down (energy arc). */
function djFlow(list) {
  const sorted = [...list].sort((a, b) => a.spec.energy - b.spec.energy);
  const up = sorted.filter((_, i) => i % 2 === 0), down = sorted.filter((_, i) => i % 2 === 1).reverse();
  return [...up, ...down];
}

async function runMatch(note) {
  if (!seed) return;
  setMsg(note);
  shard.setBusy(true);
  try {
    const data = await api('/api/match', { spec: seed.spec, count: Number($('count').value), useAI: $('useAI').checked, excludeId: seed.excludeId });
    seedKey = data.seedKey;
    picks = data.picks.map((p, rank) => ({ ...p, rank }));
    renderShardLabels();
    renderList();
    const how = data.method === 'ai' ? 'picked by AI' : 'ranked by score';
    const from = status?.demo ? 'the Seedlist 100' : 'your likes + the Seedlist 100';
    setMsg(`${picks.length} songs from ${from}, ${how}. Click a song to play it · × to remove · drag the orb to nudge the vibe.${data.note ? ` <span class="err">${esc(data.note)}</span>` : ''}`);
  } catch (e) {
    setMsg(esc(e.message), true);
  } finally {
    shard.setBusy(false);
    updateCreate();
  }
}

function renderShardLabels() {
  const by = Object.fromEntries(EMOTIONS.map((e) => [e, []]));
  for (const p of picks.slice(0, SHARD_LABELS)) by[emotionOf(p.spec)].push({ text: short(p.title), style: styleFor(p), data: p });
  shard.setLabels(by, 24);
}

const ordered = () => ($('djFlow').checked ? djFlow(picks) : picks);

function renderList() {
  const list = $('list');
  const rows = ordered();
  if (!rows.length) { list.innerHTML = '<li class="empty">No matches.</li>'; return; }
  list.innerHTML = rows.map((p, i) => {
    const c = COLORS[emotionOf(p.spec)].join(', ');
    return `<li class="row${removed.has(p.id) ? ' out' : ''}${playing === p.id ? ' playing' : ''}" data-id="${esc(p.id)}" tabindex="0" style="--c: ${c}" aria-label="${esc(p.title)}, ${p.score}% ${p.label}">
      <span class="rk">${String(i + 1).padStart(2, '0')}</span>
      <div class="meta"><b>${esc(p.title)}</b><span>${esc(p.channel)}${p.spec.tempo_bpm ? ` · ${p.spec.tempo_bpm} BPM` : ''}${p.spec.key ? ` · ${p.spec.key}` : ''}</span><em class="why">${esc(p.reason)}</em></div>
      <div class="pct"><b>${p.score}%</b><span>${p.label}</span></div>
      <button class="x" type="button" aria-label="${removed.has(p.id) ? 'Add back' : 'Remove'} ${esc(p.title)}">${removed.has(p.id) ? '↺' : '×'}</button>
      <div class="bar"><i data-w="${p.score}"></i></div>
    </li>`;
  }).join('');
  // Grow the bars to their % one after another (instantly with reduced motion).
  const bars = [...list.querySelectorAll('.bar i')];
  bars.forEach((b, i) => { b.style.transitionDelay = reducedMotion.matches ? '0s' : `${Math.min(i, 25) * 40}ms`; });
  requestAnimationFrame(() => requestAnimationFrame(() => bars.forEach((b) => { b.style.width = `${b.dataset.w}%`; })));
  updateSummary();
}

function updateSummary() {
  const kept = picks.filter((p) => !removed.has(p.id));
  if (!kept.length) { $('summary').textContent = ''; return; }
  const avg = Math.round(kept.reduce((s, p) => s + p.score, 0) / kept.length);
  const twins = kept.filter((p) => p.label === 'Twin').length;
  $('summary').textContent = `${kept.length} songs · average ${avg}% · ${twins} twin${twins === 1 ? '' : 's'}`;
}

$('list').addEventListener('click', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  if (e.target.closest('.x')) toggleRemoved(row.dataset.id);
  else play(row.dataset.id);
});
$('list').addEventListener('keydown', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  if (e.key === 'Enter') play(row.dataset.id);
  if (e.key === 'Delete' || e.key === 'Backspace') toggleRemoved(row.dataset.id);
});
// Hovering a song lights up its shard.
$('list').addEventListener('pointerover', (e) => {
  const p = picks.find((x) => x.id === e.target.closest('.row')?.dataset.id);
  if (p) shard.focus(emotionOf(p.spec));
});
$('list').addEventListener('pointerleave', () => seed && shard.focus(emotionOf(seed.spec)));

function toggleRemoved(id) {
  const out = !removed.has(id);
  out ? removed.add(id) : removed.delete(id);
  // Teach the ranking (locally): removing pushes this song down for this seed next time.
  if (seedKey) api('/api/feedback', { seedKey, songId: id, kind: out ? 'remove' : 'keep' }).catch(() => {});
  if (out && playing === id) stopPlayer();
  shard.restyle((l) => (l.data ? styleFor(l.data) : undefined));
  const row = $('list').querySelector(`.row[data-id="${CSS.escape(id)}"]`);
  if (row) {
    row.classList.toggle('out', out);
    const x = row.querySelector('.x');
    x.textContent = out ? '↺' : '×';
    x.setAttribute('aria-label', `${out ? 'Add back' : 'Remove'} ${row.querySelector('b').textContent}`);
  }
  updateSummary();
  updateCreate();
}

$('count').addEventListener('input', () => { $('countOut').textContent = $('count').value; });
$('count').addEventListener('change', () => seed && runMatch('Changing the length…'));
$('djFlow').addEventListener('change', () => picks.length && renderList());

// ---------- mini player: click a song to hear it; the shards pulse to its tempo ----------
function play(id) {
  const p = picks.find((x) => x.id === id);
  if (!p) return;
  playing = id;
  const q = encodeURIComponent(`${p.title} ${p.channel}`);
  $('player').hidden = false;
  $('player').innerHTML = `<div class="ptop"><span>Now playing <b>${esc(p.title)}</b> · ${esc(p.channel)}</span><button type="button" class="chip" id="closePlayer">Close</button></div>
    ${p.videoId
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.videoId)}?autoplay=1" title="${esc(p.title)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`
      : `<div class="dim">Not linked to a video yet. <a href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">Find it on YouTube ↗</a></div>`}`;
  $('closePlayer').addEventListener('click', stopPlayer);
  shard.pulse(p.videoId ? p.spec.tempo_bpm || null : null);
  for (const r of $('list').querySelectorAll('.row')) r.classList.toggle('playing', r.dataset.id === id);
}
function stopPlayer() {
  playing = null;
  $('player').hidden = true;
  $('player').innerHTML = '';
  shard.pulse(null);
  for (const r of $('list').querySelectorAll('.row.playing')) r.classList.remove('playing');
}

// ---------- create the playlist ----------
function updateCreate() {
  const n = picks.filter((p) => !removed.has(p.id)).length;
  $('createBtn').disabled = !n;
  $('createBtn').textContent = n ? `Create YouTube playlist (${n})` : 'Create YouTube playlist';
}

$('createBtn').addEventListener('click', async () => {
  const kept = ordered().filter((p) => !removed.has(p.id));
  $('createBtn').disabled = true;
  setMsg(`Creating your playlist with ${kept.length} songs…`);
  try {
    const r = await api('/api/playlist', {
      title: $('plName').value || 'Seedlist',
      description: `Made by Seedlist from: ${seed.spec.summary}`,
      privacy: $('privacy').value,
      items: kept.map((p) => ({ videoId: p.videoId, title: p.title, artist: p.channel })),
    });
    for (const p of kept) api('/api/feedback', { seedKey, songId: p.id, kind: 'keep' }).catch(() => {});
    shard.ripple(CENTER.x, CENTER.y, 1.6, 2);
    setMsg(r.demo
      ? `Demo mode: on your Mac this creates a ${$('privacy').value} YouTube playlist with ${r.total} songs (${r.known} already linked, ${r.total - r.known} found by search).`
      : `${esc(r.message)}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">Open it on YouTube ↗</a>` : ''}`);
  } catch (e) {
    setMsg(esc(e.message), true);
  } finally {
    updateCreate();
  }
});

window.__seedlist = { shard, picks: () => picks, removed }; // for automated tests
refreshStatus().catch((e) => setMsg(esc(e.message), true));
