import type { FactionId } from '../game/types';

export type MusicTrackId =
  | 'civ-select'
  | 'ingame-humans'
  | 'ingame-orcs'
  | 'ingame-elves'
  | 'ingame-dwarves';

export const MUSIC_TRACK_PATHS: Record<MusicTrackId, string> = {
  'civ-select': './assets/audio/music/civ-select.m4a',
  'ingame-humans': './assets/audio/music/ingame-humans.m4a',
  'ingame-orcs': './assets/audio/music/ingame-orcs.m4a',
  'ingame-elves': './assets/audio/music/ingame-elves.m4a',
  'ingame-dwarves': './assets/audio/music/ingame-dwarves.m4a',
};

const FACTION_MUSIC_TRACKS: Record<FactionId, MusicTrackId> = {
  humans: 'ingame-humans',
  orcs: 'ingame-orcs',
  elves: 'ingame-elves',
  dwarves: 'ingame-dwarves',
};

export function getFactionMusicTrack(faction: FactionId): MusicTrackId {
  return FACTION_MUSIC_TRACKS[faction];
}
