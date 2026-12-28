// Studio IA : textes (fiche produit, idée de vidéo, mots-clés) et images (affiches, mises en scène) avec Google Gemini,
// photos et vidéos libres de droits avec Pexels. Les clés restent côté serveur et ne sont lues qu'avec la session du vendeur.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { aiCode } from '@/lib/verify';
import { geminiCall, textOf } from '@/lib/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';

const clean = (s: any, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const err = (code: string, status = 400, detail = '') => NextResponse.json({ error: code, detail }, { status });

function productText(p: any) {
  return `Produit : ${clean(p.name, 120)}\nPrix de vente : ${clean(p.price, 30)} FCFA${p.old ? `\nPrix barré : ${clean(p.old, 30)} FCFA` : ''}${p.notes ? `\nInfos du vendeur : ${clean(p.notes, 600)}` : ''}\nBoutique : ${clean(p.shop, 60)} à Bamako (Mali). Paiement à la livraison. Livraison en moins de 24 h à Bamako, envoi par car dans les régions.`;
}
const TONES: Record<string, string> = { classique: 'clair, rassurant et chaleureux', prestige: 'haut de gamme, élégant, valorisant', urgence: 'promo, rareté et urgence (stock limité, prix du jour), sans mentir' };
const STYLES: Record<string, (p: any) => string> = {
  promo: (p) => `Professional e-commerce advertising poster for the product in the photo. Keep the product EXACTLY as in the photo (shape, colors, logo, details). Bold modern design: near-black background, neon lime green (#C8F031) accents, dramatic studio light. Large French headline "${clean(p.title, 60)}", big price "${clean(p.price, 20)} F"${p.old ? `, small crossed-out old price "${clean(p.old, 20)} F"` : ''}${p.badge ? `, a lime sticker "${clean(p.badge, 12)}"` : ''}, small line "Paiement à la livraison". Perfect French spelling, no other text, no watermark, Instagram ad quality.`,
  prestige: (p) => `Luxury advertising poster for the product in the photo. Keep the product EXACTLY as in the photo. Warm beige and cream studio set, soft shadows, marble or silk details, elegant serif typography. French headline "${clean(p.title, 60)}", price "${clean(p.price, 20)} FCFA". Minimal, premium, magazine quality. Perfect French spelling, no other text, no watermark.`,
  lifestyle: (p) => `Photorealistic lifestyle advertising photo: a stylish young West African person in a modern Bamako setting naturally using the product from the photo. Keep the product EXACTLY as in the photo. Natural warm light, shallow depth of field, authentic and aspirational. Add a short French headline "${clean(p.title, 50)}" and price "${clean(p.price, 20)} F" in clean modern typography at the bottom. Perfect French spelling, no watermark.`,
  story: (p) => `Vertical 9:16 TikTok/Instagram story ad for the product in the photo. Keep the product EXACTLY as in the photo. Energetic, colorful (green ${clean(p.accent, 10) || '#169B45'} and lime), bold French hook at the top "${clean(p.title, 50)}", product big in the middle, price "${clean(p.price, 20)} F", call to action button "Commander · paiement à la livraison". Perfect French spelling, no watermark.`,
  scene: (p) => `Photorealistic product photography of the product in the photo, placed in an attractive real-life setting that fits it (${clean(p.notes, 120) || 'modern African home'}). Keep the product EXACTLY as in the photo. Professional lighting, high detail, 4K look. Absolutely no text, no logo added, no watermark.`,
  hd: (p) => `Retouch this exact product photo into an ultra-realistic, high-end e-commerce photo. It must stay the SAME photo of the SAME product: identical shape, proportions, colors, materials, logo, text and every detail; do not add, remove or redesign anything on the product. Improve only the photography: razor-sharp focus and fine texture detail, remove blur, noise, compression artifacts and dust, correct white balance and exposure, professional softbox studio lighting with natural soft shadows, clean neutral background${p.notes ? ' (' + clean(p.notes, 80) + ')' : ''}, true-to-life colors, 4K commercial product photography look. No text, no watermark, no frame.`,
  packshot: (p) => `Clean e-commerce packshot of the product in the photo: remove the background, product centered on a pure white background with a soft natural shadow, sharp details, high resolution. Keep the product EXACTLY as in the photo. No text, no watermark.`,
};

async function gemini(kind: 'text' | 'image', key: string, parts: any[], cfg: any) {
  const { json } = await geminiCall(kind, key, { contents: [{ role: 'user', parts }], generationConfig: cfg }, AbortSignal.timeout(55000))
    .catch((e) => { throw new Error(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'AI_TIMEOUT' : e?.message || 'Gemini injoignable'); });
  return json;
}
function imgPart(dataUrl: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || m[2].length > 4_000_000) return null; return { inline_data: { mime_type: m[1], data: m[2] } };
}

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return err('AUTH_REQUIRED', 401);
  const b = await req.json().catch(() => ({}));
  const db = createClient(URL_, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const { data: integ } = await db.from('shop_integrations').select('*').eq('shop_id', String(b.shop || '')).maybeSingle();
  if (!integ) return err('NOT_CONNECTED');
  const p = b.product || {};
  try {
    // Vraies photos et vidéos du produit trouvées par Google (Serper) : boutiques en ligne d'abord, réseaux sociaux écartés pour les photos.
    if (b.action === 'gmedia') {
      const sk = (integ as any).serper_key; if (!sk) return err('NO_SERPER_KEY');
      const q = clean(b.q, 100); const H = { method: 'POST', headers: { 'X-API-KEY': sk, 'content-type': 'application/json' }, cache: 'no-store' as const, signal: AbortSignal.timeout(9000) };
      const [ri, rv] = await Promise.all([fetch('https://google.serper.dev/images', { ...H, body: JSON.stringify({ q, num: 20, gl: 'us', hl: 'en' }) }), fetch('https://google.serper.dev/videos', { ...H, body: JSON.stringify({ q: q + ' review', num: 10, gl: 'us', hl: 'en' }) })]);
      if (ri.status === 401 || ri.status === 403) return err('SERPER_KEY');
      const ji = await ri.json().catch(() => ({})); const jv = await rv.json().catch(() => ({}));
      const JUNK = /(x\.com|twitter|instagram|facebook|fbcdn|tiktok|reddit|youtube|ytimg)/i; const SHOP = /amazon|aliexpress|alibaba|temu|jumia|ebay|walmart|shein|etsy|made-in-china|dhgate/i;
      const ph = (ji.images || []).filter((x: any) => /^https:\/\//.test(x.imageUrl || '') && !JUNK.test((x.domain || '') + ' ' + (x.link || '')))
        .map((x: any) => ({ thumb: x.thumbnailUrl || x.imageUrl, full: x.imageUrl, w: x.imageWidth, h: x.imageHeight, by: x.domain || x.source || '', page: x.link || null }));
      const photos = [...ph.filter((x: any) => SHOP.test(x.by + ' ' + x.page)), ...ph.filter((x: any) => !SHOP.test(x.by + ' ' + x.page))].slice(0, 16);
      const videos = (jv.videos || []).filter((v: any) => /^https:\/\//.test(v.link || '')).slice(0, 8).map((v: any) => ({ thumb: v.imageUrl || null, url: v.link, dur: v.duration || '', by: v.channel || v.source || '', title: v.title || '' }));
      return NextResponse.json({ photos, videos });
    }
    if (b.action === 'pexels') {
      if (!integ.pexels_key) return err('NO_PEXELS_KEY');
      const q = encodeURIComponent(clean(b.q, 80)); const H = { headers: { Authorization: integ.pexels_key }, cache: 'no-store' as const };
      const [ph, vi] = await Promise.all([fetch(`https://api.pexels.com/v1/search?query=${q}&per_page=12`, H).then((r) => r.json()), fetch(`https://api.pexels.com/videos/search?query=${q}&per_page=8`, H).then((r) => r.json())]);
      return NextResponse.json({
        photos: (ph.photos || []).map((x: any) => ({ thumb: x.src?.medium, full: x.src?.original, w: x.width, h: x.height, by: x.photographer, page: x.url })),
        videos: (vi.videos || []).map((v: any) => { const f = (v.video_files || []).filter((z: any) => z.link).sort((a: any, c: any) => (c.height || 0) - (a.height || 0)); const hd = f.find((z: any) => (z.height || 0) <= 1920) || f[0];
          return { thumb: v.image, url: hd?.link, w: hd?.width, h: hd?.height, dur: v.duration, by: v.user?.name, page: v.url }; }),
      });
    }
    if (!integ.gemini_key) return err('NO_GEMINI_KEY');
    if (b.action === 'image') {
      const ip = imgPart(b.image); if (!ip) return err('BAD_IMAGE');
      const style = STYLES[b.style] ? b.style : 'promo';
      const ratio = ['1:1', '4:5', '9:16', '3:4', '16:9'].includes(b.ratio) ? b.ratio : style === 'story' ? '9:16' : '4:5';
      const j = await gemini('image', integ.gemini_key, [ip, { text: STYLES[style](p) }], { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio, ...(b.size === '2K' ? { imageSize: '2K' } : {}) } });
      const part = (j.candidates?.[0]?.content?.parts || []).find((x: any) => x.inlineData || x.inline_data);
      const d = part?.inlineData || part?.inline_data; if (!d) return err('NO_IMAGE', 502, j.candidates?.[0]?.finishReason || '');
      // Envoi direct de l'image, par morceaux : une photo 2K est trop lourde pour une réponse ordinaire.
      if (b.raw) { const buf = Buffer.from(d.data, 'base64'); let at = 0; return new Response(new ReadableStream({ pull(c) { if (at >= buf.length) return c.close(); c.enqueue(new Uint8Array(buf.subarray(at, at + 65536))); at += 65536; } }), { headers: { 'content-type': d.mimeType || d.mime_type || 'image/png', 'cache-control': 'no-store' } }); }
      return NextResponse.json({ image: 'data:' + (d.mimeType || d.mime_type || 'image/png') + ';base64,' + d.data });
    }
    const ip = imgPart(b.image);
    let prompt = '';
    if (b.action === 'fiche') prompt = `Tu es un copywriter e-commerce expert du Mali. Écris la fiche produit en français simple, avec un ton ${TONES[b.tone] || TONES.classique}. Phrases courtes, compréhensibles par tous, aucune promesse fausse ni médicale.\n${productText(p)}\nRéponds en JSON : {"name": nom vendeur (≤ 60 caractères), "tagline": accroche (≤ 90), "description": 2 courts paragraphes séparés par une ligne vide, "benefits": 5 avantages concrets (≤ 70 caractères chacun), "faq": 4 objets {"q","a"} (paiement à la livraison, délai, utilisation, garantie ou retour), "hooks": 3 accroches de pub Facebook/TikTok (≤ 60), "badge": court texte promo (≤ 12, ex. "−44 %")}`;
    else if (b.action === 'video') prompt = `Tu es un réalisateur de pubs TikTok et Facebook qui vendent au Mali. Imagine une vidéo de 20 à 30 secondes, tournable avec un téléphone, pour ce produit.\n${productText(p)}\nRéponds en JSON : {"concept": idée en 1 phrase, "duration": "25 s", "hook": ce qu'on voit et entend les 3 premières secondes, "shots": 6 objets {"t": "0-3 s", "plan": ce qu'on filme et comment, "texte": texte à l'écran (court), "voix": voix off en français simple}, "cta": appel à l'action final, "music": style de musique, "tips": 3 conseils de tournage, "hooks": 3 autres accroches à tester}`;
    else if (b.action === 'pitch') prompt = `Tu formes un closeur (vendeur au téléphone) d'une boutique en paiement à la livraison au Mali. Il appelle des clients qui ont commandé sur le site pour confirmer la commande. Écris en français très simple, phrases courtes, ton respectueux et chaleureux, sans promesse fausse ni médicale, sans inventer de caractéristique que le vendeur n'a pas donnée.\n${productText(p)}\nRéponds en JSON : {"brief": explication du produit en 3 à 5 phrases (à quoi il sert, comment on l'utilise, pour qui), "pitch": 5 phrases que le closeur peut dire au client pour le rassurer et le convaincre (paiement à la livraison, essai devant le livreur, pack, livraison rapide), "objections": 4 objets {"q": ce que dit le client (ex. c'est trop cher, je ne suis pas disponible, je vais réfléchir, ça marche vraiment ?), "a": réponse courte du closeur}}`;
    else if (b.action === 'seo') prompt = `Tu écris une fiche produit qui doit sortir dans Google au Mali et convaincre un client. Français simple. Utilise naturellement les mots que les gens tapent pour chercher ce type de produit, sans les répéter artificiellement. N'invente AUCUNE caractéristique, mesure, matière, durée, garantie ou avis que le vendeur n'a pas donné. Aucune promesse médicale.\n${productText(p)}\nRéponds en JSON : {"tagline": à quoi il sert, en une phrase (≤ 90 caractères), "description": 2 à 3 courts paragraphes séparés par une ligne vide, 350 à 700 caractères au total, le nom du produit dans la première phrase, "faq": 4 objets {"q","a"} avec les questions que les clients posent vraiment (utilisation, livraison, paiement à la livraison), réponses courtes tirées seulement des informations données}`;
    else if (b.action === 'keywords') prompt = `Donne des mots-clés pour trouver ce produit chez les fournisseurs et des pubs d'inspiration.\n${productText(p)}\nRéponds en JSON : {"fr": mots-clés en français (≤ 5 mots), "en": en anglais (≤ 5 mots), "zh": en chinois simplifié pour 1688, "pexels": 2 à 3 mots anglais génériques pour des photos d'ambiance libres de droits}`;
    else return err('BAD_ACTION');
    const j = await gemini('text', integ.gemini_key, ip ? [ip, { text: prompt }] : [{ text: prompt }], { responseMimeType: 'application/json' });
    const txt = textOf(j).replace(/```(?:json)?/gi, '').trim();
    let data: any; try { data = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)); } catch { return err('AI_ERROR', 502, 'Réponse illisible, réessayez.'); }
    return NextResponse.json({ data });
  } catch (e: any) {
    const m = String(e?.message || ''); return err(aiCode(m), 502, clean(m, 200));
  }
}
