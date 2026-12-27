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

export function contractText(p: ContractInput): string {
  const c = country(p.country);
  const pays = c.name;
  const role = roleLabel(p);
  const pay = p.kind === 'closeur'
    ? 'une commission par commande, selon le tarif affiché dans l’application'
    : p.kind === 'agence'
      ? 'les tarifs convenus avec la boutique et affichés dans son relevé'
      : p.also_closer
        ? 'le prix de chaque course réussie, plus une commission pour chaque commande qu’il confirme lui-même' + (p.closer_rate ? ' (' + p.closer_rate + ' F à ce jour)' : '') + ', selon les tarifs affichés dans l’application'
        : 'le prix de chaque course réussie, selon le tarif affiché dans l’application';
  const lines = [
    'ENGAGEMENT DE COLLABORATION',
    '',
    'Entre la boutique « ' + p.shop + ' »' + (p.address ? ' (' + p.address + ')' : '') + ', représentée par son propriétaire, ci-après « la boutique »,',
    'et ' + p.name + ', téléphone ' + p.phone + ', en qualité de ' + role + ', ci-après « le membre ».',
    '',
    '1. Mission. Le membre s’engage à ' + mission(p),
    '',
    '2. Argent encaissé. Tout l’argent encaissé auprès des clients appartient à la boutique. Le membre le remet en totalité, uniquement sur les numéros affichés dans l’application ou en main propre au propriétaire, dans les délais demandés par la boutique. Il ne garde, ne prête et n’utilise jamais cet argent.',
    '',
    '3. Marchandise. Les produits confiés restent la propriété de la boutique. Le membre en est responsable jusqu’à leur livraison au client ou leur retour à la boutique. Tout produit manquant ou abîmé par sa faute lui est demandé.',
    '',
    '4. Prix et ventes. Le membre ne change aucun prix, ne fait aucune remise sans l’accord de la boutique (les montants que l’application lui propose valent accord ; toute remise doit y être enregistrée et le client paie exactement le total affiché), et ne vend jamais les produits de la boutique ni des produits semblables pour son propre compte auprès de ses clients.',
    '',
    '5. Clients. Les noms, numéros et adresses des clients sont confidentiels. Le membre ne les garde pas, ne les partage pas et ne les contacte que pour le travail de la boutique.',
    '',
    '6. Rémunération. Le membre reçoit ' + pay + '. Les montants et les paiements sont visibles dans l’application.',
    '',
    '7. Suivi. Le membre accepte que l’application enregistre ses actions (appels, statuts des commandes, encaissements' + (p.kind === 'closeur' ? '' : ', position pendant le travail si la boutique la demande') + ') afin que la boutique puisse contrôler le travail.',
    '',
    '8. Vol, détournement et litiges. En cas de vol, de détournement d’argent ou de marchandise, d’abus de confiance ou de fraude, la boutique peut mettre fin immédiatement à la collaboration, réclamer le remboursement de tout ce qui manque et porter plainte auprès des autorités. Le membre reconnaît que les lois de ' + (pays === 'Mali' ? 'la République du Mali' : pays) + ', où il exerce, s’appliquent, y compris les sanctions prévues contre le vol et l’abus de confiance. Tout litige est d’abord réglé à l’amiable ; à défaut, il est porté devant les juridictions compétentes de ce pays.',
    '',
    '9. Fin de la collaboration. Chacun peut y mettre fin à tout moment. Le membre rend alors immédiatement l’argent, la marchandise et tout ce qui appartient à la boutique.',
  ];
  const extra = (p.extra || '').trim();
  if (extra) lines.push('', '10. Clauses ajoutées par la boutique.', extra);
  lines.push('', 'Acceptation. En tapant son nom complet et en touchant « J’accepte et je m’engage », le membre déclare avoir lu, compris et accepté cet engagement. La date, l’heure, son numéro et sa position sont enregistrés comme preuve.' + (p.version ? ' (Version ' + p.version + ')' : ''));
  return lines.join('\n');
}
