// Modèles d'affiches dessinés dans le navigateur (gratuits, instantanés, en haute résolution).
export type PosterOpts = { img: HTMLImageElement | null; logo?: HTMLImageElement | null; title: string; sub: string; price: string; old?: string; badge?: string; cta: string; points: string[]; accent: string; shop: string; promise: string };
export const FORMATS: Record<string, [number, number, string]> = { '1:1': [1080, 1080, 'Carré · post'], '4:5': [1080, 1350, 'Portrait · pub Facebook'], '9:16': [1080, 1920, 'Story · TikTok, WhatsApp'] };
export const TEMPLATES: [string, string][] = [['choc', 'Promo choc'], ['prestige', 'Prestige'], ['lifestyle', 'Lifestyle'], ['story', 'Story vendeuse'], ['split', 'Duo couleur'], ['minimal', 'Minimal']];

const ANTON = '"Anton", "Impact", sans-serif', SERIF = '"Playfair Display", Georgia, serif', SANS = '"Space Grotesk", "Inter", sans-serif', BODY = '"Inter", system-ui, sans-serif';

export async function loadFonts() {
  if (!document.getElementById('zelvo-poster-fonts')) {
    const l = document.createElement('link'); l.id = 'zelvo-poster-fonts'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Playfair+Display:ital,wght@1,700&display=swap'; document.head.appendChild(l);
  }
  try { await Promise.all(['400 40px Anton', 'italic 700 40px "Playfair Display"', '700 40px "Space Grotesk"', '600 40px Inter'].map((f) => (document as any).fonts.load(f))); } catch {}
}
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
}

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 4) {
  const words = text.split(/\s+/).filter(Boolean); const lines: string[] = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines.slice(0, maxLines);
}
// Écrit un texte en réduisant la taille jusqu'à ce qu'il tienne
function fit(c: CanvasRenderingContext2D, text: string, font: (s: number) => string, size: number, maxW: number, maxLines: number, x: number, y: number, lh = 1.05, align: CanvasTextAlign = 'left') {
  let s = size, lines: string[] = [];
  for (; s > 20; s -= 4) { c.font = font(s); lines = wrap(c, text, maxW, 99); if (lines.length <= maxLines) break; }
  lines = lines.slice(0, maxLines); c.textAlign = align; c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, x, y + i * s * lh)); return y + lines.length * s * lh;
}
function cover(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.max(w / img.width, h / img.height), iw = img.width * r, ih = img.height * r; c.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
function contain(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.min(w / img.width, h / img.height), iw = img.width * r, ih = img.height * r; c.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
function rrect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function price(c: CanvasRenderingContext2D, o: PosterOpts, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') {
  c.textAlign = align; c.textBaseline = 'alphabetic';
  if (o.old) { c.font = `500 ${size * 0.42}px ${BODY}`; c.fillStyle = color; c.globalAlpha = 0.65; c.fillText(o.old, x, y - size * 1.02); const w = c.measureText(o.old).width; const sx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; c.fillRect(sx, y - size * 1.02 - size * 0.15, w, Math.max(2, size * 0.04)); c.globalAlpha = 1; }
  c.font = `700 ${size}px ${SANS}`; c.fillStyle = color; c.fillText(o.price, x, y);
}
function logo(c: CanvasRenderingContext2D, o: PosterOpts, x: number, y: number, s: number, dark = false) {
  if (o.logo) { c.save(); c.fillStyle = '#fff'; rrect(c, x, y, s, s, s * 0.18); c.fill(); c.clip(); contain(c, o.logo, x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.84); c.restore(); }
  else { c.font = `700 ${s * 0.34}px ${SANS}`; c.fillStyle = dark ? '#0C0C0E' : '#fff'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(o.shop, x, y + s * 0.3); }
}

export function drawPoster(cv: HTMLCanvasElement, tpl: string, fmt: string, o: PosterOpts) {
  const [W, H] = FORMATS[fmt] || FORMATS['4:5']; cv.width = W; cv.height = H; const c = cv.getContext('2d')!; const m = W * 0.07; const tall = H / W > 1.5;
  c.clearRect(0, 0, W, H); c.textBaseline = 'top';
  if (tpl === 'choc') {
    c.fillStyle = '#0C0C0E'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W * 0.55, H * 0.55, 10, W * 0.55, H * 0.55, W * 0.6); g.addColorStop(0, o.accent); g.addColorStop(1, 'rgba(12,12,14,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#C8F031'; const ty = Math.max(fit(c, o.title.toUpperCase(), (s) => `400 ${s}px ${ANTON}`, W * 0.13, W - m * 2 - W * 0.12, 3, m, m * 1.1, 0.98), m * 1.1 + W * 0.12);
    c.fillStyle = '#fff'; c.globalAlpha = 0.85; fit(c, o.sub, (s) => `500 ${s}px ${BODY}`, W * 0.034, W * 0.7, 2, m, ty + 12, 1.3); c.globalAlpha = 1;
    const iy = ty + W * 0.12, ih = H - iy - W * 0.3; if (o.img) contain(c, o.img, m, iy, W - 2 * m, ih);
    price(c, o, m, H - m * 1.2, W * 0.1, '#fff');
    if (o.badge) { c.save(); c.translate(W - m - W * 0.23, H - m * 2.2); c.rotate(-0.1); c.fillStyle = '#C8F031'; c.fillRect(-W * 0.03, -W * 0.02, W * 0.26, W * 0.12); c.fillStyle = '#0C0C0E'; c.font = `400 ${W * 0.085}px ${ANTON}`; c.textAlign = 'left'; c.fillText(o.badge, 0, -W * 0.005); c.restore(); }
    c.fillStyle = 'rgba(255,255,255,.75)'; c.font = `600 ${W * 0.024}px ${BODY}`; c.textAlign = 'left'; c.fillText(o.promise, m, H - m * 0.75);
    logo(c, o, W - m - W * 0.11, m, W * 0.11);
  } else if (tpl === 'prestige') {
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#F6EDE0'); g.addColorStop(1, '#E3CDB1'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#3D2A15'; const ty = fit(c, o.title, (s) => `italic 700 ${s}px ${SERIF}`, W * 0.085, W - m * 2, 2, W / 2, m * 1.2, 1.1, 'center');
    c.fillStyle = '#7A5A35'; c.font = `600 ${W * 0.024}px ${BODY}`; c.textAlign = 'center'; c.fillText((o.sub || '').toUpperCase().split('').join(' ').slice(0, 60), W / 2, ty + 18);
    if (o.img) { c.save(); c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = 50; c.shadowOffsetY = 30; contain(c, o.img, m * 1.4, ty + W * 0.1, W - m * 2.8, H - ty - W * 0.38); c.restore(); }
    c.strokeStyle = '#3D2A15'; c.lineWidth = 2; c.beginPath(); c.moveTo(W * 0.38, H - m * 2.6); c.lineTo(W * 0.62, H - m * 2.6); c.stroke();
    price(c, o, W / 2, H - m * 1.1, W * 0.075, '#3D2A15', 'center');
    logo(c, o, W / 2 - W * 0.045, H - m * 2.6 - W * 0.12, W * 0.09);
  } else if (tpl === 'lifestyle') {
    c.fillStyle = '#111'; c.fillRect(0, 0, W, H); if (o.img) cover(c, o.img, 0, 0, W, H);
    const g = c.createLinearGradient(0, H * 0.35, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.88)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.font = `700 ${W * 0.028}px ${BODY}`; const tw = c.measureText(o.promise.toUpperCase()).width; c.fillStyle = '#fff'; c.fillRect(m, m, tw + W * 0.04, W * 0.055); c.fillStyle = '#0C0C0E'; c.textAlign = 'left'; c.fillText(o.promise.toUpperCase(), m + W * 0.02, m + W * 0.013);
    c.fillStyle = '#fff'; const yEnd = fit(c, o.sub || o.title, (s) => `700 ${s}px ${SANS}`, W * 0.075, W - m * 2, 3, m, H - m - W * 0.36, 1.08);
    c.fillStyle = o.accent; c.font = `700 ${W * 0.065}px ${SANS}`; const pw = c.measureText(o.price).width; c.fillRect(m, yEnd + W * 0.03, pw + W * 0.05, W * 0.1); c.fillStyle = '#fff'; c.textBaseline = 'top'; c.fillText(o.price, m + W * 0.025, yEnd + W * 0.045);
    logo(c, o, W - m - W * 0.1, m, W * 0.1);
  } else if (tpl === 'story') {
    c.fillStyle = o.accent; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff'; const t0 = m * (tall ? 2 : 1); const ty = Math.max(fit(c, o.title.toUpperCase(), (s) => `400 ${s}px ${ANTON}`, W * 0.11, W - m * 2 - W * 0.12, tall ? 3 : 2, m, t0, 0.98), t0 + W * 0.2);
    const ih = H * (tall ? 0.42 : 0.36), iy = ty + W * 0.05; c.fillStyle = '#fff'; c.fillRect(m - 8, iy - 8, W - 2 * m + 16, ih + 16); if (o.img) cover(c, o.img, m, iy, W - 2 * m, ih);
    let y = iy + ih + W * (o.old ? 0.2 : 0.14); price(c, o, m, y, W * 0.1, '#fff');
    c.font = `600 ${W * 0.034}px ${BODY}`; c.fillStyle = '#fff'; c.textBaseline = 'top'; y += W * 0.04; for (const p of o.points.slice(0, tall ? 4 : 2)) { c.fillText('✓ ' + p, m, y); y += W * 0.05; }
    const bh = W * 0.12; c.fillStyle = '#C8F031'; c.fillRect(m, H - m - bh, W - 2 * m, bh); c.fillStyle = '#0C0C0E'; c.font = `700 ${W * 0.042}px ${BODY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.cta, W / 2, H - m - bh / 2);
    logo(c, o, W - m - W * 0.1, m * 0.6, W * 0.1);
  } else if (tpl === 'split') {
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); const sw = W * 0.48; c.fillStyle = o.accent; c.fillRect(0, 0, sw, H);
    if (o.img) cover(c, o.img, sw, 0, W - sw, H);
    if (o.badge) { c.fillStyle = '#C8F031'; c.beginPath(); c.arc(sw, H * 0.18, W * 0.1, 0, Math.PI * 2); c.fill(); c.fillStyle = '#0C0C0E'; c.font = `400 ${W * 0.06}px ${ANTON}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.badge, sw, H * 0.18); }
    c.fillStyle = '#fff'; const ty = fit(c, o.title, (s) => `700 ${s}px ${SANS}`, W * 0.07, sw - m * 1.6, 4, m, H * 0.3, 1.05);
    c.globalAlpha = 0.9; fit(c, o.sub, (s) => `500 ${s}px ${BODY}`, W * 0.03, sw - m * 1.6, 3, m, ty + 16, 1.3); c.globalAlpha = 1;
    price(c, o, m, H - m * 2.2, W * 0.075, '#fff');
    c.font = `600 ${W * 0.024}px ${BODY}`; c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(o.promise, m, H - m);
    logo(c, o, m, m, W * 0.1);
  } else {
    c.fillStyle = '#FAFAF7'; c.fillRect(0, 0, W, H);
    if (o.img) contain(c, o.img, m, m * 1.8, W - m * 2, H - m * 1.8 - W * 0.34);
    c.fillStyle = '#0C0C0E'; c.fillRect(m, H - W * 0.3, W * 0.08, 6);
    const ty = fit(c, o.title, (s) => `700 ${s}px ${SANS}`, W * 0.06, W * 0.62, 2, m, H - W * 0.27, 1.05);
    c.fillStyle = '#62625d'; fit(c, o.sub, (s) => `500 ${s}px ${BODY}`, W * 0.028, W * 0.6, 2, m, ty + 8, 1.3);
    price(c, o, W - m, H - m * 1.1, W * 0.07, '#0C0C0E', 'right');
    logo(c, o, m, m * 0.7, W * 0.09, true);
  }
}
