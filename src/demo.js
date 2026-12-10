// A sample library so the app can be tried without Google or AI keys.
import { normalizeSpec } from './spec-schema.js';

// [title, artist, genres, moods, tags, energy, valence, dance, acoustic, instrumental, bpm, era]
const ROWS = [
  ['Midnight City', 'M83', ['synth-pop', 'dream pop'], ['euphoric', 'nostalgic'], ['night drive', 'neon'], 0.78, 0.55, 0.5, 0.05, 0.2, 105, '2010s'],
  ['Nightcall', 'Kavinsky', ['synthwave', 'electronic'], ['moody', 'cool'], ['night drive', 'retro', 'neon'], 0.55, 0.35, 0.6, 0.05, 0.4, 91, '2010s'],
  ['Resonance', 'HOME', ['synthwave', 'chillwave'], ['nostalgic', 'dreamy'], ['night drive', 'retro', 'study'], 0.45, 0.6, 0.55, 0.02, 0.95, 105, '2010s'],
  ['Space Song', 'Beach House', ['dream pop', 'indie'], ['melancholic', 'dreamy'], ['late night', 'rainy day'], 0.4, 0.3, 0.45, 0.2, 0.2, 74, '2010s'],
  ['Sweater Weather', 'The Neighbourhood', ['indie rock', 'alt pop'], ['moody', 'romantic'], ['rainy day', 'late night'], 0.55, 0.4, 0.6, 0.05, 0.0, 124, '2010s'],
  ['The Less I Know the Better', 'Tame Impala', ['psychedelic pop', 'indie'], ['groovy', 'bittersweet'], ['summer', 'hangout'], 0.7, 0.75, 0.75, 0.01, 0.05, 117, '2010s'],
  ['Redbone', 'Childish Gambino', ['neo-soul', 'funk'], ['sensual', 'smooth'], ['late night', 'chill'], 0.38, 0.55, 0.74, 0.15, 0.0, 81, '2010s'],
  ['Electric Feel', 'MGMT', ['indie pop', 'psychedelic pop'], ['playful', 'groovy'], ['party', 'summer'], 0.8, 0.75, 0.76, 0.05, 0.05, 103, '2000s'],
  ['Strobe', 'deadmau5', ['progressive house', 'electronic'], ['euphoric', 'hypnotic'], ['night drive', 'focus'], 0.6, 0.35, 0.6, 0.0, 0.95, 128, '2000s'],
  ['Get Lucky', 'Daft Punk', ['disco', 'funk'], ['happy', 'groovy'], ['party', 'summer', 'dance'], 0.81, 0.86, 0.79, 0.04, 0.05, 116, '2010s'],
  ['Blinding Lights', 'The Weeknd', ['synth-pop', 'pop'], ['euphoric', 'urgent'], ['night drive', 'neon', 'workout'], 0.8, 0.33, 0.51, 0.0, 0.0, 171, '2020s'],
  ['Motion Sickness', 'Phoebe Bridgers', ['indie folk', 'indie rock'], ['bittersweet', 'wistful'], ['rainy day', 'sad girl'], 0.45, 0.35, 0.45, 0.35, 0.0, 113, '2010s'],
  ['Holocene', 'Bon Iver', ['indie folk', 'chamber folk'], ['melancholic', 'peaceful'], ['rainy day', 'winter', 'reflection'], 0.25, 0.2, 0.35, 0.8, 0.05, 74, '2010s'],
  ['Skinny Love', 'Bon Iver', ['indie folk'], ['heartbroken', 'raw'], ['winter', 'sad', 'reflection'], 0.3, 0.2, 0.4, 0.9, 0.0, 77, '2000s'],
  ['Banana Pancakes', 'Jack Johnson', ['acoustic', 'soft rock'], ['cozy', 'happy'], ['sunday morning', 'chill'], 0.35, 0.8, 0.65, 0.85, 0.0, 96, '2000s'],
  ['Weightless', 'Marconi Union', ['ambient'], ['calm', 'peaceful'], ['sleep', 'study', 'meditation'], 0.05, 0.25, 0.1, 0.4, 0.98, 60, '2010s'],
  ['Intro', 'The xx', ['indie', 'dream pop'], ['moody', 'atmospheric'], ['late night', 'focus'], 0.5, 0.3, 0.55, 0.1, 0.9, 100, '2000s'],
  ['Teardrop', 'Massive Attack', ['trip hop'], ['haunting', 'moody'], ['late night', 'rainy day'], 0.35, 0.2, 0.6, 0.2, 0.3, 77, '1990s'],
  ['Mr. Brightside', 'The Killers', ['indie rock', 'alt rock'], ['anxious', 'energetic'], ['singalong', 'party'], 0.92, 0.25, 0.35, 0.0, 0.0, 148, '2000s'],
  ['Do I Wanna Know?', 'Arctic Monkeys', ['indie rock', 'garage rock'], ['brooding', 'sensual'], ['late night', 'cool'], 0.53, 0.4, 0.55, 0.2, 0.0, 85, '2010s'],
  ['Smells Like Teen Spirit', 'Nirvana', ['grunge', 'alt rock'], ['angry', 'rebellious'], ['workout', 'loud'], 0.91, 0.4, 0.5, 0.0, 0.0, 117, '1990s'],
  ['HUMBLE.', 'Kendrick Lamar', ['hip hop', 'trap'], ['confident', 'aggressive'], ['workout', 'hype'], 0.62, 0.42, 0.9, 0.0, 0.0, 150, '2010s'],
  ['Lose Yourself', 'Eminem', ['hip hop'], ['determined', 'intense'], ['workout', 'hype'], 0.85, 0.06, 0.69, 0.0, 0.0, 171, '2000s'],
  ['Dreams', 'Fleetwood Mac', ['soft rock'], ['wistful', 'smooth'], ['road trip', 'sunday morning'], 0.49, 0.79, 0.83, 0.06, 0.0, 120, '1970s'],
  ['Juicy', 'The Notorious B.I.G.', ['hip hop', 'boom bap'], ['triumphant', 'nostalgic'], ['hangout', 'summer'], 0.65, 0.8, 0.88, 0.1, 0.0, 96, '1990s'],
  ['Clair de Lune', 'Claude Debussy', ['classical', 'piano'], ['peaceful', 'dreamy'], ['sleep', 'study', 'reflection'], 0.05, 0.3, 0.15, 0.99, 0.98, 66, 'classical'],
  ['Levitating', 'Dua Lipa', ['dance pop', 'disco'], ['happy', 'flirty'], ['party', 'dance', 'workout'], 0.82, 0.92, 0.7, 0.01, 0.0, 103, '2020s'],
  ['Pink + White', 'Frank Ocean', ['r&b', 'neo-soul'], ['warm', 'nostalgic'], ['summer', 'sunset', 'chill'], 0.55, 0.55, 0.55, 0.35, 0.0, 80, '2010s'],
  ['Nights', 'Frank Ocean', ['r&b', 'alt r&b'], ['introspective', 'moody'], ['late night', 'night drive'], 0.45, 0.4, 0.45, 0.2, 0.0, 90, '2010s'],
  ['Feel Good Inc.', 'Gorillaz', ['alt hip hop', 'trip hop'], ['playful', 'moody'], ['hangout', 'cool'], 0.7, 0.77, 0.82, 0.01, 0.0, 139, '2000s'],
];

export const DEMO_LIBRARY = ROWS.map(([title, artist, genres, moods, vibe_tags, energy, valence, danceability, acousticness, instrumentalness, tempo_bpm, era], i) => ({
  id: `demo${i + 1}`,
  title,
  channel: artist,
  thumbnail: '',
  spec: normalizeSpec({
    title, artist, genres, moods, vibe_tags, energy, valence, danceability, acousticness, instrumentalness, tempo_bpm, era,
    vocal_style: instrumentalness > 0.8 ? 'none' : 'vocals', summary: `${moods.join(', ')} ${genres[0]}`, confidence: 0.9,
  }),
}));
