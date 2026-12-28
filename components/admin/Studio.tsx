'use client';
import { I as Ic } from '@/lib/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, errText } from '@/lib/format';
import { drawPoster, loadFonts, loadImage, FORMATS, TEMPLATES, type PosterOpts } from '@/lib/posters';
import { Sheet, copy, uploadFile } from './ui';

// Studio IA : l'assistant en un clic (tout générer) + l'atelier par outils (affiches, fiche, photos et vidéos, idée de vidéo).
type Prod = { id?: string; name: string; price: string; old: string; badge: string; notes: string; image: string; images?: string[] };
const AI_STYLES: [string, string, string][] = [['promo', 'Promo choc', '4:5'], ['prestige', 'Prestige', '4:5'], ['lifestyle', 'Lifestyle (personne)', '4:5'], ['story', 'Story TikTok', '9:16'], ['scene', 'Mise en scène sans texte', '4:5'], ['packshot', 'Détourage fond blanc', '1:1']];
const ERR: Record<string, string> = { NO_GEMINI_KEY: 'Ajoutez votre clé IA OpenRouter (bouton « Clés »).', NO_PEXELS_KEY: 'Branchez Google (bouton « Clés ») pour chercher des photos.', NO_SERPER_KEY: 'Branchez Google (bouton « Clés ») pour chercher des photos et vidéos.', OR_KEY_INVALID: 'OpenRouter refuse votre clé : recréez-la sur openrouter.ai/settings/keys et recollez-la (bouton « Clés »).', OR_CREDIT: 'Crédit OpenRouter épuisé : rechargez sur openrouter.ai/settings/credits.', SERPER_KEY: 'Google (Serper) refuse votre clé : recopiez-la depuis serper.dev.', SERPER_CREDIT: 'Recherches Google gratuites épuisées : rechargez sur serper.dev.', BAD_IMAGE: 'Choisissez d’abord une photo du produit.', NO_IMAGE: 'L’IA n’a pas pu créer cette image. Réessayez ou changez de style.', AI_ERROR: 'L’IA ne répond pas pour le moment. Réessayez dans un instant.', NOT_CONNECTED: 'Ajoutez vos clés IA (bouton « Clés IA »).',
  GEMINI_KEY_INVALID: 'Google refuse votre clé Gemini. Recréez-la sur aistudio.google.com/apikey et recollez-la (bouton « Clés IA »).',
  GEMINI_QUOTA_MIN: 'Trop de demandes à Gemini en une minute (limite gratuite). Attendez 1 à 2 minutes puis réessayez.',
  GEMINI_NO_FREE: 'Votre compte Google gratuit n’a pas accès à cette fonction de Gemini (quota gratuit à 0). Activez la facturation sur aistudio.google.com → « Get API key » → « Set up billing ». Les premiers usages restent très peu chers.',
  GEMINI_QUOTA: 'Quota gratuit de Gemini atteint. Réessayez plus tard, ou activez la facturation sur aistudio.google.com.',
  GEMINI_BILLING: 'La création d’images de Gemini demande la facturation activée sur votre compte Google (aistudio.google.com → Billing).',
  GEMINI_BUSY: 'Gemini est surchargé en ce moment. Réessayez dans quelques minutes.', AI_TIMEOUT: 'L’IA a mis trop de temps. Réessayez.' };
const fnum = (s: string) => Number(String(s).replace(/\D/g, '')) || 0;
const priceTxt = (s: string) => (fnum(s) ? num(fnum(s)) + ' F' : '');

async function api(body: any) {
  const { data } = await sb().auth.getSession();
  const r = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify(body) });
  if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) { const bl = await r.blob(); return { image: await new Promise<string>((ok, ko) => { const x = new FileReader(); x.onload = () => ok(String(x.result)); x.onerror = ko; x.readAsDataURL(bl); }) } as any; }
  const j = await r.json().catch(() => ({ error: 'AI_ERROR' }));
  if (!r.ok || j.error) { if (j.error === 'AI_ERROR' && j.detail) throw new Error('IA : ' + j.detail); throw new Error((ERR[j.error] || j.detail || 'Erreur') + (/^GEMINI_(QUOTA|NO_FREE|BILLING)/.test(j.error || '') && j.detail ? ' — Google : « ' + String(j.detail).slice(0, 160) + ' »' : '')); }
  return j;
}
// Photo réduite (≤ 1024 px) pour l'envoyer à l'IA
async function toDataUrl(src: string, max = 1024) {
  const img = await loadImage(src); if (!img) throw new Error('Photo illisible. Essayez une autre photo.');
  const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', max > 1024 ? 0.94 : 0.88);
}
function save(href: string, name: string) { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
async function dataUrlToFile(d: string, name: string) { const b = await (await fetch(d)).blob(); return new File([b], name, { type: b.type || 'image/png' }); }

export default function Studio({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [keys, setKeys] = useState<{ gemini: boolean; pexels: boolean; or: boolean } | null>(null); const [keySheet, setKeySheet] = useState(false);
  const [list, setList] = useState<any[]>([]); const [p, setP] = useState<Prod>({ name: '', price: '', old: '', badge: '', notes: '', image: '' });
  const [tool, setTool] = useState<'aff' | 'fiche' | 'media' | 'video'>('aff');
  const [run, setRun] = useState<Record<string, 'go' | 'ok' | 'ko'>>({});
  const [ai, setAi] = useState<{ style: string; image: string }[]>([]); const [aiBusy, setAiBusy] = useState(''); const [aiRatio, setAiRatio] = useState('4:5');
  const [fiche, setFiche] = useState<any>(null); const [tone, setTone] = useState('classique'); const [video, setVideo] = useState<any>(null);
  const [kw, setKw] = useState<any>(null); const [pex, setPex] = useState<any>(null);
  const loadKeys = useCallback(async () => { const { data } = await sb().from('shop_integrations').select('*').eq('shop_id', shop.id).maybeSingle(); setKeys({ gemini: !!(data as any)?.gemini_key, pexels: !!(data as any)?.serper_key, or: String((data as any)?.gemini_key || '').startsWith('sk-or-') }); }, [shop.id]);
  useEffect(() => { loadKeys(); sb().from('products').select('id,name,price,compare_price,images,tagline,description').eq('shop_id', shop.id).order('created_at', { ascending: false }).then(({ data }: any) => setList(data || [])); }, [shop.id, loadKeys]);

  const pick = (id: string) => {
    if (!id) return setP({ name: '', price: '', old: '', badge: '', notes: '', image: '' });
    const x = list.find((y) => y.id === id); if (!x) return;
    const off = x.compare_price ? Math.round((1 - x.price / x.compare_price) * 100) : 0;
    setP({ id: x.id, name: x.name, price: String(x.price), old: x.compare_price ? String(x.compare_price) : '', badge: off >= 5 ? '−' + off + ' %' : '', notes: x.tagline || '', image: x.images?.[0] || '', images: x.images || [] });
    setAi([]); setFiche(null); setVideo(null); setKw(null); setPex(null);
  };
  const onFile = (f?: File | null) => { if (!f) return; const r = new FileReader(); r.onload = () => setP((x) => ({ ...x, image: String(r.result) })); r.readAsDataURL(f); };
  const prodBody = () => ({ name: p.name, price: num(fnum(p.price)), old: p.old ? num(fnum(p.old)) : '', notes: p.notes, shop: shop.name, title: p.name, badge: p.badge, accent: shop.accent || '#169B45' });
  const step = (k: string, v: 'go' | 'ok' | 'ko') => setRun((r) => ({ ...r, [k]: v }));

  async function genAI(style: string, ratio?: string) {
    if (!p.image) return toast('Choisissez d’abord une photo du produit.');
    setAiBusy(style);
    try { const img = await toDataUrl(p.image, 1600); const j = await api({ shop: shop.id, action: 'image', raw: true, size: '2K', style, ratio: ratio || AI_STYLES.find((s) => s[0] === style)?.[2], image: img, product: prodBody() }); setAi((a) => [{ style, image: j.image }, ...a].slice(0, 12)); return true; }
    catch (e: any) { toast(e.message); return false; } finally { setAiBusy(''); }
  }
  async function genFiche(t = tone) { const img = p.image ? await toDataUrl(p.image).catch(() => null) : null; const j = await api({ shop: shop.id, action: 'fiche', tone: t, image: img, product: prodBody() }); setFiche(j.data); if (j.data?.badge && !p.badge) setP((x) => ({ ...x, badge: j.data.badge })); return j.data; }
  async function genVideo() { const j = await api({ shop: shop.id, action: 'video', product: prodBody() }); setVideo(j.data); }
  async function genMedia() { let k = kw; if (!k && keys?.gemini) { const j = await api({ shop: shop.id, action: 'keywords', product: prodBody() }); k = j.data; setKw(k); } if (keys?.pexels) { const j = await api({ shop: shop.id, action: 'gmedia', q: k?.en || p.name }); setPex(j); } }

  // Assistant en un clic
  async function all() {
    if (!p.name.trim() || !p.image) return toast('Indiquez le nom et la photo du produit.');
    setRun({ tpl: 'ok' }); setTool('aff');
    const tasks: [string, () => Promise<any>][] = [];
    if (keys?.gemini) tasks.push(['fiche', () => genFiche()], ['video', genVideo], ['ai1', () => genAI('promo')], ['ai2', () => genAI('lifestyle')]);
    tasks.push(['media', genMedia]);
    await Promise.all(tasks.map(async ([k, f]) => { step(k, 'go'); try { const r = await f(); step(k, r === false ? 'ko' : 'ok'); } catch (e: any) { step(k, 'ko'); toast(e.message); } }));
    toast(('Tout est prêt ' + Ic.sparkles));
  }

  const Steps = () => Object.keys(run).length ? <div className="st-steps">{[['tpl', '6 affiches modèles'], ['ai1', 'Affiche IA promo'], ['ai2', 'Affiche IA lifestyle'], ['fiche', 'Fiche produit'], ['video', 'Idée de vidéo'], ['media', 'Photos et vidéos']].filter(([k]) => run[k]).map(([k, l]) => <span key={k} className={run[k]}>{run[k] === 'ok' ? '✓' : run[k] === 'ko' ? '✕' : ''} {l}</span>)}</div> : null;

  return (
    <div className="st">
      <div className="st-top"><p className="muted" style={{ margin: 0 }}>Une photo suffit : affiches, fiche, vidéos et idées de pub.</p>
        <div className="st-keys"><span className={keys?.gemini ? 'on' : ''}>{keys?.gemini ? '✓' : '○'} IA {keys?.or ? '(OpenRouter)' : ''}</span><span className={keys?.pexels ? 'on' : ''}>{keys?.pexels ? '✓' : '○'} Google</span><button type="button" className="btn sm" onClick={() => setKeySheet(true)}>{Ic.keyRound} Clés</button></div></div>

      <section className="st-prod">
        <label className="st-photo">{p.image ? <img src={p.image} alt="" /> : <span>{Ic.camera}<b>Ajouter la photo</b><small>Même prise au téléphone</small></span>}<input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} hidden /></label>
        <div className="st-fields">
          <label className="full"><span>Produit de la boutique</span><select value={p.id || ''} onChange={(e) => pick(e.target.value)}><option value="">— Nouveau produit (photo ci-contre) —</option>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="full"><span>Nom du produit</span><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Ex. Montre connectée Pro" maxLength={80} /></label>
          <label><span>Prix de vente (F)</span><input inputMode="numeric" value={p.price} onChange={(e) => setP({ ...p, price: e.target.value.replace(/\D/g, '') })} placeholder="19750" /></label>
          <label><span>Prix barré (F)</span><input inputMode="numeric" value={p.old} onChange={(e) => setP({ ...p, old: e.target.value.replace(/\D/g, '') })} placeholder="35000" /></label>
          <label><span>Promo</span><input value={p.badge} onChange={(e) => setP({ ...p, badge: e.target.value.slice(0, 12) })} placeholder="−44 %" /></label>
          <label className="full"><span>Points forts (aide l’IA)</span><input value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} placeholder="Ex. étanche, 7 jours de batterie, WhatsApp au poignet" maxLength={300} /></label>
        </div>
        <div className="st-go"><button type="button" className="st-magic" onClick={all} disabled={!p.image || !p.name}>{Ic.sparkles} Tout générer en un clic</button>
          {(!p.image || !p.name) && <small className="st-need">Pour commencer : {!p.image && !p.name ? 'choisissez un produit de la boutique, ou ajoutez une photo et un nom' : !p.image ? 'ajoutez une photo du produit' : 'écrivez le nom du produit'}.</small>}
          <small className="muted">{keys?.gemini ? 'Affiches, fiche, idée de vidéo, photos et vidéos : environ 1 minute.' : 'Sans clé IA : affiches modèles et recherches. Ajoutez la clé IA OpenRouter (bouton « Clés ») pour tout le reste.'}</small><Steps /></div>
      </section>

      <nav className="st-tabs" role="tablist">{[['aff', Ic.image + ' Affiches'], ['fiche', Ic.fileText + ' Fiche produit'], ['media', Ic.search + ' Photos et vidéos'], ['video', Ic.clapperboard + ' Idée de vidéo']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tool === k} className={tool === k ? 'on' : ''} onClick={() => setTool(k as any)}>{l}</button>)}</nav>

      {tool === 'aff' && <Posters p={p} shop={shop} ai={ai} aiBusy={aiBusy} aiRatio={aiRatio} setAiRatio={setAiRatio} genAI={genAI} hasKey={!!keys?.gemini} toast={toast} useAsPhoto={(img: string) => { setP((x) => ({ ...x, image: img })); toast('Image utilisée comme photo des modèles'); }}
        addToProduct={async (img: string) => { if (!p.id) return toast('Choisissez d’abord un produit de la boutique.'); try { const f = await dataUrlToFile(img, 'studio.png'); const url = await uploadFile(sb(), shop.id, f, 'products'); const imgs = [...(p.images || []), url]; const { error } = await sb().from('products').update({ images: imgs }).eq('id', p.id); if (error) throw error; setP((x) => ({ ...x, images: imgs })); toast('Ajoutée aux photos du produit'); } catch (e: any) { toast(errText(e)); } }} />}
      {tool === 'fiche' && <Fiche p={p} shop={shop} fiche={fiche} setFiche={setFiche} tone={tone} setTone={setTone} gen={genFiche} hasKey={!!keys?.gemini} toast={toast} onCreated={(id: string) => setP((x) => ({ ...x, id }))} />}
      {tool === 'media' && <Media p={p} kw={kw} pex={pex} gen={genMedia} keys={keys} toast={toast} />}
      {tool === 'video' && <Video p={p} video={video} gen={genVideo} hasKey={!!keys?.gemini} toast={toast} />}
      {keySheet && <Keys shop={shop} toast={toast} onClose={() => { setKeySheet(false); loadKeys(); }} />}
    </div>
  );
}

function Posters({ p, shop, ai, aiBusy, aiRatio, setAiRatio, genAI, hasKey, toast, useAsPhoto, addToProduct }: any) {
  const [fmt, setFmt] = useState('4:5'); const [mode, setMode] = useState<'tpl' | 'ai'>('tpl');
  const [t, setT] = useState({ title: '', sub: '', cta: 'Commander · paiement à la livraison', points: 'Paiement à la livraison\nLivré en moins de 24 h à Bamako\nSatisfait ou remboursé', accent: shop.accent || '#169B45' });
  const refs = useRef<Record<string, HTMLCanvasElement | null>>({}); const [big, setBig] = useState<string | null>(null); const [aiBig, setAiBig] = useState<string | null>(null);
  useEffect(() => { setT((x) => ({ ...x, title: p.name || 'Votre produit', sub: p.notes || '' })); }, [p.name, p.notes]);
  useEffect(() => {
    let off = false;
    (async () => {
      await loadFonts(); const [img, logo] = await Promise.all([loadImage(p.image), loadImage(shop.logo_url || '')]); if (off) return;
      const o: PosterOpts = { img, logo, title: t.title || 'Votre produit', sub: t.sub, price: priceTxt(p.price) || '— F', old: p.old ? priceTxt(p.old) : '', badge: p.badge, cta: t.cta, points: t.points.split('\n').map((x) => x.trim()).filter(Boolean), accent: t.accent, shop: shop.name, promise: 'Livré en moins de 24 h · Paiement à la livraison' };
      TEMPLATES.forEach(([k]) => { const c = refs.current[k]; if (c) drawPoster(c, k, fmt, o); });
    })();
    return () => { off = true; };
  }, [p.image, p.price, p.old, p.badge, t, fmt, shop.logo_url, shop.name]);
  const dl = (k: string) => { const c = refs.current[k]; if (!c) return; try { c.toBlob((b) => { if (!b) return; save(URL.createObjectURL(b), (p.name || 'affiche').replace(/[^\w-]+/g, '-') + '-' + k + '-' + fmt.replace(':', 'x') + '.png'); }, 'image/png'); } catch { toast('Image du produit protégée : utilisez une photo ajoutée depuis votre téléphone.'); } };
  return (
    <section className="st-pane">
      <div className="st-sw"><button type="button" className={mode === 'tpl' ? 'on' : ''} onClick={() => setMode('tpl')}>Modèles instantanés <small>gratuit</small></button><button type="button" className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')}>Affiches créées par l’IA <small>≈ 25 F l’une</small></button></div>
      {mode === 'tpl' ? <div className="st-atelier">
        <div className="st-ctl">
          <label><span>Format</span><div className="st-fmt">{Object.entries(FORMATS).map(([k, v]) => <button key={k} type="button" className={fmt === k ? 'on' : ''} onClick={() => setFmt(k)} title={v[2]}>{k}<small>{v[2].split(' · ')[0]}</small></button>)}</div></label>
          <label><span>Titre</span><input value={t.title} maxLength={70} onChange={(e) => setT({ ...t, title: e.target.value })} /></label>
          <label><span>Sous-titre</span><input value={t.sub} maxLength={110} onChange={(e) => setT({ ...t, sub: e.target.value })} /></label>
          <label><span>Bouton (story)</span><input value={t.cta} maxLength={40} onChange={(e) => setT({ ...t, cta: e.target.value })} /></label>
          <label><span>Points forts (story, un par ligne)</span><textarea rows={3} value={t.points} onChange={(e) => setT({ ...t, points: e.target.value })} /></label>
          <label><span>Couleur</span><div className="st-col">{[shop.accent || '#169B45', '#0C0C0E', '#C93A0E', '#1D63C9', '#6B3FC4', '#D98E04'].map((c) => <button key={c} type="button" aria-label={c} className={t.accent === c ? 'on' : ''} style={{ background: c }} onClick={() => setT({ ...t, accent: c })} />)}<input type="color" value={t.accent} onChange={(e) => setT({ ...t, accent: e.target.value })} /></div></label>
        </div>
        <div className={'st-grid f' + fmt.replace(':', '')}>{TEMPLATES.map(([k, l]) => <figure key={k}><canvas ref={(el) => { refs.current[k] = el; }} onClick={() => setBig(k)} /><figcaption><span>{l}</span><button type="button" className="btn sm primary" onClick={() => dl(k)}>{Ic.download} PNG HD</button></figcaption></figure>)}</div>
      </div> : <div>
        {!hasKey && <p className="info-line t-warn">Ajoutez votre clé IA OpenRouter (bouton « Clés ») pour créer des affiches avec l’IA.</p>}
        <div className="st-styles">{AI_STYLES.map(([k, l, r]) => <button key={k} type="button" disabled={!!aiBusy || !hasKey} onClick={() => genAI(k, k === 'story' ? '9:16' : k === 'packshot' ? '1:1' : aiRatio)}>{aiBusy === k ? <i className="spin" /> : Ic.sparkles} {l}</button>)}</div>
        <div className="st-ratio">Format : {['1:1', '4:5', '16:9'].map((r) => <button key={r} type="button" className={aiRatio === r ? 'on' : ''} onClick={() => setAiRatio(r)}>{r}</button>)} <small className="muted">(la story est toujours en 9:16)</small></div>
        {aiBusy && <p className="muted">L’IA travaille… 10 à 30 secondes.</p>}
        <div className="st-ai">{ai.map((x: any, i: number) => <figure key={i}><img src={x.image} alt={'Affiche IA ' + x.style} onClick={() => setAiBig(x.image)} />
          <figcaption><button type="button" className="btn sm primary" onClick={() => save(x.image, (p.name || 'affiche') + '-ia-' + x.style + '.png')}>{Ic.download} Télécharger</button><button type="button" className="btn sm" onClick={() => useAsPhoto(x.image)}>Utiliser dans les modèles</button><button type="button" className="btn sm" onClick={() => addToProduct(x.image)}>+ Photos du produit</button></figcaption></figure>)}</div>
        <p className="muted" style={{ fontSize: 12.5 }}>Conseil : créez la photo sans texte, puis ajoutez le prix avec un modèle.</p>
      </div>}
      {aiBig && <Sheet title="Affiche IA" onClose={() => setAiBig(null)}><img className="st-big" src={aiBig} alt="" /><button type="button" className="btn primary wide" onClick={() => save(aiBig, (p.name || 'affiche') + '-ia.png')}>{Ic.download} Télécharger</button></Sheet>}
      {big && <Sheet title="Aperçu" onClose={() => setBig(null)}><img className="st-big" src={refs.current[big]?.toDataURL('image/png')} alt="" /><button type="button" className="btn primary wide" onClick={() => dl(big)}>{Ic.download} Télécharger en HD</button></Sheet>}
    </section>
  );
}

function Fiche({ p, shop, fiche, setFiche, tone, setTone, gen, hasKey, toast, onCreated }: any) {
  const [busy, setBusy] = useState(false);
  const run = async (t: string) => { setTone(t); setBusy(true); try { await gen(t); } catch (e: any) { toast(e.message); } setBusy(false); };
  const blocks = () => [{ type: 'benefits', items: fiche.benefits || [] }, { type: 'faq', items: (fiche.faq || []).map((x: any) => ({ q: x.q, a: x.a })) }];
  async function apply() {
    setBusy(true);
    try {
      if (p.id) { const { error } = await sb().from('products').update({ tagline: fiche.tagline, description: fiche.description, blocks: blocks() }).eq('id', p.id); if (error) throw error; toast('Fiche appliquée au produit'); }
      else {
        let url = ''; if (p.image?.startsWith('data:')) { const f = await dataUrlToFile(p.image, 'produit.jpg'); url = await uploadFile(sb(), shop.id, f, 'products'); } else if (p.image) url = p.image;
        const { data, error } = await sb().from('products').insert({ shop_id: shop.id, name: (fiche.name || p.name).slice(0, 80), tagline: fiche.tagline, description: fiche.description, price: fnum(p.price) || 1000, compare_price: fnum(p.old) || null, stock: 10, options: ['Standard'], images: url ? [url] : [], blocks: blocks(), active: false }).select().single();
        if (error) throw error; onCreated(data.id); toast('Produit créé en brouillon : complétez-le dans « Produits » puis mettez-le en ligne');
      }
    } catch (e: any) { toast(errText(e)); } setBusy(false);
  }
  const upd = (k: string, v: any) => setFiche({ ...fiche, [k]: v });
  return (
    <section className="st-pane">
      {!hasKey && <p className="info-line t-warn">Ajoutez votre clé IA OpenRouter (bouton « Clés ») pour écrire la fiche avec l’IA.</p>}
      <div className="st-tones">{[['classique', 'Classique', 'Clair et rassurant'], ['prestige', 'Prestige', 'Haut de gamme'], ['urgence', 'Urgence', 'Promo, stock limité']].map(([k, l, d]) => <button key={k} type="button" disabled={busy || !hasKey || !p.name} className={tone === k && fiche ? 'on' : ''} onClick={() => run(k)}><b>{l}</b><small>{d}</small></button>)}</div>
      {busy && <p className="muted">Écriture en cours…</p>}
      {fiche && <div className="st-fiche">
        <label><span>Nom</span><input value={fiche.name || ''} onChange={(e) => upd('name', e.target.value)} /></label>
        <label><span>Accroche</span><input value={fiche.tagline || ''} onChange={(e) => upd('tagline', e.target.value)} /></label>
        <label><span>Description</span><textarea rows={5} value={fiche.description || ''} onChange={(e) => upd('description', e.target.value)} /></label>
        <label><span>Avantages (un par ligne)</span><textarea rows={5} value={(fiche.benefits || []).join('\n')} onChange={(e) => upd('benefits', e.target.value.split('\n'))} /></label>
        <div><span className="st-lbl">Questions fréquentes</span>{(fiche.faq || []).map((x: any, i: number) => <details key={i} open={i === 0}><summary>{x.q}</summary><p>{x.a}</p></details>)}</div>
        {fiche.hooks?.length > 0 && <div><span className="st-lbl">Accroches pour vos pubs</span><div className="st-hooks">{fiche.hooks.map((h: string) => <button key={h} type="button" onClick={() => copy(h, toast, 'Accroche copiée')}>“{h}” <small>copier</small></button>)}</div></div>}
        <div className="st-row"><button type="button" className="btn primary" disabled={busy} onClick={apply}>{p.id ? '✓ Appliquer au produit' : '✓ Créer le produit (brouillon)'}</button><button type="button" className="btn" onClick={() => copy([fiche.name, fiche.tagline, '', fiche.description, '', ...(fiche.benefits || []).map((b: string) => '✓ ' + b)].join('\n'), toast, 'Fiche copiée')}>Copier le texte</button></div>
      </div>}
    </section>
  );
}

function Media({ p, kw, pex, gen, keys, toast }: any) {
  const [busy, setBusy] = useState(false);
  const q = encodeURIComponent; const fr = kw?.fr || p.name, en = kw?.en || p.name, zh = kw?.zh || '';
  const S: [string, string, string][] = [
    ['AliExpress', 'https://www.aliexpress.com/w/wholesale-' + q(en.replace(/\s+/g, '-')) + '.html', 'Photos et vidéos des vendeurs'], ['Alibaba', 'https://www.alibaba.com/trade/search?SearchText=' + q(en), 'Fabricants, photos HD'],
    ['1688', 'https://s.1688.com/selloffer/offer_search.htm?keywords=' + q(zh || en), 'Usines chinoises (mots en chinois)'], ['Amazon', 'https://www.amazon.fr/s?k=' + q(fr), 'Photos et avis clients'],
    ['Google Images', 'https://www.google.com/search?tbm=isch&tbs=isz:l&q=' + q(en), 'Grandes images'], ['Pinterest', 'https://www.pinterest.com/search/pins/?q=' + q(en), 'Idées de mise en scène']];
  const I: [string, string, string][] = [
    ['TikTok', 'https://www.tiktok.com/search?q=' + q(en), 'Vidéos qui marchent'], ['TikTok Creative Center', 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/fr', 'Meilleures pubs TikTok'],
    ['Bibliothèque pub Meta', 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=' + q(fr), 'Pubs Facebook en cours'], ['YouTube', 'https://www.youtube.com/results?search_query=' + q(en + ' review'), 'Tests et démonstrations'],
    ['Instagram', 'https://www.instagram.com/explore/search/keyword/?q=' + q(fr), 'Reels et photos'], ['Facebook Marketplace', 'https://www.facebook.com/marketplace/search/?query=' + q(fr), 'Concurrents et prix']];
  const run = async () => { setBusy(true); try { await gen(); } catch (e: any) { toast(e.message); } setBusy(false); };
  const dl = (u: string) => { location.href = '/api/studio/dl?u=' + q(u); };
  return (
    <section className="st-pane">
      <div className="st-row" style={{ justifyContent: 'space-between' }}><div>{kw ? <span className="muted">Mots-clés : <b>{kw.fr}</b> · <b>{kw.en}</b>{kw.zh ? <> · <b>{kw.zh}</b></> : null}</span> : <span className="muted">Recherche avec le nom du produit{keys?.gemini ? ' (l’IA peut trouver de meilleurs mots-clés)' : ''}.</span>}</div>
        <button type="button" className="btn primary" disabled={busy || !p.name} onClick={run}>{busy ? 'Recherche…' : (Ic.search + ' Chercher')}</button></div>
      <h3 className="st-h">Chez les fournisseurs <small>photos HD et vidéos du produit · astuce : sur l’appli AliExpress, cherchez avec votre photo {Ic.camera}</small></h3>
      <div className="st-links">{S.map(([n, u, d]) => <a key={n} href={u} target="_blank" rel="noopener"><b>{n}</b><small>{d}</small><span>↗</span></a>)}</div>
      <h3 className="st-h">Inspiration pubs et vidéos <small>pour voir ce qui marche et faire la vôtre</small></h3>
      <div className="st-links">{I.map(([n, u, d]) => <a key={n} href={u} target="_blank" rel="noopener"><b>{n}</b><small>{d}</small><span>↗</span></a>)}</div>
      <h3 className="st-h">Vraies photos et vidéos du produit sur le web <small>Google · pour vous inspirer. Dans vos pubs, utilisez vos propres vidéos.</small></h3>
      {!keys?.pexels ? <p className="info-line t-warn">Branchez Google (bouton « Clés », gratuit) pour voir ici les vraies photos et vidéos du produit.</p> : !pex ? <p className="muted">Touchez « Chercher ».</p> : <>
        <div className="st-media">{pex.photos.map((x: any, i: number) => <figure key={'p' + i}><img src={x.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />{x.w ? <span className="q">{x.w}×{x.h}</span> : null}<figcaption><small>{Ic.camera} {x.by}</small><a className="btn sm" href={x.page || x.full} target="_blank" rel="noopener">Voir ↗</a></figcaption></figure>)}</div>
        <div className="st-media" style={{ marginTop: 10 }}>{pex.videos.map((x: any, i: number) => <figure key={'v' + i}>{x.thumb ? <img src={x.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="st-vph">▶</div>}<span className="q">▶ {x.dur || 'vidéo'}</span><figcaption><small>{Ic.clapperboard} {x.by}</small><a className="btn sm" href={x.url} target="_blank" rel="noopener">Regarder ↗</a></figcaption></figure>)}</div></>}
    </section>
  );
}

function Video({ p, video, gen, hasKey, toast }: any) {
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await gen(); } catch (e: any) { toast(e.message); } setBusy(false); };
  const text = video ? [(Ic.clapperboard + ' ') + video.concept, 'Durée : ' + video.duration, '', 'ACCROCHE (0-3 s) : ' + video.hook, '', ...(video.shots || []).map((s: any) => s.t + ' · ' + s.plan + (s.texte ? '\n   Texte : ' + s.texte : '') + (s.voix ? '\n   Voix : ' + s.voix : '')), '', 'FIN : ' + video.cta, 'Musique : ' + video.music].join('\n') : '';
  return (
    <section className="st-pane">
      {!hasKey && <p className="info-line t-warn">Ajoutez votre clé IA OpenRouter (bouton « Clés ») pour recevoir une idée de vidéo.</p>}
      <div className="st-row"><button type="button" className="btn primary" disabled={busy || !hasKey || !p.name} onClick={run}>{busy ? 'Réflexion…' : video ? (Ic.repeat + ' Une autre idée') : (Ic.clapperboard + ' Imaginer ma vidéo de pub')}</button>{video && <button type="button" className="btn" onClick={() => copy(text, toast, 'Script copié')}>Copier le script</button>}</div>
      {video && <div className="st-video">
        <div className="st-concept"><b>{video.concept}</b><span>{video.duration} · {Ic.music} {video.music}</span></div>
        <div className="st-hook"><small>Les 3 premières secondes</small>{video.hook}</div>
        <ol className="st-shots">{(video.shots || []).map((s: any, i: number) => <li key={i}><span className="t">{s.t}</span><div><b>{s.plan}</b>{s.texte && <p>🅃 {s.texte}</p>}{s.voix && <p>{Ic.mic} {s.voix}</p>}</div></li>)}</ol>
        <div className="st-hook cta"><small>Fin de la vidéo</small>{video.cta}</div>
        {video.tips?.length > 0 && <ul className="st-tips">{video.tips.map((t: string) => <li key={t}>{Ic.lightbulb} {t}</li>)}</ul>}
        {video.hooks?.length > 0 && <div className="st-hooks">{video.hooks.map((h: string) => <button key={h} type="button" onClick={() => copy(h, toast, 'Accroche copiée')}>“{h}” <small>copier</small></button>)}</div>}
      </div>}
    </section>
  );
}

function Keys({ shop, toast, onClose }: any) {
  const [g, setG] = useState(''); const [x, setX] = useState(''); const [busy, setBusy] = useState(false);
  async function saveKeys() {
    const patch: any = {}; if (g.trim()) patch.gemini_key = g.trim(); if (x.trim()) patch.serper_key = x.trim();
    if (!Object.keys(patch).length) return onClose();
    setBusy(true); const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, ...patch }, { onConflict: 'shop_id' }); setBusy(false);
    if (error) return toast(/serper_key/.test(error.message) ? 'Lancez d’abord le script Supabase à jour.' : errText(error)); toast('Clés enregistrées'); onClose();
  }
  return (
    <Sheet title="Clés" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>Clés visibles par vous seul. Case vide = clé inchangée.</p>
      <div className="st-key"><b>1. IA · OpenRouter</b> <small>affiches et photos pro, fiches produits, idées de vidéo, veille</small>
        <ol><li>Ouvrez <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">openrouter.ai/settings/keys</a> (connexion avec Google).</li><li>« Create key », mettez une limite de crédit, copiez la clé (sk-or-…).</li><li>Rechargez quelques dollars sur <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener">openrouter.ai/settings/credits</a> : une image coûte environ 25 F, un texte presque rien.</li></ol>
        <input className="input" type="password" placeholder="Clé OpenRouter (sk-or-…)" value={g} onChange={(e) => setG(e.target.value)} autoComplete="off" /></div>
      <div className="st-key"><b>2. Google · Serper</b> <small>vraies photos et vidéos des produits, annonces locales</small>
        <ol><li>Ouvrez <a href="https://serper.dev" target="_blank" rel="noopener">serper.dev</a> → « Sign up » avec Google (sans carte).</li><li>Menu « API Key » → copiez la clé. 2 500 recherches gratuites.</li></ol>
        <input className="input" type="password" placeholder="Clé Serper" value={x} onChange={(e) => setX(e.target.value)} autoComplete="off" /></div>
      <button type="button" className="btn primary wide" disabled={busy} onClick={saveKeys}>Enregistrer</button>
    </Sheet>
  );
}
