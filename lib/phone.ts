import { COUNTRIES } from './africa';
// Numéros acceptés : 8 chiffres maliens, ou avec +223 / 00223 / 223. Indicatifs étrangers refusés.
// Même règle que normalize_ml_phone() dans la base. Préfixes : 20, 21, 44 ; 50-79 ; 81-99 (80 = services).
const ML_PREFIX = /^(20|21|44|5[0-9]|6[0-9]|7[0-9]|8[1-9]|9[0-9])[0-9]{6}$/;

export function mlPhone(raw: string) {
  const r = String(raw || '').replace(/[\s.()\/-]/g, '');
  let d: string | null = null;
  if (/^\+223\d{8}$/.test(r) || /^00223\d{8}$/.test(r) || /^223\d{8}$/.test(r)) d = r.slice(-8);
  else if (/^\d{8}$/.test(r)) d = r;
  const foreign = !d && /^(\+|00)/.test(r) && !/^(\+|00)223/.test(r);
  return { ok: !!(d && ML_PREFIX.test(d)), digits: d, foreign, empty: !r };
}

export const fmtPhone = (p: string) => String(p || '').replace(/(\d{2})(?=\d)/g, '$1 ');

export function waLink(phone: string | null | undefined, text: string) {
  const ph = mlPhone(phone || '');
  if (!ph.ok) return /^\+?\d{10,15}$/.test(String(phone || '').replace(/[\s.()\/-]/g, '')) ? waAny(phone, text) : null;
  return 'https://wa.me/223' + ph.digits + '?text=' + encodeURIComponent(text);
}

// SMS pré-rempli (clients sans WhatsApp). « ?&body= » marche sur Android et iPhone.
export function smsLink(phone: string | null | undefined, text: string) {
  const ph = mlPhone(phone || '');
  if (!ph.ok) return /^\+?\d{10,15}$/.test(String(phone || '').replace(/[\s.()\/-]/g, '')) ? smsAny(phone, text) : null;
  return 'sms:+223' + ph.digits + '?&body=' + encodeURIComponent(text);
}

// ---------- International (Afrique) ----------
// Stockage : Mali = 8 chiffres (comme avant) ; autre pays = indicatif + numéro, sans « + » (ex. 221771234567).
// Les deux formes ne se confondent jamais : un numéro étranger fait toujours 10 chiffres ou plus.
const DIALS = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);
export function intlDigits(p?: string | null) {
  const d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  return d.length === 8 ? '223' + d : d;
}
export function phoneCountry(p?: string | null) {
  const d = intlDigits(p);
  return DIALS.find((c) => d.startsWith(c.dial))?.code || 'ML';
}
// Affichage lisible : « +223 76 12 34 56 », « +221 77 123 45 67 ».
export function showPhone(p?: string | null) {
  const d = intlDigits(p); if (!d) return '';
  const c = DIALS.find((x) => d.startsWith(x.dial)); if (!c) return '+' + d;
  const n = d.slice(c.dial.length);
  const g = n.length === 9 ? n.replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4') : n.replace(/(\d{2})(?=\d)/g, '$1 ');
  return '+' + c.dial + ' ' + g;
}
export const telHref = (p?: string | null) => 'tel:+' + intlDigits(p);
export function waAny(p: string | null | undefined, text: string) {
  const d = intlDigits(p); if (d.length < 10) return null;
  return 'https://wa.me/' + d + '?text=' + encodeURIComponent(text);
}
export function smsAny(p: string | null | undefined, text: string) {
  const d = intlDigits(p); if (d.length < 10) return null;
  return 'sms:+' + d + '?&body=' + encodeURIComponent(text);
}

// Saisie libre d'un client (suivi, vérification) : numéro malien à 8 chiffres, ou n'importe quel pays avec « + » / « 00 ».
export function anyPhoneInput(raw: string): string | null {
  const ml = mlPhone(raw); if (ml.ok) return ml.digits;
  const x = String(raw || '').replace(/[\s.()\/-]/g, '');
  return /^(\+|00)\d{9,15}$/.test(x) ? '+' + x.replace(/^(\+|00)/, '') : null;
}
