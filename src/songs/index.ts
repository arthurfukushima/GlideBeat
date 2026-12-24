import { candyStatic } from './candyStatic.ts';
import { checkerboardSunday } from './checkerboardSunday.ts';
import { copyMyMove } from './copyMyMove.ts';
import { cornerStoreMoon } from './cornerStoreMoon.ts';
import { dialUpHeart } from './dialUpHeart.ts';
import { goldShoes } from './goldShoes.ts';
import { hyperglide } from './hyperglide.ts';
import { lanternsOnTheHarbor } from './lanternsOnTheHarbor.ts';
import { lastBell } from './lastBell.ts';
import { menuTheme } from './menuTheme.ts';
import { midnightArcade } from './midnightArcade.ts';
import { mirrorball } from './mirrorball.ts';
import { neonSkyline } from './neonSkyline.ts';
import { raiseTheRoofOff } from './raiseTheRoofOff.ts';
import type { SongDef } from './types.ts';
import { velvetRope } from './velvetRope.ts';
import { verano04 } from './verano04.ts';
import { warmUp } from './warmUp.ts';

/** Songs shown on the select screen, in order. Saves store the last song by position, so add new ones at the end. */
export const SONGS: SongDef[] = [candyStatic, neonSkyline, hyperglide, dialUpHeart, velvetRope, verano04, mirrorball, midnightArcade, goldShoes, lastBell, cornerStoreMoon, checkerboardSunday, raiseTheRoofOff, lanternsOnTheHarbor, copyMyMove];
export const TUTORIAL = warmUp;
export const MENU = menuTheme;
export const ALL_SONGS: SongDef[] = [...SONGS, warmUp, menuTheme];
export type { ComposedSong, Palette, RecordedSong, SongDef } from './types.ts';
