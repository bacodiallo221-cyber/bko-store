// Prix du livreur par quartier (zone « Prix unique ») : le client paie toujours pareil, le livreur est payé selon l'endroit.
import { norm } from '@/lib/places';
import { PLACES, mapPrice, type Place } from '@/lib/bamako';
export type Area = { n: string; p: number; a?: string[] };
export type Group = { p: string; t: string };
const split = (t: string) => t.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const IDX = new Map<string, Place>(); PLACES.forEach((q) => IDX.set(norm(q.n), q)); PLACES.forEach((q) => q.a.forEach((a) => { if (!IDX.has(norm(a))) IDX.set(norm(a), q); }));
export const findP = (s: string) => IDX.get(norm(s));
export const groupsOf = (l: Area[] | null | undefined): Group[] => {
  const m = new Map<number, string[]>(); (Array.isArray(l) ? l : []).forEach((x) => m.set(x.p, [...(m.get(x.p) || []), x.n]));
  return Array.from(m).sort((a, b) => a[0] - b[0]).map(([p, n]) => ({ p: String(p), t: n.join(', ') }));
};
// Transforme la saisie en liste enregistrée, ou renvoie ce qui ne va pas. Un dérivé sans prix prend celui de son quartier.
export function areasOf(g: Group[]): { list?: Area[]; err?: string } {
  const list: Area[] = [], seen = new Map<string, Place | undefined>();
  for (const x of g) {
    const names = split(x.t), p = Number(x.p.replace(/\D/g, '') || 0); if (!names.length && !p) continue;
    if (!names.length) return { err: 'Ajoutez au moins un quartier au prix ' + p + ' F, ou supprimez-le.' };
    if (p < 100 || p > 50000) return { err: 'Mettez le prix du livreur pour : ' + names.slice(0, 4).join(', ') + '.' };
    for (const raw of names) {
      const q = findP(raw), n = (q ? q.n : raw).slice(0, 40), k = norm(n); if (k.length < 3) return { err: 'Quartier trop court : ' + raw + '.' };
      if (seen.has(k)) return { err: n + ' est écrit deux fois. Gardez un seul prix.' };
      seen.set(k, q); list.push({ n, p, a: q ? [...q.a] : [] });
    }
  }
  for (const y of list) for (const kid of PLACES) if (kid.up === y.n && !seen.has(norm(kid.n))) y.a = [...(y.a || []), kid.n, ...kid.a];
  return { list };
}
// Fichier du livreur : lignes du tableau « Quartier / Prix ». Renvoie les prix rangés, et ce qui est à vérifier.
export function readSheet(rows: string[][]): { groups: Group[]; count: number; empty: number; bad: string[] } | null {
  const low = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const h = rows.findIndex((r) => r.some((c) => low(c).startsWith('quartier')) && r.some((c) => low(c).startsWith('prix'))); if (h < 0) return null;
  const cq = rows[h].findIndex((c) => low(c).startsWith('quartier')), cp = rows[h].findIndex((c) => low(c).startsWith('prix'));
  const by = new Map<number, string[]>(), bad: string[] = [], seen = new Set<string>(); let count = 0, empty = 0;
  for (const r of rows.slice(h + 1)) {
    const raw = String(r[cq] || '').replace(/^[\s↳>\-–•]+/, '').replace(/[,;]/g, ' ').trim(), v = String(r[cp] ?? '').trim(); if (!raw) { if (v) bad.push('prix ' + v + ' sans quartier'); continue; }
    if (!v) { empty++; continue; }
    // « 3 000 F », « 3.000 » ou 3000 ; deux prix dans une case, ou un texte : à vérifier.
    const m = v.replace(/[\s\u00a0\u202f]/g, '').replace(/(f|fcfa|cfa|francs?)$/i, '').replace(/^(\d{1,3})[.,](\d{3})(?:[.,]0+)?$/, '$1$2').replace(/^(\d+)[.,]0+$/, '$1');
    const p = /^\d+$/.test(m) ? Number(m) : 0; const n = findP(raw)?.n || raw;
    if (p < 100 || p > 50000) { bad.push(n + ' (' + v + ')'); continue; }
    if (seen.has(norm(n))) { bad.push(n + ' (écrit deux fois)'); continue; }
    seen.add(norm(n)); by.set(p, [...(by.get(p) || []), n]); count++;
  }
  return { groups: Array.from(by).sort((a, b) => a[0] - b[0]).map(([p, n]) => ({ p: String(p), t: n.join(', ') })), count, empty, bad };
}

const pack = (m: Map<string, number>): Group[] => { const by = new Map<number, string[]>(); m.forEach((p, n) => by.set(p, [...(by.get(p) || []), n])); return Array.from(by).sort((a, b) => a[0] - b[0]).map(([p, n]) => ({ p: String(p), t: n.join(', ') })); };
// Prix calculés sur la carte. Un prix déjà donné (fichier du livreur, saisie) passe toujours avant ; la carte complète seulement les quartiers vides.
export function fillFromMap(g: Group[]): { groups: Group[]; own: number; map: number } {
  const m = new Map<string, number>(); for (const x of g) { const p = Number(x.p.replace(/\D/g, '') || 0); if (p) split(x.t).forEach((r) => m.set(findP(r)?.n || r, p)); }
  const given = new Set(m.keys()); let map = 0;
  for (const q of PLACES) {
    if (given.has(q.n) || q.km == null) continue;
    if (q.up && given.has(q.up)) continue;                                   // dérivé : le prix donné à son quartier vaut pour lui
    const p = mapPrice(q.km); if (q.up && m.get(q.up) === p) continue;         // même prix que son quartier : inutile de l'écrire
    m.set(q.n, p); map++;
  }
  return { groups: pack(m), own: given.size, map };
}
// Combien de prix viennent de la carte, combien ont été donnés.
export function origin(g: Group[]) { let map = 0, own = 0; for (const x of g) { const p = Number(x.p.replace(/\D/g, '') || 0); split(x.t).forEach((r) => { const q = findP(r); if (q?.km != null && mapPrice(q.km) === p) map++; else own++; }); } return { map, own }; }
