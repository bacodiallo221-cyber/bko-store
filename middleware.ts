import { NextRequest, NextResponse } from 'next/server';
import { PAYS } from './lib/pays';

// Boutiques des vendeurs : /b/<slug>/… affiche les mêmes pages que la racine, pour la boutique <slug>.
// Pays affiché : ?pays=SN (retenu 6 mois), sinon le choix déjà fait, sinon le pays du visiteur (Vercel).
const RE = /^\/b\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])(\/.*)?$/;
export function middleware(req: NextRequest) {
  const h = new Headers(req.headers);
  h.delete('x-shop'); h.delete('x-market'); h.delete('x-geo-country'); h.delete('x-geo-city'); h.delete('x-market-auto');
  // Localisation automatique du visiteur (fournie par Vercel à partir de sa connexion, sans rien lui demander).
  let geoC = (req.headers.get('x-vercel-ip-country') || '').toUpperCase();
  // Netlify donne la même information autrement. Sans elle, la boutique s'affiche dans son pays d'origine.
  if (!geoC) try { const g = JSON.parse(atob(req.headers.get('x-nf-geo') || '')); geoC = String(g?.country?.code || '').toUpperCase(); } catch {}
  // Pays hors de la liste : page neutre, car elle est gardée en mémoire et partagée entre ces visiteurs.
  if (!PAYS.includes(geoC)) geoC = '';
  if (geoC) h.set('x-geo-country', geoC);
  const q = (req.nextUrl.searchParams.get('pays') || '').toUpperCase();
  const pick = /^[A-Z]{2}$/.test(q) ? q : '';
  const chosen = pick || (req.cookies.get('mk')?.value || '').toUpperCase();
  const mk = chosen || geoC;
  if (/^[A-Z]{2}$/.test(mk)) h.set('x-market', mk);
  if (!chosen) h.set('x-market-auto', '1');
  const m = req.nextUrl.pathname.match(RE);
  let res: NextResponse;
  if (m) {
    const url = req.nextUrl.clone();
    url.pathname = m[2] || '/';
    url.searchParams.set('__b', m[1]); // chaque boutique a sa propre copie en mémoire
    h.set('x-shop', m[1]);
    res = NextResponse.rewrite(url, { request: { headers: h } });
  } else res = NextResponse.next({ request: { headers: h } });
  if (pick) res.cookies.set('mk', pick, { path: '/', maxAge: 60 * 60 * 24 * 180, sameSite: 'lax' });
  return res;
}
export const config = { matcher: ['/((?!_next/|api/|favicon|icon-|apple-touch|manifest|robots|sitemap).*)'] };
