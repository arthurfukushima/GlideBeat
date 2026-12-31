// "Beat my score" links: there and back, and everything somebody could put in one by accident or on purpose.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type DuoFile, type SongFile } from '../src/charts/types.ts';
import { challengeLink, MOST, readChallenge, verdict, withoutChallenge } from '../src/meta/challenge.ts';
import { SONGS } from '../src/songs/index.ts';

const IDS = SONGS.map((s) => s.id);
const PAGE = 'https://arthurfukushima.github.io/GlideBeat/';
const read = (value: string) => readChallenge(`?beat=${value}`, IDS);

describe('a link', () => {
  it('says what it was made from', () => {
    for (const song of IDS) for (const mode of ['dance', 'street', 'boss'] as const) for (const diff of DIFFICULTIES) for (const score of [0, 1, 123456, MOST]) {
      const c = { song, mode, diff, score }, link = challengeLink(PAGE, c);
      expect(readChallenge(new URL(link).search, IDS)).toEqual(c);
      expect(encodeURI(link)).toBe(link);
    }
  });
  it('works next to other parts of the address', () => {
    expect(readChallenge('?utm_source=chat&beat=gold-shoes.street.hard.5&hands=2', IDS)?.score).toBe(5);
    expect(readChallenge('?beat=gold-shoes%2Estreet%2Ehard%2E5&fbclid=x', IDS)?.score).toBe(5);
  });
  it('has room for the best run there is', () => {
    const best = (n: number, ticks: number) => n * 1200 + ticks * 40;
    const all = IDS.flatMap((id) => ['chart', 'duo'].flatMap((file) => DIFFICULTIES.map((d) => (JSON.parse(readFileSync(`public/songs/${id}/${file}.json`, 'utf8')) as SongFile | DuoFile).charts[d]!)));
    for (const { bpm, notes } of all) expect(best(notes.length * 2, notes.reduce((s, n) => s + ((n.end - n.t) * bpm) / 30, 0))).toBeLessThan(MOST);
  });
});

describe('a broken or hostile link', () => {
  it.each([
    '', '.', '...', 'gold-shoes', 'gold-shoes.street.hard', 'gold-shoes.street.hard.', 'gold-shoes.street.hard.5.6', '.street.hard.5', 'gold-shoes..hard.5',
    'warm-up.street.easy.5', 'menu.street.easy.5', 'no-such-song.street.hard.5', 'Gold-Shoes.street.hard.5', ' gold-shoes.street.hard.5',
    'gold-shoes.Street.hard.5', 'gold-shoes.war.hard.5', 'gold-shoes.street.extreme.5', 'gold-shoes.hard.street.5',
    'gold-shoes.street.hard.-5', 'gold-shoes.street.hard.%2B5', 'gold-shoes.street.hard.5e3', 'gold-shoes.street.hard.0x10', 'gold-shoes.street.hard.NaN', 'gold-shoes.street.hard.Infinity',
    'gold-shoes.street.hard. 5', 'gold-shoes.street.hard.5%20', 'gold-shoes.street.hard.5%0A', 'gold-shoes.street.hard.%D9%A5', 'gold-shoes.street.hard.1,000',
    `gold-shoes.street.hard.${MOST + 1}`, `gold-shoes.street.hard.${'9'.repeat(400)}`,
    '__proto__.street.hard.5', 'constructor.street.hard.5', 'gold-shoes.toString.hard.5', 'gold-shoes.street.__proto__.5', 'gold-shoes.street.length.5',
    '%3Cimg%20src=x%20onerror=alert(1)%3E.street.hard.5', 'gold-shoes.street.hard.%3Cscript%3Ealert(1)%3C/script%3E', 'gold-shoes.%22%3E%3Csvg%20onload=alert(1)%3E.hard.5',
    '..%2F..%2Fsecret.street.hard.5', '%', '%E0%A4%A', '%00', 'gold-shoes.street.hard.5%00',
  ])('counts as none: %s', (value) => expect(read(value)).toBeNull());
  it('counts as none without a query at all', () => {
    for (const query of ['', '?', '?beat', '?beat=', '?BEAT=gold-shoes.street.hard.5', '?song=gold-shoes']) expect(readChallenge(query, IDS)).toBeNull();
  });
  it('goes by the first of two, like the browser does', () => {
    expect(readChallenge('?beat=x&beat=gold-shoes.street.hard.5', IDS)).toBeNull();
  });
});

it('leaves the address without losing the rest of it', () => {
  expect(withoutChallenge(`${PAGE}?beat=gold-shoes.street.hard.5`)).toBe(PAGE);
  expect(withoutChallenge(`${PAGE}?hands=2&beat=a&beat=b&mode=boss#top`)).toBe(`${PAGE}?hands=2&mode=boss#top`);
});

it('is beaten by one more point, not by the same score', () => {
  expect(verdict(1501, 1000)).toEqual({ beaten: true, text: 'Challenge beaten by 501' });
  expect(verdict(10_000, 12_345)).toEqual({ beaten: false, text: '2,345 short of 12,345' });
  expect(verdict(1000, 1000).beaten).toBe(false);
});
