import { country } from '@/lib/countries';

// Contrat d'engagement entre la boutique et un membre de l'équipe (livreur, closeur, agence).
// Le texte exact accepté est archivé côté base (contract_signatures) avec le nom tapé, la date et l'empreinte.
// Modèle de départ : la boutique peut ajouter ses propres clauses ; à faire relire par un juriste du pays si besoin.
export type ContractInput = {
  shop: string; address?: string | null; name: string; phone: string;
  kind?: 'livreur' | 'closeur' | 'agence'; also_closer?: boolean; country?: string | null;
  closer_rate?: number | null; extra?: string | null; version?: number | null;
};

export function roleLabel(p: Pick<ContractInput, 'kind' | 'also_closer'>) {
  return p.kind === 'closeur' ? 'Closeur' : p.kind === 'agence' ? 'Agence partenaire' : p.also_closer ? 'Livreur-closeur' : 'Livreur';
}

function mission(p: ContractInput) {
  if (p.kind === 'closeur') return 'appeler les clients de la boutique, confirmer leurs commandes avec honnêteté et transmettre les commandes confirmées au livreur indiqué.';
  if (p.kind === 'agence') return 'recevoir, garder et/ou livrer les colis que la boutique lui confie, encaisser le montant indiqué et rendre un relevé exact.';
  if (p.also_closer) return 'appeler les clients de la boutique, confirmer leurs commandes, puis livrer les colis et encaisser exactement le montant indiqué dans l’application.';
  return 'livrer les colis que la boutique lui confie et encaisser exactement le montant indiqué dans l’application.';
}

// Version courte : une règle par ligne, des mots simples. Les détails propres à la boutique vont dans ses clauses.
export function contractText(p: ContractInput): string {
  const c = country(p.country); const loi = c.name === 'Mali' ? 'au Mali' : 'dans le pays où il travaille (' + c.name + ')';
  const livre = p.kind !== 'closeur'; const appelle = p.kind === 'closeur' || !!p.also_closer;
  const prime = (p.closer_rate ? p.closer_rate + ' F' : 'le montant affiché dans l’application') + ' par commande confirmée, selon la règle affichée dans l’application';
  const pay = p.kind === 'closeur' ? prime
    : p.kind === 'agence' ? 'les tarifs convenus avec la boutique, visibles dans son relevé'
      : 'le prix de la course affiché dans l’application pour chaque colis livré. Si le client refuse après l’appel : la moitié de la course' + (p.also_closer ? '. En plus : ' + prime : '');
  const art: [string, string][] = [
    ['Travail', 'Le membre s’engage à ' + mission(p)],
    ['Paie', 'Il reçoit ' + pay + '. Pas de salaire fixe.'],
    ['Argent des clients', livre
      ? 'Tout l’argent encaissé appartient à la boutique. Il le remet en entier, dans le délai demandé, en main propre au propriétaire ou sur les numéros affichés dans l’application. Il ne le garde pas, ne le prête pas et ne l’utilise pas.'
      : 'Il n’encaisse rien. Le client paie le livreur ou les numéros affichés dans l’application, jamais un autre numéro.'],
    ...(livre ? [['Colis', 'Les colis appartiennent à la boutique. Il en est responsable jusqu’à la livraison ou au retour. Il rembourse ce qui est perdu ou abîmé par sa faute.'] as [string, string]] : []),
    ['Prix', 'Il ne change aucun prix. Une réduction est permise seulement si l’application la propose ou si la boutique est d’accord. Le client paie exactement le total affiché.'],
    ['Clients', 'Les noms, numéros et adresses restent secrets. Il les utilise seulement pour le travail de la boutique et ne vend rien à ces clients pour son propre compte.'],
    ['Suivi', 'L’application enregistre ses ' + (appelle ? (livre ? 'appels, ses ' : 'appels et ses ') : '') + 'actions sur les commandes' + (livre ? ', l’argent encaissé et sa position pendant le travail' : '') + '. Il est d’accord.'],
    ['Vol ou fraude', 'La boutique peut arrêter le travail tout de suite, demander le remboursement et porter plainte. La loi en vigueur ' + loi + ' s’applique.'],
    ['Désaccord et fin', 'En cas de désaccord, on cherche d’abord une solution ensemble, puis on va devant le tribunal compétent. Chacun peut arrêter la collaboration ; le membre rend alors tout de suite l’argent, les colis et le matériel.'],
  ];
  const lines = ['CONTRAT DE COLLABORATION', '',
    'La boutique : ' + p.shop + (p.address ? ', ' + p.address : ''),
    'Le membre : ' + p.name + ', ' + p.phone + ', ' + roleLabel(p).toLowerCase()];
  art.forEach(([t, x], i) => lines.push('', (i + 1) + '. ' + t + '. ' + x));
  const extra = (p.extra || '').trim();
  if (extra) lines.push('', (art.length + 1) + '. Règles de la boutique', extra);
  lines.push('', 'Signature. En écrivant son nom et en touchant « J’accepte et je m’engage », le membre confirme qu’il a lu, compris et accepté ce contrat. La date, l’heure, son numéro et sa position sont gardés comme preuve.' + (p.version ? ' (Version ' + p.version + ')' : ''));
  return lines.join('\n').replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}
