/** Everything in the menus that scrolls. */
const LISTS = '.songs, .rack, .settings .list, .levelup .card';
/** Up to here a press is still a click. In px. */
const SLACK = 6;
/** How fast a list may glide at first, in px per ms. */
const FASTEST = 3;

/** Lets a mouse drag the lists in `root`, with a glide at the end, as a finger does. Touch and pen scroll by themselves. */
export function dragScroll(root: HTMLElement) {
  let hold: { id: number; list: HTMLElement; side: 'scrollTop' | 'scrollLeft'; from: number; at: number; speed: number; last: number; time: number; moved: boolean } | null = null;
  let glide = 0;
  /** Set for the click that ends a drag. */
  let swallow = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const stop = () => cancelAnimationFrame(glide);
  const place = (e: PointerEvent, side: string) => (side === 'scrollLeft' ? e.clientX : e.clientY);

  root.addEventListener('pointerdown', (e) => {
    stop();
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const target = e.target as HTMLElement, list = target.closest<HTMLElement>(LISTS);
    if (!list || target.closest('input[type=range], select')) return;
    const side = list.matches('.rack') ? 'scrollLeft' : 'scrollTop';
    if (side === 'scrollLeft' ? list.scrollWidth <= list.clientWidth : list.scrollHeight <= list.clientHeight) return;
    const at = place(e, side);
    hold = { id: e.pointerId, list, side, from: list[side] + at, at, speed: 0, last: at, time: e.timeStamp, moved: false };
  });

  addEventListener('pointermove', (e) => {
    if (hold?.id !== e.pointerId) return;
    // Released outside of the window.
    if (!(e.buttons & 1)) return end(e);
    const { list, side } = hold, now = place(e, side);
    if (!hold.moved) {
      if (Math.abs(now - hold.at) <= SLACK) return;
      hold.moved = true;
      if (list.isConnected) list.setPointerCapture(e.pointerId);
      root.classList.add('dragging');
    }
    list[side] = hold.from - now;
    const dt = e.timeStamp - hold.time;
    if (dt <= 0) return;
    hold.speed += ((hold.last - now) / dt - hold.speed) * Math.min(1, dt / 40);
    hold.last = now;
    hold.time = e.timeStamp;
  });

  const end = (e: PointerEvent) => {
    if (hold?.id !== e.pointerId) return;
    const { list, side, moved, speed, time } = hold;
    hold = null;
    if (!moved) return;
    root.classList.remove('dragging');
    if (e.type === 'pointerup') {
      swallow = true;
      setTimeout(() => { swallow = false; });
      // Somebody who holds still before letting go wants the list to stay there.
      if (e.timeStamp - time < 80 && !still.matches) coast(list, side, speed);
    }
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  /** `speed` in px per ms. */
  const coast = (list: HTMLElement, side: 'scrollTop' | 'scrollLeft', speed: number) => {
    // The browser rounds the scroll position, so the exact one is kept here.
    let at = list[side], left = at, before = performance.now();
    speed = Math.max(-FASTEST, Math.min(FASTEST, speed));
    const step = (now: number) => {
      // Something else has scrolled the list, or it is gone.
      if (!list.isConnected || Math.abs(list[side] - left) > 1) return;
      const dt = Math.max(0, now - before);
      before = now;
      at += speed * dt;
      speed *= Math.exp(-dt / 300);
      list[side] = at;
      left = list[side];
      if (Math.abs(speed) > 0.02 && Math.abs(left - at) < 2) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };
  root.addEventListener('wheel', stop, { passive: true });

  // The next press is a new click, even if the timer above is late.
  addEventListener('pointerdown', () => { swallow = false; }, { capture: true });
  addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true });
}

/** Lets a slider follow a finger wherever it goes. By themselves, browsers let go of a drag that starts too steep, or want it to start on the knob. */
export function dragSliders(root: HTMLElement) {
  let held: { id: number; el: HTMLInputElement } | null = null;
  const follow = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const { el } = held, r = el.getBoundingClientRect(), knob = parseFloat(getComputedStyle(el).getPropertyValue('--knob'));
    const u = Math.max(0, Math.min(1, (e.clientX - r.left - knob / 2) / (r.width - knob))), before = el.value;
    el.value = String(Number(el.min) + u * (Number(el.max) - Number(el.min)));
    if (el.value !== before) el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  root.addEventListener('pointerdown', (e) => {
    const el = e.target as HTMLInputElement;
    if (held || e.pointerType === 'mouse' || !el.matches('input[type=range]')) return;
    held = { id: e.pointerId, el };
    follow(e);
  });
  addEventListener('pointermove', follow);
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (held?.id === e.pointerId) held = null; });
}
