// Adresse et clé publiques, sans charger la bibliothèque Supabase : la vitrine reste légère.
export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
export const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
export const SHOP_SLUG = process.env.NEXT_PUBLIC_SHOP_SLUG || 'bko-store';
// Adresse de la vitrine d'une boutique : BKO-STORE à la racine, les autres sous /b/<identifiant>.
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export function shopBase(slug?: string | null) { return !slug || slug === SHOP_SLUG ? '' : '/b/' + slug; }

// Appel direct de la base depuis une page publique (commande, suivi, panier) : même réponse que la bibliothèque, 70 Ko de moins à télécharger.
export async function pub(fn: string, args: any = {}): Promise<{ data: any; error: any }> {
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = null; }
    return r.ok ? { data: j, error: null } : { data: null, error: j && j.message ? j : { message: 'Erreur ' + r.status } };
  } catch (e: any) { return { data: null, error: { message: 'fetch: ' + (e?.message || 'réseau') } }; }
}
