// Makes one private YouTube playlist of the whole Seedlist 100, grouped by style.
// Run on your Mac after signing in once in the app:  npm run library-playlist
// It stays under YouTube's daily limit; if it runs out, run it again tomorrow and it carries on.
import 'dotenv/config';
import * as yt from '../src/youtube.js';
import { SEED_LIBRARY } from '../src/demo.js';
import { loadQueue, saveQueue, newJob, runJob, describe } from '../src/playlist-queue.js';

if (!yt.googleConfigured() || !yt.isSignedIn()) {
  console.log('Sign in first: run "npm start", open http://localhost:3000 and click "Sign in with Google".');
  process.exit(1);
}
const TITLE = 'The Seedlist 100';
const queue = loadQueue();
let job = queue.jobs.find((j) => j.title === TITLE && !j.done);
if (!job) {
  const order = ['house', 'electronic house', 'pop', 'rock'];
  const songs = [...SEED_LIBRARY].sort((a, b) => order.indexOf(a.style) - order.indexOf(b.style) || a.spec.energy - b.spec.energy);
  job = newJob({
    title: TITLE, privacy: 'private',
    description: '100 hand-labeled tracks (house, electronic house, pop, rock) from Seedlist, grouped by style, calm to peak.',
    items: songs.map((s) => ({ videoId: s.spec.youtube_id, title: s.title, artist: s.channel })),
  });
  queue.jobs.push(job);
}
const r = await runJob(job, queue.quota, yt.queueApi);
saveQueue(queue);
console.log(describe(r));
if (job.playlistId) console.log(`https://www.youtube.com/playlist?list=${job.playlistId}`);
