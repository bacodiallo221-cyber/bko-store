'use client';
import { useEffect } from 'react';
import { dominantColor, paletteFrom, paletteCss } from '@/lib/palette';

// Effets de la page de vente : apparition douce des sections au défilement, et couleurs tirées de la photo
// quand le vendeur n'a pas choisi de couleur (la page s'accorde toute seule au produit).
export default function LandingFx({ auto, image }: { auto: boolean; image?: string | null }) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-rv]'));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || !image) return;
    let off = false;
    dominantColor(image).then((c) => {
      const p = paletteFrom(c); if (off || !p) return;
      const root = document.querySelector<HTMLElement>('.lp'); if (!root) return;
      paletteCss(p).split(';').forEach((kv) => { const [k, v] = kv.split(':'); if (k && v) root.style.setProperty(k, v); });
      root.classList.add('lp-tinted');
    });
    return () => { off = true; };
  }, [auto, image]);
  return null;
}
