// Pictures of the dancer's test pages.
//   node scripts/dancer/shots.ts out.png [--size 1500x1300] "colours&only=pink,mint"      one page
//   node scripts/dancer/shots.ts out.png --close 4 [--area 160,200] [--row 440] "hair=bob|90" "hair=bob:pink|180|20"
//     close-ups next to each other: what she wears, turn in degrees, columns off the middle. Area and row are in units of the sheet.

import { writeFileSync } from 'node:fs';
import { flag, option, run, uri } from './shared.ts';

const args = process.argv.slice(2);
const closer = args.includes('--close'), zoom = Number(option(args, 'close', '1'));
const [w, h] = option(args, 'area', '160,200').split(',').map((x) => Number(x) * zoom), row = option(args, 'row', '440');
const [width, height] = option(args, 'size', '1500x1300').split('x').map(Number), full = flag(args, 'full');
const [out, ...jobs] = args;

await run(async (t) => {
  if (!closer) {
    const p = await t.open(jobs[0], width, height);
    writeFileSync(out, await p.screenshot({ fullPage: full || jobs.length === 1 }));
    return;
  }
  const shots = await Promise.all(jobs.map(async (job) => {
    const [query, turn = '0', col = '0'] = job.split('|');
    const p = await t.open(`turnaround&${query}&at=${turn},${col},${row},${zoom}`, 2576, 1449);
    const shot = await p.screenshot({ clip: { x: 1288 - w / 2, y: 724 - h / 2, width: w, height: h } });
    await p.close();
    return uri(shot);
  }));
  const p = await t.blank();
  await p.setViewportSize({ width: Math.round((w + 4) * jobs.length), height: Math.round(h) });
  await p.setContent(`<body style="margin:0;display:flex;gap:4px;background:#000">${shots.map((s) => `<img src="${s}">`).join('')}</body>`);
  writeFileSync(out, await p.screenshot());
});
