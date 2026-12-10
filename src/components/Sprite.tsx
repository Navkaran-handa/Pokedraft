/**
 * A Pokémon sprite: the animated GIF (female variant when the card is female
 * and one exists). Loaded from the PokeAPI sprite repo and cached by the
 * service worker on first view.
 *
 * Reduced motion: GIFs can't be paused, so the first frame is painted onto a
 * canvas and the GIF itself isn't shown.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Mon } from '../engine/index.ts';
import type { Gender } from '../engine/index.ts';

const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const subscribe = (cb: () => void) => {
  motionQuery?.addEventListener('change', cb);
  return () => motionQuery?.removeEventListener('change', cb);
};
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => !!motionQuery?.matches, () => false);

export function spriteUrl(base: string, mon: Mon, gender: Gender): string {
  return base + (gender === 'F' && mon.sprites.female ? mon.sprites.female : mon.sprites.front);
}

export function Sprite({ base, mon, gender }: { base: string; mon: Mon; gender: Gender }) {
  const url = spriteUrl(base, mon, gender);
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => setFailed(false), [url]);

  useEffect(() => {
    if (!reduced || !canvas.current) return;
    const img = new Image();
    img.onload = () => {
      const c = canvas.current;
      if (!c) return;
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')?.drawImage(img, 0, 0);
    };
    img.onerror = () => setFailed(true);
    img.src = url;
  }, [reduced, url]);

  if (failed) return <span className="sprite sprite-missing" aria-hidden="true" />;
  return (
    <span className="sprite" aria-hidden="true">
      {reduced ? (
        <canvas ref={canvas} />
      ) : (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} draggable={false} />
      )}
    </span>
  );
}
