// Contrôles de fiabilité de la veille : ce que dit l'IA est vérifié avant d'être montré.
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

export type Src = { title: string; url: string };
export type LinkState = 'source' | 'ok' | 'mort' | 'non vérifié';
const int = (v: any, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

// Un lien « existe » s'il répond. Les réseaux qui bloquent les robots répondent 401/403/429/999 : la page existe.
export async function reachable(u: string, ms = 4000, f: typeof fetch = fetch) {
  if (!/^https:\/\//.test(u)) return false;
  try {
    const r = await f(u, { method: 'GET', redirect: 'follow', cache: 'no-store', headers: { 'user-agent': 'Mozilla/5.0 (compatible; ZelvoBot/1.0)', accept: 'text/html' }, signal: AbortSignal.timeout(ms) });
    try { await r.body?.cancel(); } catch {}
    return r.status < 400 || [401, 403, 429, 999].includes(r.status);
  } catch { return false; }
}

// « source » = domaine cité par la recherche Google de Gemini, « ok » = page qui répond, « mort » = introuvable.
export async function checkLinks(urls: (string | null | undefined)[], sources: Src[], left: () => number = () => 60000, f: typeof fetch = fetch): Promise<Record<string, LinkState>> {
  const dom = Array.from(new Set(sources.map((x) => (x.title || '').toLowerCase().trim().replace(/^www\./, '')).filter((x) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x))));
  const todo = Array.from(new Set(urls.filter((u): u is string => !!u && /^https:\/\//.test(u)))).slice(0, 40);
  const out: Record<string, LinkState> = {};
  const rest: string[] = [];
  for (const u of todo) { const h = host(u); if (h && dom.some((d) => h === d || h.endsWith('.' + d))) out[u] = 'source'; else rest.push(u); }
  if (left() < 7000) { rest.forEach((u) => (out[u] = 'non vérifié')); return out; }
  const ms = Math.max(1500, Math.min(4500, left() - 3000));
  const res = await Promise.all(rest.map((u) => reachable(u, ms, f)));
  rest.forEach((u, i) => (out[u] = res[i] ? 'ok' : 'mort'));
  return out;
}

// Un lien mort est retiré ; la preuve reste mais marquée non vérifiée.
export const stamp = (l: any[], st: Record<string, string>, k = 'url') => l.map((x) => { const v = x[k] ? st[x[k]] || 'non vérifié' : 'sans lien'; return { ...x, [k]: v === 'mort' ? null : x[k], v: v === 'mort' ? 'non vérifié' : v }; });
export const proofsOk = (l: any[]) => l.filter((x) => x.v === 'source' || x.v === 'ok').length;
export const reliab = (n: number) => (n >= 2 ? 'forte' : n === 1 ? 'moyenne' : 'à vérifier');

// Marge recalculée avec nos chiffres : vente − achat − avion − pub − livraison.
export function margin(p: { sell_fcfa?: number | null; buy_usd?: number | null; weight_kg?: number | null }, b: any) {
  const usd = int(b.usd, 300, 1500) || 600, air = int(b.air_kg, 3000, 30000) || 10000;
  const cpa = b.cpa != null && b.cpa !== '' ? int(b.cpa, 0, 50000) ?? 2500 : 2500, liv = b.liv != null && b.liv !== '' ? int(b.liv, 0, 20000) ?? 1000 : 1000;
  if (!p.sell_fcfa || !p.buy_usd || p.buy_usd <= 0) return null;
  const buy = Math.round(p.buy_usd * usd), ship = Math.round((p.weight_kg && p.weight_kg > 0 ? p.weight_kg : 0.5) * air);
  return { buy, ship, pub: cpa, liv, margin: p.sell_fcfa - buy - ship - cpa - liv, usd, air };
}

// Téléphone : format international valide, sinon gardé tel quel mais marqué non valide.
const ISO: Record<string, string> = { Mali: 'ML', 'Sénégal': 'SN', 'Côte d’Ivoire': 'CI', "Côte d'Ivoire": 'CI', 'Burkina Faso': 'BF', 'Guinée': 'GN', Niger: 'NE', Cameroun: 'CM', 'Bénin': 'BJ', Togo: 'TG', Gabon: 'GA', 'RD Congo': 'CD', Maroc: 'MA', Tunisie: 'TN', Nigeria: 'NG', Ghana: 'GH', Kenya: 'KE', Chine: 'CN' };
export function phoneOk(raw: string | null | undefined, countryName: string) {
  if (!raw) return { v: null as string | null, ok: false };
  const p = parsePhoneNumberFromString(raw, (ISO[countryName] || 'ML') as any);
  const q = p && p.isValid() ? p : parsePhoneNumberFromString(raw, 'CN');
  return q && q.isValid() ? { v: q.formatInternational(), ok: true } : { v: raw, ok: false };
}

// Traduit les erreurs de Google en codes que l'écran sait expliquer.
export function aiCode(m: string) {
  const t = m.toLowerCase();
  if (m === 'AI_TIMEOUT') return 'AI_TIMEOUT';
  if (t.includes('openrouter')) { // clé OpenRouter (sk-or-…) : messages propres à OpenRouter
    if (/api key not valid/.test(t)) return 'OR_KEY_INVALID';
    if (/crédit openrouter épuisé/.test(t)) return 'OR_CREDIT';
  }
  if (/api key not valid|api_key_invalid|invalid api key|permission_denied|unauthenticated/.test(t)) return 'GEMINI_KEY_INVALID';
  if (/quota|resource_exhausted|rate limit|too many requests/.test(t)) {
    // « limit: 0 » = cette fonction n'est pas incluse dans l'offre gratuite de ce compte.
    if (/limit:\s*0\b/.test(t)) return 'GEMINI_NO_FREE';
    if (/per ?minute|perminute|per_minute|rpm/.test(t)) return 'GEMINI_QUOTA_MIN';
    return 'GEMINI_QUOTA';
  }
  if (/billing|free tier is not available|not available in your country|user location/.test(t)) return 'GEMINI_BILLING';
  if (/overloaded|unavailable|503|internal/.test(t)) return 'GEMINI_BUSY';
  return 'AI_ERROR';
}

