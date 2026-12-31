// A replay has to end exactly like the run, whatever frames it is drawn with: a video of a run says what the results say.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Chart, DIFFICULTIES, type DuoFile, type Hands, type SongFile } from '../src/charts/types.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { type Layout, makeLayout, toPx } from '../src/game/layout.ts';
import { GameLogic } from '../src/game/logic.ts';
import { bossHp } from '../src/game/scoring.ts';
import { LoggedLogic, Replay } from '../src/share/replay.ts';
import { SONGS } from '../src/songs/index.ts';

const PHONE = makeLayout(390, 844, false, 34, 1, 'street');
/** Frames that never come on time, the same every time. */
const jitter = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Everything the results show. */
const outcome = ({ board, failed, finished, judgements }: GameLogic) => JSON.stringify({ ...board, rank: board.rank, accuracy: board.accuracy, boss: bossHp(board, judgements), failed, finished });

/** `until`: when the player gives up. */
interface Way { mode?: BotMode; until?: number; hands?: Hands; layout?: Layout; pauses?: number[]; from?: number; noFail?: boolean; resize?: { at: number; to: Layout } }

/** Plays a map with touches between the frames, and pauses that go back a second like those of the game. */
function play(c: Chart, { mode = 'sloppy', until = Infinity, hands = 1, layout = PHONE, pauses = [], from = 0, noFail = true, resize }: Way = {}) {
  const events: string[] = [], logic: LoggedLogic = new LoggedLogic(c, layout, (e) => events.push(e.k + logic.time), { noFail, fight: true }), next = jitter(c.notes.length + 7);
  if (from) logic.skipTo(from + 0.5);
  const bots = hands === 2 ? [new Bot(logic, mode, 0), new Bot(logic, mode, 1)] : [new Bot(logic, mode)], end = c.notes.at(-1)!.end + 0.45;
  const waiting = [...pauses];
  for (let t = from - 2.4; !logic.failed;) {
    // Some touches come before the frame, some after, and some a little late.
    if (t < until) bots.forEach((bot, id) => {
      const at = t - next() * 0.01;
      for (const a of bot.step(at)) {
        if (a.k === 'up') logic.up(id, at);
        else logic[a.k](id, at, a.x, a.y);
      }
    });
    // Somebody who can't wait after a pause: the song is back a second, and so are these.
    if (t < logic.time - 0.1 && next() < 0.3) {
      const { n } = logic.notes.find((l) => l.state === 'idle') ?? logic.notes[0], [x, y] = toPx(logic.layout, n.x, n.y);
      logic.down(9, t, x, y);
      logic.up(9, t + 0.001);
    }
    if (resize && t > resize.at) logic.layout = resize.to;
    logic.update(t);
    if (logic.finished && t > end) break;
    if (t > waiting[0]) {
      waiting.shift();
      logic.releaseAll();
      logic.releaseAll(t + 0.9);
      t -= 1;
    }
    t += 0.004 + next() * 0.03;
  }
  return { logic, events };
}

function replay(c: Chart, log: LoggedLogic['log'], { layout = PHONE, noFail = true, from = 0 } = {}, step = 1 / 30) {
  const events: string[] = [], logic: GameLogic = new GameLogic(c, layout, (e) => events.push(e.k + logic.time), { noFail, fight: true }), again = new Replay(log, layout);
  let t = from - 2.4;
  for (; !again.over && t < 400; t += step) {
    again.feed(logic, t);
    if (logic.time > t) throw new Error('The replay is ahead of its song');
  }
  return { logic, events, t };
}

const load = (id: string, hands: Hands) => (JSON.parse(readFileSync(`public/songs/${id}/${hands === 2 ? 'duo' : 'chart'}.json`, 'utf8')) as SongFile | DuoFile).charts;
const MAPS = SONGS.flatMap((s) => ([1, 2] as const).flatMap((hands) => DIFFICULTIES.map((d) => ({ name: `${s.id} ${d}${hands === 2 ? ' duo' : ''}`, hands, c: load(s.id, hands)[d]! }))));
const HARD = load('the-crooked-crown', 1).hard!;

describe.each(MAPS)('$name', ({ hands, c }) => {
  const layout = makeLayout(390, 844, false, 34, hands, 'street');
  it('ends the same, with a pause on the way', () => {
    const middle = c.notes[c.notes.length >> 1].t, run = play(c, { hands, layout, pauses: [middle, middle + 0.4, middle + 9] });
    expect(run.logic.board.counts.great + run.logic.board.counts.good).toBeGreaterThan(3);
    for (const step of [1 / 30, 1 / 47]) {
      const again = replay(c, run.logic.log, { layout }, step);
      expect(outcome(again.logic)).toBe(outcome(run.logic));
      expect(again.events).toEqual(run.events);
    }
  });
});

describe('a replay', () => {
  it('ends the same for a run that was lost', () => {
    for (const until of [0, 50]) {
      const run = play(HARD, { mode: 'perfect', until, noFail: false });
      expect(run.logic.failed).toBe(true);
      expect(outcome(replay(HARD, run.logic.log, { noFail: false }).logic)).toBe(outcome(run.logic));
    }
  });
  it('ends the same against a boss who is still standing', () => {
    const run = play(HARD, { mode: 'none' }), { board, judgements } = run.logic;
    expect(bossHp(board, judgements)).toBeGreaterThan(0);
    expect(outcome(replay(HARD, run.logic.log).logic)).toBe(outcome(run.logic));
  });
  it('ends the same when it starts in the middle', () => {
    const run = play(HARD, { from: 80, pauses: [100] });
    expect(run.logic.judgements).toBeLessThan(run.logic.totalJudgements);
    expect(outcome(replay(HARD, run.logic.log, { from: 80 }).logic)).toBe(outcome(run.logic));
  });
  it('goes by the window of the run, not by the one it is drawn in', () => {
    const wide = makeLayout(844, 390, false, 0, 1, 'street'), run = play(HARD, { resize: { at: 60, to: wide } });
    for (const layout of [PHONE, wide, makeLayout(320, 568, false, 0, 1, 'dance')]) {
      const again = replay(HARD, run.logic.log, { layout });
      expect(outcome(again.logic)).toBe(outcome(run.logic));
      expect(again.logic.layout).toBe(layout);
    }
  });
  it('plays straight through a pause', () => {
    const run = play(HARD, { pauses: [40, 80, 120] }), times = run.logic.log.flatMap((c) => ('t' in c ? c.t : []));
    expect(times.some((t, i) => i && t < times[i - 1] - 0.5)).toBe(true);
    expect(replay(HARD, run.logic.log).t).toBeLessThan(Math.max(...times) + 0.1);
  });
  it('passes the touches on, for the line behind the thumb', () => {
    const run = play(HARD), seen: boolean[] = [], again = new Replay(run.logic.log, PHONE);
    again.feed(new GameLogic(HARD, PHONE, () => {}, { noFail: true, fight: true }), Infinity, (_id, _x, _y, down) => seen.push(down));
    expect(seen.filter((x) => x).length).toBe(run.logic.log.filter((c) => c.k === 'down').length);
    expect(seen.length).toBeGreaterThan(HARD.notes.length);
  });
});
