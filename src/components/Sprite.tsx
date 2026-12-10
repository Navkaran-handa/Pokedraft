/**
 * A Pokémon sprite: the animated GIF (female variant when the card is female
 * and one exists). Loaded from the PokeAPI sprite repo and cached by the
 * service worker on first view.
 *
 * Sprites animate by default, even when the OS asks for reduced motion
 * (players asked for GIFs whenever possible). The header's "Still sprites"
 * button switches to a still: GIFs can't be paused, so the first frame is
 * painted onto a canvas instead.
 */
import { useEffect, useRef, useState } from 'react';
import type { Mon } from '../engine/index.ts';
import type { Gender } from '../engine/index.ts';

export function spriteUrl(base: string, mon: Mon, gender: Gender): string {
  return base + (gender === 'F' && mon.sprites.female ? mon.sprites.female : mon.sprites.front);
}

export function Sprite({ base, mon, gender, animate }: { base: string; mon: Mon; gender: Gender; animate: boolean }) {
  const url = spriteUrl(base, mon, gender);
  const still = !animate;
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => setFailed(false), [url]);

  useEffect(() => {
    if (!still || !canvas.current) return;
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
  }, [still, url]);

  if (failed) return <span className="sprite sprite-missing" aria-hidden="true" />;
  return (
    <span className="sprite" aria-hidden="true">
      {still ? (
        <canvas ref={canvas} />
      ) : (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} draggable={false} />
      )}
    </span>
  );
}
