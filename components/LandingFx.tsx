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
  // Le texte d'ouverture s'allume mot à mot pendant la lecture ; sur ordinateur, la photo suit un peu la souris.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.querySelector<HTMLElement>('.lp'); if (!root) return; const lit = Array.from(root.querySelectorAll<HTMLElement>('.lp-lit')); root.classList.add('fx');
    let raf = 0; const draw = () => { raf = 0; const H = innerHeight; for (const p of lit) { const b = p.getBoundingClientRect(); if (b.bottom < -80 || b.top > H + 80) continue; const w = p.children; const k = Math.min(1, Math.max(0, (H * 0.86 - b.top) / (H * 0.42 + b.height * 0.5))); const n = k * w.length; for (let i = 0; i < w.length; i++) w[i].classList.toggle('on', i < n); } };
    const on = () => { if (!raf) raf = requestAnimationFrame(draw); }; draw(); addEventListener('scroll', on, { passive: true }); addEventListener('resize', on);
    const box = root.querySelector<HTMLElement>('.lp-gal .gal-box'); const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const mv = (e: PointerEvent) => { const b = box!.getBoundingClientRect(); box!.style.setProperty('--rx', (((e.clientY - b.top) / b.height - 0.5) * -5).toFixed(2) + 'deg'); box!.style.setProperty('--ry', (((e.clientX - b.left) / b.width - 0.5) * 7).toFixed(2) + 'deg'); };
    const out = () => { box!.style.setProperty('--rx', '0deg'); box!.style.setProperty('--ry', '0deg'); };
    if (box && fine) { box.addEventListener('pointermove', mv); box.addEventListener('pointerleave', out); }
    return () => { cancelAnimationFrame(raf); removeEventListener('scroll', on); removeEventListener('resize', on); if (box) { box.removeEventListener('pointermove', mv); box.removeEventListener('pointerleave', out); } };
  }, []);
  // Rien ne passe devant le bloc de commande : les petits messages se cachent tant qu'il est à l'écran.
  useEffect(() => {
    const el = document.getElementById('commander'); if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((x) => document.documentElement.classList.toggle('zv-ordering', x[x.length - 1].isIntersecting)); io.observe(el);
    return () => { io.disconnect(); document.documentElement.classList.remove('zv-ordering'); };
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
