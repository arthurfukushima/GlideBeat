import { checkerboardSunday } from './checkerboardSunday.ts';
import { copyMyMove } from './copyMyMove.ts';
import { cornerStoreMoon } from './cornerStoreMoon.ts';
import { danceTyrantDance } from './danceTyrantDance.ts';
import { goldShoes } from './goldShoes.ts';
import { heartbeatInTheMachine } from './heartbeatInTheMachine.ts';
import { holdTheBridge } from './holdTheBridge.ts';
import { lanternsOnTheHarbor } from './lanternsOnTheHarbor.ts';
import { lastBell } from './lastBell.ts';
import { lightningFeet } from './lightningFeet.ts';
import { menuTheme } from './menuTheme.ts';
import { neonSaloon } from './neonSaloon.ts';
import { raiseTheRoofOff } from './raiseTheRoofOff.ts';
import { theCrookedCrown } from './theCrookedCrown.ts';
import type { SongDef } from './types.ts';
import { warmUp } from './warmUp.ts';

/** Songs shown on the select screen, in order. */
export const SONGS: SongDef[] = [goldShoes, lastBell, cornerStoreMoon, checkerboardSunday, raiseTheRoofOff, lanternsOnTheHarbor, copyMyMove, neonSaloon, heartbeatInTheMachine, danceTyrantDance, lightningFeet, holdTheBridge, theCrookedCrown];
export const TUTORIAL = warmUp;
export const MENU = menuTheme;
export const ALL_SONGS: SongDef[] = [...SONGS, warmUp, menuTheme];
export type { ComposedSong, Palette, RecordedSong, SongDef } from './types.ts';
