'use client';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { COUNTRIES, country, HOME } from '@/lib/countries';
import { mlPhone } from '@/lib/phone';

// Numéro au format du pays choisi. Valeur envoyée à la base : 8 chiffres pour le Mali, « +indicatif… » ailleurs.
export function phoneFor(code: string, raw: string): string | null {
  if (code === HOME) { const p = mlPhone(raw); return p.ok ? p.digits : null; }
  const p = parsePhoneNumberFromString(raw, code as CountryCode);
  return p && p.isValid() && p.country === code ? p.number : null;
}

export function CountrySelect({ value, onChange, id, only }: { value: string; onChange: (c: string) => void; id?: string; only?: string[] }) {
  const list = only ? COUNTRIES.filter((c) => only.includes(c.code)) : COUNTRIES;
  return <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
    {list.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name} (+{c.dial})</option>)}
  </select>;
}

export default function PhoneIntl({ code, value, onChange, id, placeholder }: { code: string; value: string; onChange: (v: string) => void; id?: string; placeholder?: string }) {
  const c = country(code);
  return <div className="phone"><span>{c.flag} +{c.dial}</span>
    <input id={id} type="tel" inputMode="tel" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || (c.min === c.max ? c.min + ' chiffres' : c.min + ' à ' + c.max + ' chiffres')} /></div>;
}
