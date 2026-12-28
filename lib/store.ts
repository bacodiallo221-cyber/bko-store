import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { headers } from 'next/headers';
import { readStore, SHOP_SLUG, SLUG_RE, shopBase } from './supabase';
import { withLinks } from './seo';
import { country, HOME, mergeGuide } from './countries';

// Serveur uniquement : quelle boutique (/b/<slug>) et quel pays (?pays=SN, cookie, ou pays du visiteur) afficher.
export async function currentSlug() {
  const h = (await headers()).get('x-shop');
  return h && SLUG_RE.test(h) ? h : SHOP_SLUG;
}
export async function base() { return shopBase(await currentSlug()); }
export async function wantedMarket() {
  const m = (await headers()).get('x-market');
  return m && /^[A-Z]{2}$/.test(m) ? m : null;
}

// Vue de la boutique pour un pays : prix, stock, zones et numéros du pays (closeur) ; le Mali garde ses règles.
export function viewFor(st: any, want: string | null) {
  const home = st.home || HOME;
  const markets: any[] = st.markets || [];
  const mk = want && want !== home ? markets.find((m) => m.country === want) : null;
  const choices = [{ country: home, currency: 'XOF' }, ...markets.map((m) => ({ country: m.country, currency: m.currency }))];
  if (!mk) {
    const ids = new Set(st.home_ids || st.products.map((p: any) => p.id));
    return { ...st, base: shopBase(st.shop?.slug), country: home, currency: 'XOF', market: null, choices, shop: { ...st.shop, choices, country: home, city_label: st.home_city || 'Bamako', market: false, cur: 'XOF' }, guide: mergeGuide(home, st.guides?.[home]),
      products: st.products.filter((p: any) => ids.has(p.id)).map((p: any) => ({ ...p, cur: 'XOF' })),
      categories: (st.categories || []).filter((c: any) => st.products.some((p: any) => ids.has(p.id) && p.category_id === c.id)),
      zones: (st.zones || []).filter((z: any) => (z.country || HOME) === home) };
  }
  const pm = new Map<string, any>((st.pm || []).filter((x: any) => x.country === mk.country).map((x: any) => [x.product_id, x]));
  const products = st.products.filter((p: any) => pm.has(p.id)).map((p: any) => {
    const x = pm.get(p.id);
    return { ...p, price: x.price, compare_price: x.compare_price && x.compare_price > x.price ? x.compare_price : null, promo_ends_at: null,
      stock: x.stock, offers: [], delivery: x.delivery, cur: mk.currency };
  });
  const ids = new Set(products.map((p: any) => p.id));
  return {
    ...st, base: shopBase(st.shop?.slug), country: mk.country, currency: mk.currency, market: mk, choices, products, guide: mergeGuide(mk.country, st.guides?.[mk.country]),
    categories: (st.categories || []).filter((c: any) => products.some((p: any) => p.category_id === c.id)),
    zones: (st.zones || []).filter((z: any) => z.country === mk.country),
    recent: (st.recent || []).filter((r: any) => ids.has(r.product_id)).map((r: any) => ({ ...r, place: mk.city })),
    // Le client de ce pays ne voit que les numéros du closeur du pays.
    shop: { ...st.shop, whatsapp: mk.wa_phone || mk.call_phone || null, phone2: mk.call_phone && mk.call_phone !== mk.wa_phone ? mk.call_phone : null,
      phone3: null, pay_orange: [], pay_wave: [], boss_phones: [], pay_numbers: mk.pay_numbers || [], loyalty_percent: 0,
      address: country(mk.country).name, delivery_promise: null, base_label: mk.base_label, base_lat: mk.base_lat, base_lng: mk.base_lng,
      fee_tiers: mk.km_tiers, choices, country: mk.country, city_label: mk.city, market: true, cur: mk.currency,
      announcement: null },
  };
}

// Où est le visiteur (pays et ville détectés automatiquement) et a-t-il choisi lui-même son pays ?
export async function geo() {
  const h = await headers(); const c = h.get('x-geo-country'); let city = '';
  try { city = decodeURIComponent(h.get('x-geo-city') || ''); } catch {}
  return { country: c && /^[A-Z]{2}$/.test(c) ? c : null, city: city || null, auto: h.get('x-market-auto') === '1' };
}

// Copie de secours : la boutique reste ouverte si la base ne répond plus. Rafraîchie toutes les 15 minutes au plus ;
// si la relecture échoue, l'hébergeur garde la dernière bonne copie. En temps normal, les pages lisent toujours la base en direct.
const copy = (slug: string) => unstable_cache(async () => { const r = await readStore(slug); if (!r.data) throw new Error('COPIE_IMPOSSIBLE'); return r.data; }, ['boutique-secours', slug], { revalidate: 900 })();
const seen = new Map<string, number>();
async function fetchStore(slug: string) {
  const r = await readStore(slug);
  if (r.data) { if (Date.now() - (seen.get(slug) || 0) > 600000) { seen.set(slug, Date.now()); await copy(slug).catch(() => {}); } return r.data; }
  if (!r.down) return null;
  const c: any = await copy(slug).catch(() => null);
  return c ? { ...c, shop: { ...c.shop, secours: true } } : null;
}

export const getStore = cache(async () => {
  const raw = await fetchStore(await currentSlug());
  if (!raw) return raw;
  const st = { ...raw, products: withLinks(raw.products || []) };
  const v = viewFor(st, await wantedMarket()); const g = await geo();
  const served = !!g.country && v.choices.some((m: any) => m.country === g.country);
  // La ville détectée sert à préremplir la livraison, seulement si le visiteur est dans le pays affiché.
  const city = g.country === v.country ? g.city : null;
  return { ...v, geo: { ...g, served }, shop: { ...v.shop, geo_city: city, geo: { ...g, served } } };
});

// Adresse du site telle qu'ouverte (zelvo.vercel.app, bko-store.vercel.app ou votre domaine) : rien n'est écrit en dur.
export async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers(); const host = h.get('x-forwarded-host') || h.get('host') || 'zelvo.vercel.app';
  return (host.startsWith('localhost') ? 'http://' : 'https://') + host;
}
