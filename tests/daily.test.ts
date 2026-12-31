// Today's song: which one it is, what it pays, and how the days in a row are counted.

import { beforeEach, describe, expect, it } from 'vitest';
import { dailySong, finishDaily, restore, save } from '../src/core/store.ts';
import { bonusFor, DAILY, dayOf, earnsDaily, noDaily, paid, pickSong, streakOn } from '../src/meta/daily.ts';
import { rewardOf, type Run, xpFor } from '../src/meta/progress.ts';
import { SONGS } from '../src/songs/index.ts';

const run: Run = { mode: 'street', difficulty: 'normal', kos: 190, coins: 230, accuracy: 0.9, rank: 'A', fullCombo: false, won: true };
const ids = SONGS.map((s) => s.id);

describe('a day', () => {
  it('starts at local midnight and follows the calendar', () => {
    expect(dayOf(new Date(2026, 11, 31, 0, 0))).toBe(dayOf(new Date(2026, 11, 31, 23, 59)));
    expect(dayOf(new Date(2027, 0, 1, 0, 0))).toBe(dayOf(new Date(2026, 11, 31, 23, 59)) + 1);
    // Days with 23 or 25 hours, wherever the clocks are turned then.
    for (let d = 1; d < 366; d++) expect(dayOf(new Date(2027, 0, d + 1)) - dayOf(new Date(2027, 0, d))).toBe(1);
  });
});

describe('the song of the day', () => {
  const open = ['a', 'b', 'c'];

  it('takes turns and stays for the day, even when more songs open', () => {
    let daily = noDaily();
    const songs = [100, 101, 102, 103].map((day) => (daily = pickSong(daily, day, open)).song);
    expect(songs).toEqual(['b', 'c', 'a', 'b']);
    expect(pickSong(daily, 103, [...open, 'd'])).toBe(daily);
  });

  it('is never the one of the last time', () => {
    for (let day = 0; day < 60; day++) {
      const more = ids.slice(0, 3 + (day % 11));
      const before = pickSong(noDaily(), day, ids.slice(0, 3));
      expect(pickSong(before, day + 1, more).song).not.toBe(before.song);
    }
  });

  beforeEach(() => void Object.assign(save, restore({})));

  it('is one that the player can play', () => {
    for (let day = 0; day < 30; day++) expect(ids.slice(0, 3)).toContain(dailySong(ids, day));
    save.xp = xpFor(16);
    expect(new Set(Array.from({ length: 30 }, (_, day) => dailySong(ids, 100 + day))).size).toBe(ids.length);
  });
});

describe('the bonus', () => {
  beforeEach(() => void Object.assign(save, restore({})));

  it('takes a finished song and a C', () => {
    expect([earnsDaily(true, 'C'), earnsDaily(true, 'SS'), earnsDaily(true, 'D'), earnsDaily(false, 'A')]).toEqual([true, true, false, false]);
  });

  it('grows with every day in a row, up to a most', () => {
    expect([1, 2, 3, 7, 8, 100].map(bonusFor)).toEqual([100, 125, 150, 250, 250, DAILY.most]);
  });

  it('is paid once a day, and the days in a row end after a day without', () => {
    expect([finishDaily(200), finishDaily(200), finishDaily(201), finishDaily(202)]).toEqual([1, 0, 2, 3]);
    expect([paid(save.daily, 202), streakOn(save.daily, 202)]).toEqual([true, 3]);
    // The next day it can be kept, and the one after that it is gone.
    expect([paid(save.daily, 203), streakOn(save.daily, 203), streakOn(save.daily, 204)]).toEqual([false, 3, 0]);
    expect(finishDaily(204)).toBe(1);
  });

  it('is not paid twice by setting the clock back a day, and starts again after a clock that was far ahead', () => {
    finishDaily(300);
    finishDaily(301);
    expect([finishDaily(300), save.daily.done, save.daily.streak]).toEqual([0, 301, 2]);
    expect(finishDaily(250)).toBe(1);
  });

  it('is a line of the reward of a run that was finished', () => {
    expect(rewardOf({ ...run, daily: 3 }).lines.at(-1)).toEqual({ label: 'Daily song, day 3', xp: 0, gold: 150 });
    for (const none of [{ daily: 0 }, { daily: 3, won: false }]) expect(rewardOf({ ...run, ...none }).lines.map((l) => l.label)).not.toContain('Daily song, day 3');
  });

  it('is kept with the saved data, and old saves have no days yet', () => {
    expect(restore({ defaults: 2 }).daily).toEqual(noDaily());
    const daily = { day: 301, song: 'gold-shoes', done: 301, streak: 4 };
    expect(restore(JSON.parse(JSON.stringify({ defaults: 2, daily }))).daily).toEqual(daily);
    expect(restore({ daily: { day: 'x', song: 7, done: -3, streak: null } as never }).daily).toEqual(noDaily());
  });
});
