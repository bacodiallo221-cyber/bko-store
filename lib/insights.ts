// Lecture des chiffres comme un gestionnaire : fuites d'argent, prévision, plafond de perte. Aucun appel à l'IA.
export type G = { k: any; n: number; sent: number; ok: number; m?: number };
export type PN = { name: string; net: number; ok: number; orders: number; ads: number };
export type Ins = { days: number; orders: number; sent: number; ok: number; refused: number; cancelled: number; late: number; gross: number; sales: number; refused_cost: number; ads: number; clients: number; repeat: { n: number; sales: number }; dead_ads: { amount: number; n: number }; sleep: { amount: number; n: number }; products: PN[]; worst: PN[]; core: { n: number; all: number }; hours: G[]; week: G[]; sources: G[]; places: G[]; drivers: G[]; daily: { d: string; n: number; m: number; open: number }[] };

export type Leak = { key: string; title: string; amount: number; real: boolean; do: string };
// real = argent déjà sorti ou immobilisé. Sinon : ventes manquées, estimées avec votre marge et votre taux de livraison réels.
export function leaksOf(d: Ins): Leak[] {
  const each = d.ok ? d.gross / d.ok : 0, rate = d.sent ? d.ok / d.sent : 0; const n = (x: number, a: string, b = a + 's') => x + ' ' + (x > 1 ? b : a);
  const l: Leak[] = [
    { key: 'ads', title: 'Pub sans vente livrée', amount: d.dead_ads.amount, real: true, do: n(d.dead_ads.n, 'produit') + ' en pub sans une seule livraison. Coupez, ou changez la vidéo aujourd’hui.' },
    { key: 'sleep', title: 'Stock qui dort', amount: d.sleep.amount, real: true, do: n(d.sleep.n, 'produit') + ' sans commande depuis 28 jours. Écoulez-les dans l’onglet Stock.' },
    { key: 'refus', title: 'Colis refusés', amount: d.refused_cost + d.refused * each * 0.5, real: false, do: n(d.refused, 'refus', 'refus') + '. Reconfirmez le montant et l’heure juste avant de partir. La moitié est récupérable avec un bon appel.' },
    { key: 'late', title: 'Commandes jamais traitées', amount: d.late * each * rate, real: false, do: n(d.late, 'commande') + ' en attente depuis plus de 24 h. Appelez-les en premier.' },
    { key: 'cancel', title: 'Commandes annulées', amount: d.cancelled * each * rate * 0.3, real: false, do: n(d.cancelled, 'annulation') + '. Relancez celles des 7 derniers jours : environ une sur trois peut revenir.' } ];
  return l.filter((x) => x.amount >= 500).sort((a, b) => b.amount - a.amount);
}
export type Cast = { days: number; orders: number; mid: number; low: number; high: number; trend: number } | null;
// Prévision : moyenne par jour de semaine, corrigée par la tendance récente. Les 3 derniers jours sont écartés pour le bénéfice : leurs colis ne sont pas tous livrés.
export function forecast(d: Ins, days = 7): Cast {
  const all = d.daily.slice(0, -1); const first = all.findIndex((x) => x.n > 0); if (first < 0) return null; const l = all.slice(first); if (l.length < 14 || d.ok < 20) return null;
  const sum = (a: any[], k: string) => a.reduce((t, x) => t + x[k], 0); const last = sum(l.slice(-7), 'n'), prev = sum(l.slice(-14, -7), 'n'); const raw = prev >= 5 ? last / prev : 1; const trend = Math.min(1.3, Math.max(0.7, 1 + (raw - 1) * 0.5));
  const w = l.slice(-28), done = l.slice(0, -3).slice(-28); const per = sum(done, 'n') ? sum(done, 'm') / sum(done, 'n') : 0; const avg = sum(w, 'n') / w.length; const at = (dow: number) => { const x = w.filter((y) => new Date(y.d + 'T12:00:00Z').getUTCDay() === dow); return x.length ? sum(x, 'n') / x.length : avg; };
  let o = 0; const start = new Date(d.daily[d.daily.length - 1].d + 'T12:00:00Z').getTime(); for (let i = 0; i < days; i++) o += at(new Date(start + i * 864e5).getUTCDay()) * trend;
  const sd = Math.sqrt(sum(w.map((y) => ({ v: (y.n - avg) ** 2 })), 'v') / w.length) * Math.sqrt(days) * 1.3 + o * 0.1; const ads = (d.ads / d.days) * days; const f = (x: number) => Math.round(x * per - ads);
  return { days, orders: Math.round(o), mid: f(o), low: f(Math.max(0, o - sd)), high: f(o + sd), trend: raw - 1 };
}
// Écart fiable seulement avec assez de colis partis : sinon on ne juge pas.
export const rateOf = (g: { sent: number; ok: number }) => (g.sent ? g.ok / g.sent : 0);
export function spread(l: G[], min = 10) { const x = l.filter((g) => g.sent >= min).sort((a, b) => rateOf(b) - rateOf(a)); if (x.length < 2) return null; const best = x[0], worst = x[x.length - 1]; const p = (best.ok + worst.ok) / (best.sent + worst.sent); const z = (rateOf(best) - rateOf(worst)) / Math.sqrt(Math.max(1e-9, p * (1 - p) * (1 / best.sent + 1 / worst.sent))); return z >= 2.3 && rateOf(best) - rateOf(worst) >= 0.08 ? { best, worst } : null; }

export type Guard = { max: number; ads: number; units: number; tests: number; lossOne: number; win30: number; cover: number; ok: boolean };
// Plafond de perte : un test raté ne prend jamais plus de 10 % du capital. Perte maximale = pub du test + décote de 20 % sur le stock pris pour tester.
export function guardOf(capital: number, cost: number, before: number, net: number, test: number, share = 0.1): Guard {
  const max = Math.floor((capital * share) / 500) * 500; const want = Math.max(3, Math.min(8, before > 0 ? Math.ceil(test / before) + 2 : 3)); const units = cost > 0 ? Math.min(want, Math.floor((capital * 0.25) / cost)) : want;
  const drop = Math.round(units * cost * 0.2); const ads = Math.max(0, Math.min(test, Math.floor((max - drop) / 500) * 500)); const lossOne = ads + drop; const win30 = Math.max(0, Math.round(net * 30));
  return { max, ads, units, lossOne, tests: lossOne > 0 ? Math.floor((capital * 0.5) / lossOne) : 0, win30, cover: lossOne > 0 ? Math.floor(win30 / lossOne) : 0, ok: units >= 2 && ads >= 5000 };
}
