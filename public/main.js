import { analyzeFile } from './audio-features.js';
import { createShard, emotionOf, EMOTIONS, W, H } from './shard.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NAMES = { happy: 'Happy', angry: 'Angry / tense', sad: 'Sad', relaxed: 'Relaxed' };
const IDLE_WORDS = {
  happy: [['HAPPY', 'box'], ['DISCO', ''], ['FUNK', 'box'], ['SUMMER', ''], ['PARTY', 'faint'], ['GROOVY', '']],
  angry: [['ANGRY', 'box'], ['GRUNGE', ''], ['TRAP', 'faint'], ['PUNK', 'box'], ['HYPE', '']],
  sad: [['SAD', 'box'], ['BALLAD', ''], ['RAINY DAY', 'box'], ['INDIE FOLK', 'faint'], ['BLUE', '']],
  relaxed: [['RELAXED', 'box'], ['LO-FI', ''], ['ACOUSTIC', 'faint'], ['SOUL', 'box'], ['SUNDAY', '']],
};

let status = null, seed = null, picks = [];
const removed = new Set();

// ---------- fit the 1890x1076 stage to the window ----------
const stage = $('stage');
function fit() {
  const k = Math.min(innerWidth / W, innerHeight / H);
  stage.style.transform = `scale(${k}) translate(-50%, -50%)`;
}
addEventListener('resize', fit);
fit();

// ---------- the shard object ----------
const shard = createShard(stage, {
  hover: showTooltip,
  labelClick(label) {
    if (!label.data) return;
    removed.has(label.data.id) ? removed.delete(label.data.id) : removed.add(label.data.id);
    shard.restyle((l) => (l.data ? styleFor(l.data) : undefined));
    updateCreate();
  },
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
shard.setLabels(Object.fromEntries(EMOTIONS.map((e) => [e, IDLE_WORDS[e].map(([text, style]) => ({ text, style }))])));

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const setMsg = (html, err = false) => { $('msg').innerHTML = html; $('msg').className = `msg${err ? ' err' : ''}`; };

// ---------- tooltip ----------
function showTooltip(item, x, y) {
  const tip = $('tooltip');
  let html = '';
  if (item?.seed && item.info) html = item.info;
  else if (item?.label?.data) {
    const p = item.label.data;
    const out = removed.has(p.id);
    html = `<b>${esc(p.title)}</b><div class="sub">${esc(p.channel)} · ${NAMES[emotionOf(p.spec)]} · ${p.score}% match</div>
      <div class="why">${esc(p.reason)}</div>
      <div class="hint">${out ? 'Removed. Click to add it back' : 'Click to remove from the playlist'}</div>`;
  }
  if (!html) { tip.hidden = true; return; }
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.left = `${Math.min(x + 22, W - 360)}px`;
  tip.style.top = `${Math.min(y + 18, H - 200)}px`;
}

function seedInfo() {
  const s = seed.spec, f = seed.features;
  const tags = [...s.genres, ...s.moods, ...s.vibe_tags].map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  return `<b>${esc(s.title || 'Your song')}</b><div class="sub">${esc(s.artist)}${s.tempo_bpm ? ` · ${s.tempo_bpm} BPM` : ''}${f ? ` · ${f.key} ${f.mode}` : ''}</div>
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
  if (status.demo) html = `${lib.songs} sample songs`;
  else if (!status.signedIn) html = '<a href="/auth/google"><button>Sign in with Google</button></a>';
  else if (sync.running) { html = `${esc(sync.step)}${sync.total ? ` (${sync.done}/${sync.total})` : ''}`; setTimeout(refreshStatus, 1500); }
  else html = `${lib.withSpec} of ${lib.songs} liked songs ready ${sync.error ? `· <span style="color:#ff6b8a">sync failed: ${esc(sync.error)}</span>` : ''}
    <button id="syncBtn">${lib.songs ? 'Re-sync' : 'Load my liked music'}</button><button id="logoutBtn" class="ghost">Sign out</button>`;
  $('library').innerHTML = html;
  $('syncBtn')?.addEventListener('click', async () => { await api('/api/library/sync', {}); refreshStatus(); });
  $('logoutBtn')?.addEventListener('click', async () => { await api('/auth/logout', {}); refreshStatus(); });
  $('useAI').disabled = !status.ai;
  $('useAI').checked = status.ai;
}

// ---------- planting a seed ----------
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
  if (!f) return;
  const p = shard.toStage(e);
  shard.splash(p.x, p.y, 16);
  plantFile(f);
});

async function plantFile(file) {
  try {
    shard.setBusy(true);
    setMsg(`Listening to <b>${esc(file.name)}</b>…`);
    const features = await analyzeFile(file);
    setMsg(status?.ai ? 'AI is writing the vibe spec…' : 'Reading the vibe…');
    await plant(await api('/api/seed', { type: 'audio', features, filename: file.name }));
  } catch (e) {
    shard.setBusy(false);
    setMsg(esc(/decode/i.test(e.message) ? "Couldn't read that audio file. Try an MP3 or WAV." : e.message), true);
  }
}

$('bar').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (['plName', 'count', 'privacy'].includes(document.activeElement?.id)) return; // Enter there isn't "plant"
  const q = $('query').value.trim();
  if (!q) return;
  try {
    shard.setBusy(true);
    shard.splash(945, 585, 8);
    setMsg(`Working out the vibe of <b>${esc(q)}</b>…`);
    await plant(await api('/api/seed', { type: 'text', query: q }));
  } catch (err) {
    shard.setBusy(false);
    setMsg(esc(err.message), true);
  }
});

async function plant(data) {
  seed = data;
  removed.clear();
  shard.setSeed(seed.spec, seedInfo());
  $('plName').value = `More like ${seed.spec.title || 'this'}`;
  await runMatch(`Feels <b>${NAMES[emotionOf(seed.spec)]}</b>: ${esc(seed.spec.summary)} · finding matches…`);
}

// ---------- matching ----------
const styleFor = (p) => (removed.has(p.id) ? 'faint' : p.rank < 5 ? 'box' : '');
const short = (t) => { const s = t.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim(); return s.length > 22 ? `${s.slice(0, 21)}…` : s; };

async function runMatch(note) {
  if (!seed) return;
  setMsg(note);
  shard.setBusy(true);
  try {
    const data = await api('/api/match', { spec: seed.spec, count: Number($('count').value), useAI: $('useAI').checked, excludeId: seed.excludeId });
    picks = data.picks.map((p, rank) => ({ ...p, rank }));
    const by = Object.fromEntries(EMOTIONS.map((e) => [e, []]));
    for (const p of picks) by[emotionOf(p.spec)].push({ text: short(p.title), style: styleFor(p), data: p });
    shard.setLabels(by, 20);
    const how = data.method === 'ai' ? 'picked by AI' : 'ranked by score';
    setMsg(`${picks.length} songs from your likes, ${how}. Hover a song for why it fits · click to remove · drag the orb to nudge the vibe.${data.note ? ` <span class="err">${esc(data.note)}</span>` : ''}`);
  } catch (e) {
    setMsg(esc(e.message), true);
  } finally {
    shard.setBusy(false);
    updateCreate();
  }
}

function updateCreate() {
  const n = picks.filter((p) => !removed.has(p.id)).length;
  $('createBtn').disabled = !n;
  $('createBtn').textContent = n ? `Create playlist (${n})` : 'Create playlist';
}

$('createBtn').addEventListener('click', async () => {
  const videoIds = picks.filter((p) => !removed.has(p.id)).map((p) => p.id);
  $('createBtn').disabled = true;
  setMsg(`Creating your playlist with ${videoIds.length} songs…`);
  try {
    const r = await api('/api/playlist', {
      title: $('plName').value || 'Seedlist',
      description: `Made by Seedlist from: ${seed.spec.summary}`,
      privacy: $('privacy').value,
      videoIds,
    });
    shard.splash(945, 585, 10);
    setMsg(r.demo
      ? `Demo mode: a real playlist with ${r.added} songs would be created on YouTube here.`
      : `Done: ${r.added} songs added${r.failed?.length ? `, ${r.failed.length} failed` : ''}. <a href="${esc(r.url)}" target="_blank" rel="noopener">Open it on YouTube ↗</a>`);
  } catch (e) {
    setMsg(esc(e.message), true);
  } finally {
    updateCreate();
  }
});

window.__seedlist = { shard }; // for automated tests
refreshStatus().catch((e) => setMsg(esc(e.message), true));
