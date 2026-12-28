import { createBrowserClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

import { SB_URL, SB_KEY, SHOP_SLUG } from './env';
export { SB_URL, SB_KEY, SHOP_SLUG, SLUG_RE, shopBase } from './env'; // publiques : utilisées aussi par la sauvegarde dans Google Drive
const URL = SB_URL, KEY = SB_KEY;
// Fournisseurs de connexion activés dans Supabase (pour n'afficher que les boutons qui marchent).
export async function authProviders(): Promise<Record<string, boolean>> {
  try { const r = await fetch(URL + '/auth/v1/settings', { headers: { apikey: KEY } }); const j = await r.json(); return j.external || {}; } catch { return {}; }
}

// Navigateur : garde la session du vendeur ou du livreur.
let browser: any = null;
export function sb() {
  if (!browser) browser = createBrowserClient(URL, KEY);
  return browser;
}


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
