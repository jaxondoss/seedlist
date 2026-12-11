import test from 'node:test';
import assert from 'node:assert/strict';
import { newJob, runJob, looksLike, describe, pacificDay } from '../src/playlist-queue.js';

// A pretend YouTube that counts what it was asked to do.
function fakeYouTube({ titles = {}, found = {}, quotaAfterInserts = Infinity } = {}) {
  const calls = { create: 0, search: 0, insert: 0, check: 0 };
  return {
    calls,
    api: {
      async createPlaylist() { calls.create++; return 'PL1'; },
      async videoTitles(ids) { calls.check++; return new Map(ids.filter((id) => titles[id]).map((id) => [id, titles[id]])); },
      async search(q) { calls.search++; return found[q] ?? 'S' + String(calls.search).padStart(10, '0'); },
      async insert() { if (calls.insert >= quotaAfterInserts) throw new Error('quotaExceeded: The request cannot be completed because you have exceeded your quota.'); calls.insert++; },
    },
  };
}
const quota = () => ({ day: pacificDay(), units: 0, searches: 0 });
const items = (n, withId) => Array.from({ length: n }, (_, i) => ({ title: `Song ${i}`, artist: 'A', videoId: withId ? `ID${String(i).padStart(9, '0')}` : null }));

test('known videos are added without searching', async () => {
  const its = items(3, true);
  const { api, calls } = fakeYouTube({ titles: Object.fromEntries(its.map((x) => [x.videoId, `A - ${x.title} (Official)`])) });
  const r = await runJob(newJob({ title: 't', items: its }), quota(), api);
  assert.deepEqual([r.done, r.added, calls.search, calls.check], [true, 3, 0, 1]);
});

test('a wrong saved video id is caught and searched instead', async () => {
  const its = [{ title: 'Losing It', artist: 'FISHER', videoId: 'AAAAAAAAAAA' }];
  const { api, calls } = fakeYouTube({ titles: { AAAAAAAAAAA: 'Some Other Song' } });
  const r = await runJob(newJob({ title: 't', items: its }), quota(), api);
  assert.equal(calls.search, 1);
  assert.equal(r.added, 1);
});

test('the daily limit stops the job; it finishes the next day', async () => {
  const job = newJob({ title: 't', items: items(100, false) });
  const q = quota();
  const yt = fakeYouTube();
  const day1 = await runJob(job, q, yt.api);
  assert.equal(day1.done, false);
  assert.ok(day1.stoppedForQuota);
  assert.ok(day1.added > 0 && day1.added < 100, `day 1 added ${day1.added}`);
  assert.ok(q.units <= 9500);
  assert.match(describe(day1), /tomorrow/);
  // Same day: nothing more happens.
  const again = await runJob(job, q, yt.api);
  assert.equal(again.added, day1.added);
  // Next day: the counter resets and the job carries on, without re-creating the playlist.
  q.day = '2000-01-01';
  let r = again;
  for (let d = 0; d < 3 && !r.done; d++) { r = await runJob(job, q, yt.api); q.day = '2000-01-0' + (d + 2); }
  assert.equal(r.done, true);
  assert.equal(r.added, 100);
  assert.equal(yt.calls.create, 1);
});

test('when YouTube itself says the quota is gone, the job pauses instead of failing songs', async () => {
  const job = newJob({ title: 't', items: items(5, false) });
  const yt = fakeYouTube({ quotaAfterInserts: 2 });
  const r = await runJob(job, quota(), yt.api);
  assert.equal(r.added, 2);
  assert.equal(r.failed, 0);
  assert.ok(r.stoppedForQuota && !r.done);
});

test('video title check', () => {
  assert.ok(looksLike('FISHER - Losing It (Official Video)', 'Losing It'));
  assert.ok(!looksLike('Rick Astley - Never Gonna Give You Up', 'Losing It'));
  assert.ok(looksLike('Baianá (Bakermat)', 'Baianá'));
});
