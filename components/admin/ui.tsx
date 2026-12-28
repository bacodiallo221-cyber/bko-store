'use client';
import { useEffect } from 'react';

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sh-head"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Fermer">×</button></div>
        {children}
      </div>
    </div>
  );
}

export function copy(text: string, toast: (m: string) => void, label = 'Copié') {
  try { navigator.clipboard.writeText(text).then(() => toast(label), () => toast('Copie impossible.')); } catch { toast('Copie impossible.'); }
}

// Date complète : « sam. 28 nov. 2026 · 13:52 » (aujourd'hui / hier en clair).
export const fullDate = (t: string | Date, withDay = true) => {
  const d = new Date(t); if (isNaN(+d)) return '';
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('fr-FR', withDay ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + hm;
};
export const when = (t: string) => {
  const d = new Date(t), hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const sod = (x: Date) => { const c = new Date(x); c.setHours(0, 0, 0, 0); return c.getTime(); };
  const diff = Math.round((sod(new Date()) - sod(d)) / 86400000);
  if (diff === 0) return 'Aujourd’hui · ' + hm;
  if (diff === 1) return 'Hier · ' + hm;
  return fullDate(d);
};

// Envoi d'un fichier dans le dossier de la boutique (photos, GIF, vidéos courtes).
// Photos : la netteté d'abord. Moins de 2 048 px et de 900 Ko : le fichier part tel quel, sans aucune retouche.
type Pic = { im: any; w: number; h: number };
async function readPic(file: Blob): Promise<Pic> {
  const im: any = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : await new Promise((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = rej; x.src = URL.createObjectURL(file); });
  return { im, w: im.width, h: im.height };
}
async function encode(p: Pic, max: number, q: number): Promise<Blob | null> {
  const k = Math.min(1, max / Math.max(p.w, p.h)); const c = document.createElement('canvas'); c.width = Math.round(p.w * k); c.height = Math.round(p.h * k);
  const g = c.getContext('2d'); if (!g) return null; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(p.im, 0, 0, c.width, c.height);
  const enc = (t: string, x: number) => new Promise<Blob | null>((r) => c.toBlob(r, t, x)); const b = await enc('image/webp', q); if (b && b.type === 'image/webp') return b;
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return enc('image/jpeg', Math.min(0.95, q + 0.02)); // iPhone : pas de WebP à l'écriture
}
const isPhoto = (f: Blob) => /^image\/(jpeg|png|webp)$/.test(f.type) && typeof document !== 'undefined';
const named = (b: Blob, name: string) => new File([b], name.replace(/\.[^.]+$/, '') + (b.type === 'image/webp' ? '.webp' : '.jpg'), { type: b.type });
export async function shrink(file: File, max = 2048, over = 900_000): Promise<File> {
  if (!isPhoto(file)) return file;
  try { const p = await readPic(file); if (Math.max(p.w, p.h) <= max && file.size <= over) return file; const b = await encode(p, max, 0.92); return b && (b.size < file.size || Math.max(p.w, p.h) > max) ? named(b, file.name) : file; } catch { return file; }
}
export async function uploadFile(sb: any, shopId: string, file0: File, folder = 'media') {
  const base = shopId + '/' + folder + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '-'; const st = sb.storage.from('produits');
  const put = async (path: string, f: Blob) => { const { error } = await st.upload(path, f, { upsert: false, contentType: f.type, cacheControl: '31536000' }); if (error) throw error; return st.getPublicUrl(path).data.publicUrl as string; };
  const clean = (n: string) => n.replace(/[^a-zA-Z0-9.]/g, '_').slice(-40);
  // Grande photo : une version très nette et une version à la taille d'un téléphone.
  if (isPhoto(file0) && folder !== 'recus') {
    try {
      const p = await readPic(file0);
      if (Math.max(p.w, p.h) > 1400) {
        const hd = await encode(p, 2048, 0.92), m = await encode(p, 1320, 0.9);
        if (hd && m && hd.type === m.type) { const ext = hd.type === 'image/webp' ? '.webp' : '.jpg'; const n = base + clean(file0.name.replace(/\.[^.]+$/, '')); await put(n + '-hd-m' + ext, m); return await put(n + '-hd' + ext, hd); }
      }
    } catch { /* sinon : envoi simple ci-dessous */ }
  }
  const file = await shrink(file0); return put(base + clean(file.name), file);
}
// Photos déjà en ligne, trop lourdes : même netteté à l'écran, mais avec une copie prévue pour le téléphone. L'originale reste dans le stockage.
export async function preparePhotos(sb: any, shop: any, list: any[], step: (t: string) => void) {
  const re = /https?:\/\/[^"'\s)]+\/object\/public\/produits\/[^"'\s)]+\.(?:jpe?g|png|webp)/gi; const done = new Map<string, string>(); let n = 0, small = 0;
  const one = async (u: string) => {
    if (done.has(u) || /-hd(-m)?\.\w+$/.test(u)) return; done.set(u, u);
    try { const b = await fetch(u).then((r) => (r.ok ? r.blob() : null)); if (!b) return; const p = await readPic(b); const side = Math.max(p.w, p.h); if (side < 1000) small++; if (side <= 1400) return;
      const v = await uploadFile(sb, shop.id, new File([b], (u.split('/').pop() || 'photo.jpg').slice(-30), { type: b.type }), 'produits'); if (/-hd\./.test(v)) { done.set(u, v); n++; step(n + ' photo' + (n > 1 ? 's' : '') + ' prête' + (n > 1 ? 's' : '') + '…'); } } catch { /* photo illisible : on la laisse telle quelle */ }
  };
  for (const p of list) {
    const raw = JSON.stringify({ images: p.images || [], blocks: p.blocks || [] }); for (const u of Array.from(new Set(raw.match(re) || []))) await one(u);
    const next = raw.replace(re, (u) => done.get(u) || u); if (next === raw) continue;
    const { error } = await sb.from('products').update(JSON.parse(next)).eq('id', p.id).eq('shop_id', shop.id); if (error) throw error;
  }
  return { n, small };
}
