export type MusicTrackId = 'civ-select' | 'ingame-ambient';

export const MUSIC_TRACK_PATHS: Record<MusicTrackId, string> = {
  'civ-select': './assets/audio/music/civ-select.m4a',
  'ingame-ambient': './assets/audio/music/ingame-ambient.m4a',
};
