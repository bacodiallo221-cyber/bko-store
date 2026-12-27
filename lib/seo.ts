// Référencement : tout se calcule depuis la fiche du produit, à chaque modification. Aucune donnée inventée.
export const slugOf = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
// Adresse lisible : /produit/lampe-flamme-retro-<identifiant>. Les anciens liens (identifiant seul) marchent toujours.
export const productPath = (p: { id: string; name?: string | null }) => { const s = slugOf(p.name || ''); return '/produit/' + (s ? s + '-' : '') + p.id; };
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
