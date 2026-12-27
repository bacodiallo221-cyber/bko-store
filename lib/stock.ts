// Vie d'un produit : continuer, racheter, ralentir ou écouler. Uniquement des calculs sur les vraies ventes, sans IA.
import { niceUp, type Costs } from '@/lib/pricing';
export type Sale = { day: string; product: string; qty: number };
export type Speed = { last: number; prev: number; perDay: number; days: number; total: number };
const D = 864e5; const at = (s: string) => +new Date(s + 'T00:00:00Z');
// last et prev : pièces commandées sur les 7 derniers jours et les 7 d'avant. Produit récent : on divise par son âge réel, pas par 7.
export function speedOf(sales: Sale[], id: string, today: string): Speed {
  const l = sales.filter((s) => s.product === id).map((s) => ({ ago: Math.round((at(today) - at(s.day)) / D), q: s.qty })).filter((x) => x.ago >= 0 && x.ago < 28);
  const sum = (a: number, b: number) => l.filter((x) => x.ago >= a && x.ago < b).reduce((t, x) => t + x.q, 0); const last = sum(0, 7), prev = sum(7, 14), total = sum(0, 28);
  const days = l.length ? Math.max(...l.map((x) => x.ago)) + 1 : 0; return { last, prev, total, days, perDay: days ? last / Math.min(7, Math.max(3, days)) : 0 };
}
export type State = 'cout' | 'vide' | 'nouveau' | 'racheter' | 'ok' | 'ralentir' | 'ecouler';
export function stateOf(p: { cost: number; stock: number; active: boolean }, s: Speed, cut: boolean, net: number, lead = 3): { state: State; cover: number | null; buy: number } {
  const cover = s.perDay > 0 ? Math.floor(p.stock / s.perDay) : null; const r = (state: State, buy = 0) => ({ state, cover, buy });
  if (!(p.cost > 0)) return r('cout');
  const drop = s.prev >= 5 ? s.last / s.prev : 1;
  if (p.stock > 0 && (cut || drop <= 0.35)) return r('ecouler');
  if (p.stock > 0 && s.days >= 14 && s.total > 0 && s.last === 0) return r('ecouler');
  if (p.stock > 0 && drop <= 0.65) return r('ralentir');
  if (s.total < 5) return r(p.stock > 0 ? 'nouveau' : 'vide');
  // Racheter : 7 jours de ventes devant soi, jamais plus de 10 (un produit tendance peut tomber vite).
  if (net > 0 && !cut && (cover ?? 0) <= lead + 2) return r('racheter', Math.max(1, Math.ceil(s.perDay * 7 + s.perDay * lead - p.stock)));
  return r(p.stock > 0 ? 'ok' : 'vide');
}
export type Step = { key: 'pack' | 'baisse' | 'achat' | 'lot'; title: string; when: string; how: string; price: number; q: number; cash: number; gain: number };
// Écoulement : l'achat est déjà payé. On regarde donc ce qui rentre en caisse par pièce, sans pub payante, puis l'écart avec le prix d'achat.
export function clearOf(price: number, cost: number, c: Costs): { steps: Step[]; min: number } {
  const send = c.driver + c.closer + c.supply + c.refus; const free = c.driverMax + c.closer + c.supply + c.refus;
  const one = (x: number) => x + c.fee - send; const min = niceUp(Math.max(500, cost + 100, cost + send - c.fee));
  const mk = (key: Step['key'], title: string, when: string, how: string, pr: number, q: number, cash: number): Step => ({ key, title, when, how, price: pr, q, cash: Math.round(cash / q), gain: Math.round(cash / q - cost) });
  const steps: Step[] = []; const two = niceUp(price * 2 * 0.8);
  if (two - free > cost * 2 && two < price * 2) steps.push(mk('pack', 'Pack de 2, livraison offerte', 'Jours 1 à 5', 'Pub coupée. Une vidéo gratuite par jour et un message aux anciens clients.', two, 2, two - free));
  const low = Math.max(min, niceUp(price * 0.8)); if (low < price) steps.push(mk('baisse', 'Prix baissé', 'Jours 6 à 10', 'Annoncez la vraie raison : fin de stock.', low, 1, one(low)));
  if (min < low) steps.push(mk('achat', 'Prix qui rend votre argent', 'Jours 11 à 15', 'Vous ne gagnez plus, vous récupérez votre achat.', min, 1, one(min)));
  const lot = Math.floor((cost * 0.8) / 100) * 100; if (lot > 0) steps.push(mk('lot', 'Tout le reste en lot', 'Après 15 jours', 'À un vendeur du marché, à une boutique ou au fournisseur. Prix à négocier.', lot, 1, lot));
  return { steps, min };
}
export type Import = { perDay: number; cost: number; ship: number; price: number; lead: number; safety: number; cover: number; per: number; start: string };
// per : tous les frais d'une vente (course, closeur, marché, refus, pub) moins les frais payés par le client.
export function importOf(i: Import, today: string) {
  const qty = Math.max(1, Math.ceil(i.perDay * i.cover)); const unit = i.cost + i.ship; const cash = qty * unit; const each = i.price - i.per; const left = i.lead + i.safety;
  const by = new Date(at(i.start) - left * D).toISOString().slice(0, 10); const wait = Math.round((at(by) - at(today)) / D);
  const back = each > 0 ? Math.ceil(cash / each) : null; const cases = [1, 0.6, 0.3].map((k) => { const n = Math.round(qty * k); return { k, n, net: n * each - cash }; });
  return { qty, unit, cash, by, wait, back: back != null && back <= qty ? back : null, net: each - unit, cases };
}
