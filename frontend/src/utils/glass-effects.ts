// src/utils/glass-effects.ts
// Shared utilities: card tilt parallax + stat counter animation.

/**
 * Attach subtle 3D tilt effect to a card element.
 * Call once per card element on mount.
 * Returns a cleanup function.
 */
export function attachCardTilt(el: HTMLElement): () => void {
  const maxDeg = 2.5;

  const handleMove = (e: MouseEvent) => {
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;   // -0.5 to 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(1000px) rotateX(${-y * maxDeg}deg) rotateY(${x * maxDeg}deg)`;
  };

  const handleLeave = () => {
    el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
  };

  el.style.transition = 'transform 0.4s ease';
  el.addEventListener('mousemove', handleMove);
  el.addEventListener('mouseleave', handleLeave);

  return () => {
    el.removeEventListener('mousemove', handleMove);
    el.removeEventListener('mouseleave', handleLeave);
  };
}

/**
 * Animate a number counter from 0 to target value.
 * Works with elements that have `data-counter="<number>"`.
 */
export function animateCounter(el: HTMLElement, targetValue: number, duration = 800): void {
  const start = performance.now();

  const step = (now: number) => {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    // Ease-out cubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(eased * targetValue);
    el.textContent = current.toString();
    if (progress < 1) requestAnimationFrame(step);
    else el.textContent = targetValue.toString();
  };

  requestAnimationFrame(step);
}

/**
 * Initialize all stat counters on the page.
 * Call after mount. Finds elements with [data-counter-value].
 */
export function initCounters(container: HTMLElement | null): void {
  if (!container) return;
  const els = container.querySelectorAll<HTMLElement>('[data-counter-value]');
  els.forEach(el => {
    const val = parseInt(el.getAttribute('data-counter-value') || '0', 10);
    if (!isNaN(val) && val > 0) {
      animateCounter(el, val);
    }
  });
}

/**
 * Initialize card tilt effect on all .card and .stat-card elements.
 * Returns a cleanup function.
 */
export function initCardTilts(container: HTMLElement | null): () => void {
  if (!container) return () => {};
  const cards = container.querySelectorAll<HTMLElement>('.card, .stat-card');
  const cleanups: (() => void)[] = [];
  cards.forEach(card => {
    cleanups.push(attachCardTilt(card));
  });
  return () => cleanups.forEach(fn => fn());
}
