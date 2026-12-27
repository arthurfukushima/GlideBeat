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

  // ------------------------------------------------ fighting
  // Written facing +z, which is where the enemy stands; the whole body turns towards it.
  guard: p({
    hip: [0, -0.07, -0.02], hipR: [4, 24, 0], chest: [8, 8, 0], head: [-6, -16, 0], mood: 'cool',
    hl: h('chest', [-0.08, 0.13, 0.31], [-0.6, -1, 0.1], 'fist'), hr: h('chest', [0.13, 0.11, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.1, 0.17, 4), fr: f(0.14, -0.17, 38, 0, 18),
  }),
  march: p({
    hip: [0, -0.06, 0], hipR: [6, 16, 0], chest: [8, 6, 0], head: [-6, -12, 0], mood: 'cool',
    hl: h('chest', [-0.09, 0.12, 0.3], [-0.6, -1, 0.1], 'fist'), hr: h('chest', [0.13, 0.09, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.1, 0.16, 2, 0.17, 18), fr: f(0.12, -0.14, 24, 0, 22),
  }),
  guardLow: p({
    hip: [0.02, -0.12, 0], hipR: [6, 24, 0], chest: [12, 6, 3], head: [-10, -16, -3], mood: 'cool',
    hl: h('chest', [-0.09, 0.09, 0.32], [-0.7, -1, 0.1], 'fist'), hr: h('chest', [0.13, 0.08, 0.21], [0.9, -1, 0], 'fist'),
    fl: f(-0.1, 0.19, 4), fr: f(0.14, -0.17, 38, 0, 24),
  }),
  jab: p({
    hip: [-0.01, -0.1, 0.1], hipR: [6, 34, 0], chest: [6, 26, 0], head: [-6, -34, 0], mood: 'cool',
    hl: h('sh', [0.14, 0.08, 0.99], [-0.8, -0.7, 0], 'fist'), hr: h('chest', [0.12, 0.13, 0.17], [0.9, -1, -0.1], 'fist'),
    fl: f(-0.08, 0.27, 4), fr: f(0.14, -0.19, 36, 0, 34),
  }),
  cross: p({
    hip: [0.01, -0.12, 0.12], hipR: [8, -22, 0], chest: [10, -30, 0], head: [-10, 32, 0], mood: 'cool',
    hl: h('chest', [-0.12, 0.12, 0.17], [-0.9, -1, -0.1], 'fist'), hr: h('sh', [-0.16, 0.06, 0.99], [0.8, -0.7, 0], 'fist'),
    fl: f(-0.12, 0.24, -10), fr: f(0.14, -0.2, 12, 0, 48),
  }),
  hook: p({
    hip: [0.02, -0.12, 0.1], hipR: [6, -14, -6], chest: [6, -40, -8], head: [-6, 32, 6], mood: 'cool',
    hl: h('sh', [0.42, 0.08, 0.76], [-1, 0.45, 0.35], 'fist'), hr: h('chest', [0.12, 0.12, 0.16], [0.9, -1, -0.1], 'fist'),
    fl: f(-0.14, 0.2, 26, 0, 30), fr: f(0.16, -0.12, 30),
  }),
  uppercut: p({
    hip: [0.02, 0.02, 0.12], hipR: [-8, -24, 4], chest: [-12, -34, 6], head: [-14, 34, 0], mood: 'wow',
    hl: h('chest', [-0.12, 0.05, 0.16], [-0.9, -1, -0.2], 'fist'), hr: h('sh', [-0.18, 0.78, 0.6], [0.5, -1, 0.5], 'fist'),
    fl: f(-0.12, 0.16, -8), fr: f(0.12, -0.12, 8, 0.03, 52),
  }),
  elbowStrike: p({
    hip: [0.01, -0.12, 0.15], hipR: [8, -28, 0], chest: [8, -44, 0], head: [-8, 42, 0], mood: 'cool',
    hl: h('chest', [-0.13, 0.1, 0.14], [-0.9, -1, -0.2], 'fist'), hr: h('chest', [-0.05, 0.14, 0.15], [0.35, 0.35, 1], 'fist'),
    fl: f(-0.12, 0.3, -8), fr: f(0.14, -0.2, 12, 0, 50),
  }),
  knee: p({
    hip: [0, 0.0, 0.16], hipR: [-12, -10, 0], chest: [14, 6, 0], head: [-6, 0, 0], mood: 'cool',
    hl: h('sh', [-0.02, -0.26, 0.62], [-1, -0.2, -0.5], 'fist'), hr: h('sh', [0.02, -0.26, 0.62], [1, -0.2, -0.5], 'fist'),
    fl: f(-0.06, 0.02, -14, 0, 24), fr: f(0.08, 0.12, 0, 0.46, 46),
  }),
  frontKick: p({
    hip: [-0.02, -0.01, 0.06], hipR: [-16, -14, 0], chest: [-6, 4, 0], head: [8, 8, 0], mood: 'cool',
    hl: h('chest', [-0.16, 0.08, 0.2], [-1, -0.8, 0], 'fist'), hr: h('sh', [0.5, -0.5, 0.1], [1, 0, -0.5], 'fist'),
    fl: f(-0.08, -0.06, -22), fr: f(0.02, 0.66, 0, 0.66, -58),
  }),
  roundhouse: p({
    hip: [-0.08, 0.0, 0.02], hipR: [-6, 40, 30], chest: [-4, 10, -14], head: [2, -44, -10], mood: 'wow',
    hl: h('chest', [-0.12, 0.14, 0.18], [-1, -0.8, 0], 'fist'), hr: h('sh', [0.7, -0.5, -0.3], [0.6, -0.4, -1], 'fist'),
    fl: f(-0.1, -0.1, -58, 0, 12), fr: f(0.0, 0.6, 62, 0.84, 30),
  }),
  sweep: p({
    hip: [-0.04, -0.4, -0.1], hipR: [14, 20, 0], chest: [16, 10, 0], head: [-20, -24, 0], mood: 'cool',
    hl: h('floor', [-0.3, 0.05, -0.02], [-1, 0.2, 0.3]), hr: h('sh', [0.6, 0.1, -0.5], [0.4, -0.4, -1]),
    fl: f(-0.12, -0.14, -30, 0, 40), fr: f(0.08, 0.55, 40, 0.03, 8),
  }),
  split: p({
    hip: [0, -0.16, 0.02], chest: [2, 0, 0], head: [-6, 0, 0], mood: 'wow',
    hl: h('sh', [-0.98, 0.04, 0.2], [0, -1, -0.3], 'fist'), hr: h('sh', [0.98, 0.04, 0.2], [0, -1, -0.3], 'fist'),
    fl: f(-0.33, 0, -44), fr: f(0.33, 0, 44),
  }),
  splitKick: p({
    hip: [0, 0.05, 0], hipR: [8, 0, 0], chest: [16, 0, 0], head: [-16, 0, 0], mood: 'wow',
    hl: h('sh', [-0.55, -0.35, 0.6], [-0.6, -1, 0], 'fist'), hr: h('sh', [0.55, -0.35, 0.6], [0.6, -1, 0], 'fist'),
    fl: f(-0.66, 0.1, -40, 0.6, 24), fr: f(0.66, 0.1, 40, 0.6, 24),
  }),
  hammerUp: p({
    hip: [0, 0.03, -0.02], hipR: [-10, 0, 0], chest: [-20, 0, 0], head: [-4, 0, 0], mood: 'wow',
    hl: h('head', [-0.03, 0.27, -0.02], [-1, 0.3, 0.2], 'fist'), hr: h('head', [0.03, 0.27, -0.02], [1, 0.3, 0.2], 'fist'),
    fl: f(-0.14, 0.02, -14, 0.1, 40), fr: f(0.14, -0.1, 14, 0.18, 46),
  }),
  hammer: p({
    hip: [0, -0.34, 0.02], hipR: [26, 0, 0], chest: [26, 0, 0], head: [-34, 0, 0], mood: 'cool',
    hl: h('sh', [0.24, -0.6, 0.8], [-1, -0.2, 0], 'fist'), hr: h('sh', [-0.24, -0.6, 0.8], [1, -0.2, 0], 'fist'),
    fl: f(-0.2, 0.22, -20), fr: f(0.2, -0.12, 24, 0, 36),
  }),
  // Leaping blows, all in the air or low over the floor: she crosses the stage in them.
  flyingKnee: p({
    hip: [0, 0.1, 0.12], hipR: [4, -16, 0], chest: [16, 2, 0], head: [-14, 12, 0], mood: 'cool',
    hl: h('sh', [-0.1, 0.1, 0.8], [-1, -0.4, 0], 'fist'), hr: h('sh', [0.5, -0.45, -0.5], [0.6, -0.2, -1], 'fist'),
    fl: f(-0.1, -0.5, -8, 0.32, 70), fr: f(0.05, 0.14, 0, 0.56, 40),
  }),
  flyingPunch: p({
    hip: [0, 0.08, 0.08], hipR: [24, -20, 0], chest: [18, -28, 0], head: [-34, 40, 0], mood: 'wow',
    hl: h('sh', [-0.5, -0.4, -0.55], [-0.6, -0.2, -1], 'fist'), hr: h('sh', [-0.14, 0.12, 0.98], [0.8, -0.5, 0], 'fist'),
    fl: f(-0.1, 0.1, -10, 0.42, 34), fr: f(0.12, -0.62, 8, 0.42, 78),
  }),
  flyingKick: p({
    hip: [-0.02, 0.16, -0.06], hipR: [-34, 26, 0], chest: [8, 10, 0], head: [16, -30, 0], mood: 'wow',
    hl: h('sh', [-0.55, 0.3, 0.45], [-1, -0.6, 0], 'fist'), hr: h('sh', [0.6, -0.2, -0.6], [0.6, -0.4, -1], 'fist'),
    fl: f(-0.14, 0.0, -20, 0.5, 40), fr: f(0.02, 0.76, 10, 0.88, -48),
  }),
  slideKick: p({
    hip: [0, -0.56, -0.2], hipR: [-34, 16, 0], chest: [-4, 10, 0], head: [26, -20, 0], mood: 'cool',
    hl: h('sh', [-0.6, 0.35, 0.4], [-1, -0.4, 0]), hr: h('floor', [0.3, 0.05, -0.5], [1, 0.4, -0.4]),
    fl: f(-0.16, 0.1, -46, 0.02, 0), fr: f(0.04, 0.6, 4, 0.1, -64),
  }),
  divePunch: p({
    hip: [0, 0.24, -0.1], hipR: [58, -10, 0], chest: [16, -24, 0], head: [-56, 24, 0], mood: 'wow',
    hl: h('sh', [-0.6, 0.25, -0.5], [-0.6, 0.4, -1], 'fist'), hr: h('sh', [-0.08, -0.5, 0.84], [1, -0.2, 0], 'fist'),
    fl: f(-0.14, -0.56, -12, 0.72, 80), fr: f(0.14, -0.4, 12, 0.96, 80),
  }),
  backKick: p({
    hip: [0.02, 0.02, -0.02], hipR: [30, 116, 0], chest: [34, 14, 0], head: [-14, 66, 0], mood: 'cool',
    hl: h('chest', [-0.12, 0.1, 0.18], [-1, -0.8, 0], 'fist'), hr: h('chest', [0.12, 0.1, 0.18], [1, -0.8, 0], 'fist'),
    fl: f(-0.06, -0.1, 130, 0, 14), fr: f(0.02, 0.68, 150, 0.74, 30),
  }),
  // Between them: curled up for a somersault, and the crouch she lands in.
  tuck: p({
    hip: [0, 0.06, 0], hipR: [34, 0, 0], chest: [38, 0, 0], head: [22, 0, 0], mood: 'joy',
    hl: h('sh', [-0.16, -0.62, 0.52], [-1, -0.3, 0], 'fist'), hr: h('sh', [0.16, -0.62, 0.52], [1, -0.3, 0], 'fist'),
    fl: f(-0.1, 0.08, -8, 0.6, 40), fr: f(0.1, 0.1, 8, 0.56, 40),
  }),
  landing: p({
    hip: [0, -0.36, -0.04], hipR: [30, 14, 0], chest: [20, 6, 0], head: [-40, -16, 0], mood: 'cool',
    hl: h('floor', [-0.12, 0.05, 0.36], [-1, 0.3, 0.1], 'fist'), hr: h('sh', [0.7, 0.2, -0.6], [0.4, -0.4, -1], 'fist'),
    fl: f(-0.2, 0.16, -18), fr: f(0.2, -0.24, 30, 0, 46),
  }),
  hurt: p({
    hip: [0.02, -0.1, -0.13], hipR: [-6, 8, 6], chest: [30, 16, 10], head: [20, 14, 12], mood: 'worried',
    hl: h('sh', [-0.3, -0.35, 0.75], [-1, -0.2, 0]), hr: h('sh', [0.45, -0.3, 0.6], [1, -0.2, 0]),
    fl: f(-0.16, 0.16, -6, 0.03, -24), fr: f(0.16, -0.14, 30),
  }),
  down: p({
    hip: [0, -0.47, -0.04], hipR: [26, 0, 0], chest: [30, 0, 4], head: [30, 0, 8], mood: 'sad',
    hl: h('floor', [-0.2, 0.05, 0.38], [-1, 0.3, -0.2], 'fist'), hr: h('sh', [0.2, -0.75, 0.5], [1, 0, -0.3]),
    fl: f(-0.15, 0.2, -10), fr: f(0.16, -0.26, 8, 0, 62),
  }),
  // Enemies only: getting ready to swing, and flying through the air folded in half.
  windup: p({
    hip: [0.02, -0.1, -0.08], hipR: [-2, -30, 0], chest: [-2, -34, 0], head: [-4, 48, 0], mood: 'cool',
    hl: h('chest', [-0.06, 0.13, 0.26], [-0.8, -1, 0], 'fist'), hr: h('sh', [0.42, 0.24, -0.5], [1, 0.1, -0.6], 'fist'),
    fl: f(-0.1, 0.2, 0), fr: f(0.16, -0.2, 50),
  }),
  flung: p({
    hip: [0, 0.02, -0.12], hipR: [-34, 0, 0], chest: [58, 0, 0], head: [10, 0, 0], mood: 'worried',
    hl: h('sh', [-0.42, 0.12, 0.88], [-1, -0.2, 0]), hr: h('sh', [0.42, 0.28, 0.84], [1, -0.2, 0]),
    fl: f(-0.2, 0.52, -14, 0.36, -30), fr: f(0.18, 0.46, 14, 0.52, -30),
  }),

  // ------------------------------------------------ the boss battle
  // How the boss stands: fists low and wide, sure that nothing can hurt him.
  loom: p({
    hip: [0, -0.1, 0], hipR: [8, 22, 0], chest: [12, 8, 0], head: [-10, -20, 0], mood: 'cool',
    hl: h('sh', [-0.48, -0.44, 0.52], [-1, -0.2, -0.3], 'fist'), hr: h('sh', [0.62, -0.5, 0.34], [1, -0.2, -0.4], 'fist'),
    fl: f(-0.15, 0.19, -8), fr: f(0.19, -0.19, 40, 0, 12),
  }),
  loomLow: p({
    hip: [0.02, -0.14, 0], hipR: [10, 24, 0], chest: [16, 8, 2], head: [-14, -22, -2], mood: 'cool',
    hl: h('sh', [-0.52, -0.5, 0.46], [-1, -0.2, -0.3], 'fist'), hr: h('sh', [0.66, -0.56, 0.28], [1, -0.2, -0.4], 'fist'),
    fl: f(-0.15, 0.19, -8), fr: f(0.19, -0.19, 40, 0, 16),
  }),
  // Blocks. "Lead" is the side of the front foot, "rear" the other. The other fighter's blow lands on a forearm.
  blockLead: p({
    hip: [0, -0.1, -0.07], hipR: [2, 20, 0], chest: [8, 14, 0], head: [8, -24, 0], mood: 'cool',
    hl: h('head', [-0.04, 0.05, 0.29], [-0.45, -1, 0.35], 'fist'), hr: h('chest', [0.12, 0.09, 0.17], [0.9, -1, -0.1], 'fist'),
    fl: f(-0.1, 0.15, 4), fr: f(0.15, -0.22, 38, 0, 16),
  }),
  blockRear: p({
    hip: [0.01, -0.1, -0.07], hipR: [2, -6, 0], chest: [8, -24, 0], head: [8, 26, 0], mood: 'cool',
    hl: h('chest', [-0.12, 0.08, 0.17], [-0.9, -1, -0.1], 'fist'), hr: h('head', [0.03, 0.05, 0.29], [0.45, -1, 0.35], 'fist'),
    fl: f(-0.1, 0.15, 0), fr: f(0.15, -0.22, 26, 0, 20),
  }),
  wideLead: p({
    hip: [0.04, -0.13, -0.04], hipR: [4, 26, -4], chest: [8, 14, -8], head: [8, -18, -8], mood: 'cool',
    hl: h('head', [-0.21, 0.05, 0.13], [-0.8, -1, 0.2], 'fist'), hr: h('chest', [0.1, 0.11, 0.18], [0.9, -1, -0.1], 'fist'),
    fl: f(-0.12, 0.15, 2), fr: f(0.17, -0.2, 38, 0, 14),
  }),
  wideRear: p({
    hip: [-0.05, -0.13, -0.04], hipR: [4, -10, 4], chest: [8, -20, 8], head: [8, 22, 8], mood: 'cool',
    hl: h('chest', [-0.08, 0.12, 0.2], [-0.9, -1, -0.1], 'fist'), hr: h('head', [0.21, 0.05, 0.13], [0.8, -1, 0.2], 'fist'),
    fl: f(-0.12, 0.17, 0), fr: f(0.17, -0.2, 26, 0, 14),
  }),
  blockTop: p({
    hip: [0, -0.22, -0.02], hipR: [2, 12, 0], chest: [-6, 6, 0], head: [-16, -10, 0], mood: 'cool',
    hl: h('head', [0.05, 0.21, 0.22], [-1, -0.1, 0.35], 'fist'), hr: h('head', [-0.05, 0.22, 0.24], [1, -0.1, 0.35], 'fist'),
    fl: f(-0.16, 0.18, -8), fr: f(0.2, -0.2, 34, 0, 14),
  }),
  blockLow: p({
    hip: [0, -0.13, -0.13], hipR: [16, 14, 0], chest: [16, 6, 0], head: [-14, -12, 0], mood: 'cool',
    hl: h('hip', [0.05, 0.08, 0.3], [-1, 0.25, -0.1], 'fist'), hr: h('hip', [-0.05, 0.14, 0.32], [1, 0.25, -0.1], 'fist'),
    fl: f(-0.12, 0.18, 0), fr: f(0.16, -0.26, 34, 0, 20),
  }),
  check: p({
    hip: [0.05, -0.02, -0.06], hipR: [-6, 16, -4], chest: [10, 8, 2], head: [0, -14, 0], mood: 'cool',
    hl: h('chest', [-0.1, 0.12, 0.26], [-0.7, -1, 0.1], 'fist'), hr: h('chest', [0.13, 0.12, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.1, 0.2, -4, 0.34, 16), fr: f(0.1, -0.06, 26),
  }),
  // Curled up behind both arms, against a hail of blows.
  cover: p({
    hip: [0, -0.13, -0.05], hipR: [8, 14, 0], chest: [18, 6, 0], head: [2, -10, 0], mood: 'cool',
    hl: h('head', [-0.07, 0.07, 0.25], [-0.4, -1, 0.3], 'fist'), hr: h('head', [0.08, 0.06, 0.24], [0.5, -1, 0.3], 'fist'),
    fl: f(-0.12, 0.18, 0), fr: f(0.16, -0.22, 32, 0, 16),
  }),
  // Dodges.
  duck: p({
    hip: [0, -0.46, -0.06], hipR: [30, 12, 0], chest: [30, 6, 0], head: [-34, -12, 0], mood: 'cool',
    hl: h('chest', [-0.12, 0.02, 0.22], [-0.9, -0.6, 0], 'fist'), hr: h('chest', [0.14, 0.0, 0.18], [0.9, -0.6, 0], 'fist'),
    fl: f(-0.2, 0.18, -14), fr: f(0.22, -0.22, 34, 0, 36),
  }),
  leanBack: p({
    hip: [0, -0.16, 0.02], hipR: [-20, 10, 0], chest: [-26, 4, 0], head: [10, -8, 0], mood: 'wow',
    hl: h('sh', [-0.6, 0.1, 0.35], [-1, -0.4, 0]), hr: h('sh', [0.6, 0.05, 0.1], [1, -0.4, -0.3]),
    fl: f(-0.14, 0.24, -4, 0, -10), fr: f(0.2, -0.26, 38),
  }),
  slipLead: p({
    hip: [-0.15, -0.2, 0.02], hipR: [10, 16, 20], chest: [10, 4, 26], head: [-4, -10, -14], mood: 'cool',
    hl: h('chest', [-0.1, 0.1, 0.22], [-0.8, -1, 0], 'fist'), hr: h('chest', [0.13, 0.13, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.3, 0.16, -10), fr: f(0.14, -0.2, 34, 0, 26),
  }),
  slipRear: p({
    hip: [0.15, -0.2, 0.02], hipR: [10, -4, -20], chest: [10, -10, -26], head: [-4, 14, 14], mood: 'cool',
    hl: h('chest', [-0.12, 0.13, 0.2], [-0.8, -1, 0], 'fist'), hr: h('chest', [0.12, 0.1, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.14, 0.2, 0, 0, 12), fr: f(0.32, -0.14, 26),
  }),
  hop: p({
    hip: [0, 0.04, -0.02], hipR: [16, 0, 0], chest: [16, 0, 0], head: [-14, 0, 0], mood: 'joy',
    hl: h('sh', [-0.66, 0.34, 0.3], [-1, -0.6, 0]), hr: h('sh', [0.66, 0.34, 0.2], [1, -0.6, 0]),
    fl: f(-0.12, 0.04, -10, 0.46, 34), fr: f(0.13, -0.1, 14, 0.42, 44),
  }),
  // Wind-ups, held long enough to be read. The blows they lead to are above.
  loadJab: p({
    hip: [0.02, -0.13, -0.1], hipR: [0, 34, 0], chest: [4, 26, 0], head: [-2, -44, 0], mood: 'cool',
    hl: h('sh', [-0.36, -0.12, 0.1], [-0.6, -0.8, -0.6], 'fist'), hr: h('chest', [0.12, 0.13, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.1, 0.12, 4), fr: f(0.16, -0.2, 40),
  }),
  loadHook: p({
    hip: [-0.03, -0.17, -0.06], hipR: [6, 40, 4], chest: [6, 34, 6], head: [-4, -58, -6], mood: 'cool',
    hl: h('sh', [-0.86, -0.04, -0.22], [-0.7, -0.5, -0.7], 'fist'), hr: h('chest', [0.1, 0.14, 0.2], [0.9, -1, 0], 'fist'),
    fl: f(-0.16, 0.16, -6), fr: f(0.16, -0.2, 40, 0, 10),
  }),
  loadUpper: p({
    hip: [0.04, -0.3, -0.04], hipR: [14, -26, -6], chest: [16, -24, -8], head: [-16, 40, 6], mood: 'cool',
    hl: h('chest', [-0.12, 0.12, 0.2], [-0.9, -1, 0], 'fist'), hr: h('hip', [0.26, -0.02, -0.06], [0.7, 0.2, -1], 'fist'),
    fl: f(-0.16, 0.2, -4), fr: f(0.2, -0.18, 34, 0, 12),
  }),
  loadKick: p({
    hip: [-0.04, -0.02, -0.08], hipR: [-10, -4, 0], chest: [6, -8, 0], head: [2, 12, 0], mood: 'cool',
    hl: h('chest', [-0.14, 0.1, 0.26], [-0.9, -0.8, 0], 'fist'), hr: h('sh', [0.5, -0.3, 0.2], [1, -0.3, -0.4], 'fist'),
    fl: f(-0.08, -0.04, -20), fr: f(0.1, 0.16, 10, 0.4, 24),
  }),
  loadRound: p({
    hip: [-0.02, -0.12, -0.05], hipR: [4, -32, -4], chest: [6, -30, -6], head: [-4, 58, 4], mood: 'cool',
    hl: h('sh', [-0.3, 0.1, 0.6], [-1, -0.6, 0], 'fist'), hr: h('sh', [0.76, 0.14, -0.4], [0.6, -0.6, -0.8], 'fist'),
    fl: f(-0.12, 0.16, -26), fr: f(0.24, -0.3, 40, 0.02, 44),
  }),
  loadSweep: p({
    hip: [0, -0.34, -0.08], hipR: [18, -40, 0], chest: [20, -30, 0], head: [-18, 66, 0], mood: 'cool',
    hl: h('floor', [-0.2, 0.05, 0.3], [-1, 0.3, 0]), hr: h('sh', [0.8, 0.2, -0.3], [0.4, -0.5, -1]),
    fl: f(-0.16, 0.12, -30, 0, 24), fr: f(0.34, -0.3, 60),
  }),
  highKick: p({
    hip: [-0.12, 0.02, 0], hipR: [-16, 44, 40], chest: [-10, 6, -10], head: [6, -48, -22], mood: 'wow',
    hl: h('chest', [-0.14, 0.12, 0.18], [-1, -0.8, 0], 'fist'), hr: h('sh', [0.6, -0.6, -0.35], [0.6, -0.4, -1], 'fist'),
    fl: f(-0.1, -0.1, -64, 0, 14), fr: f(-0.02, 0.52, 62, 1.12, 30),
  }),
  // A kick with the heel and the whole leg behind it.
  pushKick: p({
    hip: [-0.02, 0, 0.1], hipR: [-24, -16, 0], chest: [-10, 6, 0], head: [16, 8, 0], mood: 'cool',
    hl: h('chest', [-0.16, 0.08, 0.2], [-1, -0.8, 0], 'fist'), hr: h('sh', [0.5, -0.5, -0.1], [1, 0, -0.5], 'fist'),
    fl: f(-0.08, -0.04, -26, 0, 10), fr: f(0.02, 0.78, 0, 0.8, -62),
  }),
  // A hook thrown from further away, with a long arm.
  longHook: p({
    hip: [0.02, -0.12, 0.12], hipR: [6, -10, -6], chest: [8, -40, -8], head: [-8, 34, 6], mood: 'cool',
    hl: h('sh', [0.3, 0.1, 0.9], [-1, 0.35, 0.2], 'fist'), hr: h('chest', [0.12, 0.12, 0.16], [0.9, -1, -0.1], 'fist'),
    fl: f(-0.14, 0.26, 22, 0, 26), fr: f(0.16, -0.18, 32, 0, 20),
  }),
  // Both fists down on someone smaller, and an uppercut that starts at the knees.
  smash: p({
    hip: [0, -0.16, 0.1], hipR: [20, 0, 0], chest: [22, 0, 0], head: [-26, 0, 0], mood: 'wow',
    hl: h('sh', [0.26, 0.12, 0.92], [-1, 0.1, 0], 'fist'), hr: h('sh', [-0.26, 0.12, 0.92], [1, 0.1, 0], 'fist'),
    fl: f(-0.17, 0.26, -14), fr: f(0.19, -0.2, 24, 0, 40),
  }),
  scoop: p({
    hip: [0.02, -0.14, 0.12], hipR: [2, -24, 4], chest: [2, -34, 6], head: [-14, 38, 0], mood: 'wow',
    hl: h('chest', [-0.13, 0.08, 0.16], [-0.9, -1, -0.2], 'fist'), hr: h('sh', [-0.18, 0.34, 0.86], [0.5, -1, 0.3], 'fist'),
    fl: f(-0.14, 0.22, -8), fr: f(0.14, -0.16, 10, 0, 50),
  }),
  // Both fists at once, straight ahead.
  twin: p({
    hip: [0, -0.13, 0.14], hipR: [12, 0, 0], chest: [10, 0, 0], head: [-16, 0, 0], mood: 'wow',
    hl: h('sh', [0.06, -0.02, 0.98], [-1, -0.5, 0], 'fist'), hr: h('sh', [-0.06, -0.02, 0.98], [1, -0.5, 0], 'fist'),
    fl: f(-0.12, 0.3, -8), fr: f(0.15, -0.22, 18, 0, 46),
  }),
  loadTwin: p({
    hip: [0, -0.15, -0.1], hipR: [2, 6, 0], chest: [-6, 0, 0], head: [2, 0, 0], mood: 'cool',
    hl: h('chest', [-0.24, -0.02, 0.02], [-0.7, -0.2, -1], 'fist'), hr: h('chest', [0.24, -0.02, 0.02], [0.7, -0.2, -1], 'fist'),
    fl: f(-0.14, 0.18, -10), fr: f(0.18, -0.2, 34, 0, 10),
  }),
  // Struck in the face, in the belly, on the legs, or hard enough to reel.
  headSnap: p({
    hip: [0.02, -0.05, -0.08], hipR: [-10, 14, 2], chest: [-20, 26, 4], head: [-34, 34, 10], mood: 'worried',
    hl: h('sh', [-0.5, -0.5, 0.45], [-1, 0, -0.4]), hr: h('sh', [0.5, -0.55, 0.35], [1, 0, -0.4]),
    fl: f(-0.12, 0.2, 0, 0.02, -16), fr: f(0.16, -0.2, 34),
  }),
  headSnapB: p({
    hip: [-0.02, -0.06, -0.08], hipR: [-8, 26, -2], chest: [-16, -30, -6], head: [-26, -40, -12], mood: 'worried',
    hl: h('sh', [-0.55, -0.45, 0.4], [-1, 0, -0.4]), hr: h('sh', [0.55, -0.4, 0.4], [1, 0, -0.4]),
    fl: f(-0.12, 0.2, 0, 0.01, -8), fr: f(0.16, -0.2, 34),
  }),
  gutB: p({
    hip: [0.05, -0.1, -0.21], hipR: [10, 30, -8], chest: [22, 24, -20], head: [0, -20, 8], mood: 'worried',
    hl: h('sh', [-0.5, -0.5, 0.5], [-1, 0, -0.2]), hr: h('hip', [0.1, 0.14, 0.2], [1, 0.1, -0.2]),
    fl: f(-0.14, 0.13, -6, 0.01, 10), fr: f(0.16, -0.2, 30),
  }),
  gut: p({
    hip: [0.01, -0.12, -0.24], hipR: [14, 4, 0], chest: [32, 6, 0], head: [2, 6, 6], mood: 'worried',
    hl: h('hip', [-0.06, 0.12, 0.26], [-1, 0.2, 0]), hr: h('sh', [0.4, -0.4, 0.7], [1, -0.2, 0]),
    fl: f(-0.14, 0.12, -6, 0.02, 16), fr: f(0.16, -0.2, 26),
  }),
  buckle: p({
    hip: [0.05, -0.25, -0.05], hipR: [10, 16, -10], chest: [22, -6, -16], head: [-6, -6, 8], mood: 'worried',
    hl: h('sh', [-0.75, -0.1, 0.4], [-1, -0.3, 0]), hr: h('sh', [0.5, -0.7, 0.3], [1, 0, -0.4]),
    fl: f(-0.14, 0.08, -4, 0, 40), fr: f(0.2, -0.16, 30),
  }),
  reel: p({
    hip: [0, -0.06, -0.14], hipR: [-22, 10, 4], chest: [-10, 8, 4], head: [10, 0, 6], mood: 'worried',
    hl: h('sh', [-0.75, 0.2, 0.5], [-1, -0.4, 0]), hr: h('sh', [0.75, 0.05, 0.45], [1, -0.4, 0]),
    fl: f(-0.12, 0.26, -4, 0.14, -26), fr: f(0.17, -0.26, 34, 0, 20),
  }),
  // Spells. A palm thrust forward throws something; both of them hold a beam.
  cast: p({
    hip: [0.01, -0.14, 0.08], hipR: [6, -26, 0], chest: [6, -30, 0], head: [-8, 36, 0], mood: 'cool',
    hl: h('hip', [-0.17, 0.12, -0.04], [-0.8, 0.1, -1], 'fist'), hr: h('sh', [-0.12, 0.04, 0.97], [0.8, -0.7, 0]),
    fl: f(-0.15, 0.26, -8), fr: f(0.17, -0.22, 22, 0, 22),
  }),
  castLead: p({
    hip: [-0.01, -0.13, 0.08], hipR: [6, 34, 0], chest: [6, 26, 0], head: [-6, -36, 0], mood: 'cool',
    hl: h('sh', [0.1, 0.05, 0.97], [-0.8, -0.7, 0]), hr: h('hip', [0.17, 0.12, -0.04], [0.8, 0.1, -1], 'fist'),
    fl: f(-0.12, 0.27, 2), fr: f(0.16, -0.22, 38, 0, 24),
  }),
  castLoad: p({
    hip: [0.03, -0.14, -0.08], hipR: [0, -34, 0], chest: [0, -36, 0], head: [-4, 54, 0], mood: 'cool',
    hl: h('sh', [-0.3, 0.1, 0.75], [-1, -0.6, 0]), hr: h('sh', [0.6, 0.34, -0.45], [0.8, -0.2, -0.6]),
    fl: f(-0.14, 0.2, -4), fr: f(0.2, -0.24, 46),
  }),
  castLeadLoad: p({
    hip: [-0.02, -0.15, -0.07], hipR: [2, 40, 0], chest: [2, 34, 0], head: [-4, -56, 0], mood: 'cool',
    hl: h('sh', [-0.66, 0.3, -0.36], [-0.8, -0.3, -0.6]), hr: h('sh', [0.24, 0.0, 0.7], [1, -0.6, 0]),
    fl: f(-0.14, 0.18, 0), fr: f(0.18, -0.22, 42),
  }),
  // Light gathers between two cupped hands at the hip, and bursts out of both palms.
  beamLoad: p({
    hip: [0, -0.24, -0.02], hipR: [10, -30, 0], chest: [10, -34, 0], head: [-14, 50, 0], mood: 'cool',
    hl: h('hip', [0.14, 0.13, 0.08], [-0.6, -0.6, 0.6]), hr: h('hip', [0.24, 0.1, -0.06], [0.8, 0.2, -0.8]),
    fl: f(-0.2, 0.2, -10), fr: f(0.22, -0.2, 40),
  }),
  beamFire: p({
    hip: [0, -0.2, 0.06], hipR: [12, -6, 0], chest: [10, -4, 0], head: [-16, 8, 0], mood: 'wow',
    hl: h('sh', [0.2, 0.0, 0.92], [-1, -0.5, 0]), hr: h('sh', [-0.2, 0.0, 0.92], [1, -0.5, 0]),
    fl: f(-0.2, 0.28, -14), fr: f(0.22, -0.26, 30, 0, 20),
  }),
  // Something heavy held up over the head, and the hands that stop a beam.
  overhead: p({
    hip: [0, -0.03, -0.04], hipR: [-8, 0, 0], chest: [-12, 0, 0], head: [-10, 0, 0], mood: 'wow',
    hl: h('head', [-0.2, 0.36, 0.04], [-1, 0.1, 0.1]), hr: h('head', [0.2, 0.36, 0.04], [1, 0.1, 0.1]),
    fl: f(-0.2, 0.14, -16), fr: f(0.22, -0.18, 34),
  }),
  barrier: p({
    hip: [0, -0.2, -0.06], hipR: [8, 14, 0], chest: [8, 4, 0], head: [-4, -12, 0], mood: 'cool',
    hl: h('sh', [-0.1, 0.16, 0.8], [-1, -0.5, 0]), hr: h('sh', [0.1, 0.16, 0.76], [1, -0.5, 0]),
    fl: f(-0.14, 0.2, -4), fr: f(0.2, -0.3, 34, 0, 24),
  }),
  // Full of power: arms low and open, chest up.
  ascend: p({
    hip: [0, 0.0, 0.02], hipR: [-8, 10, 0], chest: [-16, 4, 0], head: [-20, -6, 0], mood: 'cool',
    hl: h('sh', [-0.66, -0.6, 0.1], [-1, 0, -0.5]), hr: h('sh', [0.66, -0.6, 0.06], [1, 0, -0.5]),
    fl: f(-0.12, 0.1, -10), fr: f(0.15, -0.12, 26, 0, 20),
  }),
  // Afloat between blows: one knee up, the other leg trailing.
  hover: p({
    hip: [0, 0.0, -0.02], hipR: [10, 22, 0], chest: [6, 8, 0], head: [-10, -16, 0], mood: 'cool',
    hl: h('chest', [-0.1, 0.1, 0.31], [-0.7, -1, 0.1], 'fist'), hr: h('chest', [0.15, 0.06, 0.18], [0.9, -0.8, 0], 'fist'),
    fl: f(-0.08, 0.1, 0, 0.34, 40), fr: f(0.1, -0.26, 20, 0.05, 74),
  }),
  hoverLow: p({
    hip: [0.01, -0.02, -0.02], hipR: [14, 24, 0], chest: [8, 6, 2], head: [-14, -16, -2], mood: 'cool',
    hl: h('chest', [-0.12, 0.07, 0.3], [-0.7, -1, 0.1], 'fist'), hr: h('chest', [0.17, 0.02, 0.16], [0.9, -0.8, 0], 'fist'),
    fl: f(-0.09, 0.02, 0, 0.24, 52), fr: f(0.11, -0.32, 20, 0.12, 80),
  }),
  hoverLoom: p({
    hip: [0, 0.0, 0], hipR: [6, 20, 0], chest: [10, 8, 0], head: [-10, -20, 0], mood: 'cool',
    hl: h('sh', [-0.6, -0.36, 0.5], [-1, -0.2, -0.3]), hr: h('sh', [0.74, -0.42, 0.26], [1, -0.2, -0.4]),
    fl: f(-0.15, 0.06, -10, 0.16, 50), fr: f(0.17, -0.2, 24, 0.06, 66),
  }),
  hoverLoomLow: p({
    hip: [0.01, -0.03, 0], hipR: [10, 22, 0], chest: [14, 8, 2], head: [-14, -22, -2], mood: 'cool',
    hl: h('sh', [-0.66, -0.44, 0.44], [-1, -0.2, -0.3]), hr: h('sh', [0.8, -0.5, 0.2], [1, -0.2, -0.4]),
    fl: f(-0.16, 0.02, -10, 0.12, 56), fr: f(0.18, -0.26, 24, 0.1, 72),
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

/** The same pose in mid-air: nothing to stand on, so the legs hang and trail behind. */
function afloat(a: Pose): Pose {
  const leg = (x: FootPose, rear: boolean): FootPose => (x.up > 0.1 ? x : { ...x, z: x.z * 0.6 - (rear ? 0.12 : 0), up: rear ? 0.07 : 0.2, toe: rear ? 74 : 48 });
  const back = a.fl.z < a.fr.z;
  return { ...a, fl: leg(a.fl, back), fr: leg(a.fr, !back) };
}

/** Every pose, plus an "R" mirror of each: "point" / "pointR". With "~" at the end, the same one in mid-air. */
export const POSES: Record<string, Pose> = {};
/** The ones that are different in a skirt. */
export const SKIRT_POSES: Record<string, Pose> = {};
for (const [name, pose] of Object.entries(BASE)) {
  for (const [key, one] of [[name, pose], [`${name}R`, mirror(pose)]] as const) {
    POSES[key] = one;
    POSES[`${key}~`] = afloat(one);
  }
  const own = IN_SKIRT[name as keyof typeof BASE];
  if (!own) continue;
  SKIRT_POSES[name] = { ...pose, slow: 0.2, ...own };
  SKIRT_POSES[`${name}R`] = mirror(SKIRT_POSES[name]);
}
