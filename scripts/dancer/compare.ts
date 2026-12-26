// The model next to its sheet, and how much their outlines have in common.
//   node scripts/dancer/compare.ts <folder> hair                   all drawings of a sheet (art/dancer/sheets.json)
//   node scripts/dancer/compare.ts <folder> hair bob --widths      one drawing, and how far it reaches left and right of the middle, every 12 rows
//   node scripts/dancer/compare.ts <folder> athletic --skip "front 60,760,240,960  front 460,760,640,960  side 1120,1140,1490,1345"
//     doesn't count some boxes (columns and rows), for what the model does not have yet
// Writes <drawing>.png: for each view the sheet, the model, and the outlines (green: both, red: only the sheet, blue: only the model, grey: not counted).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHIN, flag, MIDDLE, option, type Picture, pixels, run, sheetOf, sheetPath, turnaround, uri, VIEWS } from './shared.ts';

const args = process.argv.slice(2), widths = flag(args, 'widths');
const skip = [...option(args, 'skip', '').matchAll(/(\w+) (\d+),(\d+),(\d+),(\d+)/g)].map(([, view, ...box]) => ({ view, box: box.map(Number) }));
const [folder, name, ...only] = args;
const sheet = sheetOf(name);

/** One view cut out at one pixel to a unit. */
function cut({ w, h, d }: Picture, map: (x: number, y: number) => [number, number], W: number, H: number) {
  const px = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = map(x, y), X = Math.max(0, Math.min(w - 2, u)), Y = Math.max(0, Math.min(h - 2, v));
    const i = X | 0, j = Y | 0, a = X - i, b = Y - j;
    for (let c = 0; c < 3; c++) {
      const at = (p: number, q: number) => d[(q * w + p) * 3 + c];
      px[(y * W + x) * 3 + c] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    }
  }
  return px;
}

/** Everything that is not background. Colours can't tell hair from skin on a sheet: the shadows in light hair are almost skin. */
function silhouette(px: Float32Array, W: number, H: number, greyBelow: number) {
  const near = (k: number, c: number) => Math.hypot(...[0, 1, 2].map((i) => px[k * 3 + i] - px[c * 3 + i])) < 13;
  const corners = [3 * W + 3, 4 * W - 4], out = new Uint8Array(W * H), todo: number[] = [];
  const plain = (k: number) => corners.some((c) => near(k, c));
  // The sheets have pale guide lines from side to side. Without this they would close the gaps between arms, legs and body.
  const thick = (sheet.guides ?? 4) * W;
  const guide = (k: number) => k >= thick && k < W * H - thick && Math.min(px[k * 3], px[k * 3 + 1], px[k * 3 + 2]) > 160 && plain(k - thick) && plain(k + thick);
  // The background is what can be reached from the edge of the picture without crossing a line.
  for (let x = 0; x < W; x++) todo.push(x);
  for (let y = 0; y < H; y++) todo.push(y * W, y * W + W - 1);
  while (todo.length) {
    const k = todo.pop()!, x = k % W;
    if (out[k] || !(plain(k) || guide(k))) continue;
    out[k] = 1;
    if (x) todo.push(k - 1);
    if (x < W - 1) todo.push(k + 1);
    if (k >= W) todo.push(k - W);
    if (k < W * (H - 1)) todo.push(k + W);
  }
  const on = new Uint8Array(W * H);
  // Below a given row grey is a shirt that the sheet only hints at.
  for (let k = 0; k < W * H; k++) if (!out[k] && (((k / W) | 0) < greyBelow || px[k * 3] - px[k * 3 + 2] > 24)) on[k] = 1;
  const grow = (to: number, times: number) => {
    for (; times > 0; times--) {
      const was = on.slice();
      for (let k = W; k < W * H - W; k++) if (was[k] !== to && (was[k - 1] === to || was[k + 1] === to || was[k - W] === to || was[k + W] === to)) on[k] = to;
    }
  };
  // Closes gaps where lines were dropped, and removes thin leftovers.
  grow(1, 3); grow(0, 5); grow(1, 2);
  for (let k = 0; k < W * H; k++) if (out[k]) on[k] = 0;
  return on;
}

await run(async (t) => {
  mkdirSync(folder, { recursive: true });
  const S = pixels(sheetPath(sheet), sheet.width);
  for (const id of only.length ? only : Object.keys(sheet.drawings)) {
    const d = sheet.drawings[id], shot = await turnaround(t, d.page), M = pixels(shot);
    const [r0, r1] = d.rows, H = r1 - r0, line: string[] = [], parts: { box: number[]; at: number[]; middle: number; marks: string }[] = [];
    for (const v of VIEWS) {
      const [x0, x1] = sheet.box[v], W = x1 - x0, m = MIDDLE[v] - x0;
      const a = silhouette(cut(S, (x, y) => [d[v][0] + (x - m) * sheet.scale, d[v][1] + (y + r0 - CHIN) * sheet.scale], W, H), W, H, (sheet.greyBelow ?? 1e9) - r0);
      const b = silhouette(cut(M, (x, y) => [x + x0, y + r0], W, H), W, H, (sheet.greyBelow ?? 1e9) - r0);
      let both = 0, any = 0;
      const marks = Buffer.alloc(W * H);
      const out = skip.filter((s) => s.view === v).map((s) => s.box);
      for (let k = 0; k < W * H; k++) {
        const x = x0 + (k % W), y = r0 + Math.floor(k / W);
        if (out.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)) { marks[k] = a[k] | b[k] ? 4 : 0; continue; }
        both += a[k] & b[k]; any += a[k] | b[k]; marks[k] = a[k] + 2 * b[k];
      }
      line.push(`${v} ${((100 * both) / any).toFixed(1)}%`);
      parts.push({ box: [x0, x1], at: d[v], middle: MIDDLE[v], marks: marks.toString('base64') });
      if (widths) for (let y = 6; y < H; y += 12) {
        const reach = (on: Uint8Array) => { const row = [...on.subarray(y * W, (y + 1) * W)], l = row.indexOf(1); return l < 0 ? 'nothing' : `${m - l} | ${row.lastIndexOf(1) - m}`; };
        console.log(`  ${id} ${v.padEnd(5)} row ${y + r0}   sheet ${reach(a).padEnd(12)} model ${reach(b)}`);
      }
    }
    console.log(id.padEnd(10), line.join('   '));
    const p = await t.blank(), z = Math.min(2, 900 / H);
    const data = await p.evaluate(async (o) => {
      const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
      const A = await load(o.sheet), B = await load(o.model), k = A.width / o.width, h = (o.r1 - o.r0) * o.z;
      const c = Object.assign(document.createElement('canvas'), { width: o.parts.reduce((n, q) => n + (q.box[1] - q.box[0]) * o.z * 3 + 8, 0), height: h }), g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      let X = 0;
      for (const { box: [x0, x1], at, middle, marks } of o.parts) {
        const W = x1 - x0, w = W * o.z, H = o.r1 - o.r0;
        g.drawImage(A, (at[0] + (x0 - middle) * o.s) * k, (at[1] + (o.r0 - o.chin) * o.s) * k, W * o.s * k, H * o.s * k, X, 0, w, h);
        g.drawImage(B, x0, o.r0, W, H, X + w, 0, w, h);
        const m = Object.assign(document.createElement('canvas'), { width: W, height: H }), i = new ImageData(W, H), bits = atob(marks);
        for (let n = 0; n < W * H; n++) i.data.set([[255, 255, 255, 255], [220, 60, 60, 255], [70, 90, 220, 255], [170, 215, 170, 255], [215, 215, 215, 255]][bits.charCodeAt(n)], n * 4);
        m.getContext('2d')!.putImageData(i, 0, 0);
        g.drawImage(m, X + 2 * w, 0, w, h);
        X += w * 3 + 8;
      }
      return c.toDataURL('image/png').split(',')[1];
    }, { sheet: uri(readFileSync(sheetPath(sheet)), 'jpeg'), model: uri(shot), width: sheet.width, s: sheet.scale, chin: CHIN, r0, r1, z, parts });
    writeFileSync(join(folder, `${id}.png`), Buffer.from(data, 'base64'));
    await p.close();
  }
});
