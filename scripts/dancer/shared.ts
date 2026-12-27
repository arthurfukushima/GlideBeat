// What the dancer's checking tools share: a browser on the dev pages, the model sheets, and pictures as pixels (needs ffmpeg).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { createServer, type InlineConfig } from 'vite';
import sheets from '../../art/dancer/sheets.json' with { type: 'json' };

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export type View = 'front' | 'side' | 'back';
export const VIEWS: View[] = ['front', 'side', 'back'];
/** Middle of each view on sheet.jpg. Its pixels are the model's units. */
export const MIDDLE: Record<View, number> = { front: 350, side: 1290, back: 1731 };
export const CHIN = 439;
type Drawing = { page: string; rows: number[] } & Record<View, number[]>;
export interface Sheet { file: string; width: number; scale: number; greyBelow?: number; guides?: number; box: Record<View, number[]>; drawings: Record<string, Drawing> }
export const SHEETS = sheets as unknown as Record<string, Sheet>;
export const sheetPath = (s: Sheet) => `${ROOT}art/dancer/${s.file}`;

export function sheetOf(name: string): Sheet {
  if (!SHEETS[name]?.file) throw new Error(`no sheet "${name}" in art/dancer/sheets.json`);
  return SHEETS[name];
}

export interface Tools {
  /** Opens a dev page by its query and waits until it has drawn. */
  open(query: string, width: number, height: number): Promise<Page>;
  /** An empty page, for putting pictures together. */
  blank(): Promise<Page>;
}

/** Runs a job with a dev server and a browser of its own, and ends the program afterwards. */
export async function run(job: (t: Tools) => Promise<void>, config: InlineConfig = {}) {
  // A browser that hangs would otherwise keep the computer busy for good.
  setTimeout(() => { console.error('gave up after three minutes'); process.exit(1); }, 180_000).unref();
  const server = await createServer({ root: ROOT, logLevel: 'error', ...config, server: { port: 0, hmr: false, ...config.server } });
  await server.listen();
  const base = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', args: ['--enable-gpu'] });
  let failed = false;
  try {
    await job({
      async open(query, width, height) {
        const p = await browser.newPage({ viewport: { width, height } });
        p.on('pageerror', (e) => console.error(`${query}: ${e.message}`));
        p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) console.error(`${query}: ${m.text().slice(0, 500)}`); });
        await p.goto(`${base}dev-poses.html?${query}`);
        await p.waitForFunction(() => document.title === 'ready', undefined, { timeout: 60_000 });
        return p;
      },
      blank: () => browser.newPage(),
    });
  } catch (e) {
    console.error(e);
    failed = true;
  }
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 3000))]);
  process.exit(failed ? 1 : 0);
}

/** The model as its sheet shows it, 2576 x 1449 pixels, one pixel to a unit. */
export async function turnaround(t: Tools, page: string) {
  const p = await t.open(`turnaround&${page}`, 2576, 1449);
  const shot = await p.screenshot();
  await p.close();
  return shot;
}

export interface Picture { w: number; h: number; d: Buffer }
/** A picture as rows of red, green and blue. `width` scales it. */
export function pixels(from: string | Buffer, width?: number, format = 'rgb24', filter = ''): Picture {
  const file = typeof from === 'string' ? from : '-', input = typeof from === 'string' ? undefined : from;
  const head = input ?? readFileSync(file);
  const size = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', '-'], { input: head }).toString().trim().split(',').map(Number);
  const w = width ?? size[0], h = Math.round((size[1] * w) / size[0]);
  const d = execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${w}:${h}${filter}`, '-f', 'rawvideo', '-pix_fmt', format, '-'], { input: head, maxBuffer: 1 << 28 });
  return { w, h, d };
}
export const uri = (b: Buffer, type = 'png') => `data:image/${type};base64,${b.toString('base64')}`;

/** Takes `--name value` out of the arguments. */
export function option(args: string[], name: string, or: string) {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
}
export function flag(args: string[], name: string) {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
}
