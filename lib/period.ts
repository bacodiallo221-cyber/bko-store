import { I } from '@/lib/icons';
// Périodes communes (fichier clients, export Excel, Google Sheets). Bamako = UTC.
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const PERIODS: [string, string][] = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['3m', '3 derniers mois'], ['year', 'Cette année'], ['custom', I.calendar + ' Choisir les dates']];
export function periodRange(p: string, from?: string | null, to?: string | null): [string, string] {
  const now = new Date(); const t = iso(now); const day = (n: number) => iso(new Date(Date.now() - n * 864e5));
  if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) return [from, to];
  switch (p) {
    case 'today': return [t, t];
    case 'yesterday': return [day(1), day(1)];
    case 'week': { const w = (now.getUTCDay() + 6) % 7; return [day(w), t]; }
    case 'month': return [t.slice(0, 8) + '01', t];
    case 'lastmonth': { const a = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)); const b = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); return [iso(a), iso(b)]; }
    case '3m': return [day(90), t];
    case 'year': return [t.slice(0, 4) + '-01-01', t];
    case 'all': return [day(1095), t];
    default: return [day(6), t];
  }
}

