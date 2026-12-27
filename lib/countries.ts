import { COUNTRIES, type Country } from './africa';
export { COUNTRIES, type Country };

// Pays d'origine de la plateforme (BKO-STORE) : garde ses règles (numéros de la boutique, dépôts, zones, cars, reçus).
export const HOME = 'ML';
const BY = new Map(COUNTRIES.map((c) => [c.code, c]));
export const country = (code?: string | null): Country => BY.get(String(code || HOME).toUpperCase()) || BY.get(HOME)!;
export const curLabel = (cur: string) => (cur === 'XOF' || cur === 'XAF' ? 'F CFA' : cur);
export const curShort = (cur: string) => (cur === 'XOF' || cur === 'XAF' ? 'F' : cur);
export const money = (n: number | null | undefined, cur = 'XOF') =>
  (Number(n) || 0).toLocaleString('fr-FR').replace(/ | /g, ' ') + ' ' + curShort(cur);

// Guides par marché : de quoi préparer un produit et une page qui inspire confiance.
// Les transporteurs sont des pistes à confirmer au guichet ; aucun tarif n'est inventé.
export type Guide = {
  capital: string; cities: string[]; money: string[]; telcos: string[]; langs: string; transport: string[];
  delivery: string; prices: string; ads: string[]; trust: string[];
};
export const GUIDES: Record<string, Guide> = {
  ML: { capital: 'Bamako', cities: ['Bamako', 'Kati', 'Ségou', 'Sikasso', 'Koutiala', 'Kayes', 'Mopti', 'Koulikoro', 'Bougouni', 'San', 'Kita', 'Gao', 'Tombouctou'],
    money: ['Orange Money', 'Moov Money', 'Wave'], telcos: ['Orange', 'Moov Africa Malitel', 'Telecel'], langs: 'Français, bambara',
    transport: ['Diarra Transport', 'Bani Transport', 'Nour Transport', 'Sonef', 'Somatra', 'Binké Transport', 'Gana Transport'],
    delivery: '24 h à Bamako, 48 à 72 h en région par car.', prices: 'Prix en fin de 500 ou 000, plus simples pour la monnaie : 10 000 F, 12 500 F, 15 000 F.',
    ads: ['Ciblez Bamako et Kati d’abord, puis les grandes villes.', 'Vidéos courtes en bambara : elles rassurent et convertissent mieux.', 'Montrez le paiement à la livraison dès la première seconde.'],
    trust: ['Paiement à la livraison', 'Numéro malien visible', 'Livraison rapide à Bamako'] },
  SN: { capital: 'Dakar', cities: ['Dakar', 'Pikine', 'Guédiawaye', 'Rufisque', 'Keur Massar', 'Thiès', 'Mbour', 'Touba', 'Kaolack', 'Saint-Louis', 'Ziguinchor', 'Diourbel', 'Louga', 'Tambacounda', 'Kolda'],
    money: ['Wave', 'Orange Money', 'Mixx by Yas'], telcos: ['Orange (Sonatel)', 'Yas (ex-Free)', 'Expresso'], langs: 'Français, wolof',
    transport: ['Sénégal Dem Dikk (lignes interurbaines)', 'Gare routière des Baux Maraîchers (7 places, Ndiaga Ndiaye)', 'Salam Transports (Dakar – Tambacounda)'],
    delivery: '24 h à Dakar et banlieue, 48 à 72 h en région.', prices: 'Le client compare beaucoup : 10 000 F, 12 500 F, 15 000 F. Wave est le réflexe pour payer.',
    ads: ['Ciblez Dakar, Pikine, Guédiawaye, Rufisque puis Thiès et Touba.', 'Une phrase en wolof dans la vidéo crée la proximité.', 'Évitez de publier pendant la prière du vendredi après-midi.'],
    trust: ['Paiement à la livraison', 'Paiement Wave accepté', 'Numéro sénégalais (+221) visible'] },
  CI: { capital: 'Abidjan', cities: ['Abidjan', 'Yopougon', 'Abobo', 'Cocody', 'Bouaké', 'Daloa', 'Yamoussoukro', 'San-Pédro', 'Korhogo', 'Man', 'Gagnoa', 'Divo', 'Grand-Bassam'],
    money: ['Wave', 'Orange Money', 'MTN MoMo', 'Moov Money'], telcos: ['Orange', 'MTN', 'Moov Africa'], langs: 'Français, nouchi, dioula',
    transport: ['UTB (UTB Express pour les colis)', 'STIF', 'TSR (agences courrier)', 'CTE'],
    delivery: '24 h dans le Grand Abidjan, 48 à 72 h à l’intérieur via les compagnies (colis au guichet).', prices: 'Habitués aux promos : 10 000 F, 15 000 F, « 2 achetés = livraison offerte ».',
    ads: ['Ciblez commune par commune à Abidjan (Yopougon, Abobo, Cocody…).', 'Un ton direct, un peu nouchi, marche très bien en vidéo.', 'Montrez de vrais clients ivoiriens qui reçoivent le colis.'],
    trust: ['Paiement à la livraison', 'Numéro ivoirien à 10 chiffres visible', 'Livraison dans tout Abidjan'] },
  BF: { capital: 'Ouagadougou', cities: ['Ouagadougou', 'Bobo-Dioulasso', 'Koudougou', 'Ouahigouya', 'Banfora', 'Kaya', 'Tenkodogo', 'Fada N’Gourma', 'Dédougou'],
    money: ['Orange Money', 'Moov Money', 'Sank Money'], telcos: ['Orange', 'Moov Africa', 'Telecel'], langs: 'Français, mooré, dioula',
    transport: ['TSR', 'TCV', 'Rakieta', 'Rahimo', 'Elitis (Sissiman Tours)', 'SNTB Saga Express', 'STAF (activité suspendue en 2026 : vérifier)'],
    delivery: '24 h à Ouagadougou, 48 à 72 h vers Bobo-Dioulasso et les régions.', prices: 'Prix serrés : 7 500 F, 10 000 F, 12 500 F.',
    ads: ['Ciblez Ouagadougou et Bobo-Dioulasso.', 'Quelques mots en mooré ou dioula dans la vidéo.', 'Insistez sur la solidité et la garantie du produit.'],
    trust: ['Paiement à la livraison', 'Numéro burkinabè (+226) visible'] },
  GN: { capital: 'Conakry', cities: ['Conakry', 'Kaloum', 'Matam', 'Ratoma', 'Matoto', 'Dixinn', 'Coyah', 'Dubréka', 'Kindia', 'Labé', 'Kankan', 'Nzérékoré', 'Boké', 'Mamou', 'Siguiri'],
    money: ['Orange Money', 'MoMo'], telcos: ['Orange', 'MTN'], langs: 'Français, pular, soussou, malinké',
    transport: ['Gares routières de Conakry (taxis-brousse, minibus)', 'Compagnies locales à confirmer avec votre closeur'],
    delivery: '24 à 48 h à Conakry (embouteillages), 2 à 5 jours en région.', prices: 'Prix en francs guinéens, arrondis : 150 000 GNF, 250 000 GNF.',
    ads: ['Ciblez Ratoma, Matoto, Matam, Dixinn, Kaloum.', 'Vidéos en pular ou soussou selon la zone.', 'Affichez le prix en GNF, jamais en F CFA.'],
    trust: ['Paiement à la livraison', 'Numéro guinéen (+224) visible'] },
  NE: { capital: 'Niamey', cities: ['Niamey', 'Maradi', 'Zinder', 'Tahoua', 'Dosso', 'Agadez', 'Tillabéri', 'Diffa'],
    money: ['Airtel Money', 'Moov Money'], telcos: ['Airtel', 'Moov Africa', 'Niger Telecom'], langs: 'Français, haoussa, zarma',
    transport: ['Gare routière de Niamey', 'Compagnies interurbaines à confirmer avec votre closeur'],
    delivery: '24 h à Niamey, 2 à 4 jours vers Maradi, Zinder, Tahoua.', prices: '10 000 F, 15 000 F, 20 000 F.',
    ads: ['Ciblez Niamey, Maradi, Zinder.', 'Vidéos en haoussa ou zarma.', 'Insistez sur la livraison et le paiement à la réception.'],
    trust: ['Paiement à la livraison', 'Numéro nigérien (+227) visible'] },
  TG: { capital: 'Lomé', cities: ['Lomé', 'Agoè', 'Baguida', 'Tsévié', 'Kpalimé', 'Atakpamé', 'Sokodé', 'Kara', 'Aného', 'Dapaong'],
    money: ['T-Money', 'Flooz (Moov Money)'], telcos: ['Yas (ex-Togocom)', 'Moov Africa'], langs: 'Français, éwé, kabyè',
    transport: ['Gares routières de Lomé', 'Compagnies interurbaines à confirmer avec votre closeur'],
    delivery: '24 h à Lomé, 48 à 72 h vers Kara, Sokodé, Dapaong.', prices: '10 000 F, 12 000 F, 15 000 F.',
    ads: ['Ciblez Lomé et Agoè d’abord.', 'Une touche en éwé rassure à Lomé.', 'Montrez la remise en main propre.'],
    trust: ['Paiement à la livraison', 'Numéro togolais (+228) visible'] },
  BJ: { capital: 'Cotonou', cities: ['Cotonou', 'Abomey-Calavi', 'Porto-Novo', 'Parakou', 'Bohicon', 'Ouidah', 'Djougou', 'Natitingou', 'Lokossa'],
    money: ['MTN MoMo', 'Moov Money', 'Celtiis Cash'], telcos: ['MTN', 'Moov Africa', 'Celtiis'], langs: 'Français, fon, yoruba',
    transport: ['Gares routières de Cotonou', 'Compagnies interurbaines à confirmer avec votre closeur'],
    delivery: '24 h à Cotonou et Calavi, 48 à 72 h vers Parakou et le nord.', prices: '10 000 F, 15 000 F, 20 000 F.',
    ads: ['Ciblez Cotonou, Abomey-Calavi, Porto-Novo.', 'Numéros béninois à 10 chiffres (01…) : affichez le bon format.', 'Une phrase en fon dans la vidéo.'],
    trust: ['Paiement à la livraison', 'Numéro béninois (+229 01…) visible'] },
  CM: { capital: 'Yaoundé', cities: ['Douala', 'Yaoundé', 'Bafoussam', 'Bamenda', 'Garoua', 'Maroua', 'Ngaoundéré', 'Kribi', 'Limbé', 'Bertoua', 'Ebolowa'],
    money: ['MTN MoMo', 'Orange Money'], telcos: ['MTN', 'Orange', 'Camtel', 'Nexttel'], langs: 'Français, anglais (Nord-Ouest, Sud-Ouest)',
    transport: ['Buca Voyages', 'Touristique Express (à vérifier)', 'Général Express (à vérifier)'],
    delivery: '24 h à Douala et Yaoundé, 48 à 72 h ailleurs par agence de voyage (colis).', prices: 'Prix en F CFA (XAF) : 10 000 F, 15 000 F, 25 000 F.',
    ads: ['Ciblez Douala et Yaoundé séparément.', 'Pages bilingues pour Bamenda et Buea.', 'Le Camerounais aime les preuves : vidéos réelles, avis.'],
    trust: ['Paiement à la livraison', 'Numéro camerounais (+237 6…) visible'] },
  GA: { capital: 'Libreville', cities: ['Libreville', 'Owendo', 'Akanda', 'Port-Gentil', 'Franceville', 'Oyem', 'Moanda', 'Lambaréné'],
    money: ['Airtel Money', 'Moov Money'], telcos: ['Airtel', 'Moov Africa'], langs: 'Français',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 h dans le Grand Libreville.', prices: 'Pouvoir d’achat plus élevé : 15 000 F, 25 000 F, 35 000 F.',
    ads: ['Ciblez Libreville, Owendo, Akanda.', 'Mettez la qualité et la marque en avant.'], trust: ['Paiement à la livraison', 'Numéro gabonais (+241) visible'] },
  CG: { capital: 'Brazzaville', cities: ['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Owando', 'Ouesso'],
    money: ['MTN MoMo', 'Airtel Money'], telcos: ['MTN', 'Airtel'], langs: 'Français, lingala, kituba',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 h à Brazzaville et Pointe-Noire.', prices: '10 000 F, 20 000 F, 30 000 F.',
    ads: ['Ciblez Brazzaville et Pointe-Noire séparément.', 'Lingala dans la vidéo.'], trust: ['Paiement à la livraison', 'Numéro congolais (+242) visible'] },
  CD: { capital: 'Kinshasa', cities: ['Kinshasa', 'Lubumbashi', 'Mbuji-Mayi', 'Kisangani', 'Goma', 'Bukavu', 'Kolwezi', 'Matadi', 'Kananga'],
    money: ['M-Pesa', 'Orange Money', 'Airtel Money', 'Afrimoney'], telcos: ['Vodacom', 'Orange', 'Airtel', 'Africell'], langs: 'Français, lingala, swahili',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 à 48 h à Kinshasa, ailleurs selon la ville (souvent par avion).', prices: 'Prix souvent pensés en dollars, payés en francs congolais : affichez clairement la monnaie choisie.',
    ads: ['Ciblez Kinshasa commune par commune.', 'Lingala à Kinshasa, swahili à l’Est.'], trust: ['Paiement à la livraison', 'Numéro congolais (+243) visible'] },
  TD: { capital: 'N’Djaména', cities: ['N’Djaména', 'Moundou', 'Abéché', 'Sarh', 'Kélo'],
    money: ['Airtel Money', 'Moov Money'], telcos: ['Airtel', 'Moov Africa'], langs: 'Français, arabe tchadien',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 h à N’Djaména.', prices: '10 000 F, 15 000 F, 25 000 F.',
    ads: ['Ciblez N’Djaména.', 'Vidéos en arabe tchadien.'], trust: ['Paiement à la livraison', 'Numéro tchadien (+235) visible'] },
  MR: { capital: 'Nouakchott', cities: ['Nouakchott', 'Nouadhibou', 'Rosso', 'Kiffa', 'Kaédi', 'Zouérate', 'Atar'],
    money: ['Bankily', 'Masrvi', 'Sedad'], telcos: ['Mauritel', 'Mattel', 'Chinguitel'], langs: 'Arabe, hassanya, français',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 h à Nouakchott.', prices: 'Prix en ouguiya (MRU).',
    ads: ['Ciblez Nouakchott et Nouadhibou.', 'Visuels et textes en arabe hassanya.'], trust: ['Paiement à la livraison', 'Numéro mauritanien (+222) visible'] },
  GH: { capital: 'Accra', cities: ['Accra', 'Kumasi', 'Tema', 'Takoradi', 'Tamale', 'Cape Coast'],
    money: ['MTN MoMo', 'Telecel Cash', 'AT Money'], telcos: ['MTN', 'Telecel', 'AT'], langs: 'Anglais, twi',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 h à Accra et Tema.', prices: 'Prix en cedis (GHS).',
    ads: ['Pages en anglais.', 'Ciblez Accra, Kumasi, Tema.'], trust: ['Pay on delivery', 'Numéro ghanéen (+233) visible'] },
  NG: { capital: 'Abuja', cities: ['Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Kano', 'Benin City', 'Enugu'],
    money: ['OPay', 'Moniepoint', 'PalmPay', 'Virement bancaire'], telcos: ['MTN', 'Airtel', 'Glo', '9mobile'], langs: 'Anglais, pidgin',
    transport: ['Compagnies locales à confirmer avec votre closeur'], delivery: '24 à 48 h à Lagos et Abuja.', prices: 'Prix en nairas (NGN).',
    ads: ['Pages en anglais, ton pidgin dans les vidéos.', 'Ciblez Lagos et Abuja.'], trust: ['Pay on delivery', 'Numéro nigérian (+234) visible'] },
  MA: { capital: 'Rabat', cities: ['Casablanca', 'Rabat', 'Marrakech', 'Fès', 'Tanger', 'Agadir', 'Meknès', 'Oujda'],
    money: ['Espèces à la livraison', 'CashPlus', 'Wafacash'], telcos: ['Maroc Telecom', 'Orange', 'inwi'], langs: 'Arabe (darija), français',
    transport: ['Sociétés de livraison locales à confirmer avec votre closeur'], delivery: '24 à 48 h dans les grandes villes.', prices: 'Prix en dirhams (MAD) : 199 DH, 299 DH.',
    ads: ['Vidéos en darija.', 'Ciblez Casablanca, Rabat, Marrakech.'], trust: ['Paiement à la livraison', 'Numéro marocain (+212) visible'] },
};
export const guide = (code?: string | null): Guide | null => GUIDES[String(code || '').toUpperCase()] || null;
// Guide proposé + ce que la boutique a modifié (ses villes, ses moyens de paiement, ses transporteurs, ses conseils).
export function mergeGuide(code: string, over?: Partial<Guide> | null): Guide {
  const c = country(code);
  const base: Guide = guide(code) || { capital: c.name, cities: [], money: ['Mobile Money'], telcos: [], langs: '', transport: [], delivery: '', prices: '', ads: [], trust: ['Paiement à la livraison'] };
  const o: any = over || {};
  const keep = (k: keyof Guide) => (Array.isArray(o[k]) ? o[k] : typeof o[k] === 'string' && o[k].trim() ? o[k] : base[k]);
  return { ...base, cities: keep('cities'), money: keep('money'), transport: keep('transport'), ads: keep('ads'), delivery: keep('delivery'), prices: keep('prices') } as Guide;
}

// Modèle de page produit adapté au pays (à copier dans la description).
export function pageTemplate(code: string, product: string, price: string) {
  const c = country(code); const g = guide(code);
  const cap = g?.capital || 'la capitale';
  const pay = g?.money?.length ? g.money.slice(0, 2).join(' ou ') : 'Mobile Money';
  return [
    `${product} — livré chez vous à ${cap}, vous payez à la réception.`,
    '',
    `✅ Prix : ${price}`,
    `✅ Livraison ${g ? g.delivery.charAt(0).toLowerCase() + g.delivery.slice(1) : 'rapide dans tout le pays.'}`,
    `✅ Paiement en espèces à la livraison (ou ${pay} si vous préférez).`,
    `✅ Un conseiller vous appelle depuis un numéro ${c.name === 'Mali' ? 'malien' : 'local'} (+${c.dial}) pour confirmer.`,
    '',
    'Pourquoi nos clients l’adorent :',
    '• [Bénéfice 1 : le problème qu’il règle]',
    '• [Bénéfice 2 : le gain de temps ou d’argent]',
    '• [Bénéfice 3 : la qualité, la garantie]',
    '',
    'Questions fréquentes',
    `• Je paie quand ? À la réception, après avoir vu le produit.`,
    `• Vous livrez hors de ${cap} ? Oui : la compagnie et le montant du transfert vous sont donnés lors de l’appel.`,
    '• Et si le produit ne me convient pas ? [Votre politique de retour]',
  ].join('\n');
}
