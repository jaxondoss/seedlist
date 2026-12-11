// Google sign-in, reading liked music, and creating playlists via the YouTube Data API.
import fs from 'node:fs';
import { google } from 'googleapis';

const TOKEN_PATH = 'data/google-token.json';
// Full YouTube scope: needed to create playlists (read-only can't).
const SCOPES = ['https://www.googleapis.com/auth/youtube'];

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function authClient() {
  const port = process.env.PORT || 3000;
  const c = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/oauth2callback`,
  );
  if (fs.existsSync(TOKEN_PATH)) c.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8')));
  // Google sends fresh access tokens over time; keep the saved copy up to date.
  c.on('tokens', (t) => saveToken({ ...readToken(), ...t }));
  return c;
}

const readToken = () => (fs.existsSync(TOKEN_PATH) ? JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8')) : {});
function saveToken(t) {
  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(t), { mode: 0o600 });
}

export const isSignedIn = () => fs.existsSync(TOKEN_PATH);
export const signOut = () => fs.rmSync(TOKEN_PATH, { force: true });
export const authUrl = () => authClient().generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES });

export async function finishSignIn(code) {
  const { tokens } = await authClient().getToken(code);
  saveToken(tokens);
}

const yt = () => google.youtube({ version: 'v3', auth: authClient() });

const MUSIC_TOPIC = /music|jazz|blues|reggae|soul|country|hip_hop|rock|pop|electronic/i;
export function isMusic(v) {
  return v.snippet?.categoryId === '10' || (v.topicDetails?.topicCategories || []).some((u) => MUSIC_TOPIC.test(u));
}

export function toSong(v) {
  return {
    id: v.id,
    title: v.snippet.title,
    channel: (v.snippet.channelTitle || '').replace(/ - Topic$/, ''),
    tags: (v.snippet.tags || []).slice(0, 8),
    topics: (v.topicDetails?.topicCategories || []).map((u) => decodeURIComponent(u.split('/').pop()).replace(/_/g, ' ')),
    description: v.snippet.description || '',
    thumbnail: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url || '',
  };
}

/** Your liked videos, music only. Songs you liked in YouTube Music show up here too. */
export async function fetchLikedMusic({ max = 2000, onProgress } = {}) {
  const api = yt();
  const songs = [];
  let pageToken, scanned = 0;
  do {
    const res = await api.videos.list({ myRating: 'like', part: ['snippet', 'topicDetails'], maxResults: 50, pageToken });
    for (const v of res.data.items || []) {
      scanned++;
      if (isMusic(v)) songs.push(toSong(v));
    }
    pageToken = res.data.nextPageToken;
    onProgress?.(scanned, songs.length);
  } while (pageToken && scanned < max);
  return songs;
}

export function videoIdFromLink(text) {
  const m = String(text).match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export async function fetchVideo(id) {
  const res = await yt().videos.list({ id: [id], part: ['snippet', 'topicDetails'] });
  const v = res.data.items?.[0];
  return v ? toSong(v) : null;
}

/** Creates the playlist and adds songs one by one (YouTube has no bulk add). */
export async function createPlaylist({ title, description, privacy = 'private', videoIds }) {
  const api = yt();
  const pl = await api.playlists.insert({
    part: ['snippet', 'status'],
    requestBody: { snippet: { title, description }, status: { privacyStatus: privacy } },
  });
  const playlistId = pl.data.id;
  let added = 0;
  const failed = [];
  for (const videoId of videoIds) {
    try {
      await api.playlistItems.insert({
        part: ['snippet'],
        requestBody: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } },
      });
      added++;
    } catch (e) {
      failed.push({ videoId, error: e.message });
    }
  }
  return { id: playlistId, url: `https://www.youtube.com/playlist?list=${playlistId}`, added, failed };
}

/** Small calls the playlist queue uses (src/playlist-queue.js). */
export const queueApi = {
  async createPlaylist(title, description, privacy) {
    const pl = await yt().playlists.insert({ part: ['snippet', 'status'], requestBody: { snippet: { title, description }, status: { privacyStatus: privacy } } });
    return pl.data.id;
  },
  async videoTitles(ids) {
    const res = await yt().videos.list({ id: ids, part: ['snippet'], maxResults: 50 });
    return new Map((res.data.items || []).map((v) => [v.id, v.snippet.title]));
  },
  async search(q) {
    const res = await yt().search.list({ q, part: ['id'], type: ['video'], videoCategoryId: '10', maxResults: 1 });
    return res.data.items?.[0]?.id?.videoId || null;
  },
  async insert(playlistId, videoId) {
    await yt().playlistItems.insert({ part: ['snippet'], requestBody: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } } });
  },
};
