// Affiche d'une fête : couleurs de l'ambiance, vraie photo et vrai prix du produit. Dessinée dans le navigateur, sans IA.
import { loadFonts, loadImage, FORMATS } from '@/lib/posters';
import type { Ambiance } from '@/lib/ambiances';
export type FeteOpts = { a: Ambiance; title: string; name: string; price: string; offer?: string; img: string; shop: string };
export async function drawFete(cv: HTMLCanvasElement, fmt: string, o: FeteOpts) {
  await loadFonts(); await Promise.all(['800 60px "Red Hat Display"', '600 30px "Red Hat Text"'].map((f) => document.fonts.load(f).catch(() => null)));
  const [W, H] = FORMATS[fmt] || FORMATS['4:5']; cv.width = W; cv.height = H; const c = cv.getContext('2d')!; const m = W * 0.075; const D = '"Red Hat Display",sans-serif', T = '"Red Hat Text",sans-serif';
  const g = c.createRadialGradient(W * 0.75, H * 0.2, 10, W * 0.75, H * 0.2, H * 0.8); g.addColorStop(0, o.a.night2); g.addColorStop(1, o.a.night); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // Frise bogolan en haut et en bas.
  c.strokeStyle = o.a.gold; c.lineWidth = W * 0.004; const z = W / 18;
  [W * 0.022, H - W * 0.022 - z * 0.5].forEach((y) => { c.beginPath(); for (let i = 0; i <= 18; i++) c[i ? 'lineTo' : 'moveTo'](i * z, y + (i % 2 ? z * 0.5 : 0)); c.stroke(); c.fillStyle = o.a.gold; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(i * 2 * z + z, y + z * 0.12, W * 0.005, 0, 7); c.fill(); } });
  const lines = (t: string, font: (s: number) => string, size: number, max: number, w: number) => { let s = size, l: string[] = []; for (; s > 18; s -= 3) { c.font = font(s); l = []; let cur = ''; for (const k of t.split(/\s+/)) { const n = cur ? cur + ' ' + k : k; if (c.measureText(n).width > w && cur) { l.push(cur); cur = k; } else cur = n; } l.push(cur); if (l.length <= max && l.every((x) => c.measureText(x).width <= w)) break; } return { s, l: l.slice(0, max) }; };
  c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = '#fff';
  const t = lines(o.title, (s) => `800 ${s}px ${D}`, W * 0.088, 3, W - m * 2); let y = W * 0.095; c.font = `800 ${t.s}px ${D}`; t.l.forEach((x) => { c.fillText(x, W / 2, y); y += t.s * 1.06; });
  // Bas : nom, prix, offre, puis la promesse. On le mesure d'abord : la photo prend la place qui reste.
  const nm = lines(o.name, (s) => `600 ${s}px ${T}`, W * 0.042, 1, W - m * 2); const of = o.offer ? lines(o.offer, (s) => `600 ${s}px ${T}`, W * 0.034, 1, W - m * 3) : null;
  const foot = W * 0.05 + W * 0.105 + (of ? W * 0.085 : 0) + W * 0.12; const top = y + W * 0.03, ah = H - top - foot - W * 0.06, aw = Math.min(W * 0.66, ah * 0.78), ax = (W - aw) / 2;
  const arch = (p: number) => { const x = ax + p, w = aw - 2 * p, yy = top + p, h = ah - 2 * p, r = w / 2, k = Math.max(4, 22 - p); c.beginPath(); c.moveTo(x, yy + r); c.arc(x + r, yy + r, r, Math.PI, 0); c.lineTo(x + w, yy + h - k); c.arcTo(x + w, yy + h, x + w - k, yy + h, k); c.lineTo(x + k, yy + h); c.arcTo(x, yy + h, x, yy + h - k, k); c.closePath(); };
  arch(0); c.lineWidth = W * 0.004; c.stroke(); const im = await loadImage(o.img); c.save(); arch(W * 0.014); c.fillStyle = o.a.night2; c.fill(); c.clip(); if (im) { const r = Math.max(aw / im.width, ah / im.height); c.drawImage(im, ax + (aw - im.width * r) / 2, top + (ah - im.height * r) / 2, im.width * r, im.height * r); } c.restore();
  y = top + ah + W * 0.032; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'top'; c.font = `600 ${nm.s}px ${T}`; c.fillText(nm.l[0], W / 2, y); y += W * 0.05;
  c.fillStyle = o.a.gold; c.font = `800 ${W * 0.09}px ${D}`; c.fillText(o.price, W / 2, y); y += W * 0.105;
  if (of) { c.font = `600 ${of.s}px ${T}`; const w = c.measureText(of.l[0]).width + W * 0.06; c.fillStyle = o.a.gold; c.beginPath(); c.roundRect((W - w) / 2, y, w, W * 0.062, W * 0.031); c.fill(); c.fillStyle = o.a.night; c.textBaseline = 'middle'; c.fillText(of.l[0], W / 2, y + W * 0.032); c.textBaseline = 'top'; y += W * 0.085; }
  c.fillStyle = 'rgba(255,255,255,.82)'; c.font = `600 ${W * 0.027}px ${T}`; c.fillText('Vous payez à la réception · ' + o.shop, W / 2, y + W * 0.004); return !!im;
}
