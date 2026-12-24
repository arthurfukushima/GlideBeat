// The camera of the fight: high above the street, moving along with it. Seen from the camera the fight
// stays in place while the street slides by (src/fight/road.ts), so an enemy is always exactly where
// its note is touched. Plain numbers, shared by the stage and the rules, and easy to test.

const DEG = Math.PI / 180;
export const FOV = 30;
/** How far the camera looks down, the point it looks at, and the metres it shows across at that point. */
const PITCH = 34 * DEG;
export const LOOK = { x: 0, y: 0.85, z: -0.9 };
const ACROSS = 3.4;
/** Height at which an enemy is touched: its belly. */
export const TOUCH_Y = 0.85;

const TAN = Math.tan((FOV / 2) * DEG);
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);

export interface Overhead {
  eye: { x: number; y: number; z: number };
  /** The spot in the scene, `y` metres up, that shows at a pixel. */
  spot(px: number, py: number, y?: number): { x: number; z: number };
  /** The pixel where a point of the scene shows. */
  pixel(x: number, y: number, z: number): [number, number];
}

export function overhead(width: number, height: number): Overhead {
  const aspect = width / height;
  const dist = ACROSS / 2 / (TAN * aspect);
  const eye = { x: LOOK.x, y: LOOK.y + SIN * dist, z: LOOK.z + COS * dist };
  return {
    eye,
    spot(px, py, y = TOUCH_Y) {
      const right = ((px / width) * 2 - 1) * TAN * aspect;
      const up = (1 - (py / height) * 2) * TAN;
      const k = (y - eye.y) / (up * COS - SIN);
      return { x: eye.x + k * right, z: eye.z - k * (COS + up * SIN) };
    },
    pixel(x, y, z) {
      const dy = y - eye.y;
      const dz = z - eye.z;
      const depth = -dy * SIN - dz * COS;
      const up = (dy * COS - dz * SIN) / depth;
      return [((x - eye.x) / (depth * TAN * aspect) * 0.5 + 0.5) * width, (0.5 - (up / TAN) * 0.5) * height];
    },
  };
}
