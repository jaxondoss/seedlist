// Browser test of the whole app in demo mode. Run: npm run e2e
// Needs Playwright (npm i -D playwright && npx playwright install chromium).
// Starts its own demo server, so nothing touches YouTube, AI, or your data folder's playlists.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

let playwright;
try { playwright = require('playwright'); } catch { console.log('Playwright is not installed; skipping the browser test.'); process.exit(0); }

const PORT = 3900 + Math.floor(Math.random() * 90);
const URL = `http://localhost:${PORT}/`;
const root = path.join(__dirname, '..');

/** An 8-second A-minor chord with a click on every beat at 120 BPM, as a WAV file. */
function makeWav(file) {
  const sr = 22050, secs = 8, n = sr * secs, data = Buffer.alloc(n * 2);
  const freqs = [220, 261.63, 329.63];
  for (let i = 0; i < n; i++) {
    const t = i / sr, beat = (t * 2) % 1;
    let v = freqs.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * 0.18;
    if (beat < 0.03) v += (Math.random() - 0.5) * 1.4 * (1 - beat / 0.03);
    data.writeInt16LE(Math.max(-32767, Math.min(32767, v * 32767)), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seedlist-e2e-'));
  const fbFile = path.join(root, 'data', 'feedback.json');
  const fbBefore = fs.existsSync(fbFile) ? fs.readFileSync(fbFile) : null;
  const server = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, DEMO: '1', PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1200));
  const browser = await playwright.chromium.launch();
  const results = [];
  const check = async (name, fn) => {
    try { await fn(); results.push(['✅', name]); } catch (e) { results.push(['❌', `${name}: ${e.message.split('\n')[0]}`]); }
  };
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 820 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL);
    await page.waitForTimeout(800);

    await check('typing a song in the centre fills the side list', async () => {
      await page.fill('#query', 'Losing It');
      await page.press('#query', 'Enter');
      await page.waitForSelector('.row');
      assert.equal(await page.$$eval('.row', (r) => r.length), 25);
      assert.ok(await page.$eval('#well', (w) => w.classList.contains('tucked')), 'well tucks away');
    });
    await check('top match is peak-time tech house', async () => {
      const top = await page.$$eval('.row .meta b', (b) => b.slice(0, 5).map((x) => x.textContent));
      const techHouse = ['You Little Beauty', 'San Frandisco', 'Rhyme Dust', 'Deep End', 'Ferrari', 'Saving Up'];
      assert.ok(top.filter((t) => techHouse.includes(t)).length >= 4, top.join(', '));
    });
    await check('each bar fills to its %', async () => {
      await page.waitForTimeout(2500);
      const worst = await page.$$eval('.row', (rows) => Math.max(...rows.map((r) => {
        const pct = +r.querySelector('.pct b').textContent.replace('%', '');
        return Math.abs((r.querySelector('.bar i').getBoundingClientRect().width / r.querySelector('.bar').getBoundingClientRect().width) * 100 - pct);
      })));
      assert.ok(worst < 1, `off by ${worst.toFixed(2)}%`);
    });
    await check('only the top 5 are written on the shards', async () => {
      assert.equal(await page.evaluate(() => window.__seedlist.shard.snapshot().labels.filter((l) => l.id).length), 5);
    });
    await check('× removes a song from the playlist and ↺ brings it back', async () => {
      await page.click('.row:nth-child(2) .x');
      assert.match(await page.textContent('#createBtn'), /\(24\)/);
      await page.click('.row:nth-child(2) .x');
      assert.match(await page.textContent('#createBtn'), /\(25\)/);
    });
    await check('DJ flow rises to a peak and comes back down', async () => {
      await page.check('#djFlow');
      const e = await page.evaluate(() => [...document.querySelectorAll('.row')].map((r) => window.__seedlist.picks().find((p) => p.id === r.dataset.id).spec.energy));
      const peak = e.indexOf(Math.max(...e));
      assert.ok(peak > 0 && peak < e.length - 1 && e[0] <= e[peak] && e.at(-1) <= e[peak], e.join(' '));
      await page.uncheck('#djFlow');
    });
    await check('clicking a linked song opens the player and the glass pulses', async () => {
      await page.click('#newSeedBtn');
      await page.fill('#query', 'Levitating');
      await page.press('#query', 'Enter');
      await page.waitForFunction(() => document.querySelector('#seedLine').textContent.includes('Levitating'));
      const i = await page.evaluate(() => window.__seedlist.picks().findIndex((p) => p.videoId));
      await page.click(`.row:nth-child(${i + 1}) .meta`);
      assert.match(await page.$eval('#player iframe', (f) => f.src), /youtube-nocookie\.com\/embed\/[\w-]{11}/);
      await page.waitForTimeout(200);
      assert.match(await page.$eval('.object', (o) => o.style.transform), /scale/);
      await page.click('#closePlayer');
    });
    await check('create playlist explains what will happen (demo)', async () => {
      await page.click('#createBtn');
      await page.waitForFunction(() => /Demo mode/.test(document.querySelector('#msg').textContent));
    });
    await check('uploading audio measures its key and uses it', async () => {
      const wav = path.join(tmp, 'Test Artist - A Minor Groove.wav');
      makeWav(wav);
      await page.click('#newSeedBtn');
      await page.setInputFiles('#file', wav);
      await page.waitForFunction(() => /A Minor Groove/.test(document.querySelector('#seedLine').textContent), null, { timeout: 15000 });
      const line = await page.textContent('#seedLine');
      assert.match(line, /key 8A/, line);
      assert.match(line, /1[12]\d BPM|6\d BPM/, line);
    });
    await check('recent seeds are remembered', async () => {
      const recent = await page.$$eval('#recent button', (b) => b.map((x) => x.textContent));
      assert.ok(recent.includes('Levitating') && recent.includes('Losing It'), recent.join(', '));
    });
    await check('no errors in the page', async () => assert.deepEqual(errors, []));

    const calm = await browser.newPage({ viewport: { width: 1440, height: 820 }, reducedMotion: 'reduce' });
    await calm.goto(URL);
    await check('reduced motion: bars appear without animating', async () => {
      await calm.fill('#query', 'Cola');
      await calm.press('#query', 'Enter');
      await calm.waitForSelector('.row');
      assert.equal(await calm.$eval('.bar i', (i) => getComputedStyle(i).transitionDuration), '0s');
    });

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await phone.goto(URL);
    await check('phone: the seed box and list stack under the shards', async () => {
      await phone.waitForTimeout(300);
      assert.equal(await phone.$eval('#well', (w) => w.parentElement.id), 'panel');
    });
  } finally {
    await browser.close();
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
    // Leave your real feedback exactly as it was.
    if (fbBefore) fs.writeFileSync(fbFile, fbBefore); else fs.rmSync(fbFile, { force: true });
  }
  for (const [mark, name] of results) console.log(`${mark} ${name}`);
  const failed = results.filter(([m]) => m === '❌').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
