// Finds where a drawing lies on a new sheet, by looking for a patch of the model that is the same on it (her face, or the stray lock from behind).
//   node scripts/dancer/fit.ts art/dancer/sheet-hair.jpg 1728 front 1.1,500,537 [--patch 296,335,404,442] [--page hair=long] [--keep]
//     sheet, width to read it at, view, first guess (scale, column of the middle, row of the chin). --keep holds the scale: the side and back
//     views of a drawing have the scale of its front view. The guess has to be within about 16 pixels.
// Prints how alike they are (1 is the same) and scale, column and row for art/dancer/sheets.json.

import { CHIN, flag, MIDDLE, option, pixels, run, turnaround, type View } from './shared.ts';

const PATCH: Record<View, string> = { front: '296,335,404,442', side: '1200,350,1262,442', back: '1700,172,1760,224' };
const args = process.argv.slice(2), page = option(args, 'page', 'hair=long'), keep = flag(args, 'keep'), patch = option(args, 'patch', '');
const [file, width, view, guess] = args as [string, string, View, string];
const [x0, y0, x1, y1] = (patch || PATCH[view]).split(',').map(Number);

await run(async (t) => {
  const S = pixels(file, Number(width), 'gray', ',gblur=sigma=1.2'), M = pixels(await turnaround(t, page), undefined, 'gray', ',gblur=sigma=1.2');
  const at = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * S.w + i;
    return (S.d[k] * (1 - a) + S.d[k + 1] * a) * (1 - b) + (S.d[k + S.w] * (1 - a) + S.d[k + S.w + 1] * a) * b;
  };
  /** Correlation, so different brightness doesn't matter. */
  const alike = (s: number, col: number, row: number, step: number) => {
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
      const p = M.d[y * M.w + x], q = at(col + (x - MIDDLE[view]) * s, row + (y - CHIN) * s);
      n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q;
    }
    return (ab - (a * b) / n) / Math.sqrt((aa - (a * a) / n) * (bb - (b * b) / n));
  };
  let best = [-1, ...guess.split(',').map(Number)];
  // Coarse to fine: reach and step of the offsets, reach and step of the scale, distance between the points compared.
  for (const [r, st, rs, ss, step] of [[16, 4, 0.04, 0.02, 3], [4, 1, 0.02, 0.005, 2], [1, 0.25, 0.005, 0.0025, 1]]) {
    const [, s0, c0, r0] = best, reach = keep ? 0 : rs;
    for (let s = s0 - reach; s <= s0 + reach + 1e-9; s += ss) for (let c = c0 - r; c <= c0 + r; c += st) for (let y = r0 - r; y <= r0 + r; y += st) {
      const k = alike(s, c, y, step);
      if (k > best[0]) best = [k, s, c, y];
    }
  }
  console.log(`alike ${best[0].toFixed(3)}   scale ${best[1].toFixed(4)}   "${view}": [${best[2]}, ${best[3]}]`);
});
