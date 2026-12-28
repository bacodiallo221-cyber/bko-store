// Import depuis YouCan : lit la boutique publique du vendeur (aucun mot de passe). Réservé aux vendeurs connectés,
// limité aux adresses de YouCan : cette route ne peut pas servir à ouvrir un autre site.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const SHOP = /^[a-z0-9][a-z0-9-]{0,60}\.youcan\.(store|shop)$/, IMG = /^(cdn|assets)\.youcan\.shop$/;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return err('AUTH_REQUIRED', 401);
  const { data: u } = await createClient(URL_, KEY, { auth: { persistSession: false } }).auth.getUser(auth.slice(7));
  if (!u?.user || (u.user as any).is_anonymous) return err('AUTH_REQUIRED', 401);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.img) {
      const i = new URL(String(body.img)); if (i.protocol !== 'https:' || !IMG.test(i.hostname)) return err('BAD_LINK');
      const r = await fetch(i, { redirect: 'error', signal: AbortSignal.timeout(9000), cache: 'no-store' }); const type = (r.headers.get('content-type') || '').split(';')[0];
      if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return err('IMAGE', 502);
      const b = await r.arrayBuffer(); if (b.byteLength > 5_500_000) return err('IMAGE', 413);
      return new Response(b, { headers: { 'content-type': type, 'cache-control': 'no-store' } });
    }
    const raw = String(body.url || '').trim(); const h = new URL(/^https?:\/\//.test(raw) ? raw : 'https://' + raw).hostname.toLowerCase();
    if (!SHOP.test(h)) return err('BAD_LINK');
    const page = Math.min(60, Math.max(1, Number(body.page) || 1));
    const r = await fetch(`https://${h}/api/products?page=${page}`, { redirect: 'error', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(9000), cache: 'no-store' });
    if (!r.ok) return err('SHOP_CLOSED', 502);
    const j = await r.json();
    return NextResponse.json({ more: !!j?.meta?.pagination?.links?.next, items: (j?.data || []).slice(0, 50).map((p: any) => ({ id: String(p.id), slug: String(p.slug || ''), name: String(p.name || ''), price: Number(p.price) || 0, compare: Number(p.compare_at_price) || 0,
      html: String(p.description || '').slice(0, 60000), images: (p.images || []).map((x: any) => String(x?.url || '')).filter(Boolean).slice(0, 10) })) });
  } catch { return err('SHOP_CLOSED', 502); }
}
