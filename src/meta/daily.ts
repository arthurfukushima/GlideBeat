// Today's song: one of the open songs each day, with bonus gold that grows with every day in a row. Plain rules without
// DOM or saved data.

/** Gold for the first day, what each further day in a row adds, and the most it gets to. */
export const DAILY = { first: 100, more: 25, most: 250 };

/** What is saved about it. Days are numbered by `dayOf`. */
export interface Daily {
  /** The day a song was last picked, and which. */
  day: number;
  song: string;
  /** The last day the bonus was paid, and how many days in a row that made. */
  done: number;
  streak: number;
}
export const noDaily = (): Daily => ({ day: 0, song: '', done: 0, streak: 0 });

/** The calendar day where the player is: the next one starts at their midnight. */
export const dayOf = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000;

/** A run has to be finished, and with a C at least: on Easy, a song can be sat through without a touch. */
export const earnsDaily = (won: boolean, rank: string) => won && rank !== 'D';

/** Whether the bonus of a day has been paid. The day before the last payment counts too, for a player who flew west. */
export const paid = ({ done, streak }: Daily, day: number) => streak > 0 && (day === done || day === done - 1);

/** Days in a row as they stand on a day: none once a whole day has gone by without the song. */
export const streakOn = ({ done, streak }: Daily, day: number) => (Math.abs(day - done) <= 1 ? streak : 0);

export const bonusFor = (streak: number) => Math.min(DAILY.most, DAILY.first + DAILY.more * (streak - 1));

/** The day's pick out of the open songs: they take turns, and it is never the same as last time. It stays for the day. */
export function pickSong(daily: Daily, day: number, open: string[]): Daily {
  if (daily.day === day && open.includes(daily.song)) return daily;
  let i = day % open.length;
  if (open[i] === daily.song) i = (i + 1) % open.length;
  return { ...daily, day, song: open[i] };
}
