/**
 * On phones the controls sit below the board, so after dealing from them the
 * Table would be off-screen. Scroll it back into view (only on narrow screens).
 */
export function revealTable(): void {
  if (typeof matchMedia !== 'function' || !matchMedia('(max-width: 760px)').matches) return;
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() =>
    document.querySelector('.zone.table')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }),
  );
}
