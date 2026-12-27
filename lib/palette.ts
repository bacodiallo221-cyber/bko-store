// Palette harmonieuse d'une page produit, à partir d'une seule couleur (choisie ou tirée de la photo).
// accent : boutons et titres ; deep : texte foncé teinté ; soft / soft2 : fonds de bandes ; ink : texte lisible sur l'accent.
export type Palette = { accent: string; deep: string; soft: string; soft2: string; ink: string; glow: string; go: string; goInk: string };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16); const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return [h, s * 100, l * 100];
}
export function hslToHex(h: number, s: number, l: number) {
  s /= 100; l /= 100; const k = (n: number) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function lum(hex: string) { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }

export function paletteFrom(hex?: string | null): Palette | null {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  const [h, s0] = hexToHsl(hex);
  const grey = s0 < 12; // photo presque grise : accent sobre (anthracite) plutôt qu'une couleur inventée
  const s = grey ? 10 : clamp(s0, 55, 85);
  // L'accent garde la teinte mais devient assez foncé pour porter un texte blanc lisible (contraste ≥ 4,5).
  let l = 46; let accent = hslToHex(h, s, l);
  while (l > 22 && (1.05 / (lum(accent) + 0.05)) < 4.5) { l -= 2; accent = hslToHex(h, s, l); }
  // Couleur vive du bloc de commande : jaunes et orangés avec un texte noir, le reste assez foncé pour du blanc.
  const warm = !grey && h >= 28 && h <= 95; let gl = warm ? 54 : 48; let go = grey ? '#F5B324' : hslToHex(h, warm ? 94 : 80, gl);
  while (!warm && !grey && gl > 20 && 1.05 / (lum(go) + 0.05) < 4.6) { gl -= 2; go = hslToHex(h, 80, gl); }
  return {
    go, goInk: warm || grey ? '#14100A' : '#FFFFFF',
    accent, deep: hslToHex(h, grey ? 12 : clamp(s, 30, 60), 16),
    soft: hslToHex(h, grey ? 8 : clamp(s, 40, 70), 96), soft2: hslToHex(h, grey ? 8 : clamp(s, 35, 60), 90),
    ink: '#FFFFFF', glow: hslToHex(h, s, 62),
  };
}

export const paletteCss = (p: Palette) => `--pa:${p.accent};--pa-deep:${p.deep};--pa-soft:${p.soft};--pa-soft2:${p.soft2};--pa-ink:${p.ink};--pa-glow:${p.glow};--go:${p.go};--go-ink:${p.goInk}`;

// Couleur dominante « vivante » d'une image (navigateur seulement). Ignore le blanc, le noir et les gris du fond.
export async function dominantColor(url: string): Promise<string | null> {
  if (typeof window === 'undefined' || !url) return null;
  const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
  const ok = await new Promise<boolean>((res) => { img.onload = () => res(true); img.onerror = () => res(false); img.src = url; setTimeout(() => res(false), 8000); });
  if (!ok) return null;
  try {
    const c = document.createElement('canvas'); const W = 48, H = 48; c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null;
    x.drawImage(img, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    const bins = new Array(24).fill(0).map(() => ({ w: 0, r: 0, g: 0, b: 0 }));
    let greyW = 0, gr = 0, gg = 0, gb = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]; if (a < 128) continue;
      const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      const [h, s, l] = hexToHsl(hex);
      if (l > 92 || l < 8) continue;
      if (s < 18) { greyW++; gr += r; gg += g; gb += b; continue; }
      const w = (s / 100) * (1 - Math.abs(l - 50) / 50); const k = Math.floor(h / 15) % 24;
      bins[k].w += w; bins[k].r += r * w; bins[k].g += g * w; bins[k].b += b * w;
    }
    const best = bins.reduce((a, z) => (z.w > a.w ? z : a), bins[0]);
    if (best.w < 6) return greyW ? '#' + [gr, gg, gb].map((v) => Math.round(v / greyW).toString(16).padStart(2, '0')).join('') : null;
    return '#' + [best.r, best.g, best.b].map((v) => Math.round(v / best.w).toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch { return null; } // image d'un autre site sans autorisation (canvas bloqué)
}

// Quelques couleurs candidates d'une image, pour proposer un choix dans l'espace vendeur.
export async function candidateColors(url: string): Promise<string[]> {
  const main = await dominantColor(url); if (!main) return [];
  const [h] = hexToHsl(main);
  return Array.from(new Set([main, hslToHex((h + 30) % 360, 70, 45), hslToHex((h + 180) % 360, 65, 42), hslToHex((h + 330) % 360, 70, 45)].map((x) => x.toUpperCase())));
}
