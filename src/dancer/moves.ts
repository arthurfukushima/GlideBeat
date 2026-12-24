// Moves: which poses to hit, and the jumps, spins and slides layered on top.

export interface Move {
  /** Poses in order. A tap uses the first; longer moves step through them. */
  poses: string[];
  /** Beats each pose lasts when a move has several. */
  step?: number;
  /** Keep cycling for as long as the slider lasts. */
  loop?: boolean;
  jump?: number;
  /** Full turns, positive turns towards screen right. */
  spin?: number;
  /** Sideways slide in metres. */
  travel?: number;
  /** Length of jump, spin or travel in beats. */
  beats?: number;
  /** A blow: snaps into place at once and drops straight back into the guard. */
  blow?: boolean;
}

const MOVES: Record<string, Move> = {
  // Slider moves.
  bodyWave: { poses: ['bodyWaveA', 'bodyWaveB'], step: 0.5, loop: true },
  armWave: { poses: ['armWaveA', 'armWaveAR'], step: 0.5, loop: true },
  hipCircle: { poses: ['hipCircleA', 'hipCircleB', 'hipCircleAR', 'bodyWaveB'], step: 0.5, loop: true },
  runningMan: { poses: ['runA', 'runAR'], step: 0.5, loop: true },
  windmill: { poses: ['windA', 'windAR'], step: 0.5, loop: true },
  vogue: { poses: ['vogueA', 'vogueAR'], step: 0.5, loop: true },
  // Flick moves.
  starJump: { poses: ['starJump', 'vHands'], step: 0.7, jump: 0.36, beats: 0.95 },
  tuckJump: { poses: ['tuckJump', 'powerFists'], step: 0.7, jump: 0.34, beats: 0.95 },
  dropLow: { poses: ['dropLow', 'hipPopR'], step: 0.9 },
  floorSlap: { poses: ['floorSlap', 'vHands'], step: 0.85 },
  // Screens.
  victory: { poses: ['starJump', 'victory'], step: 0.8, jump: 0.34, beats: 1 },
};

for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
  const s = side === 'R' ? 'R' : '';
  const o = side === 'R' ? '' : 'R';
  for (const name of ['point', 'hipPop', 'lunge', 'elbow', 'wave', 'archer', 'shoulder', 'reach']) MOVES[name + side] = { poses: [name + s] };
  MOVES[`spin${side}`] = { poses: [`twirl${s}`, `point${s}`], step: 0.85, spin: sign, beats: 0.95 };
  MOVES[`kick${side}`] = { poses: [`kick${s}`, `hipPop${o}`], step: 0.8 };
  MOVES[`glide${side}`] = { poses: [`glide${s}`, `lunge${s}`], step: 0.7, travel: sign * 0.24, beats: 1.6 };
}
// Blows. The letter is the side of the body that leads, not where the enemy stands.
for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
  const s = side === 'R' ? 'R' : '';
  const o = side === 'R' ? '' : 'R';
  const blow = { blow: true };
  for (const name of ['jab', 'cross', 'hook', 'uppercut', 'elbowStrike', 'knee', 'frontKick', 'roundhouse', 'sweep', 'hurt']) MOVES[name + side] = { poses: [name + s], ...blow };
  MOVES[`spinKick${side}`] = { poses: [`roundhouse${s}`], spin: sign, beats: 0.7, ...blow };
  MOVES[`risingBlow${side}`] = { poses: [`uppercut${s}`], jump: 0.34, beats: 0.9, ...blow };
  MOVES[`hammer${side}`] = { poses: ['hammer'], ...blow };
  MOVES[`flurry${side}`] = { poses: [`jab${s}`, `cross${s}`], step: 0.25, loop: true, ...blow };
  MOVES[`combo${side}`] = { poses: [`jab${s}`, `cross${s}`, `hook${s}`, `uppercut${s}`], step: 0.25, loop: true, ...blow };
  MOVES[`kicks${side}`] = { poses: [`frontKick${s}`, `cross${o}`, `knee${s}`, `jab${o}`], step: 0.5, loop: true, ...blow };
}
MOVES.split = { poses: ['split'], blow: true };
MOVES.splitKick = { poses: ['splitKick'], jump: 0.26, beats: 0.8, blow: true };
for (const name of ['vHands', 'clapUp', 'heart', 'headphones', 'squat', 'kneeKnock', 'powerFists', 'stumble', 'slump', 'peace']) MOVES[name] = { poses: [name] };

export { MOVES };
