# How songs are matched: research notes

These notes back every rule in Seedlist's matching engine (`src/match.js`, `src/camelot.js`, `src/genres.js`). Each finding lists its sources and the engine setting it led to.

## 1. Key: harmonic mixing on the Camelot wheel
**What experts say:**
- The Camelot wheel numbers the 24 keys like a clock (1–12). The **A** ring holds minor keys and the **B** ring holds major keys.
- Safe moves from any key:
  - stay on the same code;
  - move ±1 on the number;
  - switch A↔B at the same number (relative major/minor).
- The wheel is a guide, not a rule. Ears decide, vocals clashing over vocals can still sound messy, and a harmonic match may still be the wrong track for the floor.

**Key detection is error-prone, especially in dance music:**
- Research scores on GiantSteps (Beatport previews) give partial credit for "near" mistakes such as relative major/minor.
- Key templates need tuning per genre.

**Engine setting:**

| Key relationship | Score |
|---|---|
| Same code | 1 |
| ±1 or A↔B | 0.85 |
| "Diagonal" (±1 and A↔B) or ±2 | 0.5 |
| Anything else | 0.15 |

- Key is worth **10%** of the score.
- It is **skipped** when either song has no key, so an unknown key never hurts a song.

**Sources:**
- [dj.studio](https://dj.studio/blog/compatible-keys)
- [LANDR](https://blog.landr.com/camelot-wheel)
- [Produce Like A Pro](https://producelikeapro.com/blog/camelot-wheel/)
- [Wikipedia: Harmonic mixing](https://www.wikipedia.com/wiki/Harmonic_mixing)
- [Digital DJ Tips: keymixing guide](https://www.digitaldjtips.com/2021/12/the-ultimate-guide-to-keymixing-for-djs/)
- [Digital DJ Tips: 4× options](https://www.digitaldjtips.com/quadruple-mix-options-harmonic-mixing/)
- [Mixed In Key](https://mixedinkey.com/Book/How-To-Use-Harmonic-Mixing-2)
- [ZIPDJ](https://www.zipdj.com/blog/camelot-wheel)
- [dev.to: Camelot for developers](https://dev.to/birrings/camelot-wheel-for-developers-harmonic-mixing-without-the-music-theory-phd-21i8)
- [GiantSteps key dataset (Zenodo)](https://zenodo.org/record/1095691)
- [Knees et al., ISMIR 2015](https://www.ismir2015.uma.es/articles/246_Paper.pdf)
- [Faraldo PhD thesis](https://zenodo.org/records/1154586/files/Faraldo_PhDThesis.pdf)
- [Masked contrastive key detection, 2026](https://arxiv.org/pdf/2604.10021)

## 2. Tempo: tight for dance music, loose for pop and rock
**What experts say:**
- **House:** roughly 120–125 BPM ("four-to-the-floor").
- **Deep house:** about 120.
- **Tech house:** quoted anywhere from 122–128 up to 124–135.
- **Afro house:** 118–122 preferred.
- Sources disagree at the edges, so treat tables as guides.
- **Pop and rock** have *no home tempo*: pop is quoted 90–130 and rock 110–140, and rock ballads go down to 50.

**Tempo measuring is error-prone too:**
- The classic error is reading a track at half or double its real tempo ("octave errors").
- Research therefore uses a strict ±4% score plus a lenient one that also accepts ×2 or ½.
- Recent papers give half/double matches partial credit (0.5), and the standard relative tolerance is 8%.

**Engine setting:**

| Genre family | Perfect within | Score falls to 0 at |
|---|---|---|
| House / electronic | ±2.5% (±3 BPM at 124) | ±8% |
| Pop / rock / other | ±5% | ±25% (the old rule) |

- Half/double tempo is scored like the real tempo, but its score is multiplied by 0.8.

**Sources:**
- [Red Bull: electronic genres](https://redbull.com/us-en/electronic-music-genres-explained)
- [Berklee: electronic genres](https://www.berklee.edu/berklee-now/news/electronic-music-genres-a-guide-to-the-most-influential-styles)
- [KCR SDSU](https://kcr.sdsu.edu/?p=14983)
- [Digital DJ Pool: BPM guide](https://digitaldjpool.com/blog/dj-bpm-guide/)
- [Pioneer DJ blog](https://blog.pioneerdj.com/?p=6295)
- [EDMSauce](https://www.edmsauce.com/?p=46192)
- [Beatport genre examples](https://www.beatport.com/audioexamples-electronic)
- [Soundtrap](https://soundtrap.com/content/blog/everything-about-song-bpm)
- [Native Instruments: tempo](https://blog.native-instruments.com/tempo-in-music/)
- [Mubert: BPM by genre](https://mubert.com/blog/bpm-by-genre-tempo-ranges-20-genres)
- [ISMIR 2004 tempo contest](https://mtg.upf.edu/ismir2004/contest/tempoContest/node7.html)
- [ISMIR 2017 octave-error correction](https://archives.ismir.net/ismir2017/paper/000137.pdf)
- [Self-supervised tempo, 2024](https://arxiv.org/pdf/2401.08891)
- [Neural tempo estimation comparison](https://arxiv.org/pdf/2107.09208)

## 3. Energy: move one step at a time
**What experts say:**
- Mixed In Key rates energy 1–10:
  - 1–2: chill
  - 3–5: groove / lounge
  - 6–7: danceable
  - 8–10: peak
- DJs move about **one step** between tracks and save the biggest tracks for the peak.
- Spotify's "energy" (0–1) is described as perceived intensity, built from loudness, dynamic range, timbre and onset rate. "Valence" is musical positiveness and "danceability" is beat strength and regularity.

**Engine setting:**
- Energy keeps the biggest weight inside the "sound" part (3 of 10).
- A new **DJ set role** label (warm-up / build / peak / cool-down) is derived from energy and drives the "DJ flow" ordering: low → peak → down.

**Sources:**
- [Mixed In Key: energy detection](https://mixedinkey.com/workflows/use-energy-level-detection/)
- [Mixed In Key: sort by energy](https://mixedinkey.com/harmonic-mixing-guide/sorting-playlists-by-energy-level/)
- [Mixed In Key: control set energy](https://mixedinkey.com/book/control-the-energy-level-of-your-dj-sets/)
- [Digital DJ Tips: MIK 5.5](https://www.digitaldjtips.com/mixed-in-key-5-5-helps-you-control-dancefloor-energy/)
- [Spotify audio features](https://developer.spotify.com/business/documentation/web-api/reference/get-audio-features)
- [Music we move to (PMC)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9522267/)
- [Native Instruments DJ tips](https://www.native-instruments.com/blogs/blog/dj-tips)

## 4. Genre closeness is a family tree, not shared words
**What experts say:**
- Beatport uses a two-tier genre system: main genres → subgenres.
- Tech house is "house + techno". Deep house leans on soul, jazz and funk, and sits close to progressive house.
- Timbre-type features separate some genres well (punk, hardcore) but not others.
- The best amount of similarity inside a playlist varies by playlist type.

**Engine setting:**
- `src/genres.js` holds a small tree: electronic → house → {deep, tech, progressive/melodic, afro, disco, garage…}; pop; rock → {indie, alt, punk…}.
- Closeness depends on distance in the tree: same genre 1, siblings 0.75, cousins 0.45, different branch 0.1.
- Unknown genres fall back to the old shared-word rule.

**Sources:**
- [iMusician: Beatport genres](https://imusician.pro/en/resources/blog/beatport-genres)
- [Berklee](https://www.berklee.edu/node/2590206)
- [KCR SDSU](https://kcr.sdsu.edu/?p=14983)
- [Vall et al., UMUAI 2019](https://link.springer.com/article/10.1007/s11257-018-9215-8)
- [Playlist feature analysis (arXiv 1511.07004)](https://arxiv.org/pdf/1511.07004)

## 5. Good playlists are similar, but not *too* similar
**What research says:**
- Hybrid systems (audio + tags + listening logs) beat audio alone.
- Stronger audio similarity does **not** always mean happier listeners (Lee et al. 2011). Good playlists sit in a *range* of similarity.

**Engine setting:**
- At most **2 songs per artist** in a result, which keeps variety.
- The AI final pick (when on) is told to balance closeness with variety.
- Learning from the user (removed / kept songs) adds the "listening log" signal, locally.

**Sources:**
- [Vall et al. (hybrid continuation)](https://arxiv.org/pdf/1805.09557)
- [Text + audio hybrid (arXiv 1901.00450)](https://arxiv.org/pdf/1901.00450)
- [arXiv 1705.08283](https://arxiv.org/pdf/1705.08283)
- [Stanford CS229 MFCC project](https://cs229.stanford.edu/proj2017/final-reports/5242115.pdf)
- [Tampere thesis](https://trepo.tuni.fi/bitstream/10024/101198/1/GRADU-1495623946.pdf)

## 6. Emotion: the 4-quadrant mood map
**What research says:**
- Energy (arousal) × valence gives 4 quadrants: happy/exuberant, angry/anxious, sad/depressed and relaxed/content.
- It is widely used in music-emotion datasets (4Q, EMOPIA, MERGE).
- Naming varies: Thayer vs Russell.

**Engine setting:** unchanged (already built). Emotion is 10% of the score, with borderline tolerance.

**Sources:**
- [Music emotion survey (arXiv 2406.08809)](https://arxiv.org/html/2406.08809v1)
- [Feature selection for MER](https://arxiv.org/pdf/2212.13369)
- [Leiden: valence & arousal](https://liacs.leidenuniv.nl/~bakkerem2/api/Valence_and_Arousal_Recognition.pdf)
- [Psych-inspired recommender](https://arxiv.org/pdf/2205.03459)

## 7. YouTube limits (for the playlist builder)
- Every Google project gets **10,000 units a day**, reset at midnight Pacific time.
- Adding a song to a playlist costs **50**.
- Google's pages disagree on search: one table says **100 units** per search, another says search has its own bucket of **~100 calls a day**.

**Engine setting:**
- The playlist builder treats about 100 searches a day as the cap.
- It saves every found video ID so it never searches the same song twice.
- It saves progress and resumes the next day when the quota runs out.

**Sources:**
- [YouTube Data API: quota costs](https://developers.google.com/youtube/v3/determine_quota_cost)

## Weights after this research (and after benchmarking)
| Part | Before | After |
|---|---|---|
| Sound (energy, valence, danceability, acoustic, instrumental) | 40% | 30% |
| Genre | 25% (shared words) | 30% (shared words first; family tree only as a fallback) |
| Mood tags | 15% | 10% |
| Tempo | 10% (±25% for all) | 10% (by genre; ×0.8 for half/double) |
| Emotion | 10% | 10% |
| Key | none | 10% (Camelot) |

Any part a seed has no data for is skipped, and the remaining weights are scaled back up to 100%.

**Benchmark note:** the family tree planned in §4 ranked *worse* than shared words when it was the main genre rule (50.8% vs 59.0% top-5). It is now a fallback. See [../AUDIT.md](../AUDIT.md) §3–4.
