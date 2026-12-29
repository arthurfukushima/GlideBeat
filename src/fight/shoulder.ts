// The camera of the fight: behind her and above, with room around her. Seen from the camera the fight stays
// in place, even when the street slides by (src/fight/road.ts), so an enemy is always exactly where its
// note is touched. Plain numbers, shared by the stage and the rules, and easy to test.

const DEG = Math.PI / 180;
export const FOV = 55;
/** Metres from the camera to the place where she waits, at z = 0, and up from the street. */
export const BACK = 3;
export const HIGH = 3.2;
/** How much bigger the street is than it was built, so that there is room around the fight. */
export const ROOMY = 1.5;
/**
 * The highest and the lowest targets: how far down the screen they are, from 0 to 1, and how far up its
 * body an enemy is touched there. Low targets are the legs of an enemy close by, high ones the chest of one
 * further down the street.
 */
const UPPER = { at: 0.48, y: 1.3 };
const LOWER = { at: 0.94, y: 0.35 };
/** Metres from the camera to an enemy at the lowest target. */
const NEAREST = 3.7;

const TAN = Math.tan((FOV / 2) * DEG);
/** How far the camera looks down. Follows from all of the above. */
export const PITCH = Math.atan((HIGH - LOWER.y) / NEAREST) - Math.atan((2 * LOWER.at - 1) * TAN);
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);
/** How far down the screen the street meets the sky, from 0 to 1. */
export const HORIZON = 0.5 - Math.tan(PITCH) / TAN / 2;

export interface View {
  /** Where an enemy stands to be touched at a pixel, and how far up its body that is. */
  spot(px: number, py: number): { x: number; y: number; z: number };
  /** The pixel where a point of the scene shows. */
  pixel(x: number, y: number, z: number): [number, number];
  /** Half the metres in view, side to side, at a place along the street. */
  half(z: number): number;
}

export function shoulder(width: number, height: number): View {
  const aspect = width / height;
  return {
    spot(px, py) {
      const at = Math.min(1, Math.max(UPPER.at - 0.03, py / height));
      const y = UPPER.y + ((LOWER.y - UPPER.y) * (at - UPPER.at)) / (LOWER.at - UPPER.at);
      const right = ((px / width) * 2 - 1) * TAN * aspect;
      const up = (1 - at * 2) * TAN;
      const k = (y - HIGH) / (up * COS - SIN);
      return { x: k * right, y, z: BACK - k * (COS + up * SIN) };
    },
    pixel(x, y, z) {
      const dy = y - HIGH;
      const dz = z - BACK;
      const depth = -dy * SIN - dz * COS;
      const up = (dy * COS - dz * SIN) / depth;
      return [((x / (depth * TAN * aspect)) * 0.5 + 0.5) * width, (0.5 - (up / TAN) * 0.5) * height];
    },
    half: (z) => ((HIGH - 1) * SIN + (BACK - z) * COS) * TAN * aspect,
  };
}
