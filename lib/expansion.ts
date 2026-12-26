// Premiers repères par pays, trouvés sur le web le 26 décembre 2026, avec la source de chaque chiffre.
// Ce sont des ordres de grandeur (souvent d'un seul site) : à confirmer par un appel et un petit test avant d'envoyer du stock.
export type Rep = { code: string; name: string; flag: string; city: string; money: string; lead: string; facts: [string, string, string][]; partners: [string, string, string][]; first: string[] };
const K = 'https://kolonell.com/fr/blog/'; const E = 'https://easysellapp.com/blogs/wiki/';
export const REPERES: Rep[] = [
  { code: 'CI', name: 'Côte d’Ivoire', flag: '🇨🇮', city: 'Abidjan', money: 'FCFA', lead: 'Le plus grand marché voisin, même monnaie, et un livreur national ouvert aux vendeurs.',
    facts: [['Population', 'environ 30 millions', E + 'ivory-coast-ecommerce-cod-shopify-market-entry-2026'], ['Refus à la livraison', '20 à 30 %', K + 'cash-on-delivery-vs-prepaye-mobile-money-abidjan-2026'], ['Coût d’un refus', '2 000 à 4 800 F', K + 'cash-on-delivery-vs-prepaye-mobile-money-abidjan-2026'], ['Bateau groupé depuis la Chine', 'environ 510 $ le m³, 34 à 40 jours', 'https://www.sino-shipping.com/fr/expedition-chine-cote-ivoire/']],
    partners: [['Jumia Delivery', 'Livraison à Abidjan et dans le pays, ouverte aux vendeurs extérieurs à Jumia', 'https://www.jumia.ci/sp-jumia-delivery'], ['AGL', 'Transport Abidjan–Bamako par train puis camion', 'https://aglgroup.com/en/News/corridor-Mali']],
    first: ['Demander à Jumia Delivery le prix par colis et le délai de versement de l’argent encaissé', 'Trouver un closeur ivoirien et lui ouvrir le pays dans Zelvo', 'Tester un seul produit avec 20 à 30 pièces'] },
  { code: 'SN', name: 'Sénégal', flag: '🇸🇳', city: 'Dakar', money: 'FCFA', lead: 'Même monnaie, clients habitués à Wave, bonne base pour livrer la sous-région.',
    facts: [['Livraisons ratées à Dakar', '18 à 30 %', K + 'reduire-taux-echec-livraison-cash-dakar-2026'], ['Ce qui les réduit', 'confirmation WhatsApp la veille', K + 'reduire-taux-echec-livraison-cash-dakar-2026'], ['Coût d’un retour', '1 500 à 3 000 F', K + 'paiement-ecommerce-livraison-cod-vs-prepaye-senegal-2026']],
    partners: [['Jumia Sénégal', 'Centre logistique de 10 000 m² ouvert à Thiaroye en mai 2026 : demander l’offre pour vendeurs extérieurs', 'https://www.capmad.com/article/de-thiaroye-a-leconomie-de-plateforme-comment-la-logistique-est-devenue-larme-secrete-des-e-commercants-africains'], ['La Poste du Sénégal', 'Villes hors de Dakar, plus lent', E + 'senegal-ecommerce-cod-shopify-market-entry-2026']],
    first: ['Proposer Wave en plus du paiement à la livraison', 'Confirmer chaque commande la veille sur WhatsApp', 'Comparer trois livreurs de Dakar avant de choisir'] },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', city: 'Ouagadougou', money: 'FCFA', lead: 'Voisin direct, même monnaie, petites courses pas chères.',
    facts: [['Livraison en ville', '1 000 à 2 500 F', K + 'livraison-dernier-kilometre-ouagadougou-couts-2026'], ['Échec au premier passage', '10 à 20 %', K + 'livraison-dernier-kilometre-ouagadougou-couts-2026'], ['Retour de l’argent', '4 à 7 jours', K + 'reconciliation-paiement-livraison-cash-fuite-tresorerie-ouagadougou-2026']],
    partners: [['Sonapost / Chronopost', 'Livraison à domicile dans les grandes villes', 'https://unctad.org/meetings/en/Presentation/dtl_uemoa2018p24_irouamba_fr.pdf']],
    first: ['Vérifier la sécurité de la route et le délai du car avant d’envoyer du stock', 'Fixer par écrit le jour de versement de l’argent', 'Commencer par Ouagadougou seulement'] },
  { code: 'BJ', name: 'Bénin', flag: '🇧🇯', city: 'Cotonou', money: 'FCFA', lead: 'Même monnaie et un port, mais plus loin de Bamako.',
    facts: [['Échec en paiement à la livraison', 'environ 20 %', K + 'paiement-livraison-vs-prepaye-taux-echec-cotonou-2026'], ['Coût d’un refus', 'environ 2 500 F', K + 'paiement-livraison-vs-prepaye-taux-echec-cotonou-2026']],
    partners: [], first: ['Lancer la recherche complète pour trouver des livreurs vérifiés', 'Faire venir le stock directement par Cotonou'] },
  { code: 'GN', name: 'Guinée', flag: '🇬🇳', city: 'Conakry', money: 'GNF', lead: 'Peu de concurrence en ligne, mais une autre monnaie et des clients à convaincre.',
    facts: [['Adultes ayant déjà acheté en ligne', '4,3 %', 'https://kolonell.com/fr/agence-web-conakry/site-e-commerce'], ['Livraison par colis', '2 000 à 3 500 F', K + 'cout-reel-boutique-en-ligne-conakry-2026'], ['Clients perdus sans paiement à la livraison', '60 à 70 %', K + 'creer-boutique-en-ligne-conakry-guinee-2026']],
    partners: [['Colis’Mart', 'Livraison dans tout le pays, jeune entreprise créée en 2017', 'https://www.wearetech.africa/fr/fils/solutions/colismart-donne-aux-guineens-le-pouvoir-dacheminer-leurs-colis-a-travers-le-pays-en-quelques-clics']],
    first: ['Suivre le cours du franc guinéen avant de fixer les prix', 'Afficher « paiement à la livraison » partout', 'Appeler Colis’Mart pour vérifier qu’ils encaissent pour vous'] },
];
export const REGIONS = ['Afrique de l’Ouest', 'Afrique centrale', 'Afrique du Nord', 'Afrique de l’Est et australe', 'Golfe', 'Europe et diaspora', 'Amérique latine', 'Monde entier'];
