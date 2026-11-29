// Veille produits : radar des tendances, dossier produit 360°, recherche de transitaires et lecture d'une fiche fournisseur.
// Gemini avec la recherche Google (sources citées). La clé reste côté serveur et n'est lue qu'avec la session du vendeur.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const G = 'https://generativelanguage.googleapis.com/v1beta/models/';

const clean = (s: any, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const err = (code: string, status = 400, detail = '') => NextResponse.json({ error: code, detail }, { status });
const int = (v: any, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

type Src = { title: string; url: string };
async function ask(key: string, prompt: string, opts: { search?: boolean; url?: boolean; image?: any; retry?: boolean } = {}): Promise<{ data: any; sources: Src[] }> {
  const tools: any[] = []; if (opts.search !== false) tools.push({ google_search: {} }); if (opts.url) tools.push({ url_context: {} });
  const parts: any[] = opts.image ? [opts.image, { text: prompt }] : [{ text: prompt }];
  const r = await fetch(G + MODEL + ':generateContent', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, cache: 'no-store',
    body: JSON.stringify({ contents: [{ role: 'user', parts }], tools, generationConfig: { temperature: 0.4 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || 'Erreur Gemini ' + r.status);
  const c = j.candidates?.[0] || {};
  const text = (c.content?.parts || []).map((x: any) => x.text || '').join('');
  const sources: Src[] = (c.groundingMetadata?.groundingChunks || []).map((g: any) => g.web).filter((w: any) => w?.uri).map((w: any) => ({ title: clean(w.title, 120), url: String(w.uri) }));
  try { return { data: parseJSON(text), sources }; }
  catch (e) { if (opts.retry === false) throw e; return ask(key, prompt + '\nATTENTION : ta réponse précédente n\'était pas un JSON valide. Réponds uniquement avec le JSON.', { ...opts, retry: false }); }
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
async function ogImage(link: string) {
  if (!/^https:\/\//.test(link)) return null;
  try {
    const r = await fetch(link, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ZelvoBot/1.0)', accept: 'text/html' }, cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(5000) });
    const h = (await r.text()).slice(0, 300000);
    const m = /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i.exec(h) || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(h);
    const u = m?.[1]?.replace(/&amp;/g, '&'); return u && /^https:\/\//.test(u) ? { url: u, by: new URL(link).hostname.replace(/^www\./, ''), page: link } : null;
  } catch { return null; }
}
function parseJSON(t: string) {
  const s = t.replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Réponse illisible, réessayez.');
  return JSON.parse(s.slice(a, b + 1));
}
const uniq = (l: Src[]) => { const seen = new Set<string>(); return l.filter((x) => (seen.has(x.title + x.url) ? false : (seen.add(x.title + x.url), true))).slice(0, 30); };
function imgPart(dataUrl: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || m[2].length > 4_000_000) return null; return { inline_data: { mime_type: m[1], data: m[2] } };
}

const RULES = `Règles : appuie-toi sur des recherches web récentes (moins de 6 mois quand c'est possible). N'invente jamais un nom d'entreprise, un numéro, un lien ou un chiffre précis : si tu ne l'as pas trouvé, mets null ou une estimation marquée comme telle dans le texte. Les prix sont en francs CFA (FCFA) et en dollars US quand c'est demandé. Français simple, phrases courtes. Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour.`;
const ctx = (b: any) => `Vendeur : boutique e-commerce en paiement à la livraison basée à Bamako (Mali), vend sur Facebook, TikTok et WhatsApp. Pays visé : ${clean(b.country, 40) || 'Mali'}. Zone : ${clean(b.zone, 40) || 'Afrique francophone'}. Budget de stock de départ : ${int(b.budget, 0, 1e9) || 300000} FCFA. Taux utilisé : 1 USD = ${int(b.usd, 300, 1500) || 600} FCFA.`;

export async function POST(req: Request) {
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
    // ---------- Radar : produits qui marchent en ce moment ----------
    if (b.action === 'radar') {
      const cat = clean(b.category, 60);
      const prompt = `Tu es un expert de la veille produit e-commerce (dropshipping et vente en paiement à la livraison) en Afrique et dans le monde.
${ctx(b)}
Cherche sur le web les produits physiques qui se vendent très bien EN CE MOMENT en e-commerce dans la zone « ${clean(b.zone, 40)} » ${cat ? `dans la catégorie « ${cat} »` : ''} : pubs Facebook et TikTok qui tournent depuis longtemps, vidéos virales TikTok (TikTok Made Me Buy It), meilleures ventes AliExpress/Amazon/Jumia, tendances Google, groupes de dropshippers africains.
Puis note chaque produit pour le pays « ${clean(b.country, 40)} » (pouvoir d'achat, besoin réel, climat et saison, concurrence locale, facilité de livraison, prix possible en paiement à la livraison).
Évite les produits de marque (contrefaçon), les médicaments, les armes, les produits interdits à l'import.
JSON attendu : {"season":[{"label":"événement ou saison à venir dans le pays","when":"période","tip":"quoi vendre"}] (3 max),
"products":[12 objets {"name":"nom simple en français","category":"catégorie","why":"pourquoi ça marche, 1 à 2 phrases","trend":"hausse|stable|baisse","score":0-100 pour ce pays,"saturation":"faible|moyenne|forte" (concurrence dans ce pays),"buy_usd":prix d'achat unitaire estimé sur Alibaba en USD,"sell_fcfa":prix de vente conseillé dans ce pays en FCFA,"margin_fcfa":marge nette estimée par pièce après transport et pub en FCFA,"platforms":["TikTok"|"Facebook"|"Instagram"|"WhatsApp"|"Snapchat"|"Google"],"signals":["preuve courte (ex. pub active depuis 3 mois, 12 M de vues TikTok)"] (3 max),"keywords_en":"mots-clés anglais pour Alibaba","keywords_zh":"mots-clés chinois","battery":true si batterie lithium,"fragile":true si fragile,"weight_kg":poids estimé emballé}]}
Classe les produits du meilleur score au moins bon. ${RULES}`;
      const { data, sources } = await ask(key, prompt);
      const list = (Array.isArray(data.products) ? data.products : []).slice(0, 15).map((p: any) => ({
        name: clean(p.name, 120), category: clean(p.category, 60), why: clean(p.why, 400), trend: ['hausse', 'stable', 'baisse'].includes(p.trend) ? p.trend : 'stable',
        score: int(p.score, 0, 100) ?? 50, saturation: ['faible', 'moyenne', 'forte'].includes(p.saturation) ? p.saturation : 'moyenne',
        buy_usd: Number(p.buy_usd) || null, sell_fcfa: int(p.sell_fcfa, 0, 1e8), margin_fcfa: int(p.margin_fcfa, -1e8, 1e8),
        platforms: (Array.isArray(p.platforms) ? p.platforms : []).slice(0, 4).map((x: any) => clean(x, 20)), signals: (Array.isArray(p.signals) ? p.signals : []).slice(0, 3).map((x: any) => clean(x, 140)),
        keywords_en: clean(p.keywords_en, 80), keywords_zh: clean(p.keywords_zh, 60), battery: !!p.battery, fragile: !!p.fragile, weight_kg: Number(p.weight_kg) || null,
      })).filter((p: any) => p.name.length >= 2);
      const pics = await Promise.all(list.map((p: any) => pexels(pk, p.keywords_en || p.name)));
      list.forEach((p: any, i: number) => { if (pics[i]) p.image = pics[i]; });
      const season = (Array.isArray(data.season) ? data.season : []).slice(0, 3).map((s: any) => ({ label: clean(s.label, 60), when: clean(s.when, 40), tip: clean(s.tip, 160) }));
      const src = uniq(sources);
      await db.from('veille_items').delete().eq('shop_id', shop).eq('kind', 'radar').eq('saved', false).lt('created_at', new Date(Date.now() - 7 * 864e5).toISOString());
      const rows = list.map((p: any) => ({ shop_id: shop, kind: 'radar', name: p.name, zone: clean(b.zone, 40), country: clean(b.country, 60), score: p.score, data: { ...p, season }, sources: src }));
      const { data: saved, error } = rows.length ? await db.from('veille_items').insert(rows).select() : { data: [], error: null };
      if (error) return err('DB_ERROR', 500, error.message);
      return NextResponse.json({ items: saved, season, sources: src });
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
Fais l'étude de marché et le plan marketing de ce produit. Cherche sur le web : demande et tendance, pubs actives (Bibliothèque pub Meta, TikTok), vendeurs déjà présents dans chaque pays (pages Facebook, comptes TikTok, Jumia, Coin Afrique, marketplaces locales, boutiques), prix pratiqués, habitudes d'achat en ligne, taux de livraison réussie en paiement à la livraison, moyens de paiement (Orange Money, Wave, Moov…).
JSON attendu :
{"name":"nom commercial conseillé","summary":"résumé en 2 phrases","verdict":"go|tester|non","score":0-100 pour le pays principal,
"countries":[pour chaque pays {"country","score":0-100,"demand":"faible|moyenne|forte","competition":"faible|moyenne|forte","purchasing_power":"note courte","cod":"habitude du paiement à la livraison et taux de livraison réussie estimé","delivery":"facilité de livraison","price_fcfa":prix de vente conseillé en FCFA,"notes":"ce qui change dans ce pays"}],
"market":{"why":"pourquoi ça se vend","problem":"problème résolu","target":"cible (âge, sexe, profil)","season":"meilleure période","trend":"hausse|stable|baisse","evidence":["preuves trouvées"]},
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
      const image = up || (link ? await ogImage(link) : null) || await pexels(pk, c.data?.product?.keywords_en || name);
      const data = { ...a.data, sourcing: c.data, countries_asked: countries, link: link || null, image };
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
      return NextResponse.json({ forwarders: list, sources: uniq(sources) });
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
    return err('AI_ERROR', 502, clean(e?.message, 200));
  }
}
