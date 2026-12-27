// Shows that a change left the rest of her alone: test pages as they are now, compared pixel by pixel with those of an earlier commit.
//   node scripts/dancer/same.ts <commit> <folder> "turnaround"  "only=groove,kick&yaw=50"  "turnaround => turnaround&wear=none"
//     Use => when the earlier commit needs another address. Writes both pictures and the changed pixels to the folder.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { pixels, ROOT, run } from './shared.ts';

const [commit, folder, ...jobs] = process.argv.slice(2);
const old = mkdtempSync(join(tmpdir(), 'dancer-'));
process.on('exit', () => rmSync(old, { recursive: true, force: true }));
execFileSync('git', ['archive', '--format=tar', '-o', join(old, 'old.tar'), commit, 'src', 'art', 'dev-poses.html'], { cwd: ROOT });
execFileSync('tar', ['-xf', 'old.tar'], { cwd: old });
mkdirSync(folder, { recursive: true });

await run(async (t) => {
  // The earlier version uses the packages installed here.
  const three = `${ROOT}node_modules/three/`;
  const before = await createServer({
    root: old, configFile: false, logLevel: 'error', cacheDir: join(old, '.vite'), server: { port: 0, hmr: false, fs: { strict: false } },
    resolve: { alias: [{ find: /^three\/addons\//, replacement: `${three}examples/jsm/` }, { find: /^three$/, replacement: `${three}build/three.module.js` }] },
  });
  await before.listen();
  const base = before.resolvedUrls!.local[0];
  for (const [n, job] of jobs.entries()) {
    const [was, now = was] = job.split('=>').map((x) => x.trim());
    const p = await t.open(now, 2576, 1449), b = await p.screenshot();
    await p.goto(`${base}dev-poses.html?${was}`);
    await p.waitForFunction(() => document.title === 'ready', undefined, { timeout: 60_000 });
    const a = await p.screenshot(), [x, y] = [pixels(a), pixels(b)], marks = Buffer.alloc(x.w * x.h * 3, 255);
    let some = 0, much = 0;
    for (let i = 0; i < x.w * x.h; i++) {
      const d = Math.max(...[0, 1, 2].map((c) => Math.abs(x.d[i * 3 + c] - y.d[i * 3 + c])));
      if (d > 8) { some++; marks[i * 3 + 1] = marks[i * 3 + 2] = d > 60 ? 0 : 150; }
      if (d > 60) much++;
    }
    const share = (v: number) => `${((100 * v) / (x.w * x.h)).toFixed(3)}%`;
    console.log(`${now}: ${share(some)} of the pixels changed, ${share(much)} by a lot`);
    writeFileSync(join(folder, `${n}-before.png`), a);
    writeFileSync(join(folder, `${n}-now.png`), b);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${x.w}x${x.h}`, '-i', '-', join(folder, `${n}-changed.png`)], { input: marks });
    await p.close();
  }
  await before.close();
});
