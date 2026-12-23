// Signal d'activité quotidien : Vercel appelle cette adresse une fois par jour (voir vercel.json).
// Elle écrit une petite ligne dans Supabase : le projet gratuit ne se met jamais en pause, même si personne
// n'ouvre l'app pendant une semaine. Aucune donnée privée, aucune clé secrète.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';

async function ping() {
  const r = await fetch(URL_ + '/rest/v1/rpc/keepalive', {
    method: 'POST', cache: 'no-store',
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: '{}',
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => null);
  return { ok: r.ok && !!j?.ok, status: r.status, at: j?.at ?? null, count: j?.count ?? null };
}

export async function GET() {
  let res = await ping().catch((e) => ({ ok: false, status: 0, at: null, count: null, error: String(e?.message || e) }));
  if (!res.ok) { await new Promise((r) => setTimeout(r, 3000)); res = await ping().catch((e) => ({ ok: false, status: 0, at: null, count: null, error: String(e?.message || e) })); }
  return Response.json(res, { status: res.ok ? 200 : 502, headers: { 'Cache-Control': 'no-store' } });
}
