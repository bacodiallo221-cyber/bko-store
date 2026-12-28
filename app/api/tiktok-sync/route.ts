// Synchronise les dépenses TikTok Ads (par publicité et par jour) et les rattache aux produits
// d'après le lien de chaque publicité (…/produit/<id>). Le jeton reste côté serveur, lu avec la session du vendeur.
import { adProductId } from '@/lib/seo';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const TT = 'https://business-api.tiktok.com/open_api/v1.3';

async function tt(path: string, token: string, params: Record<string, any>) {
  const q = Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(typeof v === 'string' ? v : JSON.stringify(v))).join('&');
  const r = await fetch(TT + path + '?' + q, { headers: { 'Access-Token': token }, cache: 'no-store' });
  const j = await r.json().catch(() => ({ code: -1, message: 'Réponse TikTok illisible' }));
  if (j.code !== 0) throw new Error(j.message || 'Erreur TikTok');
  return j.data;
}
async function all(path: string, token: string, params: Record<string, any>, max = 30) {
  const out: any[] = []; let page = 1, total = 1;
  while (page <= total && page <= max) { const d = await tt(path, token, { ...params, page, page_size: 1000 }); out.push(...(d.list || [])); total = d.page_info?.total_page || 1; page++; }
  return out;
}

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const shopId = String(body.shop || '');
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  let since = /^\d{4}-\d{2}-\d{2}$/.test(body.from) ? body.from : iso(new Date(Date.now() - 6 * 864e5));
  const until = /^\d{4}-\d{2}-\d{2}$/.test(body.to) ? body.to : iso(new Date());
  if ((+new Date(until) - +new Date(since)) / 864e5 > 29) since = iso(new Date(+new Date(until) - 29 * 864e5)); // TikTok : 30 jours max par demande
  const db = createClient(URL_, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const { data: integ } = await db.from('shop_integrations').select('tiktok_advertiser,tiktok_token,fx_rate').eq('shop_id', shopId).maybeSingle();
  if (!integ?.tiktok_advertiser || !integ?.tiktok_token) return NextResponse.json({ error: 'NOT_CONNECTED' }, { status: 400 });
  const tok = integ.tiktok_token, adv = integ.tiktok_advertiser;
  try {
    const { data: prods } = await db.from('products').select('id,name,active,created_at').eq('shop_id', shopId);
    const { data: sh } = await db.from('shops').select('slug').eq('id', shopId).maybeSingle();
    const hosts = ['zelvoafrique.com', 'zelvo-afrique.netlify.app', 'zelvo-afrique.vercel.app', new URL(req.url).host, req.headers.get('x-forwarded-host') || ''].map((h) => h.toLowerCase().replace(/^www\./, '')).filter(Boolean);
    const mine = new Set((prods || []).map((p: any) => p.id));
    const info = await tt('/advertiser/info/', tok, { advertiser_ids: [adv], fields: ['currency', 'name'] });
    const cur = info.list?.[0]?.currency || 'USD';
    const fx = cur === 'XOF' ? 1 : cur === 'EUR' ? 655.957 : Number(integ.fx_rate) || 600;
    const ads = await all('/ad/get/', tok, { advertiser_id: adv, fields: ['ad_id', 'ad_name', 'landing_page_url', 'landing_page_urls', 'operation_status', 'secondary_status'] });
    const adProduct = new Map<string, string | null>();
    for (const a of ads) { adProduct.set(String(a.ad_id), adProductId(JSON.stringify(a), prods || [], sh?.slug || '', hosts)); }
    // Produits en pub en ce moment (diffusion en cours chez TikTok) : visible par les closeurs.
    const st = new Map<string, { a: number; n: number }>(); for (const id of mine) st.set(id as string, { a: 0, n: 0 });
    for (const a of ads) { const pid = adProduct.get(String(a.ad_id)); if (!pid) continue; const x = st.get(pid)!; x.n++; if (a.secondary_status === 'AD_STATUS_DELIVERY_OK' || (!a.secondary_status && a.operation_status === 'ENABLE')) x.a++; }
    const now = new Date().toISOString();
    if (st.size) await db.from('product_ad_status').upsert([...st].map(([pid, x]) => ({ shop_id: shopId, product_id: pid, source: 'tiktok', active_ads: x.a, ads: x.n, checked_at: now })), { onConflict: 'product_id,source' });
    const rows = await all('/report/integrated/get/', tok, { advertiser_id: adv, report_type: 'BASIC', data_level: 'AUCTION_AD', dimensions: ['ad_id', 'stat_time_day'], metrics: ['spend', 'impressions', 'clicks', 'ad_name'], start_date: since, end_date: until });
    const up = rows.filter((r: any) => Number(r.metrics?.spend || 0) > 0 || Number(r.metrics?.clicks || 0) > 0).map((r: any) => ({
      shop_id: shopId, product_id: adProduct.get(String(r.dimensions.ad_id)) ?? null, day: String(r.dimensions.stat_time_day).slice(0, 10), source: 'tiktok', ref: 'ad:' + r.dimensions.ad_id,
      label: String(r.metrics?.ad_name || '').slice(0, 120), amount: Math.round(Number(r.metrics?.spend || 0) * fx),
      impressions: Number(r.metrics?.impressions || 0), clicks: Number(r.metrics?.clicks || 0), updated_at: new Date().toISOString(),
    }));
    for (let i = 0; i < up.length; i += 500) { const { error } = await db.from('product_ad_spend').upsert(up.slice(i, i + 500), { onConflict: 'shop_id,day,source,ref' }); if (error) throw new Error(error.message); }
    const total = up.reduce((a: number, r: any) => a + r.amount, 0), matched = up.filter((r: any) => r.product_id).reduce((a: number, r: any) => a + r.amount, 0);
    await db.from('shop_integrations').update({ tiktok_last_sync_at: new Date().toISOString(), tiktok_note: `${up.length} lignes · ${total} FCFA · ${total - matched} FCFA sans produit` }).eq('shop_id', shopId);
    return NextResponse.json({ ok: true, rows: up.length, total, matched, unmatched: total - matched, currency: cur });
  } catch (x: any) {
    const msg = String(x.message || x).slice(0, 200);
    await db.from('shop_integrations').update({ tiktok_note: 'Erreur : ' + msg }).eq('shop_id', shopId);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
