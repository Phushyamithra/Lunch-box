import { useRef, type TouchEvent } from 'react';

const MIN_DISTANCE = 70;
const MAX_TIME_MS = 900;

/** A sideways flick: left goes to the next day, right to the previous one. */
export function swipeDirection(dx: number, dy: number, ms: number): 'next' | 'previous' | null {
  if (ms > MAX_TIME_MS || Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.8) return null;
  return dx < 0 ? 'next' : 'previous';
}

/** Touches that belong to something else: text boxes, sliders, and rows that scroll sideways themselves. */
function ownsGesture(target: EventTarget | null, root: HTMLElement): boolean {
  // Dialogs and sheets render elsewhere in the page but still bubble here: leave them alone.
  if (!(target instanceof Node) || !root.contains(target)) return true;
  for (let el = target as HTMLElement | null; el && el !== root; el = el.parentElement) {
    if (el.matches('input, textarea, select, [role="slider"], [contenteditable="true"], [data-no-day-swipe]')) return true;
    if (el.scrollWidth > el.clientWidth + 2) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return false;
}

/** Touch handlers for a day page: swipe left for the next day, right for the previous one. */
export function useDaySwipe(onSwipe: (direction: 'next' | 'previous') => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      const p = e.touches[0];
      start.current = e.touches.length === 1 && p && !ownsGesture(e.target, e.currentTarget) ? { x: p.clientX, y: p.clientY, t: Date.now() } : null;
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const s = start.current;
      const p = e.changedTouches[0];
      start.current = null;
      if (!s || !p) return;
      const dir = swipeDirection(p.clientX - s.x, p.clientY - s.y, Date.now() - s.t);
      if (dir) onSwipe(dir);
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}
