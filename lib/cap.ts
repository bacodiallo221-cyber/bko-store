// Calculs du cap : ici, aucun chiffre ne vient de l'IA. Tout est fait à partir des vraies ventes de la boutique.
export type Goal = { id: string; title: string; metric: 'net' | 'ventes' | 'livrees' | 'epargne' | 'libre'; target: number; done: number; start_on: string; due_on: string; status: string };
export const METRIC: Record<Goal['metric'], [string, string]> = { net: ['Bénéfice net', 'F'], ventes: ['Argent encaissé', 'F'], livrees: ['Colis livrés', 'colis'], epargne: ['Argent mis de côté', 'F'], libre: ['Objectif libre', ''] };
const D = 864e5; const at = (s: string) => +new Date(s + 'T00:00:00Z');
export type Pace = { pct: number; left: number; days: number; perDay: number; sales: number | null; orders: number | null; ads: number | null; expected: number; state: 'atteint' | 'avance' | 'rythme' | 'retard' | 'fini' };
// avg : bénéfice net moyen par colis livré ; basket : encaissement moyen ; close : part des commandes reçues qui finissent livrées.
export function paceOf(g: Goal, done: number, k: { avg: number; basket: number; close: number; cpa: number }, today = new Date().toISOString().slice(0, 10)): Pace {
  const total = Math.max(1, Math.round((at(g.due_on) - at(g.start_on)) / D) + 1); const gone = Math.min(total, Math.max(0, Math.round((at(today) - at(g.start_on)) / D)));
  const days = Math.max(0, Math.round((at(g.due_on) - at(today)) / D) + 1); const left = Math.max(0, g.target - done); const pct = g.target > 0 ? Math.max(0, Math.min(100, Math.round((done / g.target) * 100))) : 0;
  const expected = Math.round((g.target * gone) / total); const perDay = days > 0 ? Math.ceil(left / days) : left;
  const unit = g.metric === 'net' || g.metric === 'epargne' ? k.avg : g.metric === 'ventes' ? k.basket : g.metric === 'livrees' ? 1 : 0;
  const sales = unit > 0 && left > 0 && days > 0 ? Math.max(1, Math.ceil(left / days / unit)) : null; const orders = sales ? Math.ceil(sales / Math.max(0.1, k.close)) : null;
  const state = left === 0 && g.target > 0 ? 'atteint' : days === 0 ? 'fini' : done >= expected * 1.1 && gone > 0 ? 'avance' : done >= expected * 0.85 ? 'rythme' : 'retard';
  return { pct, left, days, perDay, sales, orders, ads: sales ? sales * Math.round(k.cpa) : null, expected, state };
}
export type Rule = { relance: number; reserve: number; expansion: number; perso: number };
export const POTS: [keyof Rule, string, string][] = [['relance', 'Relancer', 'Stock et pub du mois suivant'], ['reserve', 'Réserve', 'Trois mois de dépenses en cas de coup dur'], ['expansion', 'Expansion', 'Nouveau pays ou nouveau projet'], ['perso', 'Pour moi', 'Votre salaire']];
export const BASE: Rule = { relance: 50, reserve: 20, expansion: 20, perso: 10 };
export const ruleSum = (r: Rule) => r.relance + r.reserve + r.expansion + r.perso;
// Le dernier pot absorbe l'arrondi : la somme des pots est toujours égale au bénéfice.
export function split(net: number, r: Rule): Rule { if (net <= 0) return { relance: 0, reserve: 0, expansion: 0, perso: 0 }; const f = (p: number) => Math.round((net * p) / 100 / 100) * 100; const a = f(r.reserve), b = f(r.expansion), c = f(r.perso); return { reserve: a, expansion: b, perso: c, relance: Math.max(0, net - a - b - c) }; }
