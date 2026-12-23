import { describe, expect, it } from 'vitest';
import { cleanStyle, DEFAULT_STYLE, isUnlocked, type Item, SLOTS, WARDROBE, worn } from '../src/dancer/wardrobe.ts';
import { STYLE_TABS } from '../src/ui/screens.ts';

describe('wardrobe', () => {
  it.each(SLOTS)('%s has unique, unlocked items and a default', (slot) => {
    const items = WARDROBE[slot] as Item[];
    const ids = items.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_STYLE[slot]);
    expect(ids.every((id) => isUnlocked(slot, id))).toBe(true);
    expect(items.every((x) => x.name)).toBe(true);
  });
  it('offers every slot on the style screen exactly once', () => {
    expect(STYLE_TABS.flatMap((t) => t.slots.map(([s]) => s)).sort()).toEqual([...SLOTS].sort());
  });
  it('finds the worn item', () => {
    expect(worn({ ...DEFAULT_STYLE, hair: 'bob' }, 'hair').name).toBe('Bob');
  });
});

describe('saved styles', () => {
  it.each([undefined, null, 'bob', 7, [], {}])('falls back to the default look for %j', (raw) => {
    expect(cleanStyle(raw)).toEqual(DEFAULT_STYLE);
  });
  it('keeps good choices and repairs the rest', () => {
    expect(cleanStyle({ hair: 'bob', top: 'gone', shoes: 3, extra: 'x' })).toEqual({ ...DEFAULT_STYLE, hair: 'bob' });
  });
  it('never hands out the shared default object', () => {
    expect(cleanStyle(undefined)).not.toBe(DEFAULT_STYLE);
  });
});
