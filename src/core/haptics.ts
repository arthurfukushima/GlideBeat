// Vibration, on phones that can. iPhones can't.

import type { Judge } from '../game/scoring.ts';
import { save } from './store.ts';

/**
 * Milliseconds: on, off, on. Many phones can't play less than about 10.
 * A new one cuts off the one before, and on Hard notes come every 190 ms, so all of them stay well below that.
 */
const LENGTHS = {
  tap: 12,
  perfect: 18,
  heavy: 30,
  miss: [24, 50, 24],
};
export type Buzz = keyof typeof LENGTHS;

/** What a judged note feels like: the end of a drag and a flick are the heavy ones. */
export const feelOf = (part: 'tap' | 'head' | 'tail' | 'flick', judge: Judge): Buzz =>
  judge === 'miss' ? 'miss' : part === 'flick' || part === 'tail' ? 'heavy' : judge === 'perfect' ? 'perfect' : 'tap';

/** Browsers on computers have the function too, but nothing that could shake. */
export const canBuzz = () => typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function buzz(kind: Buzz) {
  if (save.settings.vibration && canBuzz()) navigator.vibrate(LENGTHS[kind]);
}

/** Ends what is still running. */
export function stopBuzz() {
  if (save.settings.vibration && canBuzz()) navigator.vibrate(0);
}
