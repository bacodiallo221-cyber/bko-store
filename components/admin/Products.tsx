'use client';
import { I } from '@/lib/icons';
import { enhancePhoto } from '@/lib/enhance';
import { CATEGORY_GROUPS, ALL_CATEGORIES, groupIcon } from '@/lib/categories';
import { norm } from '@/lib/places';
import { useCallback, useEffect, useState } from 'react';
import { country, curLabel, curShort, HOME, money, pageTemplate } from '@/lib/countries';
import { GuideBox } from './Markets';
import { sb, shopBase } from '@/lib/supabase';
import { fmt, errText, num } from '@/lib/format';
import { Sheet, copy, uploadFile, preparePhotos } from './ui';
import { productPath, shortLinks } from '@/lib/seo';
import SeoPanel from './SeoPanel';
import ImportYouCan from './ImportYouCan';
import { loadCoach, PriceChip, PriceLine, PackLine, PriceSheet, BuyCalc, useAutoPrice, type Coach } from './PriceCoach';
import { costsOf, netOf } from '@/lib/pricing';
import { candidateColors, paletteFrom } from '@/lib/palette';

export default function Products({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [edit, setEdit] = useState<any>(null);
  const [reviews, setReviews] = useState<any>(null); const [adLink, setAdLink] = useState<any>(null);
  const [cats, setCats] = useState<any[]>([]); const [catEdit, setCatEdit] = useState(false); const [imp, setImp] = useState(false); const [filter, setFilter] = useState('');
  const load = useCallback(async () => {
    const [{ data, error }, c] = await Promise.all([
      sb().from('products').select('*, product_offers(*)').eq('shop_id', shop.id).order('created_at', { ascending: false }),
      sb().from('categories').select('*').eq('shop_id', shop.id).order('sort').order('name')]);
    if (error) return toast(errText(error)); setList(data || []); setCats(c.data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  const [co, setCo] = useState<Coach | null>(null); const [calc, setCalc] = useState(false); const [priceId, setPriceId] = useState<string | null>(null);
  const [slim, setSlim] = useState('');
  async function lighten() { if (slim) return; setSlim('Lecture des photos…'); try { const r = await preparePhotos(sb(), shop, list || [], setSlim); toast((r.n ? r.n + ' grande' + (r.n > 1 ? 's' : '') + ' photo' + (r.n > 1 ? 's' : '') + ' prête' + (r.n > 1 ? 's' : '') + ' : nettes et plus rapides' : 'Vos photos sont déjà prêtes') + (r.small ? '. ' + r.small + ' photo' + (r.small > 1 ? 's' : '') + ' de petite taille : utilisez « Améliorer avec l’IA »' : '')); load(); } catch (e: any) { toast(errText(e)); } setSlim(''); }
  const loadCo = useCallback(async () => { const c = await loadCoach(shop.id); setCo(c); return c; }, [shop.id]);
  const refresh = useCallback(() => { load(); loadCo(); }, [load, loadCo]);
  useEffect(() => { loadCo(); }, [loadCo]);
  const autoId = useAutoPrice(shop, co, loadCo);
  async function stock(p: any, d: number) {
    const v = Math.max(0, p.stock + d);
    const { error } = await sb().from('products').update({ stock: v }).eq('id', p.id);
    if (error) return toast(errText(error)); load();
  }
  return (
    <>
      <div className="toolbar"><span className="muted">{list ? list.length + ' produit(s)' : ''}</span>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{co && <button className="btn" onClick={() => setCalc(true)}>{I.shoppingCart} Calculette d’achat</button>}<button className="btn" onClick={() => setCatEdit(true)}>Catégories ({cats.length})</button>{!!list?.length && <button className="btn" disabled={!!slim} onClick={lighten}>{slim || 'Préparer les photos'}</button>}<button className="btn" onClick={() => setImp(true)}>{I.download} Importer de YouCan</button><button className="btn primary" onClick={() => setEdit({})}>+ Ajouter un produit</button></span></div>
      {cats.length > 0 && <div className="cat-chips"><a href="#" className={!filter ? 'on' : ''} onClick={(e) => { e.preventDefault(); setFilter(''); }}>Tous</a>{cats.map((c) => <a key={c.id} href="#" className={filter === c.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); setFilter(c.id); }}>{c.name}</a>)}</div>}
      {!list ? <p className="muted">Chargement…</p> : !list.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun produit. Ajoutez le premier.</p> :
        <ul className="rows">{list.filter((p) => !filter || p.category_id === filter).map((p) => (
          <li key={p.id}>
            <span className="pic" style={{ width: 52, aspectRatio: '1', fontSize: 14 }}>{p.images?.[0] ? <img src={p.images[0]} alt="" /> : p.name.slice(0, 2).toUpperCase()}</span>
            <div className="grow"><strong>{p.name}</strong>{p.category_id && <span className="badge t-info" style={{ marginLeft: 6 }}>{cats.find((c) => c.id === p.category_id)?.name}</span>}{!p.active && <span className="badge t-mute" style={{ marginLeft: 6 }}>Masqué</span>}
              {(p.promo_daily || (p.promo_ends_at && new Date(p.promo_ends_at) > new Date())) && <span className="badge t-warn" style={{ marginLeft: 6 }}>{p.promo_daily ? 'Promo ' + p.promo_daily.f + ' h à ' + (p.promo_daily.t === 24 ? 'minuit' : p.promo_daily.t + ' h') : 'Promo en cours'}</span>}
              <span className="muted">Vendu {fmt(p.price)}{p.compare_price ? ' (au lieu de ' + fmt(p.compare_price) + ')' : ''} · acheté {fmt(p.cost)} · marge {fmt(p.price - p.cost)}</span>
              <PriceChip co={co} id={p.id} busy={autoId === p.id} onOpen={() => setPriceId(p.id)} /></div>
            <span className={'pill t-' + (p.stock <= 0 ? 'bad' : p.stock <= 5 ? 'warn' : 'ok')}>{p.stock <= 0 ? 'Épuisé' : p.stock <= 5 ? 'Stock bas' : 'En stock'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button className="btn sm" aria-label="Retirer une unité" onClick={() => stock(p, -1)} disabled={p.stock <= 0}>−</button>
              <strong className="mono" style={{ minWidth: 34, textAlign: 'center' }}>{p.stock}</strong>
              <button className="btn sm" aria-label="Ajouter une unité" onClick={() => stock(p, 1)}>+</button></span>
            <button className="btn sm" onClick={() => setAdLink({ ...p, link: shortLinks((list || []).filter((x: any) => x.active)).get(p.id) })}>Lien pub</button>
            <button className="btn sm" onClick={() => setReviews(p)}>Avis</button>
            <button className="btn sm" onClick={() => setEdit({ ...p, id: undefined, preview_token: null, name: p.name + ' (copie)', active: false, stock: 0, promo_ends_at: null })}>Dupliquer</button>
            <button className="btn sm primary" onClick={() => setEdit(p)}>Modifier</button>
          </li>))}</ul>}
      {imp && <ImportYouCan shop={shop} all={list || []} toast={toast} onClose={() => { setImp(false); refresh(); }} />}
      {catEdit && <CategoriesSheet shop={shop} cats={cats} toast={toast} onClose={() => setCatEdit(false)} onChanged={load} />}
      {edit && <ProductForm shop={shop} p={edit} co={co} all={list || []} cats={cats} onCats={load} onClose={() => setEdit(null)} onSaved={async (id: string, check: boolean) => { setEdit(null); load(); toast('Produit enregistré'); const c = await loadCo(); if (check && c?.facts.products.some((x) => x.id === id)) setPriceId(id); }} />}
      {calc && co && <BuyCalc co={co} onClose={() => setCalc(false)} />}
      {priceId && co && co.facts.products.some((x) => x.id === priceId) && <PriceSheet key={priceId} shop={shop} id={priceId} co={co} toast={toast} onClose={() => setPriceId(null)} onChanged={refresh} />}
      {reviews && <Reviews shop={shop} p={reviews} toast={toast} onClose={() => setReviews(null)} />}
      {adLink && <AdLink p={adLink} shop={shop} toast={toast} onClose={() => setAdLink(null)} />}
    </>
  );
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// Prix de livraison du client par offre : seules les cases remplies comptent.
const feesOf = (f: any) => Object.fromEntries((f.free_delivery ? [] : f.pack_free ? ['1'] : ['1', '2', '3']).filter((q) => String(f['fee' + q] ?? '').trim() !== '').map((q) => [q, Math.min(50000, Number(String(f['fee' + q]).replace(/\D/g, '')) || 0)]));

function AdLink({ p, shop, toast, onClose }: any) {
  const base = location.origin + shopBase(shop?.slug) + productPath(p);
  const links = [
    ['Vidéo ou bio TikTok, sans pub', base + '?utm_source=tiktok_organique'],
    ['Publication Facebook, sans pub', base + '?utm_source=facebook_organique'],
    ['Meta Ads (Facebook / Instagram)', base + '?utm_source=facebook&utm_medium=paid&utm_campaign=' + slug(p.name)],
    ['TikTok Ads', base + '?utm_source=tiktok&utm_medium=paid&utm_campaign=' + slug(p.name)],
    ['Lien simple (WhatsApp, statut…)', base],
  ];
  return (
    <Sheet title={'Liens de ' + p.name} onClose={onClose}>
      <p className="muted">Collez ce lien dans vos pubs : dépenses et commandes sont rattachées à ce produit.</p>
      <div className="stack" style={{ marginTop: 12 }}>{links.map(([l, u]) => (
        <div key={l} className="panel" style={{ padding: 12 }}>
          <strong style={{ fontSize: 14 }}>{l}</strong>
          <div className="mono" style={{ fontSize: 12, wordBreak: 'break-all', margin: '6px 0 10px', color: 'var(--muted)' }}>{u}</div>
          <button className="btn sm primary" onClick={() => copy(u, toast, 'Lien copié')}>Copier</button>
        </div>))}</div>
    </Sheet>
  );
}

type Block = { type: string; text?: string; url?: string; caption?: string; items?: any[] };
const BLOCKS: [string, string][] = [['title', 'Titre'], ['text', 'Texte'], ['image', 'Image ou GIF'], ['video', 'Vidéo'], ['benefits', 'Points forts'], ['faq', 'Questions'], ['compare', 'Avant / après']];

function toLocal(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso); const z = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes());
}

function ProductForm({ shop, p, co, all, cats, onCats, onClose, onSaved }: any) {
  const offer = (q: number) => (p.product_offers || []).find((o: any) => o.quantity === q)?.bundle_price || '';
  const [f, setF] = useState<any>({
    name: p.name || '', tagline: p.tagline || '', price: p.price || '', compare: p.compare_price || '', cost: p.cost ?? '', stock: p.stock ?? '',
    option_label: p.option_label || 'Couleur', options: (p.options || ['Standard']).join(', '), description: p.description || '', images: p.images || [],
    pack2: offer(2), pack3: offer(3), free_delivery: !!p.free_delivery, pack_free: (p.product_offers || []).length ? (p.product_offers || []).every((o: any) => o.free_shipping) : false, fee1: p.client_fees?.['1'] ?? '', fee2: p.client_fees?.['2'] ?? '', fee3: p.client_fees?.['3'] ?? '', upsell: p.upsell_product_id || '', discount: p.upsell_discount ?? 20, active: p.active ?? true,
    pd: !!p.promo_daily, pf: String(p.promo_daily?.f ?? 8), pt: String(p.promo_daily?.t ?? 22), promo: p.promo_daily ? '' : toLocal(p.promo_ends_at), stock_display: p.stock_display || 'low', low_at: p.low_stock_at ?? 10, category_id: p.category_id || '',
    brief: p.closer_brief || '', pitch: p.closer_pitch || '', videos: (p.closer_videos || []).join('\n'), home_on: p.home_on ?? true,
    page_style: p.page_style || 'vente', page_accent: p.page_accent || '',
  });
  // Pays de vente : prix, stock et livraison propres à chaque pays ouvert.
  const [mks, setMks] = useState<any[]>([]); const [pms, setPms] = useState<Record<string, any>>({});
  useEffect(() => {
    (async () => {
      const { data: m } = await sb().from('shop_markets').select('country,currency,city,km_on').eq('shop_id', shop.id).order('created_at');
      setMks(m || []);
      if (p.id) { const { data: x } = await sb().from('product_markets').select('*').eq('product_id', p.id);
        setPms(Object.fromEntries((x || []).map((r: any) => [r.country, { on: r.active, price: String(r.price), compare: r.compare_price ? String(r.compare_price) : '', stock: String(r.stock), delivery: r.delivery }]))); }
    })();
  }, [shop.id, p.id]);
  const pmSet = (cc: string, k: string, v: any) => setPms((x) => ({ ...x, [cc]: { on: true, price: '', compare: '', stock: '', delivery: 'gratuite', ...x[cc], [k]: v } }));
  const [newCat, setNewCat] = useState<string | null>(null);
  async function createCat(preset?: string) {
    const name = (preset || newCat || '').trim(); if (name.length < 2) return;
    const { data, error } = await sb().from('categories').insert({ shop_id: shop.id, name, slug: slugify(name), sort: cats.length }).select().single();
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Cette catégorie existe déjà.' : errText(error));
    setF((x: any) => ({ ...x, category_id: data.id })); setNewCat(null); onCats();
  }
  const [blocks, setBlocks] = useState<Block[]>(p.blocks || []);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [up, setUp] = useState(''); const [aiPitch, setAiPitch] = useState(false); const [aiSeo, setAiSeo] = useState(false);
  const [aiBusy, setAiBusy] = useState(''); const [aiMsg, setAiMsg] = useState(''); const [aiStyle, setAiStyle] = useState<'hd' | 'packshot' | 'scene' | 'lifestyle'>('hd');
  const [lossOk, setLossOk] = useState(false);
  async function enhance(u: string) {
    setAiBusy(u); setAiMsg('L’IA retouche la photo… (15 à 40 secondes)');
    try { const nu = await enhancePhoto(shop.id, u, aiStyle, f.name); setF((x: any) => { const im = [...x.images]; im.splice(im.indexOf(u) + 1, 0, nu); return { ...x, images: im }; }); setAiMsg('✓ Photo IA ajoutée juste après l’originale : gardez la meilleure, puis enregistrez la fiche.'); }
    catch (e: any) { setAiMsg(e.message); }
    setAiBusy('');
  }
  async function writePitch() {
    if (!f.name.trim()) return setErr('Indiquez d’abord le nom du produit.');
    setAiPitch(true); setErr('');
    try {
      const { data: ss } = await sb().auth.getSession();
      const r = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + ss.session?.access_token },
        body: JSON.stringify({ shop: shop.id, action: 'pitch', product: { name: f.name, price: f.price, old: f.compare, notes: [f.tagline, f.description, f.pack2 ? 'Pack 2 : ' + f.pack2 + ' F' : '', f.pack3 ? 'Pack 3 : ' + f.pack3 + ' F' : ''].filter(Boolean).join('\n') } }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error === 'NO_GEMINI_KEY' || j.error === 'NOT_CONNECTED' ? 'Ajoutez la clé IA OpenRouter (Studio IA → Clés) pour utiliser l’IA.' : 'L’IA n’a pas répondu. Réessayez.');
      const d = j.data || {};
      const obj = (d.objections || []).map((o: any) => o.q + ' → « ' + o.a + ' »').join('\n');
      setF((x: any) => ({ ...x, brief: x.brief || d.brief || '', pitch: [...(d.pitch || []).map((l: string) => '« ' + l + ' »'), obj ? '\nSi le client dit :\n' + obj : ''].join('\n').trim() }));
    } catch (e: any) { setErr(e.message); }
    setAiPitch(false);
  }
  // Texte pour Google : l'IA reformule ce que le vendeur a écrit, le vendeur relit avant d'enregistrer. Rien de déjà complet n'est effacé.
  async function writeSeo() {
    setAiSeo(true); setErr('');
    try {
      const { data: ss } = await sb().auth.getSession(); const notes = blocks.flatMap((b: any) => b.type === 'text' ? [b.text] : b.type === 'benefits' ? b.items || [] : b.type === 'faq' ? (b.items || []).map((x: any) => x.q + ' ' + x.a) : []).filter(Boolean);
      const r = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + ss.session?.access_token },
        body: JSON.stringify({ shop: shop.id, action: 'seo', product: { name: f.name, price: f.price, notes: [f.tagline, f.description, ...notes].filter(Boolean).join('\n').slice(0, 3000) } }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error === 'NO_GEMINI_KEY' || j.error === 'NOT_CONNECTED' ? 'Ajoutez la clé IA OpenRouter (Studio IA → Clés) pour utiliser l’IA.' : j.error === 'OR_CREDIT' ? 'Crédit IA épuisé : rechargez OpenRouter.' : 'L’IA n’a pas répondu. Réessayez.');
      const d = j.data || {}; const qa = (Array.isArray(d.faq) ? d.faq : []).filter((x: any) => x?.q && x?.a).slice(0, 4).map((x: any) => ({ q: String(x.q).slice(0, 160), a: String(x.a).slice(0, 500) }));
      setF((x: any) => ({ ...x, tagline: x.tagline.trim() || String(d.tagline || '').slice(0, 120), description: x.description.trim().length >= 300 ? x.description : String(d.description || '') || x.description }));
      setBlocks((l) => (l.some((b) => b.type === 'faq' && (b.items || []).length) || !qa.length ? l : [...l, { type: 'faq', items: qa } as Block]));
      setErr('Texte prêt : relisez-le, corrigez ce qui n’est pas exact, puis enregistrez.');
    } catch (e: any) { setErr(e.message); }
    setAiSeo(false);
  }
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function upload(e: any) {
    const files: File[] = Array.from(e.target.files || []); e.target.value = ''; if (!files.length) return;
    setUp('photos'); const urls: string[] = [];
    for (const file of files) { try { urls.push(await uploadFile(sb(), shop.id, file, 'produits')); } catch (x: any) { setErr('Envoi impossible : ' + x.message); } }
    setF((x: any) => ({ ...x, images: [...x.images, ...urls] })); setUp('');
  }
  const move = (i: number, d: number) => { const b = [...blocks]; const j = i + d; if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]]; setBlocks(b); };
  const setB = (i: number, v: Partial<Block>) => setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...v } : b)));
  const add = (type: string) => setBlocks([...blocks, type === 'benefits' ? { type, items: ['', '', ''] } : type === 'faq' ? { type, items: [{ q: '', a: '' }] } : { type, text: '' }]);
  async function blockFile2(i: number, key: 'before' | 'after', e: any) {
    const file: File | undefined = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    setUp('b' + i + key);
    try { setB(i, { [key]: await uploadFile(sb(), shop.id, file, 'pages') } as any); } catch (x: any) { setErr('Envoi impossible : ' + x.message); }
    setUp('');
  }
  async function blockFile(i: number, e: any) {
    const file: File | undefined = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    if (file.size > 25 * 1024 * 1024) return setErr('Fichier trop lourd (25 Mo maximum).');
    setUp('b' + i);
    try { setB(i, { url: await uploadFile(sb(), shop.id, file, 'pages') }); } catch (x: any) { setErr('Envoi impossible : ' + x.message); }
    setUp('');
  }
  const promoIn = (h: number | 'minuit') => {
    const d = new Date(); if (h === 'minuit') d.setHours(23, 59, 0, 0); else d.setTime(d.getTime() + h * 3600000);
    setF({ ...f, promo: toLocal(d.toISOString()) });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const price = Number(f.price), cost = Number(f.cost || 0), stock = Number(f.stock || 0), compare = Number(f.compare || 0) || null;
    if (f.name.trim().length < 2) return setErr('Donnez un nom au produit.');
    if (!(price > 0)) return setErr('Indiquez le prix de vente.');
    if (cost >= price) return setErr('Le prix d’achat doit être plus bas que le prix de vente.');
    if (compare && compare <= price) return setErr('Le prix barré doit être plus haut que le prix de vente.');
    // Jamais en perte sans le savoir : à l'activation, on bloque une première fois si la vente ferait perdre de l'argent.
    if (f.active && cost > 0 && co && !lossOk) { const q = co.facts.products.find((x: any) => x.id === p.id) || { delivered: 0, refused: 0, ads: 0 }; const qf = { ...q, free_delivery: !!f.free_delivery, client_fees: feesOf(f) }; const n = netOf(price, cost, 1, costsOf(co.facts, qf, co.cpa)); if (n < 0) { setLossOk(true); return setErr('À ce prix, chaque vente vous fait perdre ' + fmt(-n) + ' (pub et livraison comprises). Montez le prix, ou touchez encore « Enregistrer » pour garder quand même.'); }
      for (const [k, v] of [[2, f.pack2], [3, f.pack3]] as [number, string][]) { const pr = Number(v) || 0; if (!pr) continue; if (pr >= price * k) { return setErr('Le pack de ' + k + ' coûte autant ou plus cher que ' + k + ' pièces à l’unité : baissez-le ou videz-le.'); } const m = netOf(pr, cost, k, costsOf(co.facts, qf, co.cpa), !!f.pack_free || !!f.free_delivery); if (m < 0) { setLossOk(true); return setErr('Le pack de ' + k + ' vous fait perdre ' + fmt(-m) + ' par vente. Montez son prix ou videz-le, ou touchez encore « Enregistrer » pour garder quand même.'); } } }
    if (f.pd && (!compare || compare <= price)) return setErr('Pour une promo de chaque jour, le prix barré doit être plus haut : c’est le prix en dehors des heures de promo.');
    if (f.pd && Number(f.pt) <= Number(f.pf)) return setErr('L’heure de fin de la promo doit être après l’heure de début.');
    if (f.pd && Number(f.pt) - Number(f.pf) > 20) return setErr('Laissez au moins 4 heures par jour au prix normal : une promo qui ne s’arrête jamais n’est pas une promo.');
    if (f.promo && !f.pd && !compare) return setErr('Pour un compte à rebours, indiquez le prix barré : c’est le prix qui s’applique à la fin.');
    const options = f.options.split(',').map((s: string) => s.trim()).filter(Boolean);
    const clean = blocks.map((b) => ({ ...b, items: b.type === 'benefits' ? (b.items || []).map((x: string) => x.trim()).filter(Boolean) : b.type === 'faq' ? (b.items || []).filter((x: any) => x.q?.trim() && x.a?.trim()) : undefined }))
      .filter((b: any) => b.type === 'compare' ? b.before && b.after : (b.type === 'image' || b.type === 'video') ? b.url : (b.type === 'benefits' || b.type === 'faq') ? b.items?.length : b.text?.trim());
    const row = { shop_id: shop.id, name: f.name.trim(), tagline: f.tagline.trim() || null, price, compare_price: compare, cost, stock,
      option_label: f.option_label || 'Variante', options: options.length ? options : ['Standard'], description: f.description, images: f.images,
      upsell_product_id: f.upsell || null, upsell_discount: Number(f.discount) || 0, active: !!f.active,
      promo_ends_at: f.promo && !f.pd ? new Date(f.promo).toISOString() : null, ...(f.pd ? { promo_daily: { f: Number(f.pf), t: Number(f.pt) } } : p.promo_daily ? { promo_daily: null } : {}), category_id: f.category_id || null, stock_display: f.stock_display, low_stock_at: Number(f.low_at) || 10, blocks: clean,
      closer_brief: f.brief.trim() || null, closer_pitch: f.pitch.trim() || null,
      closer_videos: f.videos.split(/\s+/).map((x: string) => x.trim()).filter((x: string) => /^https?:\/\//.test(x)).slice(0, 8), home_on: !!f.home_on, free_delivery: !!f.free_delivery, ...(p.client_fees !== undefined || Object.keys(feesOf(f)).length ? { client_fees: feesOf(f) } : {}),
      page_style: f.page_style || 'vente', page_accent: /^#[0-9A-Fa-f]{6}$/.test(f.page_accent || '') ? f.page_accent.toUpperCase() : null };
    for (const m of mks) { const x = pms[m.country]; if (x?.on && !(Number(x.price) > 0)) return setErr('Indiquez le prix pour ' + country(m.country).name + '.'); }
    setBusy(true);
    const res = p.id ? await sb().from('products').update(row).eq('id', p.id).select().single() : await sb().from('products').insert(row).select().single();
    if (res.error) { setBusy(false); return setErr(/client_fees/.test(res.error.message) ? 'Lancez d’abord le petit script Supabase de la livraison.' : errText(res.error)); }
    const id = res.data.id;
    await sb().from('product_offers').delete().eq('product_id', id);
    const offers = [[2, f.pack2], [3, f.pack3]].filter(([, v]) => Number(v) > 0).map(([q, v], i) => ({ product_id: id, quantity: q, bundle_price: Number(v), free_shipping: !!f.pack_free || !!f.free_delivery, highlight: i === 0 }));
    if (offers.length) { const o = await sb().from('product_offers').insert(offers); if (o.error) { setBusy(false); return setErr(errText(o.error)); } }
    const rows = mks.filter((m) => pms[m.country]).map((m) => { const x = pms[m.country]; return { product_id: id, shop_id: shop.id, country: m.country,
      price: Number(x.price) || 1, compare_price: Number(x.compare) > Number(x.price) ? Number(x.compare) : null, stock: Math.max(0, Number(x.stock) || 0),
      delivery: x.delivery === 'km' ? 'km' : 'gratuite', active: !!x.on && Number(x.price) > 0 }; });
    if (rows.length) { const r = await sb().from('product_markets').upsert(rows); if (r.error) { setBusy(false); return setErr(errText(r.error)); } }
    // Nouveau produit, mis en ligne, ou prix changé : l'analyse de prix s'ouvre toute seule.
    setBusy(false); onSaved(id, !!f.active && cost > 0 && (!p.id || !p.active || p.price !== price || p.cost !== cost));
  }

  return (
    <Sheet wide title={p.id ? 'Modifier le produit' : 'Nouveau produit'} onClose={onClose}>
      <form onSubmit={save}>
        <p className="kicker">1 · L’essentiel</p>
        <div className="field" style={{ marginTop: 6 }}><label htmlFor="pn">Nom</label><input id="pn" value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="pk2">Catégorie / collection</label>
          {newCat === null ? <select id="pk2" value={f.category_id} onChange={(e) => { const v = e.target.value; if (v === '__new') setNewCat(''); else if (v.startsWith('p:')) createCat(v.slice(2)); else setF({ ...f, category_id: v }); }}>
            <option value="">Aucune</option>
            {cats.length > 0 && <optgroup label="Vos catégories">{cats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
            {CATEGORY_GROUPS.map(([g, l]) => { const rest = l.filter((n) => !cats.some((c: any) => norm(c.name) === norm(n))); return rest.length ? <optgroup key={g} label={g}>{rest.map((n) => <option key={n} value={'p:' + n}>{n}</option>)}</optgroup> : null; })}
            <option value="__new">+ Autre catégorie (à nommer)…</option></select>
            : <div style={{ display: 'flex', gap: 8 }}><input autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Ex. Maison, Beauté, Électronique" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); createCat(); } }} /><button type="button" className="btn sm primary" onClick={() => createCat()}>Créer</button><button type="button" className="btn sm" onClick={() => setNewCat(null)}>Annuler</button></div>}</div>
        <PageLook f={f} setF={setF} shop={shop} pid={p.id} live={p.active} token={p.preview_token} />
        <div className="field"><label htmlFor="pt">Accroche (une phrase sous le nom)</label><input id="pt" value={f.tagline} onChange={set('tagline')} placeholder="Ex. Marchez 30 minutes chaque soir, sans sortir de chez vous." /></div>
        <div className="two"><div className="field"><label htmlFor="pp">Prix de vente (FCFA)</label><input id="pp" inputMode="numeric" value={f.price} onChange={set('price')} /></div>
          <div className="field"><label htmlFor="pb">Prix barré (facultatif)</label><input id="pb" inputMode="numeric" value={f.compare} onChange={set('compare')} placeholder="Prix habituel" /></div></div>
        <div className="two"><div className="field"><label htmlFor="pc">Prix d’achat (FCFA)</label><input id="pc" inputMode="numeric" value={f.cost} onChange={set('cost')} /></div>
          <div className="field"><label htmlFor="ps">Stock</label><input id="ps" inputMode="numeric" value={f.stock} onChange={set('stock')} /></div></div>
        <label className="check"><input type="checkbox" checked={!!f.free_delivery} onChange={(e) => setF((x: any) => ({ ...x, free_delivery: e.target.checked }))} /> {I.gift} Livraison gratuite (vous payez le livreur)</label>
        <PriceLine fees={feesOf(f)} co={co} id={p.id} price={Number(f.price) || 0} cost={Number(f.cost) || 0} free={!!f.free_delivery} onUse={(n) => setF((x: any) => ({ ...x, price: String(n) }))} />
        <div className="two"><div className="field"><label htmlFor="pl">Nom de l’option</label><input id="pl" value={f.option_label} onChange={set('option_label')} placeholder="Couleur, Pointure…" /></div>
          <div className="field"><label htmlFor="po">Choix (séparés par des virgules)</label><input id="po" value={f.options} onChange={set('options')} placeholder="Noir, Blanc" /></div></div>
        <div className="field"><label htmlFor="pi">Photos de la galerie (photos ou GIF)</label><label className="btn up-btn" htmlFor="pi">{up ? 'Envoi en cours…' : (I.camera + ' Ajouter des photos')}</label><input id="pi" type="file" accept="image/*" multiple onChange={upload} hidden />
          {up === 'photos' && <span className="muted">Envoi en cours…</span>}
          {f.images.length > 0 && <Photos list={f.images} busy={aiBusy} onEnhance={enhance} onChange={(images) => setF((x: any) => ({ ...x, images }))} />}
          {f.images.length > 0 && <div className="ia-row"><span>{I.sparkles} Photo pro avec l’IA :</span><select value={aiStyle} onChange={(e) => setAiStyle(e.target.value as any)} aria-label="Style"><option value="hd">Même photo, ultra nette et pro</option><option value="packshot">Fond blanc (catalogue)</option><option value="scene">Mise en scène réaliste</option><option value="lifestyle">Portée par une personne</option></select><small>{aiMsg || ('Touchez ' + I.sparkles + ' sur une photo : la version IA s’ajoute juste après, gardez la meilleure.')}</small></div>}</div>
        <div className="field"><label htmlFor="pd">Description courte</label><textarea id="pd" rows={3} value={f.description} onChange={set('description')} /></div>

        <p className="kicker" style={{ marginTop: 22 }}>2 · Urgence</p>
        <div className="chips2" role="group" aria-label="Type de promotion" style={{ marginTop: 8 }}><button type="button" className={'btn sm' + (!f.pd ? ' primary' : '')} aria-pressed={!f.pd} onClick={() => setF({ ...f, pd: false })}>Une seule fois</button><button type="button" className={'btn sm' + (f.pd ? ' primary' : '')} aria-pressed={!!f.pd} onClick={() => setF({ ...f, pd: true, promo: '' })}>Chaque jour, tout seul</button></div>
        {f.pd && <div className="field" style={{ marginTop: 10 }}><div className="two"><label className="w"><span>Début</span><select value={f.pf} onChange={set('pf')}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>)}</select></label>
          <label className="w"><span>Fin</span><select value={f.pt} onChange={set('pt')}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h + 1}>{h === 23 ? 'Minuit' : h + 1 + ' h'}</option>)}</select></label></div>
          <span className="muted" style={{ marginTop: 6 }}>Le minuteur repart tout seul chaque jour, jusqu’à ce que vous l’arrêtiez. De {f.pf} h à {f.pt === '24' ? 'minuit' : f.pt + ' h'} : prix de vente. Le reste du temps : prix barré.</span></div>}
        {!f.pd && <div className="field" style={{ marginTop: 6 }}><label htmlFor="pe">Fin de la promotion (compte à rebours)</label>
          <input id="pe" type="datetime-local" value={f.promo} onChange={set('promo')} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <button type="button" className="btn sm" onClick={() => promoIn('minuit')}>Ce soir minuit</button>
            <button type="button" className="btn sm" onClick={() => promoIn(24)}>24 h</button>
            <button type="button" className="btn sm" onClick={() => promoIn(72)}>3 jours</button>
            {f.promo && <button type="button" className="btn sm" onClick={() => setF({ ...f, promo: '' })}>Sans minuteur</button>}
          </div>
          <span className="muted" style={{ marginTop: 6 }}>À la fin, le prix repasse au prix barré.</span></div>}
        <div className="two"><div className="field"><label htmlFor="pk">Afficher le stock restant</label>
          <select id="pk" value={f.stock_display} onChange={set('stock_display')}><option value="low">Seulement quand il en reste peu</option><option value="always">Toujours</option><option value="never">Jamais</option></select></div>
          <div className="field"><label htmlFor="pq">« Peu de stock » à partir de</label><input id="pq" inputMode="numeric" value={f.low_at} onChange={set('low_at')} /></div></div>

        <p className="kicker" style={{ marginTop: 22 }}>3 · Contenu de la page</p>
        <p className="muted" style={{ marginTop: 4 }}>Ajoutez des blocs dans l’ordre voulu : GIF, photos, points forts, questions.</p>
        <div className="stack" style={{ marginTop: 10 }}>{blocks.map((b, i) => (
          <div key={i} className="panel" style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>{BLOCKS.find(([k]) => k === b.type)?.[1]}</strong>
              <span style={{ display: 'flex', gap: 4 }}><button type="button" className="btn sm" aria-label="Monter" onClick={() => move(i, -1)}>↑</button><button type="button" className="btn sm" aria-label="Descendre" onClick={() => move(i, 1)}>↓</button><button type="button" className="btn sm danger" aria-label="Supprimer le bloc" onClick={() => setBlocks(blocks.filter((_, j) => j !== i))}>×</button></span>
            </div>
            {b.type === 'title' && <input className="blockin" value={b.text || ''} onChange={(e) => setB(i, { text: e.target.value })} placeholder="Ex. Pourquoi tout le monde l’adore" />}
            {b.type === 'text' && <textarea className="blockin" rows={4} value={b.text || ''} onChange={(e) => setB(i, { text: e.target.value })} placeholder="Votre texte. Une ligne vide = nouveau paragraphe." />}
            {(b.type === 'image' || b.type === 'video') && <>
              {b.url && (b.type === 'image' ? <img src={b.url} alt="" style={{ maxHeight: 140, display: 'block', marginBottom: 8 }} /> : <span className="mono muted" style={{ wordBreak: 'break-all', marginBottom: 8 }}>{b.url}</span>)}
              <label className="btn sm" style={{ cursor: 'pointer' }}>{up === 'b' + i ? 'Envoi…' : b.url ? 'Changer le fichier' : b.type === 'image' ? 'Choisir une image ou un GIF' : 'Choisir une vidéo (MP4, 25 Mo max)'}
                <input type="file" hidden accept={b.type === 'image' ? 'image/*' : 'video/mp4,video/webm,video/quicktime'} onChange={(e) => blockFile(i, e)} /></label>
              {b.type === 'video' && <input className="blockin" style={{ marginTop: 8 }} value={b.url || ''} onChange={(e) => setB(i, { url: e.target.value })} placeholder="…ou collez un lien YouTube" />}
              <input className="blockin" style={{ marginTop: 8 }} value={b.caption || ''} onChange={(e) => setB(i, { caption: e.target.value })} placeholder="Légende (facultatif)" />
            </>}
            {b.type === 'compare' && <div className="two">{(['before', 'after'] as const).map((k) => <div key={k}>
              {(b as any)[k] && <img src={(b as any)[k]} alt="" style={{ maxHeight: 120, display: 'block', marginBottom: 6, borderRadius: 8 }} />}
              <label className="btn sm" style={{ cursor: 'pointer' }}>{up === 'b' + i + k ? 'Envoi…' : (k === 'before' ? 'Photo AVANT' : 'Photo APRÈS')}<input type="file" hidden accept="image/*" onChange={(e) => blockFile2(i, k, e)} /></label></div>)}
              <input className="blockin" style={{ gridColumn: '1 / -1' }} value={b.caption || ''} onChange={(e) => setB(i, { caption: e.target.value })} placeholder="Légende (facultatif)" /></div>}
            {b.type === 'benefits' && <div className="stack">{(b.items || []).map((x: string, k: number) =>
              <input key={k} className="blockin" value={x} placeholder={'Point fort ' + (k + 1)} onChange={(e) => setB(i, { items: (b.items || []).map((y, m) => (m === k ? e.target.value : y)) })} />)}
              <button type="button" className="link" onClick={() => setB(i, { items: [...(b.items || []), ''] })}>+ Point fort</button></div>}
            {b.type === 'faq' && <div className="stack">{(b.items || []).map((x: any, k: number) => <div key={k} className="stack" style={{ gap: 4 }}>
              <input className="blockin" value={x.q} placeholder="Question" onChange={(e) => setB(i, { items: (b.items || []).map((y, m) => (m === k ? { ...y, q: e.target.value } : y)) })} />
              <textarea className="blockin" rows={2} value={x.a} placeholder="Réponse" onChange={(e) => setB(i, { items: (b.items || []).map((y, m) => (m === k ? { ...y, a: e.target.value } : y)) })} /></div>)}
              <button type="button" className="link" onClick={() => setB(i, { items: [...(b.items || []), { q: '', a: '' }] })}>+ Question</button></div>}
          </div>))}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>{BLOCKS.map(([k, l]) => <button key={k} type="button" className="btn sm" onClick={() => add(k)}>+ {l}</button>)}</div>

        <SeoPanel f={f} blocks={blocks} shop={shop} id={p.id} ai={shop.has_ai ?? true} busy={aiSeo} onWrite={writeSeo} />

        <p className="kicker" style={{ marginTop: 22 }}>4 · Offres</p>
        <div className="two"><div className="field"><label htmlFor="p2">Prix pack 2 pièces (facultatif)</label><input id="p2" inputMode="numeric" value={f.pack2} onChange={set('pack2')} /></div>
          <div className="field"><label htmlFor="p3">Prix pack 3 pièces (facultatif)</label><input id="p3" inputMode="numeric" value={f.pack3} onChange={set('pack3')} /></div></div>
        {!f.free_delivery && <label className="check"><input type="checkbox" checked={!!f.pack_free} onChange={(e) => setF((x: any) => ({ ...x, pack_free: e.target.checked }))} /> Livraison offerte sur les packs (c’est vous qui payez le livreur)</label>}
        {!f.free_delivery && <div className="ar" style={{ paddingTop: 12, marginTop: 12, marginBottom: 14 }}><b>Livraison payée par le client</b><p className="muted">Par offre, à {shop.city_label || shop.home_city || 'Bamako'}. Vide : votre prix unique. 0 : offerte.</p>
          <div className="fee3">{([['fee1', '1 pièce'], ...(f.pack_free ? [] : [['fee2', 'Pack de 2'], ['fee3', 'Pack de 3']])] as [string, string][]).map(([k, l]) => <label className="field" key={k}><span>{l} (F)</span><input inputMode="numeric" value={f[k]} onChange={set(k)} placeholder="Prix unique" /></label>)}</div>
          {f.pack_free && <small className="muted">Packs : livraison offerte (case cochée ci-dessus).</small>}</div>}
        <PackLine fees={feesOf(f)} co={co} id={p.id} price={Number(f.price) || 0} cost={Number(f.cost) || 0} packs={[[2, Number(f.pack2) || 0], [3, Number(f.pack3) || 0]]} free={!!f.pack_free || !!f.free_delivery} allFree={!!f.free_delivery} onUse={(a, b) => setF((x: any) => ({ ...x, pack2: a ? String(a) : '', pack3: b ? String(b) : '' }))} />
        <div className="two"><div className="field"><label htmlFor="pu">Offre après la commande</label><select id="pu" value={f.upsell} onChange={set('upsell')}><option value="">Aucune</option>{all.filter((x: any) => x.id !== p.id).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div className="field"><label htmlFor="pr">Réduction de l’offre (%)</label><input id="pr" inputMode="numeric" value={f.discount} onChange={set('discount')} /></div></div>
        <p className="kicker" style={{ marginTop: 22 }}>5 · Pour les closeurs</p>
        <p className="muted" style={{ marginTop: 4 }}>Visible seulement dans l’espace closeur : ce qu’il faut savoir et dire au client au téléphone.</p>
        <div className="field"><label htmlFor="cb">Explication du produit</label><textarea id="cb" rows={4} maxLength={2000} value={f.brief} onChange={set('brief')} placeholder="À quoi il sert, comment il marche, ce qu’il y a dans le carton, la garantie…" /></div>
        <div className="field"><label htmlFor="cpi">Ce que le closeur peut dire pour convaincre</label><textarea id="cpi" rows={6} maxLength={4000} value={f.pitch} onChange={set('pitch')} placeholder={'Phrases simples, une par ligne. Ex. :\n« Vous l’essayez devant le livreur, vous payez seulement s’il vous plaît. »\nC’est trop cher ? → « Le pack de 2 revient à … »'} />
          {(shop.has_ai ?? true) && <button type="button" className="link" disabled={aiPitch} onClick={writePitch}>{aiPitch ? 'Rédaction en cours…' : (I.sparkles + ' Rédiger avec l’IA (explication, arguments et réponses aux objections)')}</button>}</div>
        <div className="field"><label htmlFor="cv">Vidéos du produit (un lien par ligne)</label><textarea id="cv" rows={3} value={f.videos} onChange={set('videos')} placeholder={'https://www.tiktok.com/@…/video/…\nhttps://youtu.be/…\nhttps://www.facebook.com/…/videos/…'} /></div>
        <p className="kicker" style={{ marginTop: 22 }}>6 · Pays de vente</p>
        <label className="check"><input type="checkbox" checked={f.home_on} onChange={set('home_on')} /><span>{country(shop.country_code || HOME).flag} Vendu au {country(shop.country_code || HOME).name} (prix et stock ci-dessus)</span></label>
        {!mks.length ? <p className="muted" style={{ fontSize: 13 }}>Pour vendre ce produit dans un autre pays d’Afrique, ouvrez d’abord le pays dans « Pays et marchés ».</p>
          : mks.map((m) => { const c = country(m.country); const x = pms[m.country] || {}; return <div key={m.country} className={'pf-mk' + (x.on ? ' on' : '')}>
            <label className="check"><input type="checkbox" checked={!!x.on} onChange={(e) => pmSet(m.country, 'on', e.target.checked)} /><span>{c.flag} Vendu au {c.name} · {curLabel(m.currency)}</span></label>
            {x.on && <>
              <div className="pf-mk-g">
                <div className="field"><label>Prix ({curShort(m.currency)})</label><input inputMode="numeric" value={x.price || ''} onChange={(e) => pmSet(m.country, 'price', e.target.value.replace(/\D/g, ''))} /></div>
                <div className="field"><label>Prix barré</label><input inputMode="numeric" value={x.compare || ''} onChange={(e) => pmSet(m.country, 'compare', e.target.value.replace(/\D/g, ''))} /></div>
                <div className="field"><label>Stock sur place</label><input inputMode="numeric" value={x.stock || ''} onChange={(e) => pmSet(m.country, 'stock', e.target.value.replace(/\D/g, ''))} /></div>
                <div className="field"><label>Livraison</label><select value={x.delivery || 'gratuite'} onChange={(e) => pmSet(m.country, 'delivery', e.target.value)}>
                  <option value="gratuite">Gratuite (incluse dans le prix)</option><option value="km">Au kilomètre{m.km_on ? '' : ' (si le closeur l’active)'}</option></select></div>
              </div>
              <p className="muted" style={{ fontSize: 12.5, margin: '2px 0 6px' }}>{x.delivery === 'km' ? 'Le client paie la livraison selon la distance (si le closeur a activé le kilométrage).' : 'Livraison gratuite pour le client : comptez-la dans votre prix. Le closeur paie le livreur en espèces.'}</p>
              <div className="ow-row"><button type="button" className="btn sm" onClick={() => setF({ ...f, description: (f.description.trim() ? f.description.trim() + '\n\n' : '') + pageTemplate(m.country, f.name || 'Votre produit', money(Number(x.price) || 0, m.currency)) })}>{I.fileText} Modèle de page {c.name}</button></div>
              <GuideBox code={m.country} />
            </>}
          </div>; })}
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /><span>Visible dans la boutique</span></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div style={{ marginTop: 14, position: 'sticky', bottom: 0, background: 'var(--surface)', paddingBlock: 8 }}><button className="btn primary wide" disabled={busy || !!up}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
      </form>
    </Sheet>
  );
}

function Reviews({ shop, p, toast, onClose }: any) {
  const [list, setList] = useState<any[] | null>(null);
  const [f, setF] = useState({ author: '', city: '', rating: 5, body: '', image_url: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const load = useCallback(async () => { const { data } = await sb().from('product_reviews').select('*').eq('product_id', p.id).order('created_at', { ascending: false }); setList(data || []); }, [p.id]);
  useEffect(() => { load(); }, [load]);
  async function pic(e: any) { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setBusy(true); try { setF({ ...f, image_url: await uploadFile(sb(), shop.id, file, 'avis') }); } catch (x: any) { setErr(x.message); } setBusy(false); }
  async function addReview(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (f.author.trim().length < 2) return setErr('Indiquez le prénom du client.');
    if (!f.body.trim() && !f.image_url) return setErr('Ajoutez son message ou une capture.');
    const { error } = await sb().from('product_reviews').insert({ shop_id: shop.id, product_id: p.id, author: f.author.trim(), city: f.city.trim() || null, rating: f.rating, body: f.body.trim() || null, image_url: f.image_url || null });
    if (error) return setErr(errText(error));
    setF({ author: '', city: '', rating: 5, body: '', image_url: '' }); load(); toast('Avis ajouté');
  }
  async function toggle(r: any) { await sb().from('product_reviews').update({ visible: !r.visible }).eq('id', r.id); load(); }
  async function del(r: any) { await sb().from('product_reviews').delete().eq('id', r.id); load(); }
  return (
    <Sheet title={'Avis · ' + p.name} onClose={onClose}>
      <p className="muted">Seulement de vrais avis : message WhatsApp ou photo du colis reçu.</p>
      <form onSubmit={addReview} className="panel" style={{ marginTop: 10, padding: 12 }}>
        <div className="two"><div className="field" style={{ marginTop: 0 }}><label htmlFor="ra">Prénom du client</label><input id="ra" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} placeholder="Awa K." /></div>
          <div className="field" style={{ marginTop: 0 }}><label htmlFor="rc">Ville</label><input id="rc" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Bamako" /></div></div>
        <div className="field"><label>Note</label><div className="chips">{[5, 4, 3].map((n) => <button key={n} type="button" className={'chip' + (f.rating === n ? ' on' : '')} onClick={() => setF({ ...f, rating: n })}>{'★'.repeat(n)}</button>)}</div></div>
        <div className="field"><label htmlFor="rb">Son message</label><textarea id="rb" rows={2} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
        <div className="field"><label className="btn sm" style={{ cursor: 'pointer', display: 'inline-flex' }}>{busy ? 'Envoi…' : f.image_url ? 'Capture ajoutée ✓' : 'Ajouter une capture ou photo'}<input type="file" hidden accept="image/*" onChange={pic} /></label></div>
        {err && <p className="err">{err}</p>}
        <button className="btn primary wide" style={{ marginTop: 10 }} disabled={busy}>Ajouter l’avis</button>
      </form>
      <ul className="rows">{(list || []).map((r) => <li key={r.id}>
        {r.image_url && <img src={r.image_url} alt="" style={{ width: 44, height: 44, objectFit: 'cover' }} />}
        <div className="grow"><strong>{r.author}</strong> <span style={{ color: '#E0A100' }}>{'★'.repeat(r.rating)}</span><span className="muted">{r.city}{r.body ? ' · ' + r.body : ''}</span></div>
        <button className="btn sm" onClick={() => toggle(r)}>{r.visible ? 'Masquer' : 'Afficher'}</button><button className="btn sm danger" onClick={() => del(r)}>Supprimer</button></li>)}</ul>
    </Sheet>
  );
}

const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'collection';

function CategoriesSheet({ shop, cats, toast, onClose, onChanged }: any) {
  const [name, setName] = useState(''); const [err, setErr] = useState('');
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(''); const n = name.trim(); if (n.length < 2) return setErr('Nom trop court.');
    const { error } = await sb().from('categories').insert({ shop_id: shop.id, name: n, slug: slugify(n), sort: cats.length });
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Cette catégorie existe déjà.' : errText(error)); setName(''); onChanged();
  }
  async function quick(n: string) {
    const { error } = await sb().from('categories').insert({ shop_id: shop.id, name: n, slug: slugify(n), sort: cats.length });
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Cette catégorie existe déjà.' : errText(error)); onChanged();
  }
  async function move(c: any, d: number) {
    const i = cats.findIndex((x: any) => x.id === c.id), j = i + d; if (j < 0 || j >= cats.length) return;
    await Promise.all([sb().from('categories').update({ sort: j }).eq('id', c.id), sb().from('categories').update({ sort: i }).eq('id', cats[j].id)]); onChanged();
  }
  async function del(c: any) { const { error } = await sb().from('categories').delete().eq('id', c.id); if (error) return toast(errText(error)); toast('Catégorie supprimée (les produits restent)'); onChanged(); }
  async function pic(c: any, e: any) { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { const url = await uploadFile(sb(), shop.id, file, 'categories'); await sb().from('categories').update({ image_url: url }).eq('id', c.id); onChanged(); } catch (x: any) { toast(x.message); } }
  return (
    <Sheet title="Catégories et collections" onClose={onClose}>
      <p className="muted">Chaque catégorie a sa page dans la boutique et apparaît dans le menu. Ordre : flèches.</p>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 10 }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nouvelle catégorie" style={{ flex: 1 }} /><button className="btn primary">Ajouter</button></form>
      {err && <p className="err">{err}</p>}
      <details style={{ marginTop: 10 }}><summary className="muted" style={{ cursor: 'pointer' }}>Ajouter depuis la liste complète ({ALL_CATEGORIES.length} catégories)</summary>
        {CATEGORY_GROUPS.map(([g, l]) => <div key={g} style={{ marginTop: 10 }}><b style={{ fontSize: 13 }}>{groupIcon(g)} {g}</b>
          <div className="cat-chips" style={{ marginTop: 6 }}>{l.map((n) => { const has = cats.some((c: any) => norm(c.name) === norm(n)); return <a key={n} href="#" className={has ? 'on' : ''} onClick={(e) => { e.preventDefault(); if (!has) quick(n); }}>{has ? '✓ ' : '+ '}{n}</a>; })}</div></div>)}
      </details>
      <ul className="rows">{cats.map((c: any, i: number) => (
        <li key={c.id}>{c.image_url ? <img src={c.image_url} alt="" style={{ width: 44, height: 44, objectFit: 'cover' }} /> : null}
          <div className="grow"><strong>{c.name}</strong><span className="muted">/collection/{c.slug}</span></div>
          <button className="btn sm" aria-label="Monter" disabled={i === 0} onClick={() => move(c, -1)}>↑</button><button className="btn sm" aria-label="Descendre" disabled={i === cats.length - 1} onClick={() => move(c, 1)}>↓</button>
          <label className="btn sm" style={{ cursor: 'pointer' }}>Image<input type="file" hidden accept="image/*" onChange={(e) => pic(c, e)} /></label>
          <button className="btn sm danger" onClick={() => del(c)}>Supprimer</button></li>))}</ul>
    </Sheet>
  );
}


// Modèle et couleurs de la page de vente. « Auto » = couleurs tirées de la première photo, sur la page même.
const LOOKS: [string, string, string][] = [
  ['vente', 'Vente', 'Moderne et rassurant, convient à tout'],
  ['impact', 'Impact', 'Gros titres, énergie promo : gadgets, sport, auto'],
  ['luxe', 'Luxe', 'Élégant, beaucoup d’air : montres, parfums, bijoux'],
  ['doux', 'Doux', 'Pastel et arrondi : beauté, bébé, maison'],
  ['nuit', 'Nuit', 'Fond sombre : high-tech, audio, lumière'],
  ['magazine', 'Magazine', 'Grandes photos, peu de cadres : mode, déco'],
  ['classique', 'Classique', 'L’ancienne page à onglets'],
];
function PageLook({ f, setF, shop, pid, live, token }: any) {
  const [sw, setSw] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const img = (f.images || [])[0];
  useEffect(() => { let off = false; if (!img) { setSw([]); return; } setBusy(true); candidateColors(img).then((c) => { if (!off) { setSw(c); setBusy(false); } }); return () => { off = true; }; }, [img]);
  const pal = paletteFrom(f.page_accent || sw[0] || null);
  return <div className="field pl-look"><label>Page de vente</label>
    <div className="pl-styles" role="radiogroup" aria-label="Modèle de page">{LOOKS.map(([k, n, h]) => <button key={k} type="button" role="radio" aria-checked={f.page_style === k} className={'pl-st pl-' + k + (f.page_style === k ? ' on' : '')} style={pal ? ({ ['--pa' as any]: pal.accent, ['--pa-soft' as any]: pal.soft } as any) : undefined} onClick={() => setF({ ...f, page_style: k })}><i aria-hidden="true"><b /><s /><s /></i><span>{n}</span><small>{h}</small></button>)}</div>
    <div className="pl-colors"><span className="muted">Couleurs :</span>
      <button type="button" className={'pl-sw auto' + (!f.page_accent ? ' on' : '')} onClick={() => setF({ ...f, page_accent: '' })} title="Tirées de la photo">Auto{busy ? '…' : ''}</button>
      {sw.map((c) => <button key={c} type="button" className={'pl-sw' + (f.page_accent === c ? ' on' : '')} style={{ background: paletteFrom(c)?.accent || c }} onClick={() => setF({ ...f, page_accent: paletteFrom(c)?.accent || c })} aria-label={'Couleur ' + c} />)}
      <label className="pl-sw pick" title="Autre couleur"><input type="color" value={f.page_accent || pal?.accent || '#169B45'} onChange={(e) => setF({ ...f, page_accent: e.target.value.toUpperCase() })} />+</label>
      {pid && shop?.slug && <a className="muted" href={shopBase(shop.slug) + '/produit/' + pid + (!live && token ? '?apercu=' + token : '')} target="_blank" rel="noopener">{live || !token ? 'Voir la page ↗' : 'Aperçu du brouillon ↗'}</a>}
    </div>
    <small className="muted">« Auto » accorde la page à la photo du produit. Enregistrez puis ouvrez la page pour voir le résultat.</small>
  </div>;
}

// Photos du produit : on les fait glisser avec la poignée (doigt ou souris), ou avec les flèches. La première est la photo principale.
function Photos({ list, busy, onEnhance, onChange }: { list: string[]; busy: any; onEnhance: (u: string) => void; onChange: (l: string[]) => void }) {
  const [drag, setDrag] = useState<string | null>(null);
  const to = (u: string, k: number) => { const l = list.filter((x) => x !== u); l.splice(Math.max(0, Math.min(l.length, k)), 0, u); if (l.join() !== list.join()) onChange(l); };
  const over = (e: React.PointerEvent) => { if (!drag) return; const t = document.elementsFromPoint(e.clientX, e.clientY).find((x) => (x as HTMLElement).dataset?.ph !== undefined) as HTMLElement | undefined; if (t && list[Number(t.dataset.ph)] !== drag) to(drag, Number(t.dataset.ph)); };
  return <><div className="ph-grid">{list.map((u, i) => <div key={u} data-ph={i} className={'ph' + (i === 0 ? ' p1' : '') + (drag === u ? ' mv' : '')}>
    <img src={u} alt={'Photo ' + (i + 1)} draggable={false} /><span className="ph-n">{i === 0 ? 'Principale' : i + 1}</span>
    <button type="button" className="x" aria-label={'Retirer la photo ' + (i + 1)} onClick={() => onChange(list.filter((x) => x !== u))}>×</button>
    <div className="ph-b"><button type="button" aria-label={'Déplacer la photo ' + (i + 1) + ' vers la gauche'} disabled={i === 0} onClick={() => to(u, i - 1)}>←</button>
      <button type="button" className="hd" aria-label={'Glisser la photo ' + (i + 1)} title="Maintenez et glissez" onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDrag(u); }} onPointerMove={over} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>⋮⋮</button>
      <button type="button" aria-label={'Déplacer la photo ' + (i + 1) + ' vers la droite'} disabled={i === list.length - 1} onClick={() => to(u, i + 1)}>→</button>
      <button type="button" disabled={!!busy} title="Améliorer cette photo avec l’IA" aria-label={'Améliorer la photo ' + (i + 1) + ' avec l’IA'} onClick={() => onEnhance(u)}>{busy === u ? '…' : I.sparkles}</button></div>
  </div>)}</div>{list.length > 1 && <small className="muted">Glissez ⋮⋮ ou touchez les flèches pour changer l’ordre. La première photo est celle des clients et de la pub. Enregistrez ensuite.</small>}</>;
}
