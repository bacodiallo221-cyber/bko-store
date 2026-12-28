// Référencement : tout se calcule depuis la fiche du produit, à chaque modification. Aucune donnée inventée.
export const slugOf = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
// Adresse courte : /lampe-flamme-retro. Le plus ancien produit garde l'adresse la plus courte ; deux produits n'ont jamais la même.
// Les anciens liens /produit/… marchent toujours.
const VIDES = new Set(['et', 'de', 'la', 'le', 'les', 'des', 'du', 'pour', 'avec', 'en', 'a', 'au', 'aux', 'un', 'une', 'd', 'l', 'sur', 'par', 'ou']);
const PRIS = new Set(['admin', 'aide', 'api', 'auth', 'avis', 'b', 'catalogue', 'collection', 'conditions', 'confidentialite', 'connexion', 'contact', 'course', 'equipe', 'installer', 'livreur', 'mentions', 'produit', 'produits', 'suivi', 'verifier', 'lampe', 'sons']);
const libre = (s: string) => s.length >= 3 && !PRIS.has(s) && !/^(favicon|icon-|apple-touch|manifest|robots|sitemap|badge-|whatsapp-)/.test(s);
const mots = (n: string) => slugOf(n).split('-').filter((w) => w && !VIDES.has(w));
export function shortLinks(list: any[]): Map<string, string> {
  const out = new Map<string, string>(); const used = new Set<string>();
  for (const p of [...list].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)))) {
    const w = mots(p.name || ''); const c: string[] = []; for (let k = Math.min(3, w.length); k <= w.length; k++) c.push(w.slice(0, k).join('-'));
    const code = [w.slice(0, 3).join('-'), String(p.id).slice(0, 6)].filter(Boolean).join('-');
    const l = c.find((x) => libre(x) && !used.has(x)) || code; used.add(l); out.set(p.id, l);
  }
  return out;
}
export const withLinks = (list: any[]) => { const m = shortLinks(list); return list.map((p) => ({ ...p, link: m.get(p.id) })); };
// Du lien au produit : adresse exacte, sinon identifiant, sinon un nom changé depuis (au moins 2 mots communs, un seul produit possible).
export function findByLink<T extends { id: string; name?: string | null }>(list: T[], seg: string): T | undefined {
  const s = String(seg || '').toLowerCase(); const m = shortLinks(list); const id = productId(s);
  const x = list.find((p) => m.get(p.id) === s) || list.find((p) => p.id === id) || list.find((p) => slugOf(p.name || '') === s); if (x) return x;
  const w = new Set(mots(s)); const r = list.map((p) => ({ p, n: [...new Set(mots(p.name || ''))].filter((y) => w.has(y)).length })).filter((y) => y.n >= 2).sort((a, b) => b.n - a.n);
  return r.length && (r.length === 1 || r[0].n > r[1].n) ? r[0].p : undefined;
}
export const productPath = (p: { id: string; name?: string | null; link?: string | null }) => { if (p.link) return '/' + p.link; const s = slugOf(p.name || ''); return '/produit/' + (s ? s + '-' : '') + p.id; };
// Pubs : retrouver le produit dans le lien d'une annonce (adresse courte ou ancienne), seulement sur nos propres pages.
const UUID = /\/produit\/(?:[a-z0-9-]*?-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
export function adProductId(json: string, prods: any[], shopSlug: string, hosts: string[]): string | null {
  const t = json.replace(/\\\//g, '/'); const mine = new Set(prods.map((p) => p.id)); const u = t.match(UUID); if (u && mine.has(u[1].toLowerCase())) return u[1].toLowerCase();
  const live = prods.filter((p) => p.active); const m = shortLinks(live);
  for (const x of t.matchAll(/https?:\/\/([a-z0-9.-]+)\/(?:b\/([a-z0-9-]+)\/)?([a-z0-9-]+)\/?(?=["?#\\]|$)/gi)) {
    const h = x[1].toLowerCase().replace(/^www\./, ''); if (!hosts.includes(h) || (x[2] && x[2] !== shopSlug)) continue;
    const p = live.find((q) => m.get(q.id) === x[3].toLowerCase()) || findByLink(live, x[3]) || findByLink(prods, x[3]); if (p) return p.id;
  }
  return null;
}
export const productId = (seg: string) => (/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(seg || '')) || [])[1]?.toLowerCase() || String(seg || '');
export const cut = (s: string, n: number) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n - 1); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 25)).replace(/[\s,;:.·-]+$/, '') + '…'; };
const price = (n: any, cur?: string) => Number(n) > 0 ? Math.round(Number(n)).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ') + (!cur || cur === 'XOF' || cur === 'XAF' ? ' FCFA' : ' ' + cur) : '';
// Titre bleu dans Google : le nom, puis la ville si la place le permet (environ 60 signes visibles, nom de la boutique compris).
export const seoTitle = (p: any, city = 'Bamako', shop = '') => { const n = cut(p.name, 62); const t = n + ' : prix à ' + city; return (t + ' · ' + shop).length <= 64 ? t : n; };
export const seoDesc = (p: any, city = 'Bamako') => { const head = [price(p.price, p.cur), 'paiement à la livraison à ' + city].filter(Boolean).join(', '); const body = cut([p.tagline, p.description].filter(Boolean).join('. ').replace(/[✓•]/g, '').replace(/([.!?])\s*\./g, '$1'), 155 - head.length - 2); return head.charAt(0).toUpperCase() + head.slice(1) + '. ' + body; };
export type Check = { k: string; ok: boolean; t: string };
// Ce qui aide vraiment une fiche à sortir dans les recherches.
export function seoChecks(f: { name: string; tagline: string; description: string; images: string[]; category_id: string; blocks: any[] }): Check[] {
  const words = f.name.trim().split(/\s+/).filter((w) => w.length > 2).length; const extra = f.blocks.filter((b) => b.type === 'text' || b.type === 'benefits').map((b) => b.text || (b.items || []).join(' ')).join(' '); const len = (f.description + ' ' + extra).trim().length; const faq = f.blocks.filter((b) => b.type === 'faq').flatMap((b) => (b.items || []).filter((x: any) => x?.q?.trim() && x?.a?.trim())).length;
  return [
    { k: 'nom', ok: words >= 3 && f.name.length <= 70, t: words < 3 ? 'Nom plus précis : mettez les mots que le client tape (ex. « Lampe solaire rechargeable »)' : f.name.length > 70 ? 'Nom trop long : 70 signes au plus' : 'Nom précis' },
    { k: 'accroche', ok: f.tagline.trim().length >= 20, t: f.tagline.trim().length >= 20 ? 'Accroche écrite' : 'Écrivez l’accroche : à quoi il sert, en une phrase' },
    { k: 'texte', ok: len >= 300, t: len >= 300 ? 'Description assez longue' : 'Description : encore ' + (300 - len) + ' signes (à quoi il sert, pour qui, comment)' },
    { k: 'photos', ok: f.images.length >= 3, t: f.images.length >= 3 ? f.images.length + ' photos' : 'Ajoutez ' + (3 - f.images.length) + ' photo' + (3 - f.images.length > 1 ? 's' : '') + ' (3 au moins)' },
    { k: 'cat', ok: !!f.category_id, t: f.category_id ? 'Catégorie choisie' : 'Choisissez une catégorie' },
    { k: 'faq', ok: faq >= 3, t: faq >= 3 ? faq + ' questions et réponses' : 'Ajoutez ' + (3 - faq) + ' question' + (3 - faq > 1 ? 's' : '') + ' avec réponse' },
  ];
}
