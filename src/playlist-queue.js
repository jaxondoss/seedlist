// Builds YouTube playlists within YouTube's daily limit, and finishes them the next day if needed.
// Costs (docs/research/matching.md §7): create playlist 50, add a song 50, search 100, check videos 1.
// The daily limit is 10,000 units and resets at midnight Pacific time; searches are also capped (~100/day).
import fs from 'node:fs';

const FILE = 'data/playlist-queue.json';
export const COST = { create: 50, insert: 50, search: 100, check: 1 };
export const LIMITS = { units: 9500, searches: 90 }; // a little under YouTube's limits, to be safe

export const pacificDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });

export function loadQueue(file = FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { quota: { day: pacificDay(), units: 0, searches: 0 }, jobs: [] }; }
}
export function saveQueue(q, file = FILE) {
  fs.mkdirSync('data', { recursive: true });
  q.jobs = q.jobs.slice(-10);
  fs.writeFileSync(file, JSON.stringify(q, null, 1));
}

export function newJob({ title, description, privacy, items }) {
  return {
    id: Date.now().toString(36), title, description, privacy, playlistId: null, createdAt: new Date().toISOString(),
    items: items.map((it) => ({ videoId: it.videoId || null, title: it.title, artist: it.artist, status: 'todo' })),
  };
}

const words = (s) => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'and', 'feat', 'remix'].includes(w));
/** Does this YouTube video title look like the song? (Guards against a wrong saved video id.) */
export function looksLike(videoTitle, songTitle) {
  const v = words(videoTitle), s = words(songTitle);
  return s.length ? s.some((w) => v.includes(w)) : String(videoTitle).toLowerCase().includes(String(songTitle).toLowerCase());
}

const isQuotaError = (e) => /quota/i.test(e?.message || '') || e?.errors?.some?.((x) => /quota/i.test(x.reason));

/**
 * Do as much of a job as today's limit allows.
 * api: { createPlaylist(title, description, privacy) → id, videoTitles(ids) → Map(id → title), search(query) → id|null, insert(playlistId, videoId) }
 * Returns { done, added, total, stoppedForQuota }.
 */
export async function runJob(job, quota, api, limits = LIMITS) {
  if (quota.day !== pacificDay()) Object.assign(quota, { day: pacificDay(), units: 0, searches: 0 });
  const can = (cost) => quota.units + cost <= limits.units;
  const spend = (cost) => { quota.units += cost; };
  let stoppedForQuota = false;
  try {
    if (!job.playlistId) {
      if (!can(COST.create)) throw Object.assign(new Error('quota'), { budget: true });
      job.playlistId = await api.createPlaylist(job.title, job.description, job.privacy);
      spend(COST.create);
    }
    // Check saved video ids cheaply (1 unit per 50); a wrong one is searched for instead.
    const unchecked = job.items.filter((it) => it.status === 'todo' && it.videoId && !it.checked);
    for (let i = 0; i < unchecked.length; i += 50) {
      if (!can(COST.check)) throw Object.assign(new Error('quota'), { budget: true });
      const batch = unchecked.slice(i, i + 50);
      const titles = await api.videoTitles(batch.map((it) => it.videoId));
      spend(COST.check);
      for (const it of batch) {
        it.checked = true;
        if (!titles.has(it.videoId) || !looksLike(titles.get(it.videoId), it.title)) it.videoId = null;
      }
    }
    for (const it of job.items.filter((x) => x.status === 'todo')) {
      if (!it.videoId) {
        if (!can(COST.search + COST.insert) || quota.searches >= limits.searches) throw Object.assign(new Error('quota'), { budget: true });
        it.videoId = await api.search(`${it.artist} ${it.title}`);
        spend(COST.search); quota.searches++;
        if (!it.videoId) { it.status = 'notfound'; continue; }
      }
      if (!can(COST.insert)) throw Object.assign(new Error('quota'), { budget: true });
      try {
        await api.insert(job.playlistId, it.videoId);
        it.status = 'added';
      } catch (e) {
        if (isQuotaError(e)) throw e;
        it.status = 'failed';
        it.error = e.message;
      }
      spend(COST.insert);
    }
  } catch (e) {
    if (!(e.budget || isQuotaError(e))) throw e;
    stoppedForQuota = true;
    if (isQuotaError(e)) quota.units = limits.units; // YouTube says we're out: wait for tomorrow
  }
  const count = (s) => job.items.filter((x) => x.status === s).length;
  const done = !job.items.some((x) => x.status === 'todo');
  job.done = done;
  return { done, added: count('added'), notFound: count('notfound'), failed: count('failed'), total: job.items.length, stoppedForQuota };
}

/** One plain sentence about where a job stands. */
export function describe(r) {
  if (r.done) return `Done: ${r.added} of ${r.total} songs added${r.notFound ? `, ${r.notFound} not found on YouTube` : ''}${r.failed ? `, ${r.failed} failed` : ''}.`;
  return `Added ${r.added} of ${r.total}. YouTube's daily limit is used up, so the rest is saved and will finish tomorrow (after midnight Pacific).`;
}
