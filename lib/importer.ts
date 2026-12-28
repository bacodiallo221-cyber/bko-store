// Transforme une fiche YouCan (texte riche) en fiche Zelvo propre : nom, accroche, description, sections, photos.
// Les fausses urgences (« aujourd'hui seulement », « jusqu'à épuisement »), les prix écrits dans le texte et les promesses de livraison sont retirés.
export type Fiche = { name: string; tagline: string; description: string; blocks: any[]; images: string[]; relire: boolean };
const SIGLES = ['USB', 'UV', 'UV-C', 'LED', '3D', 'BKO-STORE', 'AC', 'DC', 'LCD', 'PRO'];
const ACC: Record<string, string> = { electrique: 'électrique', electriques: 'électriques', metallique: 'métallique', demontable: 'démontable', legumes: 'légumes', serpilliere: 'serpillière', reutilisable: 'réutilisable', ecriture: 'écriture', etanche: 'étanche', portee: 'portée' };
export const propre = (s: string): string => String(s || '').normalize('NFKC').split(/(\s[-–]\s|\s?:\s)/).map((x, i) => i % 2 ? x : net(x, i > 0)).join('').replace(/^[\s\-–—•*:.,]+|[\s\-–:,]+$/g, '').trim();
function net(s: string, suite: boolean): string {
  let t = String(s || '').normalize('NFKC').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3✔✅➕]/gu, ' ').replace(/(?<=[a-zà-ÿ])TM\b/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s+([.,])/g, '$1').replace(/([!?])\1+/g, '$1').replace(/^[\s\-–—•*:.,]+/, '').trim().replace(/^\d{1,2}\s*[.)]\s+/, '');
  const l = t.replace(/[^\p{L}]/gu, ''); const caps = l.length > 5 && l.replace(/[^\p{Lu}]/gu, '').length / l.length > 0.7;
  if (caps && l.length > 5) {
    t = t.toLowerCase().replace(/\ba(?= [a-z])/g, 'à').replace(/[\p{L}-]+/gu, (w) => ACC[w] || w);
    for (const x of SIGLES) t = t.replace(new RegExp('(?<![\\p{L}\\d])' + x + '(?![\\p{L}\\d])', 'giu'), x === 'PRO' ? 'Pro' : x);
    t = t.replace(/(^|[.!?] )(\p{L})/gu, (_, a, b) => a + (a || !suite ? b.toUpperCase() : b));
  }
  return t.replace(/(\d) ?l\b/g, '$1 L').trim();
}
const PROMO = /offre (exclusive|sp[ée]ciale|limit|famille|du jour)|valable aujourd|aujourd.hui seulement|r[ée]duction|[ée]puisement|youcan|vos garanties|livraison (gratuite|rapide|express)|paiement [àa] la livraison|payez [àa] la r|profitez d|n.attendez plus|garantie de satisfaction|stocks? limit|ne ratez pas|commandez|gratuit de/i;
const PRIX = /\b\d{1,3}(?:[ .\u00a0]\d{3})+ ?F\b(?: ?CFA)?|\b\d{4,6} ?F( ?CFA)?\b/i;
const SANTE = /douleur|th[ée]rap|rem[èe]de|gu[ée]ri|m[ée]dica|r[ée][ée]ducation|99[.,]?9? ?%|st[ée]rilis|acupression|bact[ée]rie/i;
const phrases = (t: string) => (t.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$)|[^.!?…]+[.!?…](?=\d)[^.!?…]*[.!?…]*/g) || [t]).map((x) => x.trim()).filter(Boolean);
export const court = (s: string, n: number) => { if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 20)).replace(/[\s,;:–-]+$/, ''); };

type Tok = { k: 'h' | 'p' | 'li' | 'img'; t: string };
const BLOC = /^(P|H[1-6]|LI|DIV|BLOCKQUOTE|UL|OL|TABLE|TBODY|TR|TD|FIGURE|SECTION|ARTICLE)$/;
function lire(html: string): Tok[] {
  const doc = new DOMParser().parseFromString(html, 'text/html'); const out: Tok[] = [];
  const feuille = (e: Element) => {
    const c = e.cloneNode(true) as Element; c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
    const taille = Math.max(0, ...[...String(e.innerHTML + (e.getAttribute('style') || '')).matchAll(/font-size:\s*(\d+)/g)].map((m) => Number(m[1]))); const li = !!e.closest('li');
    (c.textContent || '').split(/\n+/).map(propre).filter((x) => x.length > 1).forEach((t) => out.push({ k: (taille >= 18 || /^H/.test(e.tagName)) && t.length < 170 ? 'h' : li && t.length < 170 ? 'li' : 'p', t }));
    e.querySelectorAll('img').forEach((i) => { const s = i.getAttribute('src') || ''; if (/^https:\/\//.test(s)) out.push({ k: 'img', t: s }); });
  };
  const va = (n: Element) => { for (const c of [...n.childNodes]) { if (c.nodeType === 3) { const t = propre(c.textContent || ''); if (t.length > 20) out.push({ k: 'p', t }); continue; } if (c.nodeType !== 1) continue; const e = c as Element; if (BLOC.test(e.tagName) && [...e.querySelectorAll('*')].some((x) => BLOC.test(x.tagName))) va(e); else if (e.tagName === 'IMG') { const s = e.getAttribute('src') || ''; if (/^https:\/\//.test(s)) out.push({ k: 'img', t: s }); } else feuille(e); } };
  va(doc.body); return out;
}
export function fiche(p: { name: string; html: string; images: string[] }): Fiche {
  const toks = lire(p.html).flatMap((x): Tok[] => {
    if (x.k === 'img') return [x];
    if (x.t.length < 170 && PROMO.test(x.t)) return [];
    const t = x.k === 'h' ? x.t.replace(new RegExp('\\(?' + PRIX.source + '\\)?', 'gi'), '').trim() : phrases(x.t).filter((s) => !PRIX.test(s) && !PROMO.test(s) && !/livraison/i.test(s)).join(' ');
    return t.length > 2 ? [{ ...x, t }] : [];
  });
  // Une ligne courte sans point, suivie d'un vrai paragraphe, est un titre.
  toks.forEach((x, i) => { const n = toks.slice(i + 1).find((y) => y.k !== 'img'); if (x.k === 'p' && x.t.length < 110 && !/[.:]$/.test(x.t) && n && n.k === 'p' && n.t.length > 120) x.k = 'h'; });
  const name = court(propre(p.name).replace(/(?<=\D)\s[-–]\s*\d$/, ''), 90);
  let tagline = ''; const i0 = toks.findIndex((x) => x.k !== 'img'); if (i0 >= 0 && toks[i0].k === 'h') { tagline = toks[i0].t; toks.splice(i0, 1); }
  let description = ''; const blocks: any[] = []; let titre = '', corps: string[] = [], liste: string[] = [], points = false;
  const clore = () => {
    if (liste.length) { if (!points && liste.length >= 3 && !/caract|technique/i.test(titre)) { blocks.push({ type: 'benefits', items: liste.slice(0, 8) }); points = true; } else corps.push(...liste); liste = []; }
    const t = corps.join('\n\n').trim(); corps = [];
    if (t && !description) { description = t; if (titre && !tagline) tagline = titre; }
    else if (t) { if (titre) blocks.push({ type: 'title', text: court(titre, 90) }); blocks.push({ type: 'text', text: t }); }
    titre = '';
  };
  for (const x of toks) {
    if (x.k === 'h') { clore(); titre = x.t; }
    else if (x.k === 'p') corps.push(x.t);
    else if (x.k === 'li') liste.push(x.t);
  }
  clore();
  const images = [...new Set(p.images)].filter((u) => /^https:\/\//.test(u)).slice(0, 8);
  [...new Set(toks.filter((x) => x.k === 'img').map((x) => x.t))].filter((u) => !images.includes(u)).slice(0, 6).forEach((url) => blocks.push({ type: 'image', url }));
  tagline = court(tagline.replace(/^.{0,40}\s:\s(?=.{25})/, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase()), 120);
  return { name, tagline, description: description || tagline, blocks, images, relire: SANTE.test(p.name + ' ' + p.html.replace(/<[^>]+>/g, ' ')) };
}
// Deux pages YouCan du même produit (test A/B) : même texte, même groupe.
export const empreinte = (html: string) => propre(html.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ')).toLowerCase().replace(/[^\p{L}]/gu, '').slice(0, 260);


// Sélection préparée : chaque champ est vérifié, le fichier ne peut apporter que du texte, des nombres et des photos YouCan.
export type Choix = { cle: string; name: string; tagline: string; description: string; price: number; packs: [number, number][]; pub: number; preuve: string; pitch: string; lien: string; images: { u: string; c?: number[] }[]; media: { u: string; c?: number[] }[]; blocks: any[] };
const txt = (x: any, n: number) => typeof x === 'string' ? x.slice(0, n) : '';
const ent = (x: any) => Number.isFinite(Number(x)) ? Math.max(0, Math.round(Number(x))) : 0;
const pics = (l: any) => (Array.isArray(l) ? l : []).filter((i: any) => /^https:\/\/(cdn|assets)\.youcan\.shop\//.test(i?.u)).slice(0, 8).map((i: any) => ({ u: String(i.u), ...(Array.isArray(i.c) && i.c.length === 4 && i.c.every((v: any) => typeof v === 'number' && v >= 0 && v <= 1) && i.c[2] > 0 && i.c[3] > 0 ? { c: i.c as number[] } : {}) }));
export function lireSelection(j: any): Choix[] {
  if (j?.zelvo !== 'selection' || !Array.isArray(j.produits)) return [];
  return j.produits.slice(0, 60).map((p: any): Choix => ({
    cle: txt(p.cle, 40), name: txt(p.name, 120).trim(), tagline: txt(p.tagline, 160), description: txt(p.description, 4000), price: ent(p.price), pub: ent(p.pub), preuve: txt(p.preuve, 120), pitch: txt(p.pitch, 4000), lien: txt(p.lien, 40),
    packs: (Array.isArray(p.packs) ? p.packs : []).map((k: any): [number, number] => [ent(k?.[0]), ent(k?.[1])]).filter((k: number[]) => k[0] >= 2 && k[0] <= 10 && k[1] > 0), images: pics(p.images), media: pics(p.media),
    blocks: (Array.isArray(p.blocks) ? p.blocks : []).flatMap((b: any): any[] => b?.type === 'title' || b?.type === 'text' ? [{ type: b.type, text: txt(b.text, 2000) }] : b?.type === 'benefits' ? [{ type: 'benefits', items: (b.items || []).slice(0, 8).map((x: any) => txt(x, 160)) }] : b?.type === 'faq' ? [{ type: 'faq', items: (b.items || []).slice(0, 12).map((x: any) => ({ q: txt(x?.q, 200), a: txt(x?.a, 800) })) }] : []),
  })).filter((p: Choix) => p.name.length > 1 && p.price > 0);
}
// Ce qui reste par vente livrée : 3 colis sur 10 refusés (pub et demi-course payées quand même). Estimation, pas un résultat.
export const resteParVente = (prix: number, achat: number, pub: number) => Math.round(prix - achat - pub / 0.7 - 320);
export const achatMax = (prix: number, pub: number) => Math.max(0, Math.floor((prix - pub / 0.7 - 320 - 2500) / 500) * 500);
