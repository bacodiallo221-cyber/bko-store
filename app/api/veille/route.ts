// Veille produits : radar des tendances, dossier produit 360°, recherche de transitaires et lecture d'une fiche fournisseur.
// Gemini avec la recherche Google (sources citées). La clé reste côté serveur et n'est lue qu'avec la session du vendeur.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { geminiCall, textOf } from '@/lib/gemini';
import { checkLinks as checkLinksRaw, stamp, proofsOk, reliab, margin, phoneOk, aiCode } from '@/lib/verify';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';

const clean = (s: any, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const err = (code: string, status = 400, detail = '') => NextResponse.json({ error: code, detail }, { status });
const int = (v: any, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

type Src = { title: string; url: string };
// Vercel coupe la fonction à 60 s : chaque appel Gemini s'arrête avant, avec un message clair.
let DEADLINE = 0;
const left = () => DEADLINE - Date.now();
async function ask(key: string, prompt: string, opts: { search?: boolean; url?: boolean; image?: any; retry?: boolean } = {}): Promise<{ data: any; sources: Src[] }> {
  if (left() < 8000) throw new Error('AI_TIMEOUT');
  const tools: any[] = []; if (opts.search !== false) tools.push({ google_search: {} }); if (opts.url) tools.push({ url_context: {} });
  const parts: any[] = opts.image ? [opts.image, { text: prompt }] : [{ text: prompt }];
  const { json: j } = await geminiCall('text', key, { contents: [{ role: 'user', parts }], tools }, AbortSignal.timeout(Math.max(5000, left() - 4000)))
    .catch((e) => { throw new Error(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'AI_TIMEOUT' : e?.message || 'Gemini injoignable'); });
  const c = j.candidates?.[0] || {};
  const text = textOf(j);
  const sources: Src[] = (c.groundingMetadata?.groundingChunks || []).map((g: any) => g.web).filter((w: any) => w?.uri).map((w: any) => ({ title: clean(w.title, 120), url: String(w.uri) }));
  try { return { data: parseJSON(text), sources }; }
  catch (e) { if (opts.retry === false || left() < 20000) throw e; return ask(key, prompt + '\nATTENTION : ta réponse précédente n\'était pas un JSON valide. Réponds uniquement avec le JSON.', { ...opts, retry: false }); }
}
// Photo d'illustration (Pexels) pour un mot-clé anglais.
async function pexels(pk: string | null, q: string) {
  if (!pk || !q) return null;
  try {
    const r = await fetch('https://api.pexels.com/v1/search?per_page=1&query=' + encodeURIComponent(q.split(/\s+/).slice(0, 4).join(' ')), { headers: { Authorization: pk }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const j = await r.json(); const x = j.photos?.[0]; return x ? { url: x.src?.medium as string, by: 'Pexels · ' + clean(x.photographer, 40), page: x.url as string } : null;
  } catch { return null; }
}
// Image principale d'une page produit (balise og:image), si le site la laisse lire.
async function ogImage(link: string, ms = 5000) {
  if (!/^https:\/\//.test(link)) return null;
  try {
    const r = await fetch(link, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ZelvoBot/1.0)', accept: 'text/html' }, cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(ms) });
    const h = (await r.text()).slice(0, 300000);
    const m = /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i.exec(h) || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(h);
    const u = m?.[1]?.replace(/&amp;/g, '&');
    // Logo ou image par défaut du site : ce n'est pas une photo du produit.
    if (!u || !/^https:\/\//.test(u) || /logo|favicon|sprite|placeholder|default[-_]?(og|share|image)|og[-_]default|share[-_]image/i.test(u)) return null;
    return { url: u, by: new URL(link).hostname.replace(/^www\./, ''), page: link };
  } catch { return null; }
}
// Banque d'images libres Openverse (sans clé) : dernier recours quand aucune page ne donne de photo.
async function openverse(q: string) {
  const k = String(q || '').split(/\s+/).slice(0, 4).join(' '); if (!k) return null;
  try {
    const r = await fetch('https://api.openverse.org/v1/images/?page_size=1&mature=false&license_type=commercial&q=' + encodeURIComponent(k), { headers: { accept: 'application/json', 'user-agent': 'Zelvo/1.0 (zelvo-afrique.vercel.app)' }, cache: 'no-store', signal: AbortSignal.timeout(4000) });
    const x = (await r.json())?.results?.[0];
    const u = x?.thumbnail || x?.url;
    return u && /^https:\/\//.test(u) ? { url: String(u), by: 'Openverse · ' + clean(x.creator || x.source || 'libre', 40), page: /^https:\/\//.test(x.foreign_landing_url || '') ? String(x.foreign_landing_url) : null } : null;
  } catch { return null; }
}
// Photo d'une fiche du radar : la vraie photo du produit sur une page où il a été vu, sinon Pexels, sinon Openverse.
async function picFor(p: any, pk: string | null) {
  const links = (p.seen_on || []).filter((x: any) => x.url && (x.v === 'source' || x.v === 'ok')).concat((p.seen_on || []).filter((x: any) => x.url && x.v !== 'source' && x.v !== 'ok')).map((x: any) => String(x.url)).slice(0, 3);
  if (links.length && left() > 9000) {
    const got = await Promise.all(links.map((u: string) => ogImage(u, 3500)));
    const hit = got.find(Boolean); if (hit) return hit;
  }
  if (left() < 6000) return null;
  return (await pexels(pk, p.keywords_en || p.name)) || (await openverse(p.keywords_en || p.name));
}
function parseJSON(t: string) {
  const s = t.replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Réponse illisible, réessayez.');
  return JSON.parse(s.slice(a, b + 1));
}
const checkLinks = (urls: (string | null | undefined)[], src: Src[]) => checkLinksRaw(urls, src, left);
const uniq = (l: Src[]) => { const seen = new Set<string>(); return l.filter((x) => (seen.has(x.title + x.url) ? false : (seen.add(x.title + x.url), true))).slice(0, 30); };
function imgPart(dataUrl: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || m[2].length > 4_000_000) return null; return { inline_data: { mime_type: m[1], data: m[2] } };
}

// Où chercher dans chaque pays (marketplaces et annonces locales connues).
const LOCAL: Record<string, string> = {
  'Mali': 'Coin Afrique Mali, Facebook Marketplace et groupes Facebook « Vente Bamako », Jumia Côte d’Ivoire et Jumia Sénégal (Jumia n’est pas au Mali)',
  'Sénégal': 'Jumia Sénégal, Expat-Dakar, Coin Afrique Sénégal, Facebook Marketplace Dakar',
  'Côte d’Ivoire': 'Jumia Côte d’Ivoire, Coin Afrique Côte d’Ivoire, Facebook Marketplace Abidjan',
  'Burkina Faso': 'Coin Afrique Burkina, groupes Facebook de vente à Ouagadougou',
  'Guinée': 'Coin Afrique Guinée, groupes Facebook de vente à Conakry',
  'Niger': 'Coin Afrique Niger, groupes Facebook de vente à Niamey',
  'Cameroun': 'Coin Afrique Cameroun, Jumia, groupes Facebook de vente à Douala et Yaoundé',
  'Bénin': 'Coin Afrique Bénin, groupes Facebook de vente à Cotonou', 'Togo': 'Coin Afrique Togo, groupes Facebook de vente à Lomé',
  'Gabon': 'Coin Afrique Gabon, groupes Facebook de vente à Libreville', 'RD Congo': 'Coin Afrique RDC, groupes Facebook de vente à Kinshasa',
  'Maroc': 'Jumia Maroc, Avito.ma', 'Tunisie': 'Jumia Tunisie, Tayara.tn',
  'Nigeria': 'Jumia Nigeria, Jiji.ng, Konga', 'Ghana': 'Jumia Ghana, Jiji.com.gh, Tonaton', 'Kenya': 'Jumia Kenya, Jiji.co.ke, Kilimall',
  'Ouganda': 'Jumia Ouganda, Jiji.ug', 'Tanzanie': 'Jiji.co.tz, Kilimall', 'Afrique du Sud': 'Takealot, Makro, Gumtree',
};
const RULES = `Règles : appuie-toi sur des recherches web récentes (moins de 6 mois quand c'est possible). N'invente jamais un nom d'entreprise, un numéro, un lien ou un chiffre précis : si tu ne l'as pas trouvé, mets null ou une estimation marquée comme telle dans le texte. Les prix sont en francs CFA (FCFA) et en dollars US quand c'est demandé. Français simple, phrases courtes. Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour.`;
const ctx = (b: any) => `Vendeur : boutique e-commerce en paiement à la livraison basée à Bamako (Mali), vend sur Facebook, TikTok et WhatsApp. Pays visé : ${clean(b.country, 40) || 'Mali'}. Zone : ${clean(b.zone, 40) || 'Afrique francophone'}. Budget de stock de départ : ${int(b.budget, 0, 1e9) || 300000} FCFA. Taux utilisé : 1 USD = ${int(b.usd, 300, 1500) || 600} FCFA.`;

export async function POST(req: Request) {
  DEADLINE = Date.now() + 56000;
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return err('AUTH_REQUIRED', 401);
  const b = await req.json().catch(() => ({}));
  const shop = String(b.shop || '');
  const db = createClient(URL_, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const { data: integ } = await db.from('shop_integrations').select('gemini_key,pexels_key').eq('shop_id', shop).maybeSingle();
  if (!integ) return err('NOT_CONNECTED');
  if (!integ.gemini_key) return err('NO_GEMINI_KEY');
  const key = integ.gemini_key; const pk = (integ as any).pexels_key || null;
  try {
    // ---------- Radar : deux recherches en parallèle (le monde et l'Afrique), puis fusion ----------
    if (b.action === 'radar') {
      const cat = clean(b.category, 60); const country = clean(b.country, 40) || 'Mali';
      const SHAPE = `JSON attendu : {"season":[{"label":"événement ou saison à venir dans le pays","when":"période","tip":"quoi vendre"}] (3 max),
"products":[8 objets {"name":"nom simple en français","category":"catégorie","why":"pourquoi ça marche, 1 à 2 phrases","trend":"hausse|stable|baisse","score":0-100 pour le pays « ${country} »,"saturation":"faible|moyenne|forte" (concurrence dans ce pays),"buy_usd":prix d'achat unitaire estimé sur Alibaba en USD,"sell_fcfa":prix de vente conseillé dans ce pays en FCFA,"margin_fcfa":marge nette estimée par pièce après transport et pub en FCFA,
"seen_on":[{"platform":"nom exact de la plateforme où tu as vu la preuve (TikTok, Facebook, Instagram, YouTube, Pinterest, Snapchat, X, Reddit, Telegram, WhatsApp, Amazon, AliExpress, Temu, Shein, Alibaba, Jumia, Jiji, Konga, Kilimall, Coin Afrique, Expat-Dakar, Avito, Google Trends…)","proof":"preuve courte et datée si possible (ex. 12 M de vues, pub active depuis 3 mois, n°1 des ventes)","url":"lien exact trouvé dans tes recherches, sinon null"}] (2 à 5),
"platforms":["où faire la pub pour ce pays : TikTok|Facebook|Instagram|WhatsApp|Snapchat|Google"],"keywords_en":"mots-clés anglais pour Alibaba","keywords_zh":"mots-clés chinois","battery":true si batterie lithium,"fragile":true si fragile,"weight_kg":poids estimé emballé}]}
Classe du meilleur score au moins bon. Évite les produits de marque (contrefaçon), les médicaments, les armes et les produits interdits à l'import.`;
      const world = `Tu es un chasseur de produits gagnants pour l'e-commerce (dropshipping et paiement à la livraison).
${ctx(b)}
Mission : trouver ce qui explose EN CE MOMENT dans le monde${cat ? ` dans la catégorie « ${cat} »` : ''}, puis juger si ça peut marcher au ${country}.
Fouille ces sources une par une : TikTok (#TikTokMadeMeBuyIt, TikTok Shop, TikTok Creative Center « top products »), Instagram Reels, YouTube Shorts, Pinterest Trends, Snapchat Spotlight, X, Reddit (r/shutupandtakemymoney, r/dropship), la Bibliothèque publicitaire Meta (pubs actives depuis longtemps), Amazon Best Sellers et Movers & Shakers, AliExpress (meilleures ventes, commandes), Temu, Shein, Google Trends.
Pour chaque produit, cite les plateformes où tu as vraiment vu la preuve.
${SHAPE} ${RULES}`;
      const africa = `Tu es un expert du commerce en ligne en Afrique, surtout en Afrique de l'Ouest francophone.
${ctx(b)}
Mission : trouver les produits physiques qui se vendent très bien EN CE MOMENT en Afrique${cat ? ` dans la catégorie « ${cat} »` : ''}, en priorité au ${country} et dans les pays voisins.
Fouille ces sources une par une : pages et groupes Facebook de vente du pays et de la région (et Facebook Marketplace), comptes TikTok et Instagram de vendeurs africains, chaînes WhatsApp et Telegram de vente et de dropshipping africain, ${LOCAL[country] || 'les sites d’annonces et marketplaces du pays (Coin Afrique, Jiji, Jumia quand ils existent)'}, Jumia des pays voisins, Jiji, Konga, Kilimall, Coin Afrique, Expat-Dakar, Avito, la Bibliothèque publicitaire Meta filtrée sur les pays africains, et les articles de presse locale sur les tendances d'achat.
Tiens compte des fêtes et saisons locales (Ramadan, Tabaski, rentrée, saison des pluies, chaleur, fin d'année).
Pour chaque produit, cite les plateformes où tu as vraiment vu la preuve.
${SHAPE} ${RULES}`;
      const got = await Promise.allSettled([ask(key, world), ask(key, africa)]);
      const okRes = got.map((g) => (g.status === 'fulfilled' ? g.value : null));
      if (!okRes[0] && !okRes[1]) throw (got[0] as PromiseRejectedResult).reason;
      const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['pour', 'avec', 'sans', 'des', 'les', 'une'].includes(w));
      const same = (a: string, c: string) => { const A = new Set(norm(a)), B = norm(c); if (!A.size || !B.length) return false; const n = B.filter((w) => A.has(w)).length; return n >= Math.min(2, Math.min(A.size, B.length)); };
      const one = (p: any, lens: 'monde' | 'afrique') => ({
        name: clean(p.name, 120), category: clean(p.category, 60), why: clean(p.why, 400), trend: ['hausse', 'stable', 'baisse'].includes(p.trend) ? p.trend : 'stable',
        score: int(p.score, 0, 100) ?? 50, saturation: ['faible', 'moyenne', 'forte'].includes(p.saturation) ? p.saturation : 'moyenne',
        buy_usd: Number(p.buy_usd) || null, sell_fcfa: int(p.sell_fcfa, 0, 1e8), margin_fcfa: int(p.margin_fcfa, -1e8, 1e8),
        platforms: (Array.isArray(p.platforms) ? p.platforms : []).slice(0, 4).map((x: any) => clean(x, 20)),
        seen_on: (Array.isArray(p.seen_on) ? p.seen_on : []).slice(0, 5).map((x: any) => ({ platform: clean(x?.platform, 30), proof: clean(x?.proof, 140), url: /^https:\/\//.test(String(x?.url || '')) ? clean(x.url, 400) : null })).filter((x: any) => x.platform),
        signals: [] as string[], lenses: [lens],
        keywords_en: clean(p.keywords_en, 80), keywords_zh: clean(p.keywords_zh, 60), battery: !!p.battery, fragile: !!p.fragile, weight_kg: Number(p.weight_kg) || null,
      });
      const list: any[] = [];
      (['monde', 'afrique'] as const).forEach((lens, k) => {
        for (const p of (Array.isArray(okRes[k]?.data?.products) ? okRes[k]!.data.products : [])) {
          const x = one(p, lens); if (x.name.length < 2) continue;
          const twin = list.find((y) => same(y.name, x.name));
          if (twin) { // Vu dans le monde ET en Afrique : signal croisé, note relevée.
            if (!twin.lenses.includes(lens)) twin.lenses.push(lens);
            twin.seen_on = [...twin.seen_on, ...x.seen_on].filter((v: any, i: number, a: any[]) => a.findIndex((w) => w.platform.toLowerCase() === v.platform.toLowerCase()) === i).slice(0, 7);
            twin.score = Math.min(100, Math.max(twin.score, x.score) + 6);
          } else list.push(x);
        }
      });
      list.forEach((p) => { p.signals = p.seen_on.slice(0, 3).map((s: any) => s.platform + ' : ' + s.proof); p.cross = p.lenses.length > 1; });
      list.sort((a, c) => c.score - a.score);
      const allSrc = [...(okRes[0]?.sources || []), ...(okRes[1]?.sources || [])];
      const st = await checkLinks(list.flatMap((p: any) => p.seen_on.map((x: any) => x.url)), allSrc);
      list.forEach((p: any) => { p.seen_on = stamp(p.seen_on, st); });
      const pics = await Promise.all(list.slice(0, 16).map((p: any) => picFor(p, pk)));
      list.forEach((p: any, i: number) => {
        if (pics[i]) p.image = pics[i]; p.proofs_ok = proofsOk(p.seen_on); p.reliability = reliab(p.proofs_ok);
        p.signals = p.seen_on.slice(0, 3).map((s: any) => s.platform + ' : ' + s.proof);
        const m = margin(p, b); if (m) { p.calc = m; p.margin_ai = p.margin_fcfa; p.margin_fcfa = m.margin; }
      });
      // Les produits sans aucune preuve vérifiée passent après ceux qui en ont, à note égale.
      list.sort((a, c) => (c.score + Math.min(c.proofs_ok, 3) * 3) - (a.score + Math.min(a.proofs_ok, 3) * 3));
      const season = [...(okRes[1]?.data?.season || []), ...(okRes[0]?.data?.season || [])].slice(0, 3).map((s: any) => ({ label: clean(s.label, 60), when: clean(s.when, 40), tip: clean(s.tip, 160) }));
      const src = uniq([...(okRes[1]?.sources || []), ...(okRes[0]?.sources || [])]);
      await db.from('veille_items').delete().eq('shop_id', shop).eq('kind', 'radar').eq('saved', false).lt('created_at', new Date(Date.now() - 7 * 864e5).toISOString());
      const rows = list.slice(0, 16).map((p: any) => ({ shop_id: shop, kind: 'radar', name: p.name, zone: clean(b.zone, 40), country, score: p.score, data: { ...p, season }, sources: src }));
      const { data: saved, error } = rows.length ? await db.from('veille_items').insert(rows).select() : { data: [], error: null };
      if (error) return err('DB_ERROR', 500, error.message);
      return NextResponse.json({ items: saved, season, sources: src, partial: !okRes[0] ? 'monde' : !okRes[1] ? 'afrique' : null });
    }

    // ---------- Question libre : n'importe quelle recherche, sur toutes les plateformes ----------
    if (b.action === 'ask') {
      const q = clean(b.question, 600); const country = clean(b.country, 40) || 'Mali';
      if (q.length < 6) return err('NO_QUESTION');
      const prompt = `Tu es l'assistant de veille d'un vendeur e-commerce africain : marché, produits, concurrents, prix, pub, tendances, fournisseurs, transport, réglementation, habitudes des clients.
${ctx(b)}
Question du vendeur : « ${q} »
Cherche la réponse partout où elle peut se trouver, dans le monde et surtout en Afrique : Google, presse locale et internationale, TikTok, Facebook (pages, groupes, Marketplace, Bibliothèque publicitaire Meta), Instagram, YouTube, Pinterest, Snapchat, X, Reddit, LinkedIn, Telegram et WhatsApp (chaînes publiques), Amazon, AliExpress, Alibaba, 1688, Temu, Shein, Jumia, Jiji, Konga, Kilimall, Coin Afrique, Expat-Dakar, Avito, Google Trends, sites officiels (douanes, ministères, banques centrales). Compare plusieurs sources avant de conclure.
JSON attendu : {"title":"titre court de la réponse","answer":"réponse directe en 2 à 4 phrases","points":["faits importants, chiffrés quand c'est possible"] (3 à 8),
"by_platform":[{"platform":"nom de la plateforme ou du site","finding":"ce que tu y as trouvé","url":"lien exact trouvé, sinon null"}] (3 à 10),
"products":[{"name":"produit cité","why":"pourquoi","price_fcfa":prix constaté ou conseillé dans le pays, sinon null}] (0 à 6, seulement si la question porte sur des produits),
"actions":["ce que le vendeur peut faire concrètement dès maintenant"] (2 à 5),
"confidence":"haute|moyenne|faible","caveat":"limite de la réponse en une phrase, sinon null"}
${RULES}`;
      const { data, sources } = await ask(key, prompt, { url: /https?:\/\//.test(q) });
      const out = {
        title: clean(data.title || q, 140), answer: clean(data.answer, 900), question: q,
        points: (Array.isArray(data.points) ? data.points : []).slice(0, 8).map((x: any) => clean(x, 300)),
        by_platform: (Array.isArray(data.by_platform) ? data.by_platform : []).slice(0, 10).map((x: any) => ({ platform: clean(x?.platform, 40), finding: clean(x?.finding, 300), url: /^https:\/\//.test(String(x?.url || '')) ? clean(x.url, 400) : null })).filter((x: any) => x.platform && x.finding),
        products: (Array.isArray(data.products) ? data.products : []).slice(0, 6).map((x: any) => ({ name: clean(x?.name, 100), why: clean(x?.why, 200), price_fcfa: int(x?.price_fcfa, 0, 1e9) })).filter((x: any) => x.name),
        actions: (Array.isArray(data.actions) ? data.actions : []).slice(0, 5).map((x: any) => clean(x, 240)),
        confidence: ['haute', 'moyenne', 'faible'].includes(data.confidence) ? data.confidence : 'moyenne', caveat: data.caveat ? clean(data.caveat, 240) : null,
      };
      const st = await checkLinks(out.by_platform.map((x: any) => x.url), sources);
      out.by_platform = stamp(out.by_platform, st);
      (out as any).proofs_ok = proofsOk(out.by_platform); (out as any).sources_n = uniq(sources).length;
      // La fiabilité annoncée par l'IA est plafonnée par ce qu'on a pu vérifier.
      const nSrc = uniq(sources).length, nOk = (out as any).proofs_ok;
      if (nSrc === 0 && nOk === 0) out.confidence = 'faible';
      else if (out.confidence === 'haute' && (nSrc < 2 || nOk < 2)) out.confidence = 'moyenne';
      const src = uniq(sources);
      const { data: row, error } = await db.from('veille_items').insert({ shop_id: shop, kind: 'question', name: clean(out.title, 140).padEnd(2, '·'), zone: clean(b.zone, 40), country, saved: true, status: 'suivi', data: out, sources: src }).select().single();
      // Ancienne base (script pas relancé) : on montre quand même la réponse, sans l'enregistrer.
      return NextResponse.json({ item: error ? { id: 'tmp-' + Date.now(), kind: 'question', name: out.title, country, data: out, sources: src, created_at: new Date().toISOString(), saved: false, status: 'suivi', score: null } : row, unsaved: !!error });
    }

    // ---------- Dossier 360° d'un produit ----------
    if (b.action === 'dossier') {
      const name = clean(b.name, 140); const link = clean(b.link, 400); const countries = (Array.isArray(b.countries) ? b.countries : [b.country]).map((c: any) => clean(c, 40)).filter(Boolean).slice(0, 4);
      if (name.length < 2 && !link && !b.image) return err('NO_PRODUCT');
      const photo = b.image ? imgPart(b.image) : null;
      const what = `Produit : ${name || 'voir la photo ou le lien'}${link ? `\nLien fourni par le vendeur : ${link}` : ''}${b.notes ? `\nInfos du vendeur : ${clean(b.notes, 500)}` : ''}\nPays à comparer : ${countries.join(', ') || 'Mali'} (le premier est le pays principal).`;
      const p1 = `Tu es consultant senior en e-commerce et en marketing digital en Afrique (paiement à la livraison).
${ctx({ ...b, country: countries[0] })}
${what}
Fais l'étude de marché et le plan marketing de ce produit. Cherche partout, dans le monde et surtout en Afrique : TikTok, Facebook (pages, groupes, Marketplace), Instagram, YouTube, Pinterest, Snapchat, X, Reddit, chaînes Telegram et WhatsApp publiques, Amazon, AliExpress, Temu, Jumia, Jiji, Konga, Kilimall, Coin Afrique, Expat-Dakar, Avito, Google Trends et la presse locale. Relève : demande et tendance, pubs actives (Bibliothèque pub Meta, TikTok Creative Center), vendeurs déjà présents dans chaque pays (pages Facebook, comptes TikTok, Jumia, Coin Afrique, marketplaces locales, boutiques), prix pratiqués, habitudes d'achat en ligne, taux de livraison réussie en paiement à la livraison, moyens de paiement (Orange Money, Wave, Moov…).
JSON attendu :
{"name":"nom commercial conseillé","summary":"résumé en 2 phrases","verdict":"go|tester|non","score":0-100 pour le pays principal,
"countries":[pour chaque pays {"country","score":0-100,"demand":"faible|moyenne|forte","competition":"faible|moyenne|forte","purchasing_power":"note courte","cod":"habitude du paiement à la livraison et taux de livraison réussie estimé","delivery":"facilité de livraison","price_fcfa":prix de vente conseillé en FCFA,"notes":"ce qui change dans ce pays"}],
"market":{"why":"pourquoi ça se vend","problem":"problème résolu","target":"cible (âge, sexe, profil)","season":"meilleure période","trend":"hausse|stable|baisse","evidence":["preuves trouvées, avec la plateforme"]},
"seen_on":[{"platform":"plateforme","proof":"preuve courte","url":"lien exact trouvé, sinon null"}] (3 à 8),
"local":{"availability":"absent|rare|courant","where":[{"channel":"où on le trouve déjà (Facebook, TikTok, Jumia, marché…)","detail":"qui, à quel prix"}],"competitor_price_fcfa":prix moyen constaté,"gap":"ce qui manque aux concurrents"},
"improvements":["améliorations du produit, du pack ou de l'offre pour se démarquer"],
"offer":{"price_fcfa":prix conseillé,"old_price_fcfa":prix barré crédible,"bundle":"offre pack","bonus":"cadeau ou bonus","guarantee":"garantie"},
"ads":{"platforms":[{"name":"TikTok|Facebook|Instagram|WhatsApp|Snapchat|Google","score":0-100,"why":"pourquoi, selon les habitudes des gens sur cette plateforme dans ce pays","format":"format de pub conseillé","budget_test_fcfa":budget de test conseillé,"cpa_fcfa":coût estimé par commande}],"targeting":"ciblage conseillé","angles":["angles de vente"],"hooks":["accroches pub, courtes"],"objections":[{"q":"objection du client","a":"réponse"}],"best_time":"jours et heures où la cible est active"},
"risks":[{"risk":"risque","level":"faible|moyen|élevé","fix":"comment l'éviter"}],
"plan":[{"step":"étape","detail":"quoi faire concrètement","when":"J0, J3, semaine 2…"}] (6 à 8 étapes, de la commande d'échantillon à la mise à l'échelle)}
${RULES}`;
      const p2 = `Tu es acheteur expert Chine → Afrique (Alibaba, 1688, transitaires).
${ctx({ ...b, country: countries[0] })}
${what}
Cherche ce produit chez les fournisseurs Alibaba qui respectent : Verified Supplier, au moins 3 ans sur la plateforme, Trade Assurance, quantité minimum de commande ≤ 3 si possible, bonnes notes. Cherche aussi le transport Chine → ${countries[0] || 'Mali'} (avion au kg, bateau au m³, délais, règles douane, marchandises sensibles comme batteries, liquides et aimants).
JSON attendu :
{"product":{"keywords_en":"mots-clés Alibaba","keywords_zh":"mots-clés 1688","specs":["caractéristiques à exiger du fournisseur"],"variants":["variantes qui se vendent"],"checks":["contrôles qualité à la réception"]},
"pricing":{"usd_low":prix unitaire bas,"usd_high":prix unitaire haut,"moq":quantité minimum typique},
"pack":{"weight_kg":poids emballé d'une pièce,"l_cm":longueur,"w_cm":largeur,"h_cm":hauteur},
"sensitive":{"battery":bool,"liquid":bool,"magnet":bool,"note":"conséquence pour l'avion"},
"suppliers":[jusqu'à 5 fournisseurs réellement trouvés {"name","url":lien de la fiche ou de la boutique trouvé (sinon null),"years":années sur Alibaba,"verified":bool,"trade_assurance":bool,"moq":nombre,"price_usd":prix,"rating":note sur 5,"note":"remarque"}],
"shipping":{"air_fcfa_kg":tarif avion estimé par kg vers le pays,"sea_fcfa_cbm":tarif bateau estimé par m³,"air_days":"délai avion","sea_days":"délai bateau","customs":"dédouanement et taxes à prévoir","tips":["conseils transport"]},
"certifications":["normes ou papiers utiles"]}
${RULES}`;
      const [a, c] = await Promise.all([ask(key, p1, { url: !!link, image: photo }), ask(key, p2, { url: !!link, image: photo })]);
      const up = /^https:\/\//.test(String(b.image_url || '')) ? { url: clean(b.image_url, 500), by: clean(b.image_by, 60) || 'Votre photo', page: null } : null;
      const image = up || (link ? await ogImage(link) : null) || await pexels(pk, c.data?.product?.keywords_en || name) || await openverse(c.data?.product?.keywords_en || name);
      // Vérification des liens : preuves, fournisseurs. Un lien mort est retiré.
      const sup = Array.isArray(c.data?.suppliers) ? c.data.suppliers : [];
      const seen = Array.isArray(a.data?.seen_on) ? a.data.seen_on.slice(0, 8).map((x: any) => ({ platform: clean(x?.platform, 30), proof: clean(x?.proof, 160), url: /^https:\/\//.test(String(x?.url || '')) ? clean(x.url, 400) : null })).filter((x: any) => x.platform) : [];
      const st = await checkLinks([...seen.map((x: any) => x.url), ...sup.map((x: any) => x?.url)], [...a.sources, ...c.sources]);
      const seenV = stamp(seen, st);
      if (c.data && sup.length) c.data.suppliers = stamp(sup.filter((x: any) => x && x.name), st);
      const data = { ...a.data, seen_on: seenV, proofs_ok: proofsOk(seenV), reliability: reliab(proofsOk(seenV)), sourcing: c.data, countries_asked: countries, link: link || null, image, checked_at: new Date().toISOString() };
      const score = int(a.data.score, 0, 100);
      const src = uniq([...a.sources, ...c.sources]);
      const { data: row, error } = await db.from('veille_items').insert({ shop_id: shop, kind: 'dossier', name: clean(a.data.name || name || 'Produit', 140), zone: clean(b.zone, 40), country: countries[0] || 'Mali', score, status: a.data.verdict === 'go' ? 'go' : 'suivi', saved: true, data, sources: src }).select().single();
      if (error) return err('DB_ERROR', 500, error.message);
      return NextResponse.json({ item: row });
    }

    // ---------- Transitaires trouvés sur le web (à vérifier) ----------
    if (b.action === 'forwarders') {
      const country = clean(b.country, 40) || 'Mali';
      const prompt = `Cherche sur le web des transitaires (fret aérien et maritime) qui expédient de Chine (Guangzhou, Yiwu, Shenzhen) vers ${country}, avec un bureau ou un contact dans ${country}. Privilégie ceux qui ont des avis, une page professionnelle et des tarifs publiés.
JSON attendu : {"forwarders":[jusqu'à 8 objets {"name","city":"ville dans le pays","phone":"numéro tel qu'il est publié ou null","whatsapp":"ou null","email":"ou null","website":"ou null","china_office":"adresse ou ville en Chine ou null","air_fcfa_kg":tarif avion par kg en FCFA s'il est publié sinon null,"sea_fcfa_cbm":tarif bateau par m³ en FCFA s'il est publié sinon null,"air_days","sea_days","sensitive":true s'ils acceptent les batteries,"door":true s'ils livrent jusqu'à la porte,"notes":"avis, réputation, conditions","seniority":"année de création ou ancienneté publiée (ex. Depuis 2012), « Récent » si l'entreprise a moins de 2 ans, sinon « Non publiée »","base":"local si bureau dans le pays, chine si société basée en Chine, international si grand groupe","source":"lien de la page où l'info a été trouvée"}]}
Mélange des transitaires anciens (plusieurs années d'activité, avis nombreux) et récents, en le précisant.
Ne mets que des entreprises réellement trouvées, avec leurs coordonnées exactement comme publiées. ${RULES}`;
      const { data, sources } = await ask(key, prompt);
      const list = (Array.isArray(data.forwarders) ? data.forwarders : []).slice(0, 8).map((f: any) => ({
        name: clean(f.name, 80), country, city: clean(f.city, 60) || null, phone: clean(f.phone, 40) || null, whatsapp: clean(f.whatsapp, 40) || null, email: clean(f.email, 120) || null,
        website: clean(f.website, 300) || null, china_office: clean(f.china_office, 120) || null, air_kg: int(f.air_fcfa_kg, 0, 1e6), sea_cbm: int(f.sea_fcfa_cbm, 0, 1e8),
        air_days: clean(f.air_days, 30) || null, sea_days: clean(f.sea_days, 30) || null, sensitive: !!f.sensitive, door: !!f.door, notes: clean(f.notes, 600) || null, source: clean(f.source, 300) || null, seniority: clean(f.seniority, 60) || 'Non publiée', base: ['local', 'chine', 'international'].includes(f.base) ? f.base : null,
      })).filter((f: any) => f.name.length >= 2);
      const st = await checkLinks(list.flatMap((f: any) => [f.website, f.source]), sources);
      const checked = list.map((f: any) => {
        const ph = phoneOk(f.phone, country), wa = phoneOk(f.whatsapp, country);
        const site = f.website ? st[f.website] || 'non vérifié' : null, srcv = f.source ? st[f.source] || 'non vérifié' : null;
        const checks = { phone: ph.ok, whatsapp: wa.ok, site, source: srcv };
        const score = (ph.ok || wa.ok ? 2 : 0) + (site === 'ok' || site === 'source' ? 1 : 0) + (srcv === 'ok' || srcv === 'source' ? 1 : 0) + (f.email && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email) ? 1 : 0);
        return { ...f, phone: ph.v, whatsapp: wa.v, website: site === 'mort' ? null : f.website, source: srcv === 'mort' ? null : f.source, checks, trust: score >= 3 ? 'forte' : score >= 2 ? 'moyenne' : 'faible' };
      })
        // Aucun moyen de contact valide et aucune source qui répond : on ne le montre pas.
        .filter((f: any) => f.checks.phone || f.checks.whatsapp || f.website || (f.email && /@/.test(f.email)))
        .sort((a: any, c: any) => ['forte', 'moyenne', 'faible'].indexOf(a.trust) - ['forte', 'moyenne', 'faible'].indexOf(c.trust));
      return NextResponse.json({ forwarders: checked, sources: uniq(sources), dropped: list.length - checked.length });
    }

    // ---------- Lire la fiche d'un fournisseur (lien collé) ----------
    if (b.action === 'supplier') {
      const url = clean(b.url, 500);
      if (!/^https:\/\/([a-z0-9-]+\.)*(alibaba|1688|aliexpress|made-in-china|globalsources|dhgate)\.com\//i.test(url)) return err('BAD_URL');
      const prompt = `Lis cette page fournisseur : ${url}
Relève exactement ce qui est affiché (ne devine pas). JSON attendu : {"name":"nom du fournisseur","product":"titre du produit","years":années sur la plateforme,"verified":bool,"trade_assurance":bool,"moq":quantité minimum,"tiers":[{"qty":"ex. 2-99","usd":prix}],"rating":note sur 5,"reviews":nombre d'avis,"response":"taux ou délai de réponse","weight_kg":poids emballé si indiqué,"ready":true si prêt à expédier,"sample":true si échantillon possible,"location":"ville en Chine","note":"points d'attention"}. ${RULES}`;
      const { data, sources } = await ask(key, prompt, { url: true });
      return NextResponse.json({ supplier: { ...data, url }, sources: uniq(sources) });
    }
    return err('BAD_ACTION');
  } catch (e: any) {
    const m = String(e?.message || '');
    return err(aiCode(m), 502, clean(m, 200));
  }
}
