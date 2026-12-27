import { createBrowserClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
export const SB_URL = URL, SB_KEY = KEY; // publiques : utilisées par la sauvegarde dans Google Drive
// Fournisseurs de connexion activés dans Supabase (pour n'afficher que les boutons qui marchent).
export async function authProviders(): Promise<Record<string, boolean>> {
  try { const r = await fetch(URL + '/auth/v1/settings', { headers: { apikey: KEY } }); const j = await r.json(); return j.external || {}; } catch { return {}; }
}
export const SHOP_SLUG = process.env.NEXT_PUBLIC_SHOP_SLUG || 'bko-store';

// Navigateur : garde la session du vendeur ou du livreur.
let browser: any = null;
export function sb() {
  if (!browser) browser = createBrowserClient(URL, KEY);
  return browser;
}

// Adresse de la vitrine d'une boutique : BKO-STORE à la racine, les autres sous /b/<identifiant>.
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export function shopBase(slug?: string | null) { return !slug || slug === SHOP_SLUG ? '' : '/b/' + slug; }

// Serveur : lecture publique de la boutique (aucune session). Le slug vient de l'adresse (/b/<slug>) via le middleware.
export async function getStore(slug: string = SHOP_SLUG) {
  const c = createClient(URL, KEY, { auth: { persistSession: false }, global: { fetch: (u: any, o: any) => fetch(u, { ...o, cache: 'no-store' }) } });
  const { data, error } = await c.rpc('store_get', { p_slug: slug });
  if (error) return null;
  return data as any;
}

// Même lecture, mais on sait si c'est la base qui ne répond pas (coupure, pause, quota) ou la boutique qui n'existe pas.
export async function readStore(slug: string): Promise<{ data: any; down: boolean }> {
  try {
    const r = await fetch(URL + '/rest/v1/rpc/store_get', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }) });
    if (!r.ok) return { data: null, down: r.status === 402 || r.status === 408 || r.status === 429 || r.status >= 500 };
    return { data: await r.json(), down: false };
  } catch { return { data: null, down: true }; }
}

// Serveur : page d'un produit en brouillon, seulement avec son lien secret d'aperçu.
export async function getPreview(id: string, token: string) {
  const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!U.test(id) || !U.test(token)) return null;
  const c = createClient(URL, KEY, { auth: { persistSession: false }, global: { fetch: (u: any, o: any) => fetch(u, { ...o, cache: 'no-store' }) } });
  const { data, error } = await c.rpc('product_preview', { p_id: id, p_token: token });
  return error ? null : (data as any);
}
