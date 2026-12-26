// Ambiances de saison : couleurs, phrase d'accueil et bandeau. Jamais de fausse remise ni de fausse urgence.
export type Ambiance = { id: string; name: string; when: string; title: string; text: string; banner: string; night: string; night2: string; gold: string; end?: string };
export const AMBIANCES: Ambiance[] = [
  { id: 'fin-annee', name: 'Fin d’année', when: 'Décembre à début janvier', title: 'Faites plaisir avant la nouvelle année.', text: 'Vous commandez, on livre, vous payez à la réception.', banner: 'Bonnes fêtes de fin d’année', night: '#10183A', night2: '#23306B', gold: '#F2CF7C', end: '01-05' },
  { id: 'ramadan', name: 'Ramadan', when: 'Vers le 8 février 2027', title: 'Ramadan Moubarak à toute la famille.', text: 'Restez chez vous : on livre, vous payez à la réception.', banner: 'Ramadan Moubarak', night: '#0A3230', night2: '#14524C', gold: '#EBCB82' },
  { id: 'korite', name: 'Korité', when: 'Vers le 9 mars 2027', title: 'Bonne fête de Korité à tous.', text: 'Habillez, équipez, offrez : vous payez à la réception.', banner: 'Bonne fête de Korité', night: '#123B2A', night2: '#1F6546', gold: '#F4D58D' },
  { id: 'tabaski', name: 'Tabaski', when: 'Vers le 16 mai 2027', title: 'Prêts pour la Tabaski ?', text: 'Commandez tôt, vous payez quand le colis est chez vous.', banner: 'Bonne fête de Tabaski', night: '#3A1C0E', night2: '#66331A', gold: '#F0C98A' },
  { id: 'femmes', name: '8 mars', when: 'Autour du 8 mars', title: 'Pour elle, livré à sa porte.', text: 'Un cadeau utile, payé à la réception.', banner: 'Bonne fête à toutes les femmes', night: '#3B0F2C', night2: '#6A1E4F', gold: '#F5C2B5', end: '03-10' },
  { id: 'rentree', name: 'Rentrée', when: 'Septembre et octobre', title: 'La rentrée, sans courir partout.', text: 'On livre à la maison, vous payez à la réception.', banner: 'Bonne rentrée à tous', night: '#0D2A4A', night2: '#174877', gold: '#FFD166', end: '10-31' },
  { id: 'chaleur', name: 'Saison chaude', when: 'Mars à juin', title: 'Gardez le frais à la maison.', text: 'Livré vite, payé quand le colis est chez vous.', banner: 'La chaleur arrive, équipez-vous', night: '#4A1D08', night2: '#84370F', gold: '#FFC46B', end: '06-30' },
  { id: 'pluies', name: 'Saison des pluies', when: 'Juin à septembre', title: 'Il pleut ? On vient à vous.', text: 'Commandez depuis chez vous, payez à la réception.', banner: 'On livre aussi pendant les pluies', night: '#0C2C33', night2: '#17505B', gold: '#BFE3D0', end: '09-30' },
  { id: 'offres', name: 'Offres de novembre', when: 'Fin novembre', title: 'Novembre, le mois des bonnes affaires.', text: 'Vous commandez, on livre, vous payez à la réception.', banner: 'Les offres de novembre sont là', night: '#0B0B0E', night2: '#2B2B33', gold: '#F2C94C', end: '11-30' },
];
export const ambianceOf = (id?: string | null) => AMBIANCES.find((a) => a.id === id) || null;

// Calendrier : [début, jour J, fin]. Les fêtes musulmanes dépendent de la lune : dates estimées, à un jour près.
type Ev = [string, string, string, string];
const FIX = (y: number): Ev[] => [['fin-annee', y + '-12-15', y + '-12-31', y + 1 + '-01-05'], ['femmes', y + '-03-01', y + '-03-08', y + '-03-10'], ['chaleur', y + '-03-20', y + '-04-01', y + '-06-10'], ['pluies', y + '-06-20', y + '-07-15', y + '-08-31'], ['rentree', y + '-09-10', y + '-10-01', y + '-10-20'], ['offres', y + '-11-15', y + '-11-27', y + '-11-30']];
const LUNE: Ev[] = [['ramadan', '2027-01-30', '2027-02-08', '2027-03-08'], ['korite', '2027-03-04', '2027-03-09', '2027-03-12'], ['tabaski', '2027-04-28', '2027-05-16', '2027-05-19'], ['ramadan', '2028-01-19', '2028-01-28', '2028-02-25'], ['korite', '2028-02-22', '2028-02-26', '2028-02-29'], ['tabaski', '2028-04-16', '2028-05-04', '2028-05-07']];
export type Fete = { a: Ambiance; from: string; day: string; to: string; estimate: boolean };
export function calendar(today = new Date().toISOString().slice(0, 10)): Fete[] {
  const y = Number(today.slice(0, 4)); const moon = LUNE.map((e) => [...e, true] as const);
  return [...[y - 1, y, y + 1].flatMap(FIX).map((e) => [...e, false] as const), ...moon].map(([id, from, day, to, estimate]) => ({ a: ambianceOf(id)!, from, day, to, estimate })).filter((x) => x.a && x.to >= today).sort((p, q) => p.day.localeCompare(q.day));
}
// Le jour même, la fête précise passe avant la saison (Tabaski avant « saison chaude »).
export function autoAmbiance(today?: string) { const t = today || new Date().toISOString().slice(0, 10); const on = calendar(t).filter((x) => x.from <= t); return on.sort((p, q) => (Number(q.day === t) - Number(p.day === t)) || (+new Date(p.to) - +new Date(p.from)) - (+new Date(q.to) - +new Date(q.from)))[0]?.a || null; }
export const shopAmbiance = (shop: any) => ambianceOf(shop?.occasion) || (shop?.occasion_auto ? autoAmbiance() : null);
