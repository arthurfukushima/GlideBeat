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
  /** Somersaults, positive over the head. */
  flip?: number;
  /** Length of jump, spin, flip or travel in beats. */
  beats?: number;
  /** Pose to come down in, once a jump is nearly over. */
  land?: string;
  /** A blow: snaps into place at once and drops straight back into the guard. */
  blow?: boolean;
}

/** Seconds she stays in a blow, unless something else comes first. `spb`: seconds per beat. */
export const blowLasts = (spb: number) => Math.min(0.46, Math.max(0.3, spb * 0.85));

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
  for (const name of ['jab', 'cross', 'hook', 'uppercut', 'elbowStrike', 'knee', 'frontKick', 'roundhouse', 'highKick', 'pushKick', 'sweep', 'hurt']) MOVES[name + side] = { poses: [name + s], ...blow };
  MOVES[`spinKick${side}`] = { poses: [`roundhouse${s}`], spin: sign, beats: 0.7, ...blow };
  MOVES[`backfist${side}`] = { poses: [`backfist${s}`], spin: -sign, beats: 0.6, ...blow };
  MOVES[`doublePalm${side}`] = { poses: [`doublePalm${s}`], ...blow };
  MOVES[`axeKick${side}`] = { poses: [`axeKick${s}`], jump: 0.16, beats: 0.8, land: `landing${s}`, ...blow };
  MOVES[`flashKick${side}`] = { poses: [`flashKick${s}`], jump: 0.5, flip: -1, beats: 1, land: `landing${s}`, ...blow };
  MOVES[`risingBlow${side}`] = { poses: [`uppercut${s}`], jump: 0.34, beats: 0.9, ...blow };
  MOVES[`hammer${side}`] = { poses: ['hammer'], ...blow };
  // Blows that carry her across the stage.
  MOVES[`lungeKick${side}`] = { poses: [`frontKick${s}`], jump: 0.1, beats: 0.7, ...blow };
  MOVES[`flyingKnee${side}`] = { poses: [`flyingKnee${s}`], jump: 0.2, beats: 0.8, land: `guard${s}`, ...blow };
  MOVES[`flyingPunch${side}`] = { poses: [`flyingPunch${s}`], jump: 0.22, beats: 0.8, land: `landing${o}`, ...blow };
  MOVES[`flyingKick${side}`] = { poses: [`flyingKick${s}`], jump: 0.3, beats: 0.9, land: `landing${s}`, ...blow };
  MOVES[`divePunch${side}`] = { poses: [`divePunch${s}`], jump: 0.34, beats: 0.9, land: `landing${o}`, ...blow };
  MOVES[`slideKick${side}`] = { poses: [`slideKick${s}`], ...blow };
  MOVES[`backKick${side}`] = { poses: [`backKick${s}`], ...blow };
  MOVES[`whirlKick${side}`] = { poses: [`flyingKick${s}`], jump: 0.32, spin: sign, beats: 0.9, land: `landing${s}`, ...blow };
  MOVES[`flurry${side}`] = { poses: [`jab${s}`, `cross${s}`], step: 0.25, loop: true, ...blow };
  MOVES[`combo${side}`] = { poses: [`jab${s}`, `cross${s}`, `hook${s}`, `uppercut${s}`], step: 0.25, loop: true, ...blow };
  MOVES[`kicks${side}`] = { poses: [`frontKick${s}`, `cross${o}`, `knee${s}`, `jab${o}`], step: 0.5, loop: true, ...blow };
}
// Somersaults to show off after a blow: over the enemy, or back off its chest.
MOVES.flipOver = { poses: ['tuck'], jump: 0.62, flip: 1, land: 'landing' };
MOVES.flipBack = { poses: ['tuck'], jump: 0.5, flip: -1, land: 'landingR' };
MOVES.split = { poses: ['split'], blow: true };
MOVES.splitKick = { poses: ['splitKick'], jump: 0.26, beats: 0.8, blow: true };
for (const name of ['vHands', 'clapUp', 'heart', 'headphones', 'squat', 'kneeKnock', 'powerFists', 'stumble', 'slump', 'peace']) MOVES[name] = { poses: [name] };

export { MOVES };
