import { I } from '@/lib/icons';
// Paie des closeurs : libellés des moyens de paiement et délai de paiement (jours ouvrables).
export const METHODS: [string, string, string][] = [
  ['orange', I.smartphone, 'Orange Money'], ['wave', I.smartphone, 'Wave'], ['moov', I.circleDot, 'Moov Money'], ['especes', I.banknote, 'Espèces à la boutique'], ['banque', I.landmark, 'Virement bancaire'],
];
export const methodLabel = (k?: string | null) => (METHODS.find((m) => m[0] === k) || ['', '', '—'])[2];
export const methodIcon = (k?: string | null) => (METHODS.find((m) => m[0] === k) || ['', I.creditCard, ''])[1];
// Ajoute n jours ouvrables (lundi au vendredi).
export function addWorkdays(from: string | Date, n: number) {
  const d = new Date(from); let k = 0;
  while (k < n) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) k++; }
  return d;
}
export const frDate = (d: string | Date, long = false) => new Date(d).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short', year: 'numeric' });
export function accountText(method?: string | null, account?: string | null, name?: string | null) {
  if (method === 'especes') return 'Espèces, à récupérer à la boutique';
  const a = method && ['orange', 'wave', 'moov'].includes(method) && account ? '+223 ' + account.replace(/(\d{2})(?=\d)/g, '$1 ') : account || '';
  return [methodLabel(method), a, name ? '(' + name + ')' : ''].filter(Boolean).join(' ');
}
