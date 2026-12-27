// Scaling : la méthode change avec le prix du produit. Tous les montants viennent des chiffres de la boutique, sans IA.
import { netOf, safeNet, testBudget, type Costs } from '@/lib/pricing';
import type { State } from '@/lib/stock';

export type Ticket = 'low' | 'mid' | 'high';
export const TICKETS: Ticket[] = ['low', 'mid', 'high'];
export const ticketOf = (price: number): Ticket => (price < 10000 ? 'low' : price < 35000 ? 'mid' : 'high');
// min : ventes livrées avant de monter. step / every : hausse du budget et jours d'attente. refus : maximum accepté. wear : hausse prudente du coût pub à chaque palier.
export type Rule = { min: number; step: number; every: number; refus: number; wear: number };
export const RULES: Record<Ticket, Rule> = { low: { min: 10, step: 0.3, every: 2, refus: 0.25, wear: 0.06 }, mid: { min: 6, step: 0.2, every: 3, refus: 0.3, wear: 0.06 }, high: { min: 5, step: 0.15, every: 5, refus: 0.2, wear: 0.08 } };

export type Play = { name: string; range: string; idea: string; sell: string[]; scale: string[]; pro: string[]; never: string };
export const PLAYS: Record<Ticket, Play> = {
  low: { name: 'Petit prix', range: 'moins de 10 000 F', idea: 'Une pièce seule laisse peu : c’est le panier qui fait gagner.',
    sell: ['Mettez le pack de 2 ou 3 en avant et ajoutez un produit au même colis.', 'Vidéo courte : le problème, le résultat, le prix. Décision en quelques secondes.', 'Appel rapide : confirmez l’adresse, puis proposez le pack.', 'Livrez par quartier pour regrouper les courses.'],
    scale: ['Beaucoup de vidéos : 3 à 5 nouvelles par semaine, gardez les 2 meilleures.', 'Montez le budget par petites hausses rapprochées.', 'Ouvrez TikTok dès que Facebook est rentable.', 'Vendez aussi en gros aux boutiques à partir de 10 pièces.'],
    pro: ['Vendez le résultat en 3 formules : une pièce, le pack conseillé, le grand pack. La formule du milieu doit être la plus rentable pour vous.', 'Le vrai gain vient de la 2e commande : relancez chaque client livré à J+10 avec un produit qui complète le premier, sans pub à payer.', 'Groupez 4 livraisons par quartier et par demi-journée, puis négociez la course au lot : chaque franc gagné sur la course est un franc net.'],
    never: 'Ne montez jamais un produit vendu seul à perte en espérant vous rattraper plus tard.' },
  mid: { name: 'Prix moyen', range: 'de 10 000 à 35 000 F', idea: 'Le client compare avant d’acheter : il lui faut une preuve et une offre claire.',
    sell: ['Montrez le vrai produit en main, puis à l’usage, avant de donner le prix.', 'Proposez toujours le pack de 2 avec livraison offerte.', 'Appelez dans les 15 minutes et répondez à une seule peur : qualité, taille ou panne.', 'Rappelez le paiement après vérification et le délai de retour.'],
    scale: ['Montez le budget par paliers et ne touchez à rien entre deux.', 'Copiez l’annonce gagnante avec une nouvelle vidéo, sans modifier l’originale.', 'Variez l’angle : le besoin, le cadeau, la fête, l’économie.', 'Quand Bamako plafonne, ouvrez les régions, puis un autre pays.'],
    pro: ['Faites travailler la pub sur vos acheteurs, pas sur vos visiteurs : envoyez l’achat au pixel et laissez l’audience large.', 'Avant la livraison, envoyez une courte vidéo du colis du client : il voit que c’est vrai et refuse moins.', 'Négociez à chaque palier : à 10, 30 puis 50 pièces, demandez un nouveau prix. 500 F de moins à l’achat valent mieux que 500 F de plus au client.', 'Gardez toujours une vidéo prête d’avance : le jour où le coût monte, vous remplacez, vous n’attendez pas.'],
    never: 'Ne changez pas le prix, la vidéo et le budget le même jour : vous ne sauriez plus ce qui a marché.' },
  high: { name: 'Prix élevé', range: '35 000 F et plus', idea: 'On vend de la confiance. Moins de commandes, mais chacune compte.',
    sell: ['Longue vidéo de démonstration, puis réponses aux questions par appel ou WhatsApp.', 'Écrivez la garantie, le délai et ce qui se passe en cas de panne.', 'Demandez un petit dépôt sur vos numéros officiels avant de vous déplacer, et donnez une facture.', 'Suivez chaque intéressé 3 fois : le jour même, 2 jours après, 7 jours après.'],
    scale: ['Montez lentement : il y a peu de ventes, donc un bon jour ne prouve rien.', 'Remontrez la pub à ceux qui ont déjà vu la page ou la vidéo.', 'Ajoutez un accessoire ou une installation payante.', 'Prenez la marchandise en petite quantité ou en dépôt chez le fournisseur.'],
    pro: ['Prévendez : annoncez le délai, prenez le dépôt, puis achetez. Votre stock est payé par le client.', 'Proposez trois niveaux : le produit, le produit installé, le produit installé et suivi. Le service se vend sans stock.', 'Demandez à chaque client satisfait le contact d’un proche et remerciez-le avec un accessoire, seulement après la vente payée.', 'Visez aussi les boutiques, écoles, maquis et bureaux : une seule visite peut valoir dix clients.'],
    never: 'N’achetez pas de gros stock avant 5 ventes livrées et payées.' },
};
// Les six leviers, dans l'ordre : on passe au suivant quand le précédent plafonne.
export const LEVERS: [string, string][] = [
  ['Le budget', 'Montez la pub qui marche, palier par palier.'],
  ['Les vidéos', 'Une nouvelle vidéo toutes les 2 à 3 semaines, avant que l’ancienne ne fatigue.'],
  ['Le panier', 'Pack, produit ajouté, relance des anciens clients : plus d’argent sans plus de pub.'],
  ['Les canaux', 'TikTok, vidéos gratuites, puis revendeurs.'],
  ['Les zones', 'Les régions par car, puis un pays avec un closeur sur place.'],
  ['Le produit suivant', 'Testez toujours le prochain pendant que celui-ci gagne.'],
];

export type Stage = 'cout' | 'couper' | 'vide' | 'test' | 'reparer' | 'refus' | 'proteger' | 'stock' | 'tenir' | 'monter';
export type In = { price: number; cost: number; stock: number; delivered: number; refused: number; ads: number; state: State; cover: number | null; cut: boolean };
export function stageOf(p: In, c: Costs, target: number, r: Rule): Stage {
  if (!(p.cost > 0)) return 'cout'; if (p.cut || p.state === 'ecouler') return 'couper'; if (p.stock <= 0) return 'vide';
  if (p.delivered < r.min || !c.cpaReal || !(p.ads > 0)) return 'test';
  const net = netOf(p.price, p.cost, 1, c); const sent = p.delivered + p.refused;
  if (net < safeNet(target, c.safe)) return 'reparer'; if (sent > 0 && p.refused / sent > r.refus) return 'refus';
  if (p.state === 'ralentir') return 'proteger'; if (net < target) return 'tenir'; if (p.cover != null && p.cover < r.every + 2) return 'stock'; return 'monter';
}
// Pub maximum par vente livrée, et la même chose par commande reçue (une partie n'arrive jamais à la livraison).
export const limitsOf = (price: number, cost: number, c: Costs, target: number) => { const before = netOf(price, cost, 1, { ...c, cpa: 0 }); return { before, good: Math.max(0, before - target), max: Math.max(0, before - safeNet(target, c.safe)), test: testBudget(price, cost, c) }; };
export type Rung = { day: number; budget: number; cpa: number; sales: number; profit: number; stock: number; cash: number; ok: boolean };
// Paliers : le coût d'une vente monte un peu à chaque hausse. On s'arrête quand il dépasse la limite ou quand le bénéfice du jour ne monte plus.
export function ladder(budget: number, price: number, cost: number, c: Costs, target: number, r: Rule, n = 6): Rung[] {
  const l = limitsOf(price, cost, c, target); const out: Rung[] = []; let b = budget, last = -Infinity;
  if (!(budget > 0) || !(c.cpa > 0)) return out;
  for (let i = 0; i < n; i++) { const cpa = c.cpa * (1 + r.wear) ** i, sales = b / cpa, profit = sales * l.before - b, stock = Math.ceil(sales * 7);
    const ok = cpa <= l.max && profit > last; out.push({ day: 1 + i * r.every, budget: Math.round(b / 100) * 100, cpa: Math.round(cpa), sales, profit: Math.round(profit), stock, cash: Math.round((stock * cost + b * 7) / 500) * 500, ok }); if (!ok) break; last = profit; b *= 1 + r.step; }
  return out;
}
