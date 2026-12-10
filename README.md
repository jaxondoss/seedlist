# Seedlist

Pick one song. Seedlist builds a YouTube playlist from **your liked music** that matches its vibe.

1. **Give it a seed song.** Upload an audio file, type a song name, or paste a YouTube link.
2. **It writes a vibe spec**: genres, moods, listening tags ("late-night drive"), energy, happiness, danceability, acoustic, instrumental and tempo.
   - For audio files, your browser measures the sound (tempo, key, loudness, brightness, drum hits), and Claude combines those measurements with what it knows about the track.
3. **It matches your library.** Every liked song gets a spec too. A score finds the closest ~40, then Claude picks the final list and says why each one fits.
4. **One click creates the playlist** in your YouTube account.

## Quick try (no setup)

```bash
npm install
```

```bash
npm run demo
```

Open http://localhost:3000. Demo mode uses a 30-song sample library.

## Full setup

### 1. Google setup (about 5 minutes, one time)

1. Go to https://console.cloud.google.com and create a project.
2. **APIs & Services → Library**: enable **YouTube Data API v3**.
3. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name, then add your own Google account under **Test users**.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Type: **Web application**
   - Authorized redirect URI: `http://localhost:3000/oauth2callback`
5. Copy the client ID and secret into `.env`:

```bash
cp .env.example .env
```

### 2. Claude setup

```bash
ant auth login   # or put ANTHROPIC_API_KEY in .env
```

Without Claude, Seedlist still works for audio uploads using audio-only estimates. They're rougher, and song-name seeds won't work.

### 3. Run

```bash
npm start
```

Open http://localhost:3000, click **Sign in with Google**, then **Load my liked music**.

## Good to know

| Topic | Detail |
|---|---|
| Which songs count | Your YouTube **liked videos** that YouTube tags as music. Songs liked in YouTube Music show up there too. |
| AI cost | The first sync writes a spec for each song, in batches of 40. Specs are saved in `data/library.json`, so later syncs only pay for new likes. Each seed song plus final pick is 2 small requests. |
| YouTube limits | Google gives 10,000 free "units" a day. Reading likes is cheap. Adding each song to a playlist costs 50, so about 190 songs a day. |
| Privacy | Audio never leaves your browser; only the measurements are sent. Your Google sign-in is saved in `data/google-token.json` on your computer. |
| Refusals | AI requests use `fallbacks: "default"`, so if a request is ever declined it is retried on a fallback model automatically. |

## Tests

```bash
npm test
```

## Files

| File | What it does |
|---|---|
| `public/audio-features.js` | Measures tempo, key, loudness, brightness and drum hits from audio |
| `src/ai.js` | Claude: vibe specs and final picks |
| `src/match.js` | Similarity scoring |
| `src/youtube.js` | Google sign-in, liked music, creating playlists |
| `src/heuristic.js` | Audio-only spec when AI is off |
| `server.js` | Web server and API |
