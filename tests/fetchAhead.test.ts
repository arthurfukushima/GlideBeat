// Songs that are fetched before the first tap, while there is no audio context to decode them.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { audio } from '../src/core/audio.ts';

const get = vi.fn<(url: string) => Promise<Response>>();
const file = () => Promise.resolve(new Response(new Uint8Array(8)));
/** Like the real one, it takes the bytes away from whoever passes them. */
const decodeAudioData = vi.fn(async (bytes: ArrayBuffer) => {
  if (bytes.byteLength !== 8) throw new Error('No bytes');
  structuredClone(bytes, { transfer: [bytes] });
  return {} as AudioBuffer;
});

beforeEach(() => {
  vi.stubGlobal('fetch', get.mockReset().mockImplementation(file));
  decodeAudioData.mockClear();
  audio.ctx = null;
});
afterEach(() => {
  vi.unstubAllGlobals();
  audio.ctx = null;
});
const tap = () => { audio.ctx = { decodeAudioData } as unknown as AudioContext; };

it('uses what was fetched early', async () => {
  audio.fetchAhead('early');
  audio.fetchAhead('early');
  tap();
  await audio.load('early');
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][0]).toMatch(/songs\/early\/audio\.flac$/);
});

it('waits for an early fetch that is still on its way', async () => {
  let arrive!: (r: Response) => void;
  get.mockReturnValueOnce(new Promise((r) => { arrive = r; }));
  audio.fetchAhead('slow');
  tap();
  const job = audio.load('slow');
  arrive(await file());
  await job;
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['an error page', () => Promise.resolve(new Response('', { status: 503 }))],
])('fetches again after %s', async (why, fail) => {
  get.mockImplementationOnce(fail);
  // A rejection that nobody handles would fail this file.
  audio.fetchAhead(why);
  await new Promise((r) => setTimeout(r));
  tap();
  await audio.load(why);
  expect(get).toHaveBeenCalledTimes(2);
});

it('never decodes the same bytes twice', async () => {
  audio.fetchAhead('broken');
  tap();
  decodeAudioData.mockRejectedValueOnce(new Error('Out of memory'));
  await expect(audio.load('broken')).rejects.toThrow('Out of memory');
  await audio.load('broken');
  expect(get).toHaveBeenCalledTimes(2);
});

it('tells when there is still no connection', async () => {
  get.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
  audio.fetchAhead('offline');
  tap();
  await expect(audio.load('offline')).rejects.toThrow('Failed to fetch');
});
