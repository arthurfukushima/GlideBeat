import { MAJOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

/** One move on the menu: the beat it starts on, its name, and for looping moves how many beats it lasts. */
export type MenuStep = [beat: number, move: string, hold?: number];

export interface MenuTheme extends ComposedSong {
  loop: true;
  dance: MenuStep[];
  /** What she does instead while a fight is chosen. */
  boxing: MenuStep[];
}

const GROOVE = [1, 6, 4, 5];
const LIFT = [4, 5, 3, 6];
const BREATHE = [4, 1, 2, 5];
const BPM = 112;

/** Looping theme behind the main menu, with its own hand-written choreography and shadow-boxing routine. */
export const menuTheme: MenuTheme = {
  id: 'menu',
  title: 'Menu Theme',
  artist: 'GlideBeat Originals',
  style: 'Bouncy chill pop',
  bpm: BPM,
  bars: 16,
  loop: true,
  levels: { easy: 1, normal: 1, hard: 1 },
  previewBar: 0,
  colors: ['#58e6ff', '#b07bff'],
  pumpDepth: 0.3,
  palettes: [
    { a: '#58e6ff', b: '#b07bff', light: '#8f9bff', bg: '#0b1440' },
    { a: '#ff7fd2', b: '#ffd45e', light: '#ff9ad0', bg: '#4a1058' },
    { a: '#a88bff', b: '#6fe9ff', light: '#a9a0ff', bg: '#23104f' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.45, palette: 0 },
    { kind: 'verse', bar: 4, bars: 4, energy: 0.55, palette: 0 },
    { kind: 'drop', bar: 8, bars: 4, energy: 0.8, palette: 1 },
    { kind: 'bridge', bar: 12, bars: 4, energy: 0.4, palette: 2 },
  ],
  compose() {
    const s = new Score(65, MAJOR, 0.16); // F major, light swing

    // Groove: bouncy bass and off-beat keys, with a bell answering in the second half.
    s.hit('crash', 0, 0, 0.45);
    s.beat('kick', 0, 8, 'x-----x-x-------');
    s.beat('clap', 0, 8, '----x-------x---', { vel: 0.7 });
    s.beat('hat', 0, 8, 'x-o-x-o-x-o-x-oo', { vel: 0.65 });
    s.beat('shaker', 0, 8, 'x.o.x.o.x.o.x.o.', { vel: 0.6 });
    s.bass('popBass', 0, [...GROOVE, ...GROOVE], '1..1--1.--1.5---');
    s.chords('keys', 0, [...GROOVE, ...GROOVE], '--x---x---x--x--', { center: 63, vel: 0.8, gate: 0.7 });
    s.arp('pluck', 0, GROOVE, [0, 4, 7, 4], { every: 2, vel: 0.5 });
    s.mel('bell', 2, [
      '- - - - 8 . 6 . 4 . . . - - - -',
      '- - - - 9 . 7 . 5 . . . - - - -',
    ], { vel: 0.8 });

    // Melody comes in.
    s.mel('popLead', 4, [
      '5 . - 5 . - 6 . 5 . 3 . 1 . - -',
      '6 . - 6 . - 8 . 6 . . . - - - -',
      '4 . - 4 . - 6 . 8 . 6 . 4 . - -',
      '5 . . . . . . . 7 . 9 . - - - -',
    ], { vel: 0.8 });

    // Lift: fuller chords, open hats and the hook doubled by the vocal chop.
    const hook = [
      '8 . . 8 . . 9 . 10 . . 8 . . 6 .',
      '9 . . 9 . . 10 . 9 . . . 7 . 5 .',
      '7 . . 7 . . 8 . 10 . . 7 . . 5 .',
      '8 . . . 10 . . . 8 . . . - - - -',
    ];
    s.hit('crash', 8, 0, 0.7);
    s.beat('kick', 8, 4, 'x-----x-x--x----');
    s.beat('clap', 8, 4, '----x-------x---', { vel: 0.85 });
    s.beat('hat', 8, 4, 'xoxoxoxoxoxoxoxo', { vel: 0.55 });
    s.beat('open', 8, 4, '--x---x---x---x-', { vel: 0.5 });
    s.bass('popBass', 8, LIFT, '1..1..1-1..1..58');
    s.chords('superSaw', 8, LIFT, 'x..x..x.x..x..x.', { center: 63, vel: 0.5, gate: 0.75 });
    s.arp('chip', 8, LIFT, [0, 2, 4, 7], { oct: 1, vel: 0.6 });
    s.mel('popLead', 8, hook, { vel: 0.85 });
    s.mel('vox', 8, hook, { oct: -1, vel: 0.55, vowels: ['ah', 'eh', 'oh'] });

    // Breathe: long notes, then a pickup back to the top.
    s.hit('crash', 12, 0, 0.4);
    s.chords('pad', 12, BREATHE, 'x...............', { center: 63, vel: 1, gate: 1 });
    s.arp('glass', 12, BREATHE, [0, 2, 4, 7, 9, 7, 4, 2], { every: 2, vel: 0.7 });
    s.bass('subBass', 12, BREATHE, '1.......1.......', { gate: 0.95 });
    s.beat('kick', 12, 4, 'x---------x-----', { vel: 0.95 });
    s.beat('rim', 12, 4, '----x-------x---', { vel: 0.7 });
    s.mel('bell', 12, [
      '8 . . . . . 6 . . . . . 4 . . .',
      '5 . . . . . . . 3 . . . - - - -',
      '6 . . . . . 4 . . . . . 2 . . .',
      '5 . . . . . . . 7 . . . 9 . . .',
    ], { vel: 0.85 });
    s.beat('snare', 15, 1, '------------o.ox', { vel: 0.5 });
    s.hit('reverse', 15, 12, 0.8, 60 / BPM);
    return s;
  },
  dance: [
    // Groove.
    [0, 'vHands'], [4, 'hipPopL'], [6, 'hipPopR'], [9, 'waveL'], [10, 'headphones'], [13, 'waveR'], [14, 'heart'],
    // Melody.
    [16, 'pointL'], [17.5, 'pointR'], [19, 'shoulderL'], [20, 'elbowR'], [21.5, 'elbowL'], [22, 'hipPopR'],
    [24, 'archerL'], [25.5, 'archerR'], [27, 'kickL'], [28, 'armWave', 2], [30, 'peace'],
    // Lift.
    [32, 'starJump'], [34, 'glideL'], [36, 'pointR'], [37.5, 'pointL'], [38, 'glideR'],
    [40, 'lungeL'], [41.5, 'lungeR'], [43, 'clapUp'], [44, 'spinL'], [46, 'runningMan', 2],
    // Breathe.
    [48, 'bodyWave', 4], [52, 'hipCircle', 4], [56, 'shoulderR'], [57.5, 'shoulderL'], [59, 'heart'], [60, 'vogue', 2], [62, 'squat'], [63, 'clapUp'],
  ],
  boxing: [
    // Groove: single punches with room to breathe.
    [0, 'crossL'], [4, 'jabR'], [6, 'jabL'], [9, 'jabR'], [10, 'crossR'], [13, 'hookL'], [14, 'roundhouseL'],
    // Melody: one-twos.
    [16, 'jabL'], [17.5, 'crossL'], [19, 'hookL'], [20, 'jabR'], [21.5, 'crossR'], [22, 'uppercutR'],
    [24, 'elbowStrikeL'], [25.5, 'kneeL'], [27, 'frontKickR'], [28, 'flurryR', 2], [30, 'spinKickR'],
    // Lift: kicks and jumps.
    [32, 'risingBlowL'], [34, 'roundhouseR'], [36, 'jabR'], [37.5, 'crossR'], [38, 'spinKickL'],
    [40, 'frontKickL'], [41.5, 'crossL'], [43, 'uppercutL'], [44, 'splitKick'], [46, 'comboL', 2],
    // Breathe: slow kicks, then a flurry back to the top.
    [48, 'sweepR'], [50, 'roundhouseR'], [52, 'sweepL'], [54, 'roundhouseL'], [56, 'jabR'], [57.5, 'crossR'], [59, 'kneeR'], [60, 'flurryL', 2], [62, 'hammerL'], [63, 'uppercutL'],
  ],
};
