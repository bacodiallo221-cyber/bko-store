// Livraison payée par le client selon l'offre : { "1": 2000, "2": 1000 }. Quantité sans prix : celui de l'offre juste en dessous, sinon le prix unique.
export type Fees = Record<string, number> | null | undefined;
export const feeAt = (fees: Fees, q: number, base: number) => {
  const k = Object.keys(fees || {}).map(Number).filter((x) => x > 0 && x <= q).sort((a, b) => b - a)[0]; return k ? Number((fees as any)[k]) || 0 : base;
};

// Course du livreur pour une adresse, comme dans la base (area_course) : premier quartier cité, puis le nom le plus long.
const plain = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function areaCourse(areas: { n: string; p: number; a?: string[] }[], text: string): { p: number; n: string } | null {
  const s = ' ' + plain(text) + ' '; let best: { p: number; n: string; at: number; len: number } | null = null;
  for (const e of areas || []) for (const w of [e.n, ...(e.a || [])].map(plain).concat(plain(e.n).replace(/ /g, ''))) {
    if (w.length < 3) continue; const at = s.indexOf(' ' + w + ' '); if (at < 0) continue;
    if (!best || at < best.at || (at === best.at && w.length > best.len)) best = { p: Number(e.p), n: e.n, at, len: w.length };
  }
  return best && { p: best.p, n: best.n };
}
