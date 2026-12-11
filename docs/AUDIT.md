# Seedlist audit: December 2026

This audit covers four areas: **functional**, **art**, **music intelligence** and a **ranking efficiency rating**. It ends with **60 improvements**, each marked done in this round or next.

The research behind the music rules is in [research/matching.md](research/matching.md).

## Summary

| Area | Before | After this round |
|---|---|---|
| Ranking accuracy (top 5 from the same DJ group) | 59.0% | **60.7%** (random picking: 6.2%) |
| Speed, 5,000-song library | 46 ms per ranking | **41 ms** |
| Library | 30 mixed demo songs | **The Seedlist 100**: 100 labeled house, electronic house, pop and rock tracks |
| Match % on screen | Hidden in a tooltip | **Side list**: calibrated %, a Twin/Close/Cousin label and a neon bar |
| Idle frame rate (container, no GPU) | 47 fps | **56–60 fps** |
| 100-song YouTube playlist | Could die halfway with no way to resume | Spends within the daily limit and **finishes the next day** |
| Tests | 21 unit | **37 unit + 13 browser checks + benchmark** |

**Not tested here:** real YouTube sign-in, real playlist creation, and real AI specs. They need your Google and Anthropic keys, which only exist on your Mac. The code paths are covered by tests that use a fake YouTube.

---

## 1. Functional audit

Every flow was run in a real browser (Playwright) in demo mode. `npm run e2e` repeats the "after" checks.

| Flow | Before | After |
|---|---|---|
| Type a song name | ✅ worked | ✅ typed into the **centre** of the shards |
| Paste or drop a YouTube link | ✅ paste only | ✅ paste **or drag a link onto the shards** |
| Upload audio | ✅ worked, but the measured **key was thrown away** | ✅ key kept, so uploads now get key matching ("key 8A" in the test) |
| See how close each match is | ❌ only by hovering each label | ✅ % + label + bar for every song |
| Remove a song | ✅ click its label on the glass | ✅ × in the list (↺ to undo), and the ranking **learns from it** |
| Play a song before keeping it | ❌ not possible | ✅ mini player; the glass pulses to its tempo |
| Order for a DJ set | ❌ | ✅ "DJ flow": warm-up → peak → cool-down |
| Create a playlist of library songs | ❌ library songs have no YouTube id, so they **would have failed** | ✅ ids are checked or searched; quota-safe; resumes the next day |
| Demo message | ❌ said "from your likes" in demo mode | ✅ says where the songs come from |
| Two separate pages (shards and a "List view") | ⚠️ duplicated features | ✅ one page; the old list page is removed |
| Recent seeds | ❌ | ✅ last 20, remembered in the browser |
| Phone | ❌ unreadable (a tiny 1890 px stage) | ✅ shards on top, seed box and list below |
| Reduced motion (an OS setting) | ❌ ignored | ✅ no melt, tilt, ripple or pulse; bars appear instantly |

## 2. Art audit

| Before | After |
|---|---|
| ![before](screenshots/audit-before-results.jpg) | ![after](screenshots/audit-after-results.jpg) |

**What was wrong**

- **25 song names on four shards**: they spilled past the glass and overlapped ("Tsunami" on top of "Pjanoo").
- The **two best matches sat on a dimmed shard**, so they looked like the *least* important songs.
- **No numbers anywhere.** "How close is it?" had no visible answer.
- The stage kept **empty margins on both sides**, so the shards drew small.
- The **bottom control bar** held 9 controls in a row: search, settings and playlist were mixed together.

**What changed (the melt and the orb drag are untouched)**

- **Song names on the glass:** only the **top 5** are written there. The full list sits on the right, and hovering a row lights up its shard.
- **The list:** each row has a neon **glass bar in the song's emotion colour**. It has a slanted shard edge and grows to its % one row after another. The % text glows in the same colour.
- **Seeding:** the seed goes **into the centre**. Planting sends a **liquid ripple** out through the glass.
- **Playback:** while a song plays, the shards **pulse on the beat**.
- **Size:** the stage crops its empty sides, so the shards are about **45% larger**.
- **Frame rate:** the idle screen is back to 60 fps. The seed box lost its blur, and its ring breathes only while you aim at it.

| Idle | Planting (ripple) | Playing | Phone |
|---|---|---|---|
| ![](screenshots/audit-after-idle.jpg) | ![](screenshots/audit-after-ripple.jpg) | ![](screenshots/audit-after-player.jpg) | ![](screenshots/audit-after-phone.jpg) |

**Frame rate** (headless Chromium in this container, no GPU; your Mac should do better):

| State | fps |
|---|---|
| Idle | 56–60 |
| Results showing | 60 |
| Song playing (pulse) | 60 |
| Melting with fast swipes | **~30**: the one weak spot (see improvement 47) |

## 3. Music intelligence audit

**How a match is scored now.** Each part gives 0–1, and parts the seed has no data for are skipped.

| Part | Weight | Rule |
|---|---|---|
| Sound | 30% | energy, valence, danceability, acousticness, instrumentalness (energy counts most) |
| Genre | 30% | shared words first; the genre family tree only when no words match |
| Tempo | 10% | house/electronic strict (±2.5% perfect, 0 at 8%); pop/rock loose; half/double time at 0.8 |
| Key | 10% | Camelot wheel: same 1, neighbour/relative 0.85, diagonal 0.5, clash 0.15 |
| Mood tags | 10% | shared mood and listening-context tags |
| Emotion | 10% | same corner of the mood map |

After scoring, at most 2 songs per artist stay near the top, and your removes and keeps nudge the order.

**Findings**

1. **The genre family tree made ranking worse** when it was the main genre rule (50.8% vs 59.0%). Two reasons:
   - It treated every house sub-genre as almost the same thing.
   - It filed "nu disco" under house, which pulled disco-pop toward tech house.

   Shared words won on this library because I wrote its tags consistently. So the tree is now only a fallback, for messy tags like "edm" vs "electro house". **Lesson: measure, don't assume.**
2. **Key data is thin:** only 23 of the 100 songs have a key I was confident about. Rather than guess, the rest are blank, so key is skipped for them.
3. **The library leans loud:** 67 happy and 29 angry/tense songs, but only **2 sad and 2 relaxed**. That's true to dance music, but a calm seed has little to match.
4. **Unfair comparison:** your liked songs get AI-guessed specs from their titles, while an uploaded seed is measured from audio. The two can disagree on the same song.
5. **Tempo detection** often reads a song at half or double speed (research: about 77% exact, 90% allowing ×2 or ½). Half/double matches now get partial credit (0.8) instead of full.
6. **The benchmark has a bias:** the same author (Claude) labeled the songs *and* chose the "should match" groups. It shows consistency with DJ-style judgement, not your real taste. Your remove/keep clicks are the real test over time.

## 4. Ranking efficiency rating

`npm run benchmark` uses 10 groups a DJ would agree belong together and 68 seed songs. For each seed, it checks how many of the top 5 and top 10 come from the seed's own group.

| Engine | Top-5 | Top-10 | ms / ranking (100 songs) | ms / ranking (5,000 songs) |
|---|---|---|---|---|
| Random | 6.2% | 9.2% | 0.02 | 2.1 |
| Old | 59.0% | **68.4%** | 0.84 | 46.0 |
| **New** | **60.7%** | 66.0% | 0.86 | **40.9** |

| Group | Old | New |
|---|---|---|
| Peak-time tech house | 91% | **100%** |
| Afro house | 83% | **100%** |
| Stadium pop-rock | 65% | **70%** |
| Disco pop | **68%** | 63% |
| French & disco house | 57% | 60% |
| 80s synth pop | 60% | 60% |
| Melodic / emotional house | **53%** | 50% |
| Festival big room / progressive | **51%** | 49% |
| Garage & indie rock riffs | 43% | 46% |
| Vocal radio house | 42% | 44% |

**Rating: B−.**

- **Fast:** under 1 ms for 100 songs, so it could rank 100,000 songs in about a second.
- **About 10× better than random**, and excellent on clearly defined club styles.
- **Weak** where songs mix styles: vocal radio house, indie rock, festival anthems.
- **Overall it is only slightly better than before.** The research rules (key, strict tempo, variety) help where data exists, but the biggest gains still need better data (improvements 9, 10 and 13), not cleverer maths.

---

## 5. 60 improvements

Impact: H = high, M = medium, L = low. Effort: S = small, M = medium, L = large. ✅ = done this round.

| # | Area | Improvement | Impact | Effort | Status |
|---|---|---|---|---|---|
| 1 | Music | Genre: shared words first, family tree as fallback (benchmarked) | H | M | ✅ |
| 2 | Music | Camelot key matching at 10% | M | S | ✅ |
| 3 | Music | Tempo tolerance by genre (house strict, pop/rock loose) | M | S | ✅ |
| 4 | Music | Half/double tempo gets 0.8 credit, not full | M | S | ✅ |
| 5 | Music | At most 2 songs per artist near the top | M | S | ✅ |
| 6 | Music | Calibrated % (random pair ≈ 40%, same-group ≈ 80%) + Twin/Close/Cousin/Distant | H | S | ✅ |
| 7 | Music | Learns locally from removes and keeps | H | M | ✅ |
| 8 | Music | Benchmark: old vs new vs random, plus speed | H | M | ✅ |
| 9 | Music | Fill missing keys for 77 songs from a licensed BPM/key database (e.g. GetSongBPM), or from your own uploads | H | M | Next |
| 10 | Music | Measure liked songs the same way as seeds (from audio you own), not only AI-from-title | H | L | Next |
| 11 | Music | DJ flow: keep energy steps small (Mixed In Key's ±1 rule) | M | S | Next |
| 12 | Music | DJ flow: also smooth tempo and key between neighbours (a harmonic path) | H | M | Next |
| 13 | Music | Add calm, sad and relaxed tracks to the library (only 4 of 100 now) | H | S | Next |
| 14 | Music | Penalise vocal-over-vocal pairs in DJ flow (a DJ clash rule) | L | S | Later |
| 15 | Music | Learn your personal part weights from your feedback | M | M | Later |
| 16 | Music | Blind benchmark with groups picked by someone else, or by you | H | M | Next |
| 17 | Music | Use structure (long intros) when ordering for mixing | L | M | Later |
| 18 | Music | Blend two or three seeds | M | M | Later (your call) |
| 19 | Music | Filters: BPM range, era, style | M | S | Later (your call) |
| 20 | Music | Give the AI final pick the key, tempo and set role of each song | M | S | Next |
| 21 | Music | Low-confidence specs count less in the score | M | S | Next |
| 22 | Music | Uploaded audio uses its measured key | H | S | ✅ |
| 23 | Function | Only the top 5 on the shards; the full list at the side | H | S | ✅ |
| 24 | Function | Seed well in the centre: type, paste a link, drop a file or link | H | M | ✅ |
| 25 | Function | Quota-safe playlist builder that resumes the next day | H | M | ✅ |
| 26 | Function | Check saved video ids (1 unit per 50) before adding; search if wrong | M | S | ✅ |
| 27 | Function | Mini YouTube player | M | S | ✅ |
| 28 | Function | Last 20 seeds remembered | M | S | ✅ |
| 29 | Function | One page: old list page merged in and removed | M | S | ✅ |
| 30 | Function | Demo messages say where songs come from | L | S | ✅ |
| 31 | Function | Show unfinished playlists on the page ("64 of 100 added, rest tomorrow") with a resume button (the server route exists) | H | S | Next |
| 32 | Function | "Hide songs already in this playlist" when adding more | M | M | Next |
| 33 | Function | Undo message after removing a song | L | S | Later |
| 34 | Function | Keyboard: `/` focuses the seed box, ↑/↓ move through the list | L | S | Next |
| 35 | Function | Clear messages when the server or network is down | M | S | Next |
| 36 | Function | Progress bar while syncing a big liked-songs library | M | S | Next |
| 37 | Function | `npm run library-playlist`: the Seedlist 100 as one private playlist | M | S | ✅ |
| 38 | Function | Re-spec low-confidence songs when AI is on | L | M | Later |
| 39 | Function | Playlist description lists the seed and the date | L | S | Next |
| 40 | Function | Add to an existing playlist instead of always making a new one | M | M | Later |
| 41 | Art | Neon glass bars in the song's emotion colour, filling to the % | H | S | ✅ |
| 42 | Art | Liquid ripple through the glass when a seed is planted | M | S | ✅ |
| 43 | Art | Shards pulse to the tempo while a song plays | M | S | ✅ |
| 44 | Art | Reduced-motion mode | M | S | ✅ |
| 45 | Art | Stacked phone layout | M | M | ✅ |
| 46 | Art | Idle at 60 fps (no blur; ring breathes only on hover) | M | S | ✅ |
| 47 | Art | Melting drops to ~30 fps without a GPU: move the liquid to WebGL with the same look | H | L | Next (check on your Mac first) |
| 48 | Art | Sync the pulse to actual playback (YouTube player play/pause events) | M | M | Next |
| 49 | Art | Hovering a row lights its shard | M | S | ✅ |
| 50 | Art | Show each hovered song as a dot on the mood map | M | S | Next |
| 51 | Art | Lighten small grey text (#6f6f82) to pass AA contrast | M | S | Next |
| 52 | Art | Count the % up as its bar grows | L | S | Later |
| 53 | Art | Bigger × tap targets on phone (26 px → 44 px) | M | S | Next |
| 54 | Art | Shards ~45% larger (empty stage margins cropped) | H | S | ✅ |
| 55 | Art | Shimmering skeleton rows while matching | L | S | Later |
| 56 | Art | Mini bar inside the shard tooltip, matching the list | L | S | Later |
| 57 | Engineering | End-to-end browser test committed (`npm run e2e`, 13 checks) | H | S | ✅ |
| 58 | Engineering | Split server.js routes into small modules | L | M | Later |
| 59 | Engineering | Integration test of real mode with a fake Google API | M | M | Next |
| 60 | Engineering | Limit request sizes and validate specs on every route | L | S | Next |

**Done this round: 30 of 60.**

The best next five, by impact for the effort:

1. **#31:** resume button on the page.
2. **#13:** add calm songs to the library.
3. **#9:** fill in the missing keys.
4. **#12:** a harmonic DJ path.
5. **#16:** a blind benchmark using your own picks.
