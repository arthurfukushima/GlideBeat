// A piece of a sheet, enlarged, with a grid to read measurements from: thin lines every 10 units, red ones every 50.
//   node scripts/dancer/grid.ts out.png hair bob side 1230,214,1400,480 [--zoom 5] [--model]
//     sheet and drawing from art/dancer/sheets.json, view, area (left, top, right, bottom) in units; --model lays the model over it, half see-through

import { readFileSync, writeFileSync } from 'node:fs';
import { CHIN, flag, MIDDLE, option, run, sheetOf, sheetPath, turnaround, uri, type View } from './shared.ts';

const args = process.argv.slice(2), z = Number(option(args, 'zoom', '5')), over = flag(args, 'model');
const [out, name, id, view, area] = args as [string, string, string, View, string];
const sheet = sheetOf(name), d = sheet.drawings[id], [x0, y0, x1, y1] = area.split(',').map(Number);

await run(async (t) => {
  const model = over ? uri(await turnaround(t, d.page)) : '';
  const p = await t.blank();
  const data = await p.evaluate(async (o) => {
    const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
    const img = await load(o.sheet), k = img.width / o.width, w = (o.x1 - o.x0) * o.z, h = (o.y1 - o.y0) * o.z;
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (o.at[0] + (o.x0 - o.middle) * o.s) * k, (o.at[1] + (o.y0 - o.chin) * o.s) * k, (o.x1 - o.x0) * o.s * k, (o.y1 - o.y0) * o.s * k, 0, 0, w, h);
    if (o.model) { g.globalAlpha = 0.5; g.drawImage(await load(o.model), o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0, 0, 0, w, h); g.globalAlpha = 1; }
    g.font = '11px Arial';
    const line = (v: number, a: number[], b: number[], tx: number, ty: number) => {
      g.strokeStyle = v % 50 ? 'rgba(0,90,220,.25)' : 'rgba(220,0,60,.6)';
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      if (v % 20 === 0) { g.fillStyle = '#c00030'; g.fillText(String(v), tx, ty); }
    };
    for (let x = Math.ceil(o.x0 / 10) * 10; x < o.x1; x += 10) { const X = (x - o.x0) * o.z + 0.5; line(x, [X, 0], [X, h], X + 1, 10); }
    for (let y = Math.ceil(o.y0 / 10) * 10; y < o.y1; y += 10) { const Y = (y - o.y0) * o.z + 0.5; line(y, [0, Y], [w, Y], 1, Y - 2); }
    return c.toDataURL('image/png').split(',')[1];
  }, { sheet: uri(readFileSync(sheetPath(sheet)), 'jpeg'), model, width: sheet.width, s: sheet.scale, at: d[view], middle: MIDDLE[view], chin: CHIN, x0, y0, x1, y1, z });
  writeFileSync(out, Buffer.from(data, 'base64'));
});
