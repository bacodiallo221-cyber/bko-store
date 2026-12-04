// Échange le code d'autorisation TikTok contre le jeton d'accès long terme, puis l'enregistre pour la boutique.
// Appelé par la boutique avec sa propre session : seul un administrateur peut écrire dans shop_integrations.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const err = (error: string, status = 400, detail?: string) => NextResponse.json({ error, detail }, { status });

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return err('AUTH_REQUIRED', 401);
  const b = await req.json().catch(() => ({}));
  const app = String(b.app || ''), sec = String(b.sec || ''), code = String(b.code || ''), shop = String(b.shop || '');
  if (!/^\d{6,}$/.test(app) || sec.length < 10 || code.length < 10 || !/^[0-9a-f-]{36}$/i.test(shop)) return err('BAD_REQUEST');
  const db = createClient(URL_, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const { data: ok } = await db.rpc('is_shop_admin', { p_shop: shop });
  if (!ok) return err('FORBIDDEN', 403);
  const r = await fetch('https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_id: app, secret: sec, auth_code: code }),
  }).catch(() => null);
  const j: any = r ? await r.json().catch(() => null) : null;
  if (!j || j.code !== 0 || !j.data?.access_token) return err('TIKTOK_REFUSED', 502, j?.message || 'Pas de réponse de TikTok');
  const ids: string[] = (j.data.advertiser_ids || []).map(String);
  const { error } = await db.from('shop_integrations').upsert({ shop_id: shop, tiktok_token: j.data.access_token, tiktok_advertiser: ids[0] || null }, { onConflict: 'shop_id' });
  if (error) return err('SAVE_FAILED', 500, error.message);
  return NextResponse.json({ ok: true, advertisers: ids });
}
