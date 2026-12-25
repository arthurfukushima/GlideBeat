import * as THREE from 'three';

/** What is printed and drawn on a piece of clothing, as shapes: flowers, shadows and lines. art/dancer/build.py writes it into the piece's file.
 *  Every shape is a closed outline, its corners in a row: x, y, x, y, ... Units are pixels of a picture of the given size. */
export interface Print {
  size: [number, number];
  /** Flowers, each once, around their own middle. */
  motifs: number[][][];
  /** Parts of the picture that belong to different parts of the cloth: left, top, width, height, and what is there. */
  areas: {
    at: [number, number, number, number];
    /** Which flower, and the six numbers that turn, stretch and move it. */
    flowers: [number, number, number, number, number, number, number][];
    shades: number[][];
    lines: number[][];
    /** Lines as dark as the contour. */
    inks: number[][];
  }[];
}
/** How far flowers and shadows may reach over the edge of their area, so no gap shows where the cloth ends. */
const OVER = 3;

/** The print as a texture: how much of each point is flower (red), shadow (green) and line (blue; half is a line, full is ink).
 *  The colours come in materials.ts. */
export function printTexture({ size: [w, h], motifs, areas }: Print) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  // Each colour goes to its own channel and leaves the others alone.
  g.globalCompositeOperation = 'lighten';
  const fill = (colour: string, shapes: number[][]) => {
    g.fillStyle = colour;
    for (const p of shapes) {
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.fill();
    }
  };
  for (const { at: [x, y, width, height], flowers, shades, lines, inks } of areas) {
    g.save();
    g.beginPath();
    g.rect(x - OVER, y - OVER, width + 2 * OVER, height + 2 * OVER);
    g.clip();
    fill('#0f0', shades);
    fill('#000080', lines);
    fill('#00f', inks);
    for (const [motif, ...place] of flowers) {
      g.setTransform(...place);
      fill('#f00', motifs[motif]);
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}
