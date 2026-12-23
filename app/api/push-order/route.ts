// Envoie l'alerte « Nouvelle commande » aux téléphones de l'équipe et du vendeur, même app fermée.
// Appelé par la page produit juste après une commande. La base décide qui prévenir, une seule fois par commande,
// et seulement pendant les 10 minutes qui suivent : impossible de s'en servir pour envoyer des alertes en boucle.
// Alerte sans contenu : pas de chiffrement nécessaire, et aucune donnée client ne passe par Google ou Apple.
// Réglage : variable VAPID_PRIVATE_KEY dans Vercel (créée dans Propriétaire → Notifications).
export const dynamic = 'force-dynamic';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const SLUG = process.env.NEXT_PUBLIC_SHOP_SLUG || 'bko-store';

const enc = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');
const dec = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

async function rpc(name: string, body: any) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', cache: 'no-store', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('RPC_' + r.status);
  return r.json();
}

let keyCache: { pub: string; key: CryptoKey } | null = null;
async function signer(pub: string) {
  if (keyCache && keyCache.pub === pub) return keyCache.key;
  const d = (process.env.VAPID_PRIVATE_KEY || '').trim(); if (!d) throw new Error('NO_PRIVATE_KEY');
  const raw = dec(pub); if (raw.length !== 65 || raw[0] !== 4) throw new Error('BAD_PUBLIC_KEY');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: enc(raw.slice(1, 33)), y: enc(raw.slice(33, 65)), d, ext: false }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  keyCache = { pub, key }; return key;
}

async function vapidJwt(aud: string, key: CryptoKey) {
  const h = enc(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = enc(new TextEncoder().encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://zelvo-afrique.vercel.app' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(h + '.' + c));
  return h + '.' + c + '.' + enc(sig);
}

export async function POST(req: Request) {
  let slug = SLUG, number = 0;
  try { const b = await req.json(); slug = /^[a-z0-9-]{3,40}$/.test(b?.slug || '') ? b.slug : SLUG; number = Number(b?.number) | 0; } catch { /* corps invalide */ }
  if (number <= 0) return Response.json({ sent: 0 }, { status: 400 });
  try {
    const pub = await rpc('vapid_public', {}); if (!pub) return Response.json({ sent: 0, reason: 'no-key' });
    const targets: { endpoint: string; who: string }[] = await rpc('order_push_targets', { p_slug: slug, p_number: number });
    if (!targets?.length) return Response.json({ sent: 0 });
    const key = await signer(String(pub));
    let sent = 0;
    await Promise.all(targets.map(async (t) => {
      try {
        const aud = new URL(t.endpoint).origin;
        const r = await fetch(t.endpoint, { method: 'POST', headers: { Authorization: 'vapid t=' + (await vapidJwt(aud, key)) + ', k=' + pub, TTL: '3600', Urgency: 'high', 'Content-Length': '0' }, signal: AbortSignal.timeout(8000) });
        if (r.status === 404 || r.status === 410) await rpc('push_forget', { p_endpoint: t.endpoint }).catch(() => {});
        else if (r.ok) sent++;
      } catch { /* un téléphone injoignable n'empêche pas les autres */ }
    }));
    return Response.json({ sent, total: targets.length });
  } catch (e: any) {
    return Response.json({ sent: 0, reason: String(e?.message || e) }, { status: 200 });
  }
}
