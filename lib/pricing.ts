// Calcul du prix : uniquement des chiffres (coûts réels de la boutique + prix vus chez les concurrents).
// L'IA ne choisit jamais le prix : elle dit seulement quelles annonces montrent le même produit.
import { feeAt, type Fees } from '@/lib/fees';
export type Facts = { min_net: number; zone: { label: string; fee: number; driver: number; driver_max?: number | null } | null; closer: number; supply?: number; supply_set?: boolean; safe?: number | null; cpa_rule?: number | null; refus_rule?: number | null; test_max?: number | null; rule?: any; ads: number; delivered: number; refused: number; products: PF[] };
export type PF = { client_fees?: Fees; id: string; name: string; price: number; compare: number | null; cost: number; stock: number; active: boolean; image?: string | null; advice?: any; advice_at?: string | null;
  packs: { q: number; price: number; free: boolean }[]; orders: number; pending: number; delivered: number; refused: number; cancelled: number; ads: number; organic?: number; test_from?: string | null; buys?: { qty: number; unit_cost: number; extra: number; supplier: string | null; keeper?: string | null; created_at: string }[]; free_delivery?: boolean; held?: { id: string; name: string; left: number }[] };
export type Costs = { fees?: Fees; fee: number; driver: number; driverMax: number; closer: number; supply: number; refus: number; refusRate: number; refusReal: boolean; cpa: number; cpaReal: boolean; cpaPaid: number; safe: number; testMax: number };

export const DEFAULT_CPA = 2500;      // pub par vente livrée, tant qu'il n'y a pas assez de vraies ventes
export const SAFE_NET = 2500; // fixé par le vendeur : sous 2 500 F net par vente, c'est trop fragile
const DEFAULT_REFUS = 0.2;            // 20 % de refus, hypothèse de départ
const MIN_SALES = 5;                  // à partir de 5 ventes livrées (ou colis partis), on prend les vrais chiffres

// Prix faciles à payer en espèces : toujours en 500 ou 000, jamais en 900 (problème de monnaie à la livraison). Jamais sous x.
export function niceUp(x: number) {
  return Math.ceil(x / 500) * 500;
}
export function niceNear(x: number) { return Math.max(500, Math.round(x / 500) * 500); }

export function costsOf(f: Facts, p: Pick<PF, 'delivered' | 'refused' | 'ads'> & { pending?: number; cancelled?: number; organic?: number; free_delivery?: boolean; client_fees?: Fees }, cpaSet?: number | null): Costs {
  const z = f.zone || { fee: 0, driver: 0, label: '' };
  const out = p.delivered + p.refused, outShop = f.delivered + f.refused;
  const refusReal = out >= MIN_SALES || outShop >= MIN_SALES;
  // Quelques refus ne font pas une vérité : l'estimation pèse comme 10 colis, puis les vrais chiffres prennent le dessus. Même calcul que « order_room » dans la base.
  const shopRate = (f.refused + 10 * (f.refus_rule != null ? f.refus_rule / 100 : DEFAULT_REFUS)) / (outShop + 10); const rate = (p.refused + 10 * shopRate) / (out + 10);
  const rr = Math.min(0.8, rate);
  // Un colis refusé coûte une demi-course ; ce coût est porté par les colis livrés.
  const refus = Math.round((z.driver / 2) * (rr / (1 - rr)));
  // Ventes venues d'une vidéo sans pub : elles ne coûtent rien en pub et font baisser la moyenne. Aucune dépense notée et tout en organique = 0 F.
  const org = Math.min(p.organic || 0, p.delivered), paid = p.delivered - org;
  const cpaReal = p.delivered >= MIN_SALES && (p.ads > 0 || paid === 0);
  // La pub du jour a aussi amené des commandes encore en cours : on la partage avec la part qui aboutit d'habitude.
  const waiting = p.delivered ? (p.pending || 0) * (p.delivered / (out + (p.cancelled || 0))) : 0;
  const cpa = cpaReal ? Math.round(p.ads / (p.delivered + waiting)) : cpaSet != null ? cpaSet : f.cpa_rule ?? DEFAULT_CPA;
  // Livraison gratuite sur ce produit : la boutique paie la course, comptée au tarif de la zone la plus chère.
  const top = Math.max(z.driver, ('driver_max' in z && z.driver_max) || 0);
  if (p.free_delivery) return { fee: 0, driver: top, driverMax: top, closer: f.closer, supply: f.supply || 0, refus: Math.round((top / 2) * (rr / (1 - rr))), refusRate: rate, refusReal, cpa, cpaReal, cpaPaid: paid > 0 ? Math.round(p.ads / paid) : 0, safe: f.safe ?? SAFE_NET, testMax: f.test_max ?? 30000 };
  return { fees: p.client_fees, fee: feeAt(p.client_fees, 1, z.fee), driver: z.driver, driverMax: Math.max(z.driver, ('driver_max' in z && z.driver_max) || 0), closer: f.closer, supply: f.supply || 0, refus, refusRate: rate, refusReal, cpa, cpaReal, cpaPaid: paid > 0 ? Math.round(p.ads / paid) : 0, safe: f.safe ?? SAFE_NET, testMax: f.test_max ?? 30000 };
}
// Livraison offerte : comptée au tarif de la zone la plus chère, pour ne perdre nulle part.
// Bénéfice net d'une vente livrée. free = livraison offerte (le client ne paie pas les frais, la boutique paie le livreur).
export const netOf = (price: number, cost: number, q: number, c: Costs, free = false) => price - cost * q + (free ? 0 : feeAt(c.fees, q, c.fee)) - (free ? c.driverMax : c.driver) - c.closer - c.supply - c.refus - c.cpa;
// Prix minimum pour garder le bénéfice voulu.
export const floorOf = (cost: number, q: number, c: Costs, minNet: number, free = false) => niceUp(Math.max(cost * q + 500, minNet + cost * q - (free ? 0 : feeAt(c.fees, q, c.fee)) + (free ? c.driverMax : c.driver) + c.closer + c.supply + c.refus + c.cpa));
// Pub maximum par vente avant de passer sous le bénéfice voulu.
export const maxCpa = (price: number, cost: number, c: Costs, minNet: number) => Math.max(0, netOf(price, cost, 1, { ...c, cpa: 0 }) - minNet);

// Prix d'achat maximum (rendu chez vous) pour garder le bénéfice voulu à ce prix de vente.
export const maxCost = (price: number, c: Costs, minNet: number) => Math.max(0, Math.floor((netOf(price, 0, 1, c) - minNet) / 100) * 100);
// Budget de test : deux fois ce que rapporte une vente avant pub, entre 10 000 et 30 000 F. Au-delà sans vente livrée, on coupe.
export const testBudget = (price: number, cost: number, c: Costs) => Math.min(c.testMax, Math.max(Math.min(10000, c.testMax), Math.round((2 * netOf(price, cost, 1, { ...c, cpa: 0 })) / 500) * 500));

// Le bénéfice visé est un objectif, pas une barrière. En dessous de cette sécurité, la moindre hausse de pub ou un refus fait perdre.
export const safeNet = (target: number, safe = SAFE_NET) => Math.min(target, safe);
// Classement d'un produit : gros bénéfice (2 fois l'objectif), bon, petit mais rentable, fragile, perte.
export type Tier = 'gros' | 'bon' | 'petit' | 'fragile' | 'perte';
export const tierOf = (net: number, target: number, safe = SAFE_NET): Tier => net < 0 ? 'perte' : net < safeNet(target, safe) ? 'fragile' : net < target ? 'petit' : net >= target * 2 ? 'gros' : 'bon';
// Produit à pousser : prouvé par de vraies ventes, pas par une estimation.
export const canScale = (p: { ads?: number; delivered: number; refused: number; stock: number }, c: Costs, net: number, target: number) => c.cpaReal && (p.ads ?? 1) > 0 && p.delivered >= MIN_SALES && net >= target && p.refused / (p.delivered + p.refused) <= 0.3;

export type Market = { n: number; min: number; med: number; max: number };
export function marketOf(prices: number[]): Market | null {
  let a = prices.filter((x) => Number.isFinite(x) && x >= 500).sort((x, y) => x - y); if (!a.length) return null;
  const med = (l: number[]) => (l.length % 2 ? l[(l.length - 1) / 2] : Math.round((l[l.length / 2 - 1] + l[l.length / 2]) / 2));
  // Un prix 3 fois au-dessus ou en dessous du milieu, c'est presque toujours un autre produit ou un lot.
  const m0 = med(a); if (a.length >= 3) a = a.filter((x) => x >= m0 / 3 && x <= m0 * 3);
  return { n: a.length, min: a[0], med: med(a), max: a[a.length - 1] };
}

export type Verdict = { action: 'monter' | 'baisser' | 'garder' | 'attention' | 'cout' | 'couper'; price: number; title: string; why: string; floor: number; net: number; netNew: number; sure: 'solide' | 'faible' | 'aucune' };
export function decide(p: Pick<PF, 'price' | 'cost' | 'orders' | 'delivered' | 'refused'> & { ads?: number; pending?: number; organic?: number }, c: Costs, minNet: number, m: Market | null): Verdict {
  const f = (x: number) => Math.round(x).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ') + ' F';
  const floor = floorOf(p.cost, 1, c, minNet); const safe = floorOf(p.cost, 1, c, safeNet(minNet, c.safe)); const tier = tierOf(netOf(p.price, p.cost, 1, c), minNet, c.safe); const net = netOf(p.price, p.cost, 1, c);
  const sure = !m ? 'aucune' : m.n >= 3 ? 'solide' : 'faible';
  const out = (action: Verdict['action'], price: number, title: string, why: string): Verdict => ({ action, price, title, why, floor, net, netNew: netOf(price, p.cost, 1, c), sure });
  if (!(p.cost > 0)) return out('cout', p.price, 'Indiquez le prix d’achat', 'Sans le prix d’achat, impossible de savoir si vous gagnez de l’argent.');
  // ---- Couper : seulement sur des faits (pub dépensée, ventes livrées, refus), jamais sur un avis.
  const ads = p.ads || 0, sent0 = p.delivered + p.refused, bud = testBudget(p.price, p.cost, c);
  const canFix = !m || m.n < 2 || safe <= m.max; // le bon prix existe-t-il sur ce marché ?
  // La vidéo gratuite vend mais pas la pub : on coupe la pub, on garde le produit.
  const org = Math.min(p.organic || 0, p.delivered);
  if (org > 0 && ads >= bud && p.delivered === org) return out('attention', p.price, 'Coupez la pub, gardez le produit', `${f(ads)} de pub sans vente, alors que ${org} client${org > 1 ? 's sont venus' : ' est venu'} de vos vidéos gratuites. Republiez ces vidéos et mettez en pub seulement celle qui fait appeler.`);
  if (ads >= bud && p.delivered === 0 && !(p.pending || 0)) return out('couper', p.price, 'Coupez ce produit', `${f(ads)} de pub et aucune vente livrée : le budget de test (${f(bud)}) est dépassé.`);
  if (c.cpaReal && net < 0) return out('couper', p.price, 'Coupez la pub maintenant', `Sur ${p.delivered} ventes livrées, la pub coûte ${f(c.cpa)} par vente : vous perdez ${f(-net)} à chaque livraison. ${canFix ? `Ne relancez qu’à ${f(safe)} ou plus, ou avec une vidéo qui coûte moins cher.` : `Il faudrait vendre à ${f(safe)}, plus cher que tous les concurrents.`}`);
  if (sent0 >= 8 && p.refused / sent0 > 0.5) return out('couper', p.price, 'Coupez ce produit', `${p.refused} colis refusés sur ${sent0} : plus d’un client sur deux n’en veut pas à la livraison.`);
  // Même au prix minimum, on est nettement plus cher que tout le marché : le problème est le prix d'achat, pas le prix de vente.
  if (m && m.n >= 2 && safe > m.max * 1.1) {
    const target = Math.max(0, Math.floor((m.med + c.fee - c.driver - c.closer - c.supply - c.refus - c.cpa - safeNet(minNet, c.safe)) / 100) * 100);
    return out('attention', p.price, 'Produit difficile à rentabiliser', `Rien que pour être rentable, il faut vendre à ${f(safe)}, mais les concurrents vont de ${f(m.min)} à ${f(m.max)}. ${target > 0 ? `Négociez l’achat à ${f(target)} ou moins. Sinon, laissez ce produit et prenez-en un autre.` : 'Au prix du marché, ce produit ne peut pas être rentable : laissez-le et prenez-en un autre.'}`);
  }
  // Sous l'objectif : on monte si le marché le permet, sinon un petit bénéfice reste un bénéfice.
  if (p.price < floor) {
    const top = m && m.n >= 2 ? Math.max(niceNear(m.med), safe) : null; const t = top == null ? floor : Math.min(floor, top);
    if (tier === 'perte' || tier === 'fragile') { const t2 = Math.max(safe, t); return out('monter', t2, `Montez à ${f(t2)}`, net < 0 ? `À ${f(p.price)}, chaque vente vous fait perdre ${f(-net)}.` : `À ${f(p.price)}, il ne reste que ${f(net)} : un seul refus de plus et vous perdez.`); }
    if (top != null && t > p.price * 1.04) return out('monter', t, `Rentable, mais montez à ${f(t)}`, `Vous gagnez ${f(net)} par vente. Les concurrents tournent autour de ${f(m!.med)} : à ${f(t)}, vous gagnez ${f(netOf(t, p.cost, 1, c))}.`);
    if (m && m.n >= 2 && p.price > m.med * 1.25 && p.delivered < MIN_SALES) { const mc = maxCost(m.med, c, safeNet(minNet, c.safe)); return out('attention', p.price, 'Trop cher pour ce marché', `Les concurrents tournent autour de ${f(m.med)} et à ce prix-là votre achat est trop cher. ${mc > 0 ? `Trouvez-le à ${f(mc)} ou moins, sinon laissez ce produit.` : 'Laissez ce produit et prenez-en un autre.'}`); }
    return out('garder', p.price, 'Rentable, petit bénéfice', `Vous gagnez ${f(net)} par vente, sous votre objectif de ${f(minNet)}. Gardez-le s’il se vend vite, vendez-le surtout en pack, et mettez votre plus gros budget pub sur les produits à grosse marge.${top == null ? ` Pour atteindre l’objectif, il faudrait le vendre ${f(floor)}.` : ''}`);
  }
  if (m && m.n >= 2) {
    if (p.price > m.med * 1.25) {
      const t = Math.max(floor, niceNear(m.med * 1.05));
      const nt = netOf(t, p.cost, 1, c); const x = nt > 0 ? net / nt : 0; const sent = p.delivered + p.refused;
      // Plus cher que le marché mais ça se vend et peu de refus : baisser ferait perdre du bénéfice.
      if (p.delivered >= MIN_SALES && p.refused / sent <= 0.35) return out('garder', p.price, 'Gardez ce prix, il se vend', `Vous êtes plus cher que les concurrents (autour de ${f(m.med)}), mais ${p.delivered} clients ont déjà payé ce prix et chaque vente laisse ${f(net)}. Ne baissez que si les ventes ralentissent.`);
      if (t < p.price * 0.96) return out('baisser', t, `Baissez vers ${f(t)}`, `Vous êtes à ${f(p.price)} alors que les concurrents tournent autour de ${f(m.med)}. À ${f(t)}, vous gardez ${f(nt)} par vente au lieu de ${f(net)}${x >= 1.3 ? ` : il faudra vendre ${x.toFixed(1).replace('.', ',')} fois plus pour gagner autant. Si vous préférez garder votre prix, montrez clairement ce que vous offrez de plus` : ''}.`);
    }
    if (p.price < m.med * 0.85) {
      const t = niceNear(m.med * 0.95);
      if (t > p.price * 1.04) return out('monter', t, `Vous pouvez monter vers ${f(t)}`, `Les concurrents tournent autour de ${f(m.med)}. À ${f(t)}, vous restez moins cher qu’eux et vous gagnez ${f(t - p.price)} de plus par vente.`);
    }
    return out('garder', p.price, tier === 'gros' ? 'Grosse marge, gardez ce prix' : 'Gardez ce prix', `Il est dans le marché (milieu : ${f(m.med)}) et vous laisse ${f(net)} par vente livrée.`);
  }
  return out('garder', p.price, tier === 'gros' ? 'Grosse marge, marché à confirmer' : 'Prix rentable, marché à confirmer', `Vous gagnez ${f(net)} par vente livrée. ${m ? 'Un seul prix concurrent trouvé' : 'Aucun prix concurrent trouvé'} : comparez vous-même sur Facebook et au marché avant de changer.`);
}
// Packs conseillés : 2 pièces −12 %, 3 pièces −18 %, livraison offerte, toujours plus rentable qu'une seule pièce (+25 %) et moins cher que l'achat à l'unité.
export function packsOf(price: number, cost: number, c: Costs, minNet: number, free = true) {
  return [[2, 0.12], [3, 0.18]].map(([q, off]) => { const pr = Math.max(niceUp(price * q * (1 - off)), floorOf(cost, q, c, Math.max(safeNet(minNet, c.safe), Math.round(netOf(price, cost, 1, c) * 1.25)), free)); return { q, price: pr, net: netOf(pr, cost, q, c, free), save: price * q - pr }; }).filter((x) => x.save >= 500);
}
// Marché à revérifier : jamais fait, plus de 7 jours, ou prix/achat changé depuis.
export const stale = (p: Pick<PF, 'advice' | 'advice_at' | 'cost'>) => !p.advice_at || !p.advice?.listings || Date.now() - +new Date(p.advice_at) > 7 * 864e5;

// Réduction possible sur une vente : conseillée (il reste la sécurité, 10 % du prix au plus) et limite (il reste 1 000 F, 30 % au plus). Même calcul que order_room côté Supabase.
export const KEEP = 1000;
// Ce que le vendeur peut encore décider seul, au-delà du conseil : jamais sous l'achat, la course et l'appel, ni plus de 30 % du prix.
export const hardOf = (direct: number, items: number) => Math.max(0, Math.min(Math.floor(direct / 500) * 500, Math.floor((items * 0.3) / 500) * 500));
export function roomOf(net: number, items: number, safe: number) {
  const st = (x: number) => Math.floor(x / 500) * 500, top = st(items * 0.3);
  return { good: Math.max(0, Math.min(st(net - safe), Math.max(500, st(items / 10)), top)), limit: Math.max(0, Math.min(st(net - Math.min(KEEP, safe)), top)) };
}
