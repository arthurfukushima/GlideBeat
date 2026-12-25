// Pose library. Each pose is written once for the screen-left version and mirrored for the right.
// Axes: +x is screen right, +y is up, +z is towards the camera. Angles are in degrees.

import type { Mood } from './face.ts';

export type V3 = [number, number, number];
export type HandShape = 'open' | 'fist' | 'point' | 'peace';

export interface HandPose {
  /** sh: offset from the shoulder in arm lengths. Others: offset in metres from that body part. */
  from: 'sh' | 'hip' | 'head' | 'chest' | 'floor';
  at: V3;
  /** Direction the elbow points. */
  elbow: V3;
  shape: HandShape;
}
export interface FootPose {
  x: number;
  z: number;
  /** Height above the floor. */
  up: number;
  yaw: number;
  /** Positive lifts the heel. */
  toe: number;
}
export interface Pose {
  hip: V3;
  hipR: V3;
  chest: V3;
  head: V3;
  hl: HandPose;
  hr: HandPose;
  fl: FootPose;
  fr: FootPose;
  mood?: Mood;
  /** Least time to get into it, in seconds: a skirt can't follow faster. Her feet then move with her hips, so her knees don't come up first. */
  slow?: number;
}

const h = (from: HandPose['from'], at: V3, elbow: V3 = [0, -1, -0.3], shape: HandShape = 'open'): HandPose => ({ from, at, elbow, shape });
const f = (x: number, z = 0, yaw = 0, up = 0, toe = 0): FootPose => ({ x, z, up, yaw, toe });
const p = (o: Partial<Pose>): Pose => ({
  hip: [0, -0.015, 0], hipR: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  hl: h('sh', [-0.42, -0.78, 0.18], [-1, 0, -0.5]), hr: h('sh', [0.42, -0.78, 0.18], [1, 0, -0.5]),
  fl: f(-0.13, 0, -14), fr: f(0.13, 0, 14), ...o,
});

const HIP_L = h('hip', [-0.165, 0.07, 0.03], [-1, 0.1, -0.35], 'fist');
const HIP_R = h('hip', [0.165, 0.07, 0.03], [1, 0.1, -0.35], 'fist');

const BASE = {
  neutral: p({}),

  // ------------------------------------------------ groove (default step-touch)
  groove: p({
    hip: [-0.06, -0.035, 0], hipR: [0, -8, -5], chest: [4, 14, 6], head: [2, -6, -5],
    hl: h('sh', [-0.42, -0.45, 0.55], [-1, -0.7, -0.4], 'fist'), hr: h('sh', [0.3, -0.62, 0.42], [1, -0.4, -0.7], 'fist'),
    fl: f(-0.17, 0.02, -18), fr: f(0.1, 0.05, 10, 0.0, 26),
  }),

  // ------------------------------------------------ sharp side poses
  point: p({
    hip: [0.07, -0.04, 0], hipR: [0, 6, 8], chest: [-4, -10, 5], head: [-10, -20, 4], mood: 'cool',
    hl: h('sh', [-0.74, 0.66, 0.15], [-0.3, -1, -0.2], 'point'), hr: HIP_R,
    fl: f(-0.27, 0.04, -26), fr: f(0.17, 0, 12),
  }),
  hipPop: p({
    hip: [-0.12, -0.03, 0], hipR: [0, 0, -14], chest: [0, 0, 20], head: [0, 8, -10], mood: 'wink',
    hl: HIP_L, hr: h('head', [0.2, 0.16, 0.02], [1, 0.3, -0.2]),
    fl: f(-0.12, 0, -10), fr: f(0.2, 0.05, 22, 0, 18),
  }),
  lunge: p({
    hip: [-0.17, -0.22, 0.03], hipR: [4, -14, 0], chest: [6, -8, 4], head: [-4, -10, -4], mood: 'cool',
    hl: h('sh', [-0.62, 0.05, 0.72], [-0.6, -1, 0], 'fist'), hr: h('sh', [0.86, 0.42, -0.1], [0.3, -1, -0.3]),
    fl: f(-0.36, 0.05, -40), fr: f(0.33, -0.06, 26, 0, 8),
  }),
  elbow: p({
    hip: [0.05, -0.06, 0], hipR: [0, -14, 4], chest: [4, -26, -4], head: [0, 14, 4],
    hl: h('chest', [-0.13, 0.1, 0.2], [-1, 0.45, 0.1], 'fist'), hr: h('chest', [0.1, 0.02, 0.23], [1, 0.25, 0.1], 'fist'),
    fl: f(-0.23, 0.06, -24), fr: f(0.2, 0, 14),
  }),
  wave: p({
    hip: [0.05, -0.03, 0], hipR: [0, 4, 7], chest: [-3, -6, -12], head: [-4, -10, 12], mood: 'joy',
    hl: h('sh', [-0.42, 0.86, 0.1], [-1, -0.2, -0.2]), hr: h('sh', [0.72, -0.5, 0.2], [0.4, -1, -0.3]),
    fl: f(-0.18, 0.02, -18, 0, 20), fr: f(0.15, 0, 12),
  }),
  archer: p({
    hip: [0.03, -0.09, 0], hipR: [0, -20, 0], chest: [-2, -22, 0], head: [0, -22, 0], mood: 'cool',
    hl: h('sh', [-0.98, 0.08, 0.14], [0, -1, -0.2], 'point'), hr: h('chest', [0.13, 0.1, 0.16], [1, 0.35, -0.3], 'fist'),
    fl: f(-0.3, 0.06, -44), fr: f(0.24, -0.04, 20),
  }),
  shoulder: p({
    hip: [0.06, -0.05, 0], hipR: [-4, 10, 5], chest: [-6, -18, 15], head: [-4, -4, -12], mood: 'cool',
    hl: h('hip', [-0.15, 0.0, 0.1], [-0.9, 0.2, -0.6], 'fist'), hr: h('sh', [0.34, -0.86, 0.1], [1, 0, -0.4]),
    fl: f(-0.24, 0.1, -30), fr: f(0.14, -0.02, 10),
  }),
  reach: p({
    hip: [-0.05, 0.0, 0], hipR: [0, -10, -8], chest: [-6, -14, 14], head: [-14, -14, 8], mood: 'wow',
    hl: h('sh', [-0.72, -0.5, -0.1], [-0.5, -0.4, -1]), hr: h('sh', [-0.42, 0.88, 0.22], [1, 0, 0.3]),
    fl: f(-0.12, 0.02, -20), fr: f(0.26, -0.04, 24, 0.02, 44),
  }),

  // ------------------------------------------------ centre poses
  vHands: p({
    hip: [0, -0.03, 0], chest: [-8, 0, 0], head: [-10, 0, 0], mood: 'joy',
    hl: h('sh', [-0.56, 0.82, 0.05], [-1, -0.3, 0]), hr: h('sh', [0.56, 0.82, 0.05], [1, -0.3, 0]),
    fl: f(-0.27, 0, -24), fr: f(0.27, 0, 24),
  }),
  clapUp: p({
    hip: [0, -0.01, 0], chest: [-6, 0, 4], head: [-8, 0, -4], mood: 'joy',
    hl: h('head', [-0.035, 0.34, 0.06], [-1, 0.1, 0.1]), hr: h('head', [0.035, 0.34, 0.06], [1, 0.1, 0.1]),
    fl: f(-0.1, 0.05, -8), fr: f(0.16, 0, 18, 0, 26),
  }),
  heart: p({
    hip: [0.04, -0.04, 0], hipR: [0, 0, 6], chest: [0, 0, -8], head: [0, 0, 10], mood: 'wink',
    hl: h('chest', [-0.045, 0.06, 0.25], [-1, -0.25, 0]), hr: h('chest', [0.045, 0.06, 0.25], [1, -0.25, 0]),
    fl: f(-0.11, 0.02, 10), fr: f(0.17, 0, -4, 0, 22),
  }),
  headphones: p({
    hip: [0, -0.07, 0], hipR: [0, 8, 0], chest: [8, 8, 0], head: [10, 0, -8], mood: 'joy',
    hl: h('head', [-0.2, -0.01, 0.03], [-1, -0.25, 0.1]), hr: h('head', [0.2, -0.01, 0.03], [1, -0.25, 0.1]),
    fl: f(-0.2, 0.02, -20), fr: f(0.2, 0.02, 20),
  }),
  squat: p({
    hip: [0, -0.31, -0.07], hipR: [22, 0, 0], chest: [6, 0, 0], head: [-18, 0, 0], mood: 'cool',
    hl: h('sh', [-0.34, -0.82, 0.55], [-1, 0.1, -0.2]), hr: h('sh', [0.34, -0.82, 0.55], [1, 0.1, -0.2]),
    fl: f(-0.31, 0.02, -40), fr: f(0.31, 0.02, 40),
  }),
  kneeKnock: p({
    hip: [0, -0.12, -0.03], hipR: [10, 0, 0], chest: [2, 0, 0], head: [-6, 0, 10], mood: 'wow',
    hl: h('sh', [-0.8, -0.42, 0.3], [-0.4, -1, -0.4]), hr: h('sh', [0.8, -0.42, 0.3], [0.4, -1, -0.4]),
    fl: f(-0.23, 0, 32), fr: f(0.23, 0, -32),
  }),
  powerFists: p({
    hip: [0, -0.13, 0], hipR: [4, 0, 0], chest: [8, 0, 0], head: [-8, 0, 0], mood: 'cool',
    hl: h('sh', [-0.46, 0.4, 0.42], [-1, -0.6, 0], 'fist'), hr: h('sh', [0.46, 0.4, 0.42], [1, -0.6, 0], 'fist'),
    fl: f(-0.29, 0, -30), fr: f(0.29, 0, 30),
  }),

  // ------------------------------------------------ flowing sequences (slider moves)
  bodyWaveA: p({
    hip: [0, -0.03, 0.09], hipR: [-14, 0, 0], chest: [-14, 0, 0], head: [6, 0, 0],
    hl: h('sh', [-0.62, -0.1, 0.62], [-0.6, -1, 0]), hr: h('sh', [0.62, -0.1, 0.62], [0.6, -1, 0]),
    fl: f(-0.18, 0.04, -14), fr: f(0.18, 0.04, 14),
  }),
  bodyWaveB: p({
    hip: [0, -0.12, -0.09], hipR: [22, 0, 0], chest: [14, 0, 0], head: [-16, 0, 0],
    hl: h('sh', [-0.5, 0.5, 0.52], [-1, -0.6, 0]), hr: h('sh', [0.5, 0.5, 0.52], [1, -0.6, 0]),
    fl: f(-0.18, 0.04, -14), fr: f(0.18, 0.04, 14),
  }),
  armWaveA: p({
    hip: [-0.05, -0.05, 0], hipR: [0, 0, -5], chest: [0, 0, 11], head: [0, -14, -6],
    hl: h('sh', [-0.88, -0.36, 0.12], [-0.2, 1, 0]), hr: h('sh', [0.82, 0.5, 0.12], [0.2, -1, 0]),
    fl: f(-0.23, 0, -22), fr: f(0.21, 0, 18, 0, 16),
  }),
  hipCircleA: p({
    hip: [-0.12, -0.06, 0.02], hipR: [0, 0, -12], chest: [0, 0, 14], head: [0, 0, -6], mood: 'cool',
    hl: h('head', [-0.13, 0.05, -0.1], [-1, 0.25, 0.2]), hr: h('head', [0.13, 0.05, -0.1], [1, 0.25, 0.2]),
    fl: f(-0.22, 0, -20), fr: f(0.22, 0, 20),
  }),
  hipCircleB: p({
    hip: [0, -0.05, 0.1], hipR: [-14, 0, 0], chest: [4, 0, 0], head: [4, 0, 0],
    hl: h('head', [-0.13, 0.05, -0.1], [-1, 0.25, 0.2]), hr: h('head', [0.13, 0.05, -0.1], [1, 0.25, 0.2]),
    fl: f(-0.22, 0, -20), fr: f(0.22, 0, 20),
  }),
  runA: p({
    hip: [0.02, -0.05, 0], hipR: [2, 10, 0], chest: [10, -20, 0], head: [-8, 6, 0], mood: 'joy',
    hl: h('sh', [-0.3, -0.62, -0.42], [-0.4, 0, -1], 'fist'), hr: h('sh', [0.14, 0.02, 0.68], [0.6, -1, 0], 'fist'),
    fl: f(-0.1, 0.22, -4, 0.3, 24), fr: f(0.12, -0.12, 8, 0, 14),
  }),
  windA: p({
    hip: [0.05, -0.06, 0], hipR: [0, -10, 4], chest: [0, -14, -14], head: [-4, -6, 8], mood: 'joy',
    hl: h('sh', [-0.36, 0.92, 0.1], [-1, 0, 0]), hr: h('sh', [0.55, -0.78, 0.2], [1, 0, -0.4]),
    fl: f(-0.26, 0.03, -26), fr: f(0.22, 0, 18),
  }),
  vogueA: p({
    hip: [0.04, -0.04, 0], hipR: [0, 8, 6], chest: [0, -8, -6], head: [0, -12, 4], mood: 'cool',
    hl: h('head', [0.02, 0.25, 0.06], [-1, 0.45, 0]), hr: h('head', [0.03, -0.18, 0.18], [1, -0.35, 0]),
    fl: f(-0.2, 0.06, -28, 0, 18), fr: f(0.14, 0, 12),
  }),

  // ------------------------------------------------ big accents (flick moves)
  starJump: p({
    hip: [0, 0, 0], chest: [-10, 0, 0], head: [-10, 0, 0], mood: 'joy',
    hl: h('sh', [-0.74, 0.66, 0], [-1, -0.2, 0]), hr: h('sh', [0.74, 0.66, 0], [1, -0.2, 0]),
    fl: f(-0.4, -0.04, -36, 0.17, 34), fr: f(0.4, -0.04, 36, 0.17, 34),
  }),
  tuckJump: p({
    hip: [0, 0.02, -0.03], hipR: [10, 0, 0], chest: [10, 0, 0], head: [-10, 0, 0], mood: 'joy',
    hl: h('sh', [-0.5, 0.72, 0.3], [-1, -0.4, 0], 'fist'), hr: h('sh', [0.5, 0.72, 0.3], [1, -0.4, 0], 'fist'),
    fl: f(-0.13, -0.06, -12, 0.38, 40), fr: f(0.13, -0.06, 12, 0.38, 40),
  }),
  twirl: p({
    hip: [0, 0.0, 0], chest: [-4, 0, 0], head: [-4, 0, 0], mood: 'joy',
    hl: h('chest', [0.05, 0.1, 0.19], [-1, 0.2, 0.2], 'fist'), hr: h('chest', [-0.05, 0.04, 0.21], [1, 0.2, 0.2], 'fist'),
    fl: f(-0.02, 0.0, -10, 0.0, 30), fr: f(0.09, 0.05, 40, 0.24, 40),
  }),
  kick: p({
    hip: [0.08, -0.03, 0], hipR: [0, 10, 16], chest: [-6, 4, -2], head: [-2, -16, -8], mood: 'wow',
    hl: h('sh', [-0.8, 0.25, 0.25], [-0.3, -1, 0], 'fist'), hr: h('sh', [0.72, 0.6, 0], [0.6, -0.8, 0], 'fist'),
    fl: f(-0.6, 0.12, -50, 0.5, 20), fr: f(0.1, 0, 24),
  }),
  glide: p({
    hip: [-0.06, -0.11, 0], hipR: [0, -24, -4], chest: [2, -10, 14], head: [0, 8, -10], mood: 'cool',
    hl: h('sh', [-0.9, 0.12, 0.25], [-0.2, -1, 0]), hr: h('sh', [0.7, -0.45, -0.2], [0.4, -0.6, -1]),
    fl: f(-0.3, 0.08, -52), fr: f(0.22, -0.1, 4, 0, 38),
  }),
  dropLow: p({
    hip: [0.04, -0.455, -0.06], hipR: [22, -10, 0], chest: [10, -6, -4], head: [-26, 4, 0], mood: 'cool',
    hl: h('sh', [-0.8, 0.55, 0.1], [-0.4, -1, 0]), hr: h('sh', [0.4, -0.6, 0.62], [1, 0, 0], 'fist'),
    fl: f(-0.38, 0.12, -36), fr: f(0.2, -0.02, 24, 0, 34),
  }),
  floorSlap: p({
    hip: [0, -0.48, -0.1], hipR: [40, 0, 0], chest: [22, 0, 0], head: [-50, 0, 0], mood: 'joy',
    hl: h('floor', [-0.1, 0.05, 0.36], [-1, 0.3, 0.1]), hr: h('floor', [0.1, 0.05, 0.36], [1, 0.3, 0.1]),
    fl: f(-0.27, 0.02, -34, 0, 26), fr: f(0.27, 0.02, 34, 0, 26),
  }),

  // ------------------------------------------------ reactions
  stumble: p({
    hip: [0.05, -0.1, -0.07], hipR: [-10, 12, 12], chest: [-6, 10, 16], head: [14, 8, 12], mood: 'worried',
    hl: h('sh', [-0.85, 0.32, 0.3], [-0.2, -1, 0]), hr: h('sh', [0.72, -0.12, 0.55], [0.4, -1, 0]),
    fl: f(-0.27, 0.16, 6, 0.1, -18), fr: f(0.16, -0.05, 34),
  }),
  slump: p({
    hip: [0, -0.07, 0], hipR: [8, 0, 0], chest: [26, 0, 0], head: [28, 0, 5], mood: 'sad',
    hl: h('sh', [-0.12, -0.95, 0.24], [-1, 0, -0.4]), hr: h('sh', [0.12, -0.95, 0.24], [1, 0, -0.4]),
    fl: f(-0.12, 0, 6), fr: f(0.12, 0.03, -8),
  }),
  victory: p({
    hip: [0.07, -0.03, 0], hipR: [0, 4, 8], chest: [-6, -6, 3], head: [-8, -4, -5], mood: 'joy',
    hl: h('sh', [-0.26, 0.95, 0.12], [-1, 0, 0], 'peace'), hr: HIP_R,
    fl: f(-0.27, 0.02, -26), fr: f(0.2, 0, 16),
  }),
  peace: p({
    hip: [-0.06, -0.03, 0], hipR: [0, 0, -7], chest: [0, 0, 10], head: [0, 4, -14], mood: 'wink',
    hl: HIP_L, hr: h('head', [0.2, 0.0, 0.17], [1, -0.7, 0], 'peace'),
    fl: f(-0.12, 0, -8), fr: f(0.19, 0.04, 20, 0, 24),
  }),
} satisfies Record<string, Pose>;

/** What she does differently in a skirt: her hips stay above her knees, so the cloth can hang over them, and she takes more time. */
const IN_SKIRT: Partial<Record<keyof typeof BASE, Partial<Pose>>> = {
  runA: { hip: [0.02, -0.03, 0], fl: f(-0.1, 0.11, -4, 0.1, 40) },
  tuckJump: { hip: [0, 0.02, 0], fl: f(-0.08, -0.24, -6, 0.34, 60), fr: f(0.08, -0.24, 6, 0.34, 60) },
  twirl: { fr: f(0.1, 0.03, 30, 0.14, 44) },
  lunge: { hip: [-0.17, -0.2, 0.03] },
  kick: { fl: f(-0.5, 0.14, -46, 0.3, 24) },
  squat: { hip: [0, -0.28, -0.07], hl: h('sh', [-0.4, -0.72, 0.6], [-1, 0.1, -0.2]), hr: h('sh', [0.4, -0.72, 0.6], [1, 0.1, -0.2]) },
  powerFists: {},
  dropLow: { hip: [0.04, -0.27, -0.1], hipR: [28, -10, 0], fl: f(-0.28, 0.1, -42), fr: f(0.18, -0.02, 24, 0, 34) },
  floorSlap: { hip: [0, -0.38, -0.14], hipR: [30, 0, 0], chest: [52, 0, 0], head: [-72, 0, 0], hl: h('floor', [-0.07, 0.05, 0.42], [-1, 0.3, 0.6]), hr: h('floor', [0.07, 0.05, 0.42], [1, 0.3, 0.6]), fl: f(-0.14, -0.2, -10, 0, 38), fr: f(0.14, -0.2, 10, 0, 38), slow: 0.28 },
};

function mirror(a: Pose): Pose {
  const flip = (x: HandPose): HandPose => ({ ...x, at: [-x.at[0], x.at[1], x.at[2]], elbow: [-x.elbow[0], x.elbow[1], x.elbow[2]] });
  const foot = (x: FootPose): FootPose => ({ ...x, x: -x.x, yaw: -x.yaw });
  const rot = (v: V3): V3 => [v[0], -v[1], -v[2]];
  return {
    hip: [-a.hip[0], a.hip[1], a.hip[2]], hipR: rot(a.hipR), chest: rot(a.chest), head: rot(a.head),
    hl: flip(a.hr), hr: flip(a.hl), fl: foot(a.fr), fr: foot(a.fl), mood: a.mood, slow: a.slow,
  };
}

/** Every pose, plus an "R" mirror of each: "point" / "pointR". */
export const POSES: Record<string, Pose> = {};
/** The ones that are different in a skirt. */
export const SKIRT_POSES: Record<string, Pose> = {};
for (const [name, pose] of Object.entries(BASE)) {
  POSES[name] = pose;
  POSES[`${name}R`] = mirror(pose);
  const own = IN_SKIRT[name as keyof typeof BASE];
  if (!own) continue;
  SKIRT_POSES[name] = { ...pose, slow: 0.2, ...own };
  SKIRT_POSES[`${name}R`] = mirror(SKIRT_POSES[name]);
}
