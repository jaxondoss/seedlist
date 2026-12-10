// Claude-powered "intelligent spec generation" and final playlist picking.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { SpecSchema, normalizeSpec } from './spec-schema.js';

const MODEL = 'claude-opus-5-5';
let client;

/** AI is on when a key is set, or `ant auth login` has been run. Set USE_AI=false to force it off. */
export function aiEnabled() {
  if (process.env.USE_AI === 'false') return false;
  return Boolean(
    process.env.ANTHROPIC_API_KEY ||
      process.env.ANTHROPIC_AUTH_TOKEN ||
      fs.existsSync(path.join(os.homedir(), '.config', 'anthropic')),
  );
}

const SYSTEM = `You are a music expert who writes precise "vibe specs" for songs.
A vibe spec captures how a song FEELS to listen to, so it can be matched with other songs.
Rules:
- Use your knowledge of the actual recording when you recognise the song. If you don't, say so with a low confidence and reason from the clues you have.
- Be specific with genres ("bedroom pop", "uk garage", "neo-soul") rather than broad ones ("pop", "music").
- Numbers are 0 to 1. Be calibrated: most songs are not at the extremes.
- Measured audio features, when given, are facts about the file: trust them for tempo, key, loudness and brightness over your memory.
- Keep tags lowercase and short.`;

async function ask(userText, schema, effort = 'medium') {
  client ??= new Anthropic();
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // if a request is declined, the API retries on a fallback model automatically
    output_config: { format: betaZodOutputFormat(schema), effort },
    system: SYSTEM,
    messages: [{ role: 'user', content: userText }],
  });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request.');
  if (res.stop_reason === 'max_tokens') throw new Error('The AI response was cut off.');
  if (!res.parsed_output) throw new Error('The AI response could not be read.');
  return res.parsed_output;
}

/** Spec for an uploaded audio file: measured features + filename. */
export async function specFromAudio(features, filename) {
  const text = `Write the vibe spec for an uploaded audio file.
Filename: ${JSON.stringify(filename || 'unknown')}
Measured audio features (computed from the actual file):
${JSON.stringify(features, null, 2)}

Guide to the features: loudnessDb is median loudness in dBFS (-8 is very loud/compressed, -25 is quiet); dynamicRangeDb high = lots of quiet/loud contrast (acoustic, classical), low = flat and compressed (EDM, modern pop); brightnessHz is the spectral centroid (under 1500 = warm/dark, over 3000 = bright/harsh); onsetsPerSec = how busy the rhythm is; beatStrength 0-1 = how steady the beat is; bass/mid/trebleShare = energy split.
If the filename identifies a song you know, combine that knowledge with the measurements.`;
  return normalizeSpec(await ask(text, SpecSchema, 'high'));
}

/** Spec from a typed song name, or from YouTube video details. */
export async function specFromText(query, videoInfo) {
  const text = videoInfo
    ? `Write the vibe spec for this YouTube video:\nTitle: ${videoInfo.title}\nChannel: ${videoInfo.channel}\nTags: ${(videoInfo.tags || []).join(', ')}\nTopics: ${(videoInfo.topics || []).join(', ')}\nDescription (start): ${(videoInfo.description || '').slice(0, 600)}`
    : `Write the vibe spec for this song: ${JSON.stringify(query)}`;
  return normalizeSpec(await ask(text, SpecSchema, 'high'));
}

const BatchSchema = z.object({
  songs: z.array(SpecSchema.extend({ id: z.string().describe('The id given for the song, copied exactly') })),
});

/** Specs for many library songs at once (40 per request). Returns { id: spec }. */
export async function specsForSongs(songs, onProgress) {
  const out = {};
  const BATCH = 40;
  for (let i = 0; i < songs.length; i += BATCH) {
    const batch = songs.slice(i, i + BATCH);
    const lines = batch.map((s) =>
      JSON.stringify({ id: s.id, title: s.title, channel: s.channel, tags: (s.tags || []).slice(0, 6), topics: s.topics }),
    );
    const res = await ask(
      `Write a vibe spec for each of these ${batch.length} songs from a YouTube liked-music library. ` +
        `Titles often include extras like "(Official Video)"; channels ending in " - Topic" are the artist. ` +
        `Return exactly one entry per song, using its id.\n\n${lines.join('\n')}`,
      BatchSchema,
      'medium',
    );
    const ids = new Set(batch.map((s) => s.id));
    for (const s of res.songs) if (ids.has(s.id)) out[s.id] = normalizeSpec(s);
    onProgress?.(Math.min(i + BATCH, songs.length), songs.length, out);
  }
  return out;
}

const PickSchema = z.object({
  picks: z.array(z.object({ id: z.string(), reason: z.string().describe('Under 15 words: why it fits the seed vibe') })),
});

/** Final pick: Claude reorders the best candidates by how well they really fit the vibe. */
export async function aiPick(seed, candidates, count) {
  const list = candidates.map((c) =>
    JSON.stringify({ id: c.id, title: c.title, artist: c.spec.artist || c.channel, genres: c.spec.genres, moods: c.spec.moods, tags: c.spec.vibe_tags, energy: c.spec.energy, valence: c.spec.valence, bpm: c.spec.tempo_bpm }),
  );
  const res = await ask(
    `Seed song vibe spec:\n${JSON.stringify(seed)}\n\nPick the ${count} candidates that best match the seed's vibe, best first. ` +
      `Think about how a listener would feel moving from the seed into each song, and keep the playlist flowing. ` +
      `Only use ids from this list:\n${list.join('\n')}`,
    PickSchema,
    'medium',
  );
  const valid = new Map(candidates.map((c) => [c.id, c]));
  const seen = new Set();
  return res.picks.filter((p) => valid.has(p.id) && !seen.has(p.id) && seen.add(p.id)).slice(0, count);
}
