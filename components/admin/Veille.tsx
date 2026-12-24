'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, errText } from '@/lib/format';
import { Sheet, copy, fullDate, uploadFile } from './ui';
import { FW_MALI } from '@/lib/forwarders';

// Veille produits : radar des tendances (ce qui se vend en ce moment) + dossier produit 360° (marché par pays,
// concurrence locale, fournisseurs Alibaba, transport, prix de revient, pub, plan d'action) + carnet des transitaires.

type Item = { id: string; kind: 'radar' | 'dossier' | 'question'; name: string; zone: string | null; country: string | null; score: number | null; status: string; saved: boolean; data: any; sources: { title: string; url: string }[]; created_at: string; updated_at: string };
type Fw = { id?: string; name: string; country: string; city?: string | null; phone?: string | null; whatsapp?: string | null; email?: string | null; website?: string | null; china_office?: string | null; air_kg?: number | null; sea_cbm?: number | null; air_days?: string | null; sea_days?: string | null; sensitive?: boolean; door?: boolean; rating?: number | null; verified?: boolean; source?: string | null; notes?: string | null; seniority?: string | null; base?: string | null; checks?: { phone: boolean; whatsapp: boolean; site: string | null; source: string | null }; trust?: string };

export const ZONES: { k: string; l: string; c: [string, string, string?][] }[] = [
  { k: 'fr', l: 'Afrique francophone', c: [['Mali', 'ML'], ['Côte d’Ivoire', 'CI', 'jumia.ci'], ['Sénégal', 'SN', 'jumia.sn'], ['Burkina Faso', 'BF'], ['Guinée', 'GN'], ['Niger', 'NE'], ['Cameroun', 'CM'], ['Bénin', 'BJ'], ['Togo', 'TG'], ['Gabon', 'GA'], ['RD Congo', 'CD'], ['Maroc', 'MA', 'jumia.ma'], ['Tunisie', 'TN', 'jumia.com.tn']] },
  { k: 'en', l: 'Afrique anglophone', c: [['Nigeria', 'NG', 'jumia.com.ng'], ['Ghana', 'GH', 'jumia.com.gh'], ['Kenya', 'KE', 'jumia.co.ke'], ['Afrique du Sud', 'ZA'], ['Ouganda', 'UG', 'jumia.ug'], ['Gambie', 'GM'], ['Sierra Leone', 'SL'], ['Liberia', 'LR'], ['Tanzanie', 'TZ'], ['Rwanda', 'RW']] },
  { k: 'eu', l: 'Europe et Canada', c: [['France', 'FR'], ['Belgique', 'BE'], ['Suisse', 'CH'], ['Canada', 'CA']] },
  { k: 'gulf', l: 'Golfe', c: [['Émirats arabes unis', 'AE'], ['Arabie saoudite', 'SA'], ['Qatar', 'QA']] },
];
const ALLC = ZONES.flatMap((z) => z.c.map((c) => ({ name: c[0], iso: c[1], jumia: c[2], zone: z.l })));
const CATS = ['Toutes', 'Maison et rangement', 'Cuisine', 'Beauté et soins', 'Bien-être et sport', 'Électronique et gadgets', 'Téléphone et accessoires', 'Auto et moto', 'Bébé et enfants', 'Mode et accessoires', 'Outils et bricolage', 'Bureau et école', 'Énergie solaire', 'Animaux'];
const STATUS: [string, string, string][] = [['nouveau', 'Nouveau', 'mute'], ['suivi', 'Suivi', 'info'], ['go', 'Go', 'ok'], ['test', 'En test', 'vio'], ['gagnant', 'Gagnant', 'ok'], ['abandonne', 'Abandonné', 'bad']];
const ERR: Record<string, string> = { NO_GEMINI_KEY: 'Ajoutez votre clé Gemini pour lancer la veille.', NOT_CONNECTED: 'Ajoutez votre clé Gemini pour lancer la veille.', AI_ERROR: 'L’IA ne répond pas pour le moment. Réessayez dans un instant.', NO_PRODUCT: 'Donnez au moins un nom, un lien ou une photo.', BAD_URL: 'Collez un lien Alibaba, 1688, AliExpress, Made-in-China, Global Sources ou DHgate.', DB_ERROR: 'Enregistrement impossible. Lancez le script Supabase à jour.', NO_QUESTION: 'Écrivez une question un peu plus précise.',
  OR_KEY_INVALID: 'OpenRouter refuse votre clé. Recréez-la sur openrouter.ai/settings/keys (« Create key ») et recollez-la ici.',
  OR_CREDIT: 'Votre crédit OpenRouter est épuisé. Rechargez sur openrouter.ai/settings/credits (5 $ suffisent pour longtemps), puis réessayez.',
  GEMINI_KEY_INVALID: 'Google refuse votre clé Gemini. Recréez-la sur aistudio.google.com/apikey (« Create API key ») et recollez-la ici.',
  GEMINI_QUOTA_MIN: 'Trop de demandes à Gemini en une minute (limite gratuite). Attendez 1 à 2 minutes puis réessayez.',
  GEMINI_NO_FREE: 'Votre compte Google gratuit n’a pas accès à cette fonction de Gemini (quota gratuit à 0). Activez la facturation sur aistudio.google.com → « Get API key » → « Set up billing ». Les premiers usages restent très peu chers.',
  GEMINI_QUOTA: 'Quota gratuit de Gemini atteint. Réessayez dans une heure ou demain, ou activez la facturation sur aistudio.google.com.',
  GEMINI_BILLING: 'Votre compte Google n’a pas accès à cette fonction de Gemini. Sur aistudio.google.com, ouvrez « Billing » et activez la facturation (le gratuit reste gratuit tant que vous restez sous les limites).',
  GEMINI_BUSY: 'Gemini est surchargé en ce moment. Réessayez dans quelques minutes.',
  AI_TIMEOUT: 'La recherche a pris trop de temps. Réessayez en choisissant une catégorie précise (plus rapide).',
  TIMEOUT: 'Le serveur a mis trop de temps à répondre. Réessayez en choisissant une catégorie précise.' };

async function api(body: any) {
  const { data } = await sb().auth.getSession();
  const r = await fetch('/api/veille', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: r.status === 504 || r.status === 408 ? 'TIMEOUT' : 'AI_ERROR', detail: 'Réponse du serveur : ' + r.status }));
  if (!r.ok || j.error) {
    // Pour une erreur inconnue, on montre le vrai message de Google : il dit quoi faire.
    if (j.error === 'AI_ERROR' && j.detail) throw new Error('Gemini : ' + j.detail);
    throw new Error((ERR[j.error] || j.detail || 'Erreur') + (/^GEMINI_(QUOTA|NO_FREE|BILLING)/.test(j.error || '') && j.detail ? ' — Google : « ' + String(j.detail).slice(0, 160) + ' »' : ''));
  }
  return j;
}
const enc = encodeURIComponent;
const L = {
  tiktok: (q: string) => 'https://www.tiktok.com/search?q=' + enc(q),
  meta: (q: string, iso = 'ALL') => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${iso}&q=${enc(q)}&search_type=keyword_unordered&media_type=all`,
  fb: (q: string) => 'https://www.facebook.com/search/top?q=' + enc(q),
  alibaba: (q: string) => 'https://www.alibaba.com/trade/search?SearchText=' + enc(q),
  ali: (q: string) => 'https://www.aliexpress.com/w/wholesale-' + enc(q.replace(/\s+/g, '-')) + '.html',
  google: (q: string) => 'https://www.google.com/search?q=' + enc(q),
  jumia: (d: string, q: string) => `https://www.${d}/catalog/?q=${enc(q)}`,
  cc: 'https://ads.tiktok.com/business/creativecenter/top-products/pc/fr',
};
// Chercher partout : liens directs vers les recherches de chaque plateforme, adaptés au pays.
const JIJI: Record<string, string> = { NG: 'jiji.ng', GH: 'jiji.com.gh', KE: 'jiji.co.ke', UG: 'jiji.ug', TZ: 'jiji.co.tz' };
const site = (d: string, q: string) => L.google('site:' + d + ' ' + q);
type Cn = { name: string; iso: string; jumia?: string };
function everywhere(q: string, fr: string, C: Cn, zh?: string): [string, [string, string][]][] {
  const tag = (fr || q).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const africa: [string, string][] = [
    ['Pubs Facebook · ' + C.name, L.meta(fr, C.iso)], ['Facebook (pages, groupes)', L.fb(fr + ' ' + C.name)], ['TikTok · ' + C.name, L.tiktok(fr + ' ' + C.name)],
    ...(C.jumia ? [['Jumia · ' + C.name, L.jumia(C.jumia, fr)] as [string, string]] : [['Jumia Côte d’Ivoire', L.jumia('jumia.ci', fr)], ['Jumia Sénégal', L.jumia('jumia.sn', fr)]] as [string, string][]),
    ['Coin Afrique', site('coinafrique.com', fr + ' ' + C.name)],
    JIJI[C.iso] ? ['Jiji', 'https://' + JIJI[C.iso] + '/search?query=' + enc(q)] : ['Jiji (Afrique)', site('jiji.ng', q)],
    ['Telegram (chaînes)', site('t.me', fr + ' ' + C.name)], ['WhatsApp (chaînes)', site('whatsapp.com/channel', fr)],
    ['Google Trends · ' + C.name, 'https://trends.google.com/trends/explore?date=today%203-m&geo=' + C.iso + '&q=' + enc(fr)],
    ['Presse et blogs', L.google(fr + ' ' + C.name + ' prix')],
  ];
  const social: [string, string][] = [
    ['TikTok (monde)', L.tiktok(q)], ['TikTok Creative Center', L.cc], ['Pubs Facebook (monde)', L.meta(q, 'ALL')], ['Instagram', 'https://www.instagram.com/explore/tags/' + enc(tag) + '/'],
    ['YouTube Shorts', 'https://www.youtube.com/results?search_query=' + enc(q + ' #shorts')], ['Pinterest', 'https://www.pinterest.com/search/pins/?q=' + enc(q)], ['Snapchat', site('snapchat.com', q)],
    ['X (Twitter)', 'https://x.com/search?q=' + enc(q) + '&f=live'], ['Reddit', 'https://www.reddit.com/search/?q=' + enc(q)],
  ];
  const shops: [string, string][] = [['Amazon', 'https://www.amazon.com/s?k=' + enc(q)], ['AliExpress', L.ali(q)], ['Temu', 'https://www.temu.com/search_result.html?search_key=' + enc(q)], ['Shein', site('shein.com', q)], ['Google Shopping', 'https://www.google.com/search?tbm=shop&q=' + enc(q)]];
  const sup: [string, string][] = [['Alibaba', L.alibaba(q)], ...(zh ? [['1688 (Chine)', site('1688.com', zh)] as [string, string]] : []), ['Made-in-China', site('made-in-china.com', q)], ['DHgate', 'https://www.dhgate.com/wholesale/search.do?searchkey=' + enc(q)]];
  return [['Afrique', africa], ['Réseaux sociaux', social], ['Boutiques du monde', shops], ['Fournisseurs', sup]];
}
// Une preuve, avec son état de vérification (fait côté serveur avant l'affichage).
const VMARK: Record<string, [string, string]> = { source: ['✓ source vérifiée', 'ok'], ok: ['✓ lien vérifié', 'ok'], 'non vérifié': ['non vérifié', 'mute'], 'sans lien': ['sans lien', 'mute'] };
function Proofs({ list, big, k = 'proof' }: { list: any[]; big?: boolean; k?: string }) {
  return <ul className={'vl-seen' + (big ? ' big' : '')}>{list.map((x: any, i: number) => { const m = x.v ? VMARK[x.v] : null; const body = <><b>{x.platform}</b><span>{x[k]}</span>{m && <em className={'vl-v ' + m[1]}>{m[0]}</em>}</>;
    return <li key={i}>{x.url ? <a href={x.url} target="_blank" rel="noopener">{body} ↗</a> : body}</li>; })}</ul>;
}
function Reliab({ d }: { d: any }) {
  if (!d?.reliability) return null; const n = d.proofs_ok || 0;
  return <span className={'vl-pill ' + (d.reliability === 'forte' ? 'ok' : d.reliability === 'moyenne' ? 'warn' : 'bad')} title="Preuves dont le lien a été vérifié automatiquement (page citée par Google ou page qui répond)">Fiabilité {d.reliability} · {n} preuve{n > 1 ? 's' : ''} vérifiée{n > 1 ? 's' : ''}</span>;
}
function Everywhere({ q, fr, zh, C, open }: { q: string; fr: string; zh?: string; C: Cn; open?: boolean }) {
  const g = everywhere(q, fr, C, zh); const n = g.reduce((a, x) => a + x[1].length, 0);
  return <details className="vl-every" open={open}><summary>🌍 Chercher partout <small>{n} sites</small></summary>
    {g.map(([t, l]) => <div key={t} className="vl-eg"><b>{t}</b><div>{l.map(([k, u]) => <a key={k} href={u} target="_blank" rel="noopener">{k} ↗</a>)}</div></div>)}
  </details>;
}
const tone = (s: number | null | undefined) => (s == null ? 'mute' : s >= 75 ? 'ok' : s >= 55 ? 'warn' : 'bad');
const lvl = (v: string) => (/(forte|élevé|courant)/i.test(v || '') ? 'bad' : /(moyen)/i.test(v || '') ? 'warn' : 'ok');
const lvlInv = (v: string) => (/(forte)/i.test(v || '') ? 'ok' : /(moyen)/i.test(v || '') ? 'warn' : 'bad');
const arr = (x: any) => (Array.isArray(x) ? x : []);
const usd = (x: any) => (Number(x) ? Number(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $' : '—');

export default function Veille({ shop, toast, onGo }: { shop: any; toast: (m: string) => void; onGo: (t: string) => void }) {
  const [tab, setTab] = useState<'radar' | 'ask' | 'dossiers' | 'carnet'>('radar');
  const [zone, setZone] = useState('fr'); const [country, setCountry] = useState('Mali');
  const [cat, setCat] = useState('Toutes'); const [prefs, setPrefs] = useState<{ usd: number; budget: number; air?: number; cpa?: number }>({ usd: 600, budget: 300000, air: 10000, cpa: 2500 });
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [items, setItems] = useState<Item[] | null>(null); const [fws, setFws] = useState<Fw[]>([]);
  const [busy, setBusy] = useState(''); const [open, setOpen] = useState<Item | null>(null);
  const [ask, setAsk] = useState<{ name?: string; image?: any } | null>(null); const [keySheet, setKeySheet] = useState(false);
  const [sort, setSort] = useState<'score' | 'marge' | 'hausse'>('score'); const [calm, setCalm] = useState(false);

  const load = useCallback(async () => {
    const [{ data: it, error }, { data: fw }, { data: ig }] = await Promise.all([
      sb().from('veille_items').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(300),
      sb().from('forwarders').select('*').eq('shop_id', shop.id).order('verified', { ascending: false }).order('name'),
      sb().from('shop_integrations').select('gemini_key,veille_prefs').eq('shop_id', shop.id).maybeSingle(),
    ]);
    if (error) { toast(errText(error)); setItems([]); } else setItems((it || []) as Item[]);
    setFws((fw || []) as Fw[]); setHasKey(!!ig?.gemini_key);
    const vp = (ig as any)?.veille_prefs || {};
    setPrefs({ usd: Number(vp.usd) || 600, budget: Number(vp.budget) || 300000, air: Number(vp.air) || 10000, cpa: vp.cpa != null ? Number(vp.cpa) : 2500 });
    if (vp.country && ALLC.some((c) => c.name === vp.country)) { setCountry(vp.country); setZone(ZONES.find((z) => z.c.some((c) => c[0] === vp.country))!.k); }
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  const savePrefs = async (p: any) => { await sb().from('shop_integrations').upsert({ shop_id: shop.id, veille_prefs: { usd: prefs.usd, budget: prefs.budget, air: prefs.air, cpa: prefs.cpa, country, ...p } }, { onConflict: 'shop_id' }); };
  const pickCountry = (c: string) => { setCountry(c); savePrefs({ country: c }); };

  const all = items || [];
  const radarAll = all.filter((i) => i.kind === 'radar' && i.country === country);
  const lastBatch = radarAll[0]?.created_at;
  const radar = useMemo(() => {
    let x = radarAll.filter((i) => !lastBatch || Math.abs(+new Date(i.created_at) - +new Date(lastBatch)) < 120000 || i.saved);
    if (cat !== 'Toutes') x = x.filter((i) => (i.data?.category || '').toLowerCase().includes(cat.split(' ')[0].toLowerCase()));
    if (calm) x = x.filter((i) => i.data?.saturation !== 'forte');
    return [...x].sort((a, b) => sort === 'marge' ? (b.data?.margin_fcfa || 0) - (a.data?.margin_fcfa || 0) : sort === 'hausse' ? (b.data?.trend === 'hausse' ? 1 : 0) - (a.data?.trend === 'hausse' ? 1 : 0) || (b.score || 0) - (a.score || 0) : (b.score || 0) - (a.score || 0));
  }, [radarAll, lastBatch, cat, calm, sort]);
  const season = radar[0]?.data?.season || radarAll[0]?.data?.season || [];
  const dossiers = all.filter((i) => (i.kind === 'dossier' || i.saved) && i.kind !== 'question');
  const questions = all.filter((i) => i.kind === 'question');
  const zoneObj = ZONES.find((z) => z.k === zone)!; const C = ALLC.find((c) => c.name === country) || ALLC[0];

  async function runRadar() {
    if (!hasKey) return setKeySheet(true);
    setBusy('radar');
    try { const j = await api({ action: 'radar', shop: shop.id, zone: zoneObj.l, country, category: cat === 'Toutes' ? '' : cat, budget: prefs.budget, usd: prefs.usd, air_kg: prefs.air, cpa: prefs.cpa }); await load(); toast(j.partial ? 'Radar à jour, mais la recherche « ' + j.partial + ' » n’a pas répondu : relancez dans quelques minutes pour l’avoir aussi.' : 'Radar à jour : marges recalculées et liens vérifiés'); }
    catch (e: any) { toast(e.message); }
    setBusy('');
  }
  async function patch(it: Item, p: Partial<Item>) {
    const { data, error } = await sb().from('veille_items').update({ ...p, updated_at: new Date().toISOString() }).eq('id', it.id).select().single();
    if (error) return toast(errText(error));
    setItems((l) => (l || []).map((x) => (x.id === it.id ? (data as Item) : x))); if (open?.id === it.id) setOpen(data as Item);
  }
  async function remove(it: Item) {
    const { error } = await sb().from('veille_items').delete().eq('id', it.id); if (error) return toast(errText(error));
    setItems((l) => (l || []).filter((x) => x.id !== it.id)); setOpen(null); toast('Supprimé');
  }

  if (open) return <Dossier it={open} shop={shop} toast={toast} prefs={prefs} fws={fws} onBack={() => setOpen(null)} onPatch={(p) => patch(open, p)} onRemove={() => remove(open)} onGo={onGo} onAnalyze={(n, im) => setAsk({ name: n, image: im })} />;

  return (
    <div className="vl">
      <header className="vl-top">
        <div className="vl-tabs" role="tablist" aria-label="Veille">
          {([['radar', 'Radar des tendances'], ['ask', 'Question libre'], ['dossiers', 'Mes dossiers'], ['carnet', 'Transitaires']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'dossiers' && dossiers.length > 0 && <small>{dossiers.length}</small>}{k === 'carnet' && fws.length > 0 && <small>{fws.length}</small>}</button>))}
        </div>
        <button type="button" className="vl-btn ink" onClick={() => setAsk({})}><Ic n="spark" /> Analyser un produit</button>
      </header>

      {hasKey === false && <div className="vl-key"><Ic n="key" /><div><b>Branchez l’IA pour lancer la veille</b><span>Une clé Gemini gratuite suffit (aistudio.google.com/apikey). Elle sert aussi au Studio IA.</span></div><button type="button" className="vl-btn lime" onClick={() => setKeySheet(true)}>Ajouter ma clé</button></div>}

      {tab === 'radar' && <>
        <section className="vl-market">
          <div className="vl-zones" role="group" aria-label="Zone">{ZONES.map((z) => <button key={z.k} type="button" className={zone === z.k ? 'on' : ''} onClick={() => { setZone(z.k); pickCountry(z.c[0][0]); }}>{z.l}</button>)}</div>
          <div className="vl-mrow">
            <label className="vl-f"><span>Pays de vente</span><select value={country} onChange={(e) => pickCountry(e.target.value)}>{zoneObj.c.map((c) => <option key={c[0]}>{c[0]}</option>)}</select></label>
            <label className="vl-f"><span>Catégorie</span><select value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="vl-f"><span>Budget stock (F)</span><input inputMode="numeric" value={num(prefs.budget)} onChange={(e) => setPrefs({ ...prefs, budget: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>1 $ =</span><input inputMode="numeric" value={prefs.usd} onChange={(e) => setPrefs({ ...prefs, usd: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>Avion F/kg</span><input inputMode="numeric" value={num(prefs.air || 0)} onChange={(e) => setPrefs({ ...prefs, air: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>Pub / vente</span><input inputMode="numeric" value={num(prefs.cpa || 0)} onChange={(e) => setPrefs({ ...prefs, cpa: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <button type="button" className="vl-btn lime big" disabled={busy === 'radar'} onClick={runRadar}>{busy === 'radar' ? <><i className="vl-spin" /> Recherche en cours…</> : <><Ic n="radar" /> Actualiser le radar</>}</button>
          </div>
          <p className="vl-mute">{lastBatch ? <>Dernière recherche : {fullDate(lastBatch)} · {radarAll.length} produits suivis pour {country}</> : <>Aucune recherche pour {country}. Lancez le radar : l’IA cherche sur le web ce qui se vend en ce moment et le note pour ce pays.</>}</p>
        </section>

        {busy === 'radar' && <Progress steps={['TikTok, Instagram, YouTube, Pinterest, Reddit : ce qui buzze dans le monde', 'Pubs Facebook qui tournent, Amazon, AliExpress, Temu', 'Afrique : pages et groupes Facebook, TikTok, Jumia, Jiji, Coin Afrique, Telegram', 'Concurrence et prix au ' + country, 'Fusion des deux recherches, marges et notes']} />}

        {season.length > 0 && <div className="vl-season">{season.map((s: any, i: number) => <div key={i}><Ic n="cal" /><b>{s.label}</b><span>{s.when}</span><p>{s.tip}</p></div>)}</div>}

        {radarAll.length > 0 && <div className="vl-filters">
          <div className="vl-seg">{([['score', 'Meilleure note'], ['marge', 'Plus grosse marge'], ['hausse', 'En hausse']] as const).map(([k, l]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</div>
          <label className="vl-tg"><input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} /> Peu de concurrence au {country}</label>
          <a className="vl-ln" href={L.cc} target="_blank" rel="noopener">TikTok Creative Center ↗</a>
          <a className="vl-ln" href={L.meta('livraison gratuite paiement à la livraison', C.iso)} target="_blank" rel="noopener">Pubs actives au {country} ↗</a>
        </div>}

        {items === null ? <div className="cp-skel" style={{ height: 320 }} /> : !radar.length && busy !== 'radar' ? (
          <div className="vl-empty"><Ic n="radar" /><b>Le radar est vide pour {country}</b><span>Cliquez sur « Actualiser le radar » : deux recherches en même temps, l’une sur les réseaux et boutiques du monde entier, l’autre sur les réseaux et marketplaces africains. Les produits vus des deux côtés passent en tête.</span></div>
        ) : (
          <div className="vl-grid">{radar.map((it) => <RadarCard key={it.id} it={it} C={C} onSave={() => patch(it, { saved: !it.saved, status: it.saved ? 'nouveau' : 'suivi' })} onAnalyze={() => setAsk({ name: it.name, image: it.data?.image })} />)}</div>
        )}
      </>}

      {tab === 'ask' && <Questions shop={shop} toast={toast} country={country} C={C} zone={zoneObj.l} prefs={prefs} hasKey={!!hasKey} onKey={() => setKeySheet(true)} list={questions} onAdd={(it) => setItems((l) => [it, ...(l || []).filter((x) => x.id !== it.id)])} onRemove={remove} />}
      {tab === 'dossiers' && <Dossiers list={dossiers} onOpen={setOpen} onNew={() => setAsk({})} />}
      {tab === 'carnet' && <Carnet shop={shop} toast={toast} list={fws} country={country} hasKey={!!hasKey} onKey={() => setKeySheet(true)} reload={load} />}

      {ask && <Analyze shop={shop} toast={toast} init={ask.name || ''} initImage={ask.image} country={country} zone={zoneObj.l} prefs={prefs} hasKey={!!hasKey} onKey={() => { setAsk(null); setKeySheet(true); }} onClose={() => setAsk(null)} onDone={(it) => { setAsk(null); setItems((l) => [it, ...(l || [])]); setOpen(it); }} />}
      {keySheet && <KeySheet shop={shop} toast={toast} onClose={() => setKeySheet(false)} onSaved={() => { setKeySheet(false); setHasKey(true); }} />}
    </div>
  );
}

function RadarCard({ it, C, onSave, onAnalyze }: { it: Item; C: Cn; onSave: () => void; onAnalyze: () => void }) {
  const d = it.data || {}; const q = d.keywords_en || it.name; const seen = arr(d.seen_on);
  return (
    <article className={'vl-card' + (d.cross ? ' vl-cross' : '')}>
      <div className="vl-ch"><span className="vl-cat">{d.category || 'Produit'}</span>{d.trend === 'hausse' ? <span className="vl-pill ok">↑ En hausse</span> : d.trend === 'baisse' ? <span className="vl-pill bad">↓ En baisse</span> : <span className="vl-pill mute">Stable</span>}
        <button type="button" className={'vl-star' + (it.saved ? ' on' : '')} onClick={onSave} aria-pressed={it.saved} aria-label={it.saved ? 'Ne plus suivre' : 'Suivre ce produit'}><Ic n="star" /></button></div>
      {d.cross ? <span className="vl-lens lx">🌍 Signal croisé : buzz mondial et ventes en Afrique</span> : arr(d.lenses)[0] === 'afrique' ? <span className="vl-lens la">Vu en Afrique</span> : arr(d.lenses)[0] === 'monde' ? <span className="vl-lens lw">Tendance mondiale</span> : null}
      <div className="vl-ct"><Thumb img={d.image} name={it.name} cat={d.category} size={60} /><div className="tt"><h3>{it.name}</h3><span className={'vl-sat t-' + lvl(d.saturation)}>Concurrence {d.saturation || '—'} au {it.country}</span></div><Ring v={it.score} size={50} /></div>
      <p className="vl-why">{d.why}</p>
      <div className="vl-kv">
        <div><span>Achat</span><b>{usd(d.buy_usd)}</b></div>
        <div><span>Vente conseillée</span><b>{d.sell_fcfa ? num(d.sell_fcfa) + ' F' : '—'}</b></div>
        <div className="m" title={d.calc ? `Calcul : ${num(d.sell_fcfa)} F de vente − ${num(d.calc.buy)} F d’achat (1 $ = ${d.calc.usd} F) − ${num(d.calc.ship)} F d’avion (${num(d.calc.air)} F/kg) − ${num(d.calc.pub)} F de pub − ${num(d.calc.liv)} F de livraison` : 'Estimation de l’IA'}><span>Marge / pièce{d.calc ? ' (calculée)' : ''}</span><b className={d.margin_fcfa != null && d.margin_fcfa < 1000 ? 't-bad' : ''}>{d.margin_fcfa != null ? '≈ ' + num(d.margin_fcfa) + ' F' : '—'}</b></div>
      </div>
      {seen.length > 0 ? <><Reliab d={d} /><Proofs list={seen} /></>
        : arr(d.signals).length > 0 && <ul className="vl-sig">{arr(d.signals).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
      <div className="vl-tags">{arr(d.platforms).map((p: string) => <span key={p} className={'vl-plat p-' + p.toLowerCase()}>Pub : {p}</span>)}{d.battery && <span className="vl-pill warn">Batterie</span>}{d.fragile && <span className="vl-pill warn">Fragile</span>}</div>
      <Everywhere q={q} fr={it.name} zh={d.keywords_zh} C={C} />
      <div className="vl-cf">
        <div className="vl-links"><a href={L.tiktok(q)} target="_blank" rel="noopener">TikTok</a><a href={L.meta(it.name, C.iso)} target="_blank" rel="noopener">Pubs FB</a><a href={L.alibaba(q)} target="_blank" rel="noopener">Alibaba</a>{C.jumia && <a href={L.jumia(C.jumia, it.name)} target="_blank" rel="noopener">Jumia</a>}</div>
        <button type="button" className="vl-btn ink sm" onClick={onAnalyze}>Analyser à fond</button>
      </div>
    </article>
  );
}

/* ===================== Question libre ===================== */
function Questions({ shop, toast, country, C, zone, prefs, hasKey, onKey, list, onAdd, onRemove }: { shop: any; toast: (m: string) => void; country: string; C: Cn; zone: string; prefs: { usd: number; budget: number }; hasKey: boolean; onKey: () => void; list: Item[]; onAdd: (i: Item) => void; onRemove: (i: Item) => void }) {
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false); const [cur, setCur] = useState<Item | null>(null);
  const IDEAS = [
    `Quels produits se vendent le mieux en ce moment au ${country} sur TikTok et Facebook ?`,
    `Quels produits préparer pour la prochaine fête ou saison au ${country} ?`,
    `Quel est le prix moyen d’un ventilateur rechargeable au ${country}, en ligne et au marché ?`,
    `Qui sont les plus gros vendeurs en ligne de gadgets au ${country}, et comment font-ils leur pub ?`,
    `Quelles taxes et quels papiers pour importer des produits de Chine au ${country} ?`,
    `Quels produits viraux sur TikTok dans le monde ne sont pas encore vendus en Afrique de l’Ouest ?`,
  ];
  async function go(text = q) {
    if (!hasKey) return onKey();
    if (text.trim().length < 6) return toast('Écrivez une question un peu plus précise.');
    setQ(text); setBusy(true); setCur(null);
    try { const j = await api({ action: 'ask', shop: shop.id, question: text.trim(), country, zone, budget: prefs.budget, usd: prefs.usd }); setCur(j.item); if (!j.unsaved) onAdd(j.item); else toast('Réponse prête (non enregistrée : relancez le script Supabase à jour pour garder l’historique)'); }
    catch (e: any) { toast(e.message); }
    setBusy(false);
  }
  if (cur) return <Answer it={cur} C={C} toast={toast} onBack={() => setCur(null)} onAgain={() => go(cur.data?.question || q)} onRemove={cur.id.startsWith('tmp-') ? undefined : () => { onRemove(cur); setCur(null); }} />;
  return <section className="vl-ask">
    <div className="vl-askbox">
      <h3>Posez n’importe quelle question</h3>
      <p className="vl-mute">L’IA cherche la réponse sur Google, la presse, TikTok, Facebook, Instagram, YouTube, Pinterest, Snapchat, X, Reddit, Telegram, Amazon, AliExpress, Alibaba, Temu, Jumia, Jiji, Coin Afrique, Expat-Dakar… compare les sources, puis vous répond avec les liens. Pays : <b>{country}</b>.</p>
      <textarea className="vl-in" rows={3} value={q} onChange={(e) => setQ(e.target.value)} placeholder={'Ex. ' + IDEAS[0]} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go(); }} />
      <div className="vl-askrow"><button type="button" className="vl-btn lime big" disabled={busy || q.trim().length < 6} onClick={() => go()}>{busy ? <><i className="vl-spin" /> Recherche partout…</> : <><Ic n="search" /> Chercher partout</>}</button></div>
      <div className="vl-ideas">{IDEAS.map((x) => <button key={x} type="button" onClick={() => go(x)} disabled={busy}>{x}</button>)}</div>
    </div>
    {busy && <Progress steps={['Google et presse locale', 'TikTok, Facebook, Instagram, YouTube, X, Reddit', 'Jumia, Jiji, Coin Afrique, Amazon, AliExpress, Alibaba', 'Comparaison des sources et réponse']} />}
    {list.length > 0 && <><h4 className="vl-h4">Questions déjà posées</h4><div className="vl-dlist">{list.map((i) => <button key={i.id} type="button" className="vl-drow" onClick={() => setCur(i)}>
      <span className="vl-thumb" style={{ width: 44, height: 44 }} aria-hidden="true"><Ic n="search" /></span>
      <div className="t"><b>{i.name}</b><span>{i.data?.question} · {i.country} · {fullDate(i.created_at)}</span></div></button>)}</div></>}
  </section>;
}
function Answer({ it, C, toast, onBack, onAgain, onRemove }: { it: Item; C: Cn; toast: (m: string) => void; onBack: () => void; onAgain: () => void; onRemove?: () => void }) {
  const d = it.data || {}; const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [it.id]);
  const text = () => [d.title, d.answer, ...arr(d.points).map((x: string) => '• ' + x), ...arr(d.by_platform).map((x: any) => x.platform + ' : ' + x.finding + (x.url ? ' ' + x.url : '')), ...arr(d.actions).map((x: string, i: number) => i + 1 + '. ' + x)].join('\n');
  return <section className="vl-ans" ref={top} style={{ scrollMarginTop: 80 }}>
    <div className="vl-ansh"><button type="button" className="vl-btn ghost" onClick={onBack}>← Retour</button><span className={'vl-pill ' + (d.confidence === 'haute' ? 'ok' : d.confidence === 'faible' ? 'bad' : 'warn')}>Fiabilité {d.confidence || 'moyenne'}</span>{d.sources_n != null && <span className="vl-pill mute">{d.sources_n} source{d.sources_n > 1 ? 's' : ''} Google · {d.proofs_ok || 0} lien{(d.proofs_ok || 0) > 1 ? 's' : ''} vérifié{(d.proofs_ok || 0) > 1 ? 's' : ''}</span>}
      <span style={{ flex: 1 }} /><button type="button" className="vl-btn ghost" onClick={() => copy(text(), toast, 'Réponse copiée')}><Ic n="copy" /> Copier</button><button type="button" className="vl-btn ghost" onClick={onAgain}>↻ Relancer</button>{onRemove && <button type="button" className="vl-btn ghost" onClick={onRemove} aria-label="Supprimer"><Ic n="trash" /></button>}</div>
    <p className="vl-q">« {d.question} »</p>
    <h2>{d.title}</h2>
    <p className="vl-lead">{d.answer}</p>
    {arr(d.points).length > 0 && <div className="vl-box"><h4>À retenir</h4><ul className="vl-list check">{arr(d.points).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
    {arr(d.by_platform).length > 0 && <><h4 className="vl-h4">Ce qu’on trouve, plateforme par plateforme</h4><Proofs list={arr(d.by_platform)} k="finding" big /></>}
    {arr(d.products).length > 0 && <div className="vl-box"><h4>Produits cités</h4><ul className="vl-list">{arr(d.products).map((x: any, i: number) => <li key={i}><b>{x.name}</b>{x.price_fcfa ? ' · ' + num(x.price_fcfa) + ' F' : ''} : {x.why} <Everywhere q={x.name} fr={x.name} C={C} /></li>)}</ul></div>}
    {arr(d.actions).length > 0 && <div className="vl-box vl-offer"><h4>Quoi faire maintenant</h4><ol className="vl-list">{arr(d.actions).map((x: string, i: number) => <li key={i}>{x}</li>)}</ol></div>}
    {d.caveat && <p className="vl-mute">⚠️ {d.caveat}</p>}
    {it.sources?.length > 0 && <><h4 className="vl-h4">Sources consultées</h4><ul className="vl-src">{it.sources.map((x, i) => <li key={i}><a href={x.url} target="_blank" rel="noopener">{x.title || x.url} ↗</a></li>)}</ul></>}
  </section>;
}

function Dossiers({ list, onOpen, onNew }: { list: Item[]; onOpen: (i: Item) => void; onNew: () => void }) {
  const [f, setF] = useState('tous');
  const l = list.filter((i) => f === 'tous' || i.status === f);
  if (!list.length) return <div className="vl-empty"><Ic n="file" /><b>Aucun dossier pour l’instant</b><span>Analysez un produit du radar ou le vôtre (nom, lien ou photo) : marché par pays, fournisseurs, transport, prix de revient, pub et plan d’action.</span><button type="button" className="vl-btn ink" onClick={onNew}>Analyser un produit</button></div>;
  return <>
    <div className="vl-seg wide">{[['tous', 'Tous'], ...STATUS.filter(([k]) => k !== 'nouveau').map(([k, l]) => [k, l])].map(([k, lb]) => <button key={k} type="button" className={f === k ? 'on' : ''} onClick={() => setF(k)}>{lb}<small>{k === 'tous' ? list.length : list.filter((i) => i.status === k).length}</small></button>)}</div>
    <div className="vl-dlist">{l.map((i) => { const st = STATUS.find((s) => s[0] === i.status) || STATUS[0]; const d = i.data || {}; return (
      <button key={i.id} type="button" className="vl-drow" onClick={() => onOpen(i)}>
        <Thumb img={d.image} name={i.name} cat={d.category} size={52} />
        <div className="t"><b>{i.name}</b><span>{i.kind === 'dossier' ? 'Dossier 360°' : 'Repéré par le radar'} · {i.country} · {fullDate(i.created_at)}</span></div>
        <div className="p">{(d.offer?.price_fcfa || d.sell_fcfa) ? <b>{num(d.offer?.price_fcfa || d.sell_fcfa)} F</b> : null}<span className={'vl-pill ' + st[2]}>{st[1]}</span></div>
        <Ring v={i.score} size={44} />
      </button>); })}</div>
  </>;
}

/* ===================== Dossier 360° ===================== */
const SECTIONS: [string, string][] = [['pays', 'Pays'], ['marche', 'Marché'], ['concu', 'Concurrence'], ['sourcing', 'Fournisseurs'], ['calc', 'Prix de revient'], ['pub', 'Pub'], ['plan', 'Plan d’action'], ['risques', 'Risques'], ['sources', 'Sources']];
function Dossier({ it, shop, toast, prefs, fws, onBack, onPatch, onRemove, onGo, onAnalyze }: { it: Item; shop: any; toast: (m: string) => void; prefs: { usd: number; budget: number }; fws: Fw[]; onBack: () => void; onPatch: (p: Partial<Item>) => void; onRemove: () => void; onGo: (t: string) => void; onAnalyze: (n: string, im?: any) => void }) {
  const d = it.data || {}; const s = d.sourcing || {}; const radarOnly = it.kind === 'radar';
  const [pbusy, setPbusy] = useState(false);
  async function photo(f?: File) {
    if (!f) return; if (f.size > 5_000_000) return toast('Photo trop lourde (5 Mo max).');
    setPbusy(true); try { const url = await uploadFile(sb(), shop.id, f, 'veille'); setData({ image: { url, by: 'Votre photo', page: null } }); toast('Photo mise à jour'); } catch (e: any) { toast(errText(e)); } setPbusy(false);
  }
  const [sec, setSec] = useState('pays'); const [busy, setBusy] = useState(false); const [del, setDel] = useState(false);
  const verdict = d.verdict === 'go' ? ['Go', 'ok', 'Lancez un test'] : d.verdict === 'non' ? ['Non', 'bad', 'À éviter pour l’instant'] : ['À tester', 'warn', 'Petit test avant de stocker'];
  const go = (id: string) => { setSec(id); document.getElementById('vl-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const setData = (p: any) => onPatch({ data: { ...d, ...p } });

  async function draft() {
    setBusy(true);
    const desc = [d.summary, d.market?.why, ...arr(d.improvements).slice(0, 5).map((x: string) => '✓ ' + x)].filter(Boolean).join('\n\n').trim();
    const { error } = await sb().from('products').insert({ shop_id: shop.id, name: String(d.name || it.name).slice(0, 80), description: desc || it.name, price: Number(d.offer?.price_fcfa || d.sell_fcfa) || 1000, compare_price: Number(d.offer?.old_price_fcfa) || null, stock: 0, options: arr(s.product?.variants).slice(0, 6).length ? arr(s.product?.variants).slice(0, 6).map((v: any) => String(v).slice(0, 40)) : ['Standard'], images: d.image?.url && !/pexels|openverse/i.test(d.image.by || '') ? [d.image.url] : [], active: false });
    setBusy(false);
    if (error) return toast(errText(error));
    onPatch({ status: it.status === 'nouveau' || it.status === 'suivi' || it.status === 'go' ? 'test' : it.status }); toast('Produit créé en brouillon dans « Produits » : ajoutez les photos puis mettez-le en ligne');
  }
  const text = () => [`${it.name} · ${it.country} · note ${it.score ?? '—'}/100 · ${verdict[0]}`, d.summary, '', 'Pays :', ...arr(d.countries).map((c: any) => `- ${c.country} : ${c.score}/100, prix ${num(c.price_fcfa)} F`), '', 'Pub :', ...arr(d.ads?.platforms).map((p: any) => `- ${p.name} ${p.score}/100 : ${p.why}`), '', 'Plan :', ...arr(d.plan).map((p: any, i: number) => `${i + 1}. ${p.step} (${p.when}) : ${p.detail}`)].join('\n');

  return (
    <div className="vl vl-dos">
      <div className="vl-back"><button type="button" className="vl-btn ghost sm" onClick={onBack}>← Veille</button><span className="vl-mute">{radarOnly ? 'Repéré par le radar' : 'Dossier 360°'} · {fullDate(it.created_at)}</span></div>
      <section className="vl-dh">
        <div className="vl-dh-p">
          <label className={'vl-dh-ph' + (pbusy ? ' busy' : '')} title="Changer la photo"><Thumb img={d.image} name={it.name} cat={d.category} size={112} /><span className="ed"><Ic n="img" /> {d.image ? 'Changer' : 'Ajouter'}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => photo(e.target.files?.[0])} /></label>
          {d.image?.by && <small className="vl-credit">{/pexels/i.test(d.image.by) ? 'Photo d’illustration · ' + d.image.by : d.image.by}</small>}
        </div>
        <div className="vl-dh-l">
          <span className="vl-eyebrow">{it.country}{d.countries_asked?.length > 1 ? ' + ' + (d.countries_asked.length - 1) + ' pays' : ''}{d.category ? ' · ' + d.category : ''}</span>
          <h2>{d.name || it.name}</h2>
          <p>{d.summary || d.why}</p>
          <div className="vl-dh-a">
            <select className="vl-status" value={it.status} onChange={(e) => onPatch({ status: e.target.value })} aria-label="Statut">{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {radarOnly ? <button type="button" className="vl-btn lime" onClick={() => onAnalyze(it.name, d.image)}><Ic n="spark" /> Faire le dossier complet</button> : <>
              <button type="button" className="vl-btn lime" disabled={busy} onClick={draft}><Ic n="bag" /> Créer le produit (brouillon)</button>
              <button type="button" className="vl-btn ghost" onClick={() => onGo('studio')}><Ic n="spark" /> Affiches dans le Studio</button>
              <button type="button" className="vl-btn ghost" onClick={() => copy(text(), toast, 'Dossier copié')}><Ic n="copy" /> Copier</button></>}
            <button type="button" className="vl-btn ghost icon" onClick={() => setDel(true)} aria-label="Supprimer"><Ic n="trash" /></button>
          </div>
        </div>
        <div className={'vl-verdict t-' + (radarOnly ? tone(it.score) : verdict[1])}>
          <Ring v={it.score} size={112} />
          {!radarOnly && <><b>{verdict[0]}</b><span>{verdict[2]}</span></>}
        </div>
      </section>
      {del && <div className="vl-confirm"><span>Supprimer ce dossier ? Cette action est définitive.</span><button type="button" className="vl-btn ghost sm" onClick={() => setDel(false)}>Annuler</button><button type="button" className="vl-btn bad sm" onClick={onRemove}>Supprimer</button></div>}

      {radarOnly ? <RadarDetail it={it} /> : <>
        <nav className="vl-nav" aria-label="Sections du dossier">{SECTIONS.map(([k, l]) => <button key={k} type="button" className={sec === k ? 'on' : ''} onClick={() => go(k)}>{l}</button>)}</nav>

        <Sec id="pays" title="Note par pays" sub="Demande, concurrence, pouvoir d’achat, paiement à la livraison et livraison, pays par pays.">
          <div className="vl-countries">{arr(d.countries).map((c: any) => (
            <div key={c.country} className="vl-country">
              <div className="h"><b>{c.country}</b><span className={'vl-pill ' + tone(c.score)}>{c.score}/100</span></div>
              <div className="vl-meter"><i className={'t-' + tone(c.score)} style={{ width: (c.score || 0) + '%' }} /></div>
              <div className="vl-mini"><span>Demande <b className={'t-' + lvlInv(c.demand)}>{c.demand}</b></span><span>Concurrence <b className={'t-' + lvl(c.competition)}>{c.competition}</b></span><span>Prix conseillé <b>{c.price_fcfa ? num(c.price_fcfa) + ' F' : '—'}</b></span></div>
              <dl><dt>Pouvoir d’achat</dt><dd>{c.purchasing_power}</dd><dt>Paiement à la livraison</dt><dd>{c.cod}</dd><dt>Livraison</dt><dd>{c.delivery}</dd></dl>
              {c.notes && <p className="vl-note">{c.notes}</p>}
            </div>))}</div>
        </Sec>

        <Sec id="marche" title="Le marché" sub="Pourquoi ce produit se vend, à qui, et quand.">
          <div className="vl-facts">
            <Fact k="Pourquoi ça se vend" v={d.market?.why} /><Fact k="Problème résolu" v={d.market?.problem} />
            <Fact k="Cible" v={d.market?.target} /><Fact k="Meilleure période" v={d.market?.season} />
          </div>
          {arr(d.market?.evidence).length > 0 && <div className="vl-box"><h4>Preuves trouvées</h4><ul className="vl-list">{arr(d.market.evidence).map((e: string, i: number) => <li key={i}>{e}</li>)}</ul></div>}
          {arr(d.seen_on).length > 0 && <div className="vl-box"><h4>Où on l’a vu <Reliab d={d} /></h4><Proofs list={arr(d.seen_on)} big /></div>}
          <Everywhere q={s.product?.keywords_en || it.name} fr={it.name} zh={s.product?.keywords_zh} C={ALLC.find((c) => c.name === it.country) || ALLC[0]} />
        </Sec>

        <Sec id="concu" title="Concurrence et disponibilité" sub={'Ce qui existe déjà au ' + it.country + ' et comment faire mieux.'}>
          <div className="vl-two">
            <div className="vl-box">
              <h4>Disponible au {it.country} <span className={'vl-pill ' + (d.local?.availability === 'absent' ? 'ok' : d.local?.availability === 'rare' ? 'warn' : 'bad')}>{d.local?.availability || '—'}</span></h4>
              <ul className="vl-where">{arr(d.local?.where).map((w: any, i: number) => <li key={i}><b>{w.channel}</b><span>{w.detail}</span></li>)}</ul>
              {d.local?.competitor_price_fcfa ? <p className="vl-mute">Prix moyen des concurrents : <b>{num(d.local.competitor_price_fcfa)} F</b></p> : null}
              {d.local?.gap && <p className="vl-note">Ce qui leur manque : {d.local.gap}</p>}
            </div>
            <div className="vl-box vl-offer">
              <h4>Votre offre conseillée</h4>
              <div className="vl-price"><b>{d.offer?.price_fcfa ? num(d.offer.price_fcfa) + ' F' : '—'}</b>{d.offer?.old_price_fcfa ? <s>{num(d.offer.old_price_fcfa)} F</s> : null}</div>
              <ul className="vl-list">{d.offer?.bundle && <li><b>Pack :</b> {d.offer.bundle}</li>}{d.offer?.bonus && <li><b>Bonus :</b> {d.offer.bonus}</li>}{d.offer?.guarantee && <li><b>Garantie :</b> {d.offer.guarantee}</li>}</ul>
            </div>
          </div>
          {arr(d.improvements).length > 0 && <div className="vl-box"><h4>Améliorations pour vous démarquer</h4><ul className="vl-list check">{arr(d.improvements).map((e: string, i: number) => <li key={i}>{e}</li>)}</ul></div>}
        </Sec>

        <Sourcing it={it} d={d} s={s} toast={toast} shop={shop} setData={setData} />
        <Calc it={it} d={d} s={s} prefs={prefs} fws={fws} setData={setData} />

        <Sec id="pub" title="Publicité" sub="Les plateformes où vos clients achètent, selon leurs habitudes dans ce pays.">
          <div className="vl-plats">{arr(d.ads?.platforms).sort((a: any, b: any) => (b.score || 0) - (a.score || 0)).map((p: any, i: number) => (
            <div key={p.name} className={'vl-platc' + (i === 0 ? ' vl-top1' : '')}>
              <div className="h"><span className={'vl-plat p-' + String(p.name).toLowerCase()}>{p.name}</span>{i === 0 && <span className="vl-pill ok">Recommandé</span>}<b>{p.score}/100</b></div>
              <div className="vl-meter"><i className={'t-' + tone(p.score)} style={{ width: (p.score || 0) + '%' }} /></div>
              <p>{p.why}</p>
              <div className="vl-mini"><span>Format <b>{p.format}</b></span><span>Budget test <b>{p.budget_test_fcfa ? num(p.budget_test_fcfa) + ' F' : '—'}</b></span><span>Coût / commande <b>{p.cpa_fcfa ? '≈ ' + num(p.cpa_fcfa) + ' F' : '—'}</b></span></div>
            </div>))}</div>
          <div className="vl-two">
            <div className="vl-box"><h4>Ciblage</h4><p>{d.ads?.targeting}</p>{d.ads?.best_time && <p className="vl-mute">Quand diffuser : {d.ads.best_time}</p>}<h4 style={{ marginTop: 12 }}>Angles de vente</h4><ul className="vl-list">{arr(d.ads?.angles).map((a: string, i: number) => <li key={i}>{a}</li>)}</ul></div>
            <div className="vl-box"><h4>Accroches à tester</h4><ul className="vl-hooks">{arr(d.ads?.hooks).map((h: string, i: number) => <li key={i}><span>« {h} »</span><button type="button" onClick={() => copy(h, toast, 'Accroche copiée')} aria-label="Copier l’accroche"><Ic n="copy" /></button></li>)}</ul></div>
          </div>
          {arr(d.ads?.objections).length > 0 && <div className="vl-box"><h4>Objections des clients et réponses</h4><div className="vl-faq">{arr(d.ads.objections).map((o: any, i: number) => <div key={i}><b>{o.q}</b><span>{o.a}</span></div>)}</div></div>}
        </Sec>

        <Sec id="plan" title="Plan d’action" sub="De l’échantillon à la mise à l’échelle. Cochez au fur et à mesure.">
          <ol className="vl-plan">{arr(d.plan).map((p: any, i: number) => { const done = !!(d.done || {})[i]; return (
            <li key={i} className={done ? 'is-done' : ''}><button type="button" onClick={() => setData({ done: { ...(d.done || {}), [i]: !done } })} aria-pressed={done} aria-label={done ? 'Marquer à faire' : 'Marquer fait'}><Ic n="check" /></button><div><b>{p.step}</b><span className="w">{p.when}</span><p>{p.detail}</p></div></li>); })}</ol>
        </Sec>

        <Sec id="risques" title="Risques" sub="Ce qui peut mal tourner et comment l’éviter.">
          <div className="vl-risks">{arr(d.risks).map((r: any, i: number) => <div key={i}><span className={'vl-pill ' + (/élev/i.test(r.level) ? 'bad' : /moy/i.test(r.level) ? 'warn' : 'ok')}>{r.level}</span><b>{r.risk}</b><p>{r.fix}</p></div>)}</div>
        </Sec>
      </>}

      <Sec id="sources" title="Sources" sub="Pages consultées par l’IA pendant la recherche. Vérifiez les chiffres importants avant d’acheter.">
        {it.sources?.length ? <ul className="vl-src">{it.sources.map((x, i) => <li key={i}><a href={x.url} target="_blank" rel="noopener">{x.title || x.url} ↗</a></li>)}</ul> : <p className="vl-mute">Aucune source enregistrée.</p>}
      </Sec>
    </div>
  );
}

function RadarDetail({ it }: { it: Item }) {
  const d = it.data || {};
  return <Sec id="resume" title="Ce que dit le radar" sub="Résumé rapide. Le dossier complet ajoute l’analyse par pays, les fournisseurs, le transport, le prix de revient et le plan pub.">
    <div className="vl-facts"><Fact k="Pourquoi ça marche" v={d.why} /><Fact k="Concurrence" v={d.saturation} /><Fact k="Prix d’achat estimé" v={d.buy_usd ? usd(d.buy_usd) : null} /><Fact k="Prix de vente conseillé" v={d.sell_fcfa ? num(d.sell_fcfa) + ' F' : null} /><Fact k="Marge estimée par pièce" v={d.margin_fcfa != null ? num(d.margin_fcfa) + ' F' : null} /><Fact k="Plateformes" v={arr(d.platforms).join(', ')} /></div>
    {arr(d.seen_on).length > 0 ? <div className="vl-box"><h4>Où on l’a vu <Reliab d={d} /></h4><Proofs list={arr(d.seen_on)} big /></div>
      : arr(d.signals).length > 0 && <div className="vl-box"><h4>Signaux</h4><ul className="vl-list">{arr(d.signals).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
    <Everywhere q={d.keywords_en || it.name} fr={it.name} zh={d.keywords_zh} C={ALLC.find((c) => c.name === it.country) || ALLC[0]} open />
  </Sec>;
}

function Sourcing({ it, d, s, toast, shop, setData }: { it: Item; d: any; s: any; toast: (m: string) => void; shop: any; setData: (p: any) => void }) {
  const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false);
  const q = s.product?.keywords_en || it.name; const mine = arr(d.my_suppliers);
  const crit = (x: any) => [{ k: 'Verified', v: x.verified === true }, { k: '3 ans et +', v: Number(x.years) >= 3 }, { k: 'Trade Assurance', v: x.trade_assurance === true }, { k: 'Min. ≤ 3', v: x.moq != null && Number(x.moq) <= 3 }];
  const sups = [...mine.map((x: any) => ({ ...x, mine: true })), ...arr(s.suppliers)];
  const best = sups.filter((x: any) => crit(x).every((c) => c.v) && x.price_usd).sort((a: any, b: any) => a.price_usd - b.price_usd)[0];
  async function read() {
    if (!url.trim()) return; setBusy(true);
    try {
      const j = await api({ action: 'supplier', shop: shop.id, url: url.trim() }); const x = j.supplier || {};
      const tiers = arr(x.tiers); const price = tiers.length ? Math.min(...tiers.map((t: any) => Number(t.usd) || 1e9)) : null;
      setData({ my_suppliers: [{ name: x.name, url: x.url, years: x.years, verified: x.verified, trade_assurance: x.trade_assurance, moq: x.moq, price_usd: price && price < 1e9 ? price : null, rating: x.rating, note: [x.product, x.location, x.response, x.sample ? 'échantillon possible' : '', x.note].filter(Boolean).join(' · '), tiers }, ...mine].slice(0, 10) });
      setUrl(''); toast('Fiche fournisseur ajoutée');
    } catch (e: any) { toast(e.message); }
    setBusy(false);
  }
  return (
    <Sec id="sourcing" title="Fournisseurs" sub="Vos critères : Verified, au moins 3 ans sur Alibaba, Trade Assurance, minimum de commande ≤ 3, meilleur prix.">
      <div className="vl-crit">{['Verified Supplier', '3 ans et plus', 'Trade Assurance', 'Minimum ≤ 3 pièces', 'Note ≥ 4,5', 'Échantillon possible'].map((c) => <span key={c}><Ic n="check" />{c}</span>)}</div>
      <div className="vl-tw"><table className="vl-t">
        <thead><tr><th>Fournisseur</th><th>Critères</th><th className="n">Min.</th><th className="n">Prix</th><th className="n">Note</th><th></th></tr></thead>
        <tbody>{sups.length ? sups.map((x: any, i: number) => { const c = crit(x); const okAll = c.every((z) => z.v); return (
          <tr key={i} className={best === x ? 'vl-top1' : ''}>
            <td><b>{x.name || 'Fournisseur'}</b>{x.mine && <span className="vl-pill info">Ajouté par vous</span>}{best === x && <span className="vl-pill ok">Meilleur choix</span>}<span className="vl-mute sm">{x.years ? x.years + ' ans · ' : ''}{x.note}</span></td>
            <td><div className="vl-checks">{c.map((z) => <span key={z.k} className={z.v ? 'y' : 'n'}>{z.v ? '✓' : '✕'} {z.k}</span>)}</div>{!okAll && <span className="vl-mute sm">Ne respecte pas tous vos critères</span>}</td>
            <td className="n">{x.moq ?? '—'}</td><td className="n"><b>{usd(x.price_usd)}</b></td><td className="n">{x.rating ? String(x.rating).replace('.', ',') + ' ★' : '—'}</td>
            <td className="n">{x.url ? <><a className="vl-btn ghost sm" href={x.url} target="_blank" rel="noopener">Voir ↗</a>{x.v && VMARK[x.v] && <em className={'vl-v ' + VMARK[x.v][1]}>{VMARK[x.v][0]}</em>}</> : <span className="vl-mute sm">{x.v ? 'lien introuvable, retiré' : 'lien non trouvé'}</span>}</td>
          </tr>); }) : <tr><td colSpan={6} className="vl-mute">Aucun fournisseur trouvé automatiquement. Cherchez avec les liens ci-dessous puis collez la fiche du vendeur choisi.</td></tr>}</tbody>
      </table></div>
      <div className="vl-paste">
        <input className="vl-in" type="url" placeholder="Collez le lien d’une fiche Alibaba, 1688, AliExpress… L’IA la lit et vérifie vos critères." value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="vl-btn ink" disabled={busy || !url.trim()} onClick={read}>{busy ? 'Lecture…' : 'Lire la fiche'}</button>
      </div>
      <div className="vl-search">
        <a href={L.alibaba(q)} target="_blank" rel="noopener"><b>Alibaba</b><span>Filtres à cocher : Verified, Trade Assurance, MOQ</span></a>
        <a href={L.ali(q)} target="_blank" rel="noopener"><b>AliExpress</b><span>Pour un échantillon à l’unité</span></a>
        <button type="button" onClick={() => copy(s.product?.keywords_zh || '', toast, 'Mots-clés chinois copiés pour 1688')}><b>1688</b><span>Copier « {s.product?.keywords_zh || '—'} »</span></button>
        <a href={L.google(q + ' supplier verified')} target="_blank" rel="noopener"><b>Google</b><span>Autres fournisseurs</span></a>
      </div>
      <div className="vl-three">
        <div className="vl-box"><h4>À exiger du fournisseur</h4><ul className="vl-list check">{arr(s.product?.specs).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
        <div className="vl-box"><h4>Variantes qui se vendent</h4><div className="vl-tags">{arr(s.product?.variants).map((x: string, i: number) => <span key={i} className="vl-pill mute">{x}</span>)}</div>{arr(s.certifications).length > 0 && <><h4 style={{ marginTop: 12 }}>Papiers utiles</h4><ul className="vl-list">{arr(s.certifications).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></>}</div>
        <div className="vl-box"><h4>Contrôle à la réception</h4><ul className="vl-list check">{arr(s.product?.checks).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
      </div>
    </Sec>
  );
}

function Calc({ it, d, s, prefs, fws, setData }: { it: Item; d: any; s: any; prefs: { usd: number; budget: number }; fws: Fw[]; setData: (p: any) => void }) {
  const ship = s.shipping || {}; const pk = s.pack || {}; const sens = s.sensitive || {};
  const mineP = arr(d.my_suppliers).find((x: any) => x.price_usd)?.price_usd;
  const def = {
    usd: mineP || s.pricing?.usd_low || d.buy_usd || 3, qty: Number(s.pricing?.moq) > 50 ? Number(s.pricing.moq) : 50, rate: prefs.usd || 600,
    kg: Number(pk.weight_kg) || 0.3, l: Number(pk.l_cm) || 15, w: Number(pk.w_cm) || 10, h: Number(pk.h_cm) || 8,
    mode: sens.battery ? 'mer' : 'air', fw: '', air: Number(ship.air_fcfa_kg) || 9000, sea: Number(ship.sea_fcfa_cbm) || 450000, extra: 5,
    price: Number(d.offer?.price_fcfa) || Number(arr(d.countries)[0]?.price_fcfa) || 10000, cpa: Number(arr(d.ads?.platforms).sort((a: any, b: any) => (b.score || 0) - (a.score || 0))[0]?.cpa_fcfa) || 2500, ship: 1000, rate_ok: 75,
  };
  const [v, setV] = useState<any>({ ...def, ...(d.calc || {}) });
  const t = useRef<any>(null);
  const up = (k: string, x: any) => { const n = { ...v, [k]: x }; if (k === 'fw') { const f = fws.find((z) => z.id === x); if (f) { if (f.air_kg) n.air = f.air_kg; if (f.sea_cbm) n.sea = f.sea_cbm; } } setV(n); clearTimeout(t.current); t.current = setTimeout(() => setData({ calc: n }), 900); };
  const N = (x: any) => Number(x) || 0;
  const vol = (N(v.l) * N(v.w) * N(v.h)) / 6000; const charge = Math.max(N(v.kg), vol);
  const cbm = (N(v.l) * N(v.w) * N(v.h)) / 1e6;
  const buy = N(v.usd) * N(v.rate);
  const transport = v.mode === 'air' ? charge * N(v.air) : cbm * N(v.sea);
  const landed = (buy + transport) * (1 + N(v.extra) / 100);
  const okRate = Math.min(100, Math.max(1, N(v.rate_ok))) / 100;
  // Coût d'une commande livrée : la pub se paie aussi pour les commandes refusées, et les refus coûtent un aller-retour du livreur.
  const perDelivered = landed + N(v.cpa) / okRate + N(v.ship) + (N(v.ship) * (1 - okRate)) / okRate;
  const margin = N(v.price) - perDelivered; const pct = N(v.price) ? Math.round((margin / N(v.price)) * 100) : 0;
  const capital = landed * N(v.qty); const maxCpa = Math.max(0, (N(v.price) - landed - N(v.ship) - (N(v.ship) * (1 - okRate)) / okRate) * okRate);
  const fr = (x: number, d = 1) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });
  const roas = margin > 0 && N(v.cpa) ? fr(N(v.price) / (N(v.cpa) / okRate)) : '—';
  const local = fws.filter((f) => f.country === it.country);
  const F = (k: string, l: string, suf = '', step = 'any') => <label className="vl-f"><span>{l}</span><div className="vl-inp"><input type="number" min="0" step={step} value={v[k]} onChange={(e) => up(k, e.target.value)} />{suf && <em>{suf}</em>}</div></label>;
  return (
    <Sec id="calc" title="Transport et prix de revient" sub={'Chine → ' + it.country + ', jusqu’au client. Changez les chiffres : tout se recalcule et s’enregistre.'}>
      {(sens.battery || sens.liquid || sens.magnet) && <div className="vl-warn"><Ic n="alert" /><span><b>Marchandise sensible</b> ({[sens.battery && 'batterie', sens.liquid && 'liquide', sens.magnet && 'aimant'].filter(Boolean).join(', ')}). {sens.note || 'Beaucoup de transitaires refusent l’avion ou appliquent un tarif spécial : demandez avant d’envoyer.'}</span></div>}
      <div className="vl-calc">
        <div className="vl-cin">
          <h4>Achat</h4>
          <div className="vl-fg">{F('usd', 'Prix unitaire', '$')}{F('qty', 'Quantité', 'pcs', '1')}{F('rate', '1 $ =', 'F', '1')}</div>
          <h4>Colis d’une pièce</h4>
          <div className="vl-fg">{F('kg', 'Poids', 'kg')}{F('l', 'Long.', 'cm')}{F('w', 'Larg.', 'cm')}{F('h', 'Haut.', 'cm')}</div>
          <h4>Transport</h4>
          <div className="vl-seg">{[['air', 'Avion · ' + (ship.air_days || '10–15 j')], ['mer', 'Bateau · ' + (ship.sea_days || '45–70 j')]].map(([k, l]) => <button key={k} type="button" className={v.mode === k ? 'on' : ''} onClick={() => up('mode', k)}>{l}</button>)}</div>
          <div className="vl-fg">
            <label className="vl-f wide"><span>Transitaire</span><select value={v.fw} onChange={(e) => up('fw', e.target.value)}><option value="">Estimation de l’IA</option>{local.map((f) => <option key={f.id} value={f.id}>{f.name}{f.verified ? ' ✓' : ' (à vérifier)'}</option>)}</select></label>
            {v.mode === 'air' ? F('air', 'Tarif avion', 'F/kg', '100') : F('sea', 'Tarif bateau', 'F/m³', '1000')}{F('extra', 'Frais divers', '%', '1')}
          </div>
          <h4>Vente</h4>
          <div className="vl-fg">{F('price', 'Prix de vente', 'F', '100')}{F('cpa', 'Pub / commande', 'F', '100')}{F('ship', 'Livraison', 'F', '100')}{F('rate_ok', 'Taux livré', '%', '1')}</div>
          {v.mode === 'mer' && cbm * N(v.qty) < 0.5 && <p className="vl-note">Votre lot fait {fr(cbm * N(v.qty), 2)} m³. Beaucoup de transitaires facturent un minimum de 0,5 à 1 m³ au bateau : groupez avec d’autres produits ou demandez le prix du groupage.</p>}
          {ship.customs && <p className="vl-mute sm">Douane : {ship.customs}</p>}
        </div>
        <div className="vl-cout">
          <div className="vl-row"><span>Achat</span><b>{num(Math.round(buy))} F</b></div>
          <div className="vl-row"><span>Transport ({v.mode === 'air' ? fr(charge, 2) + ' kg facturés' + (vol > N(v.kg) ? ' · poids volumique' : '') : fr(cbm, 4) + ' m³'})</span><b>{num(Math.round(transport))} F</b></div>
          <div className="vl-row"><span>Frais divers</span><b>{num(Math.round(landed - buy - transport))} F</b></div>
          <div className="vl-row strong"><span>Coût rendu Bamako</span><b>{num(Math.round(landed))} F</b></div>
          <div className="vl-row"><span>Pub par colis livré</span><b>{num(Math.round(N(v.cpa) / okRate))} F</b></div>
          <div className="vl-row"><span>Livraison (et retours)</span><b>{num(Math.round(N(v.ship) + (N(v.ship) * (1 - okRate)) / okRate))} F</b></div>
          <div className={'vl-res ' + (margin > 0 ? 'ok' : 'bad')}><span>Marge nette par commande livrée</span><b>{num(Math.round(margin))} F</b><small>{pct} % du prix de vente</small></div>
          <div className="vl-kpis">
            <div><span>Capital pour {v.qty} pcs</span><b>{num(Math.round(capital))} F</b>{capital > prefs.budget && <small className="t-bad">au-dessus du budget</small>}</div>
            <div><span>Bénéfice du lot</span><b>{num(Math.round(margin * N(v.qty)))} F</b></div>
            <div><span>Pub max / commande</span><b>{num(Math.round(maxCpa))} F</b><small>au-delà, vous perdez</small></div>
            <div><span>ROAS</span><b>{roas}</b><small>chiffre d’affaires ÷ pub</small></div>
          </div>
          {arr(ship.tips).length > 0 && <ul className="vl-list sm">{arr(ship.tips).slice(0, 3).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
        </div>
      </div>
    </Sec>
  );
}

/* ===================== Analyse ===================== */
function Analyze({ shop, toast, init, initImage, country, zone, prefs, hasKey, onKey, onClose, onDone }: { shop: any; toast: (m: string) => void; init: string; initImage?: any; country: string; zone: string; prefs: { usd: number; budget: number }; hasKey: boolean; onKey: () => void; onClose: () => void; onDone: (i: Item) => void }) {
  const near: Record<string, string[]> = { Mali: ['Côte d’Ivoire', 'Sénégal'], 'Côte d’Ivoire': ['Mali', 'Sénégal'], Sénégal: ['Mali', 'Côte d’Ivoire'], Nigeria: ['Ghana'], Ghana: ['Nigeria'] };
  const [name, setName] = useState(init); const [link, setLink] = useState(''); const [notes, setNotes] = useState(''); const [img, setImg] = useState(''); const [file, setFile] = useState<File | null>(null);
  const [cs, setCs] = useState<string[]>([country, ...(near[country] || [])].slice(0, 3)); const [busy, setBusy] = useState(false);
  const toggle = (c: string) => setCs((l) => (l.includes(c) ? l.filter((x) => x !== c) : l.length >= 4 ? l : [...l, c]));
  function pick(f?: File) { if (!f) return; if (f.size > 3_000_000) return toast('Photo trop lourde (3 Mo max).'); setFile(f); const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(f); }
  async function go() {
    if (!hasKey) return onKey();
    setBusy(true);
    let image_url: string | undefined = initImage?.url, image_by: string | undefined = initImage?.by;
    if (file) { try { image_url = await uploadFile(sb(), shop.id, file, 'veille'); image_by = 'Votre photo'; } catch { /* la photo sert quand même à l’analyse */ } }
    try { const j = await api({ action: 'dossier', shop: shop.id, name, link, notes, image: img || undefined, image_url, image_by, countries: cs.length ? cs : [country], zone, budget: prefs.budget, usd: prefs.usd }); onDone(j.item); toast('Dossier prêt'); }
    catch (e: any) { toast(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Analyser un produit" onClose={busy ? () => {} : onClose} wide>
      {busy ? <Progress big steps={['Étude de la demande et des tendances', 'Vendeurs déjà présents et prix dans chaque pays', 'Fournisseurs Alibaba qui respectent vos critères', 'Transport avion et bateau, douane', 'Plateformes de pub, accroches et plan d’action']} /> : <>
        <div className="vl-ana">
          <label className={'vl-drop' + (img || initImage?.url ? ' has' : '')}>{img || initImage?.url ? <img src={img || initImage.url} alt="" /> : <><Ic n="img" /><span>Photo du produit<br /><small>facultatif</small></span></>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0])} /></label>
          <div className="vl-anaf">
            <label className="vl-f wide"><span>Nom du produit</span><input className="vl-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. mini ventilateur de cou rechargeable" /></label>
            <label className="vl-f wide"><span>Lien (facultatif)</span><input className="vl-in" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Pub Facebook, vidéo TikTok, fiche Alibaba ou AliExpress…" /></label>
            <label className="vl-f wide"><span>Ce que vous savez déjà (facultatif)</span><input className="vl-in" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex. vu chez 2 vendeurs à Bamako à 15 000 F" /></label>
          </div>
        </div>
        <div className="vl-f wide"><span>Pays à comparer (4 maximum, le premier est le pays principal)</span>
          <div className="vl-cpick">{ZONES.map((z) => <div key={z.k}><small>{z.l}</small><div>{z.c.map(([c]) => <button key={c} type="button" className={cs.includes(c) ? 'on' : ''} onClick={() => toggle(c)}>{cs[0] === c && '★ '}{c}</button>)}</div></div>)}</div>
        </div>
        <div className="vl-ana-f"><span className="vl-mute">Environ 40 secondes. L’IA cherche sur le web et cite ses sources.</span><button type="button" className="vl-btn lime big" disabled={!name.trim() && !link.trim() && !img} onClick={go}><Ic n="spark" /> Lancer l’analyse</button></div>
      </>}
    </Sheet>
  );
}

/* ===================== Carnet des transitaires ===================== */
function Carnet({ shop, toast, list, country, hasKey, onKey, reload }: { shop: any; toast: (m: string) => void; list: Fw[]; country: string; hasKey: boolean; onKey: () => void; reload: () => void }) {
  const [c, setC] = useState(country); const [edit, setEdit] = useState<Fw | null>(null); const [found, setFound] = useState<Fw[] | null>(null); const [busy, setBusy] = useState(false);
  const l = list.filter((f) => c === 'Tous' || f.country === c);
  const countries = Array.from(new Set(['Mali', country, ...list.map((f) => f.country)]));
  async function search() {
    if (!hasKey) return onKey(); setBusy(true); setFound(null);
    try { const j = await api({ action: 'forwarders', shop: shop.id, country: c === 'Tous' ? country : c }); setFound(j.forwarders || []); if (!(j.forwarders || []).length) toast('Aucun transitaire trouvé avec des coordonnées publiées. Réessayez plus tard.'); }
    catch (e: any) { toast(e.message); }
    setBusy(false);
  }
  async function save(f: Fw) {
    const row: any = { ...f, shop_id: shop.id, updated_at: new Date().toISOString() }; delete row.id; delete row.checks; delete row.trust;
    // Le résultat des contrôles automatiques reste écrit dans les notes du carnet.
    if (f.checks && !f.id) row.notes = [f.notes, 'Contrôle auto du ' + new Date().toLocaleDateString('fr-FR') + ' : ' + [f.checks.phone || f.checks.whatsapp ? 'numéro valide' : 'numéro non valide', f.checks.site === 'ok' || f.checks.site === 'source' ? 'site joignable' : 'site non vérifié', f.checks.source === 'ok' || f.checks.source === 'source' ? 'source vérifiée' : 'source non vérifiée'].join(', ') + '.'].filter(Boolean).join(' ').slice(0, 600);
    const q = f.id ? sb().from('forwarders').update(row).eq('id', f.id) : sb().from('forwarders').insert(row);
    const { error } = await q; if (error) return toast(errText(error));
    toast(f.id ? 'Transitaire mis à jour' : 'Ajouté au carnet'); setEdit(null); reload();
  }
  async function del(f: Fw) { const { error } = await sb().from('forwarders').delete().eq('id', f.id!); if (error) return toast(errText(error)); toast('Transitaire retiré'); reload(); }
  return <>
    <section className="vl-market">
      <div className="vl-mrow">
        <label className="vl-f"><span>Pays d’arrivée</span><select value={c} onChange={(e) => setC(e.target.value)}><option>Tous</option>{ALLC.map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
        <span style={{ flex: 1 }} />
        <button type="button" className="vl-btn ghost" onClick={() => setEdit({ name: '', country: c === 'Tous' ? country : c, verified: false, sensitive: false, door: false })}>＋ Ajouter</button>
        <button type="button" className="vl-btn lime" disabled={busy} onClick={search}>{busy ? <><i className="vl-spin" /> Recherche…</> : <><Ic n="search" /> Chercher des transitaires · {c === 'Tous' ? country : c}</>}</button>
      </div>
      <p className="vl-mute">Les transitaires trouvés en ligne restent « à vérifier » tant que vous n’avez pas travaillé avec eux. Demandez toujours un devis écrit et faites un petit envoi test avant de confier un gros stock.</p>
    </section>
    {(() => { const miss = FW_MALI.filter((x) => !list.some((f) => f.name.toLowerCase() === x.name.toLowerCase())); return (c === 'Mali' || c === 'Tous') && miss.length > 0 ? (
      <div className="vl-seed"><Ic n="truck" /><div><b>{miss.length} transitaire{miss.length > 1 ? 's' : ''} Chine → Mali repéré{miss.length > 1 ? 's' : ''} sur le web</b><span>Bureaux à Bamako et sociétés basées en Chine, avec les tarifs et délais publiés sur leurs sites (relevés le 28 nov. 2026). Ils arrivent « à vérifier ».</span></div><button type="button" className="vl-btn lime" disabled={busy} onClick={async () => { setBusy(true); const { error } = await sb().from('forwarders').insert(miss.map((x) => ({ ...x, shop_id: shop.id, verified: false }))); setBusy(false); if (error) return toast(errText(error)); toast('Transitaires ajoutés au carnet'); reload(); }}>Les ajouter au carnet</button></div>) : null; })()}
    {busy && <Progress steps={['Recherche des transitaires Chine → ' + (c === 'Tous' ? country : c), 'Coordonnées et tarifs publiés', 'Avis et réputation']} />}
    {found && found.length > 0 && <section className="vl-found"><h3>Trouvés sur le web <span className="vl-pill warn">à vérifier</span></h3><div className="vl-fws">{found.map((f, i) => <FwCard key={i} f={f} toast={toast} onAdd={() => { save(f); setFound((x) => (x || []).filter((_, j) => j !== i)); }} />)}</div></section>}
    {!l.length && !found ? <div className="vl-empty"><Ic n="truck" /><b>Votre carnet est vide</b><span>Ajoutez vos transitaires (tarif avion au kilo, bateau au m³, délais) : le calcul du prix de revient les utilise directement.</span></div>
      : <div className="vl-fws">{l.map((f) => <FwCard key={f.id} f={f} toast={toast} onEdit={() => setEdit(f)} onDel={() => del(f)} onVerify={() => save({ ...f, verified: !f.verified })} />)}</div>}
    {edit && <FwForm f={edit} onClose={() => setEdit(null)} onSave={save} />}
  </>;
}
function FwCard({ f, toast, onAdd, onEdit, onDel, onVerify }: { f: Fw; toast: (m: string) => void; onAdd?: () => void; onEdit?: () => void; onDel?: () => void; onVerify?: () => void }) {
  const wa = (f.whatsapp || f.phone || '').replace(/[^\d]/g, '');
  return (
    <article className="vl-fw">
      <div className="h"><div><b>{f.name}</b><span>{[f.city, f.country].filter(Boolean).join(', ')}{f.china_office ? ' · Chine : ' + f.china_office : ''}</span></div>{f.id ? <button type="button" className={'vl-pill ' + (f.verified ? 'ok' : 'warn')} onClick={onVerify} title="Changer">{f.verified ? '✓ Vérifié' : 'À vérifier'}</button> : <span className="vl-pill warn">À vérifier</span>}</div>
      <div className="vl-rates"><div><span>Avion</span><b>{f.air_kg ? num(f.air_kg) + ' F/kg' : '—'}</b><small>{f.air_days || ''}</small></div><div><span>Bateau</span><b>{f.sea_cbm ? num(f.sea_cbm) + ' F/m³' : '—'}</b><small>{f.sea_days || ''}</small></div></div>
      <div className="vl-tags"><span className="vl-pill mute">{f.base === 'local' ? 'Bureau au ' + f.country : f.base === 'chine' ? 'Société en Chine' : f.base === 'international' ? 'Groupe international' : 'Type non précisé'}</span><span className={'vl-pill ' + (/non publi/i.test(f.seniority || 'non publi') ? 'warn' : /r[ée]cent|nouveau/i.test(f.seniority || '') ? 'vio' : 'ok')}>Ancienneté : {f.seniority || 'non publiée'}</span>{f.sensitive && <span className="vl-pill info">Accepte les batteries</span>}{f.door && <span className="vl-pill info">Livre à la porte</span>}{f.rating ? <span className="vl-pill mute">{'★'.repeat(f.rating)}</span> : null}</div>
      <div className="vl-contacts">
        {f.phone && <button type="button" onClick={() => copy(f.phone!, toast, 'Numéro copié')}><Ic n="phone" />{f.phone}</button>}
        {wa.length >= 8 && <a href={'https://wa.me/' + (wa.length === 8 ? '223' + wa : wa)} target="_blank" rel="noopener"><Ic n="chat" />WhatsApp</a>}
        {f.email && <button type="button" onClick={() => copy(f.email!, toast, 'E-mail copié')}><Ic n="mail" />{f.email}</button>}
        {f.website && <a href={/^https?:/.test(f.website) ? f.website : 'https://' + f.website} target="_blank" rel="noopener">Site ↗</a>}
      </div>
      {f.checks && <div className="vl-checks fw"><span className={f.trust === 'forte' ? 'y' : 'n'}>Fiabilité {f.trust}</span><span className={f.checks.phone || f.checks.whatsapp ? 'y' : 'n'}>{f.checks.phone || f.checks.whatsapp ? '✓' : '✕'} numéro valide</span><span className={f.checks.site === 'ok' || f.checks.site === 'source' ? 'y' : 'n'}>{f.checks.site === 'ok' || f.checks.site === 'source' ? '✓' : '✕'} site joignable</span><span className={f.checks.source === 'ok' || f.checks.source === 'source' ? 'y' : 'n'}>{f.checks.source === 'ok' || f.checks.source === 'source' ? '✓' : '✕'} source vérifiée</span></div>}
      {f.notes && <p className="vl-note">{f.notes}</p>}
      <div className="f">{f.source && <a className="vl-mute sm" href={f.source} target="_blank" rel="noopener">Source ↗</a>}<span style={{ flex: 1 }} />{onAdd && <button type="button" className="vl-btn ink sm" onClick={onAdd}>Ajouter au carnet</button>}{onEdit && <button type="button" className="vl-btn ghost sm" onClick={onEdit}>Modifier</button>}{onDel && <button type="button" className="vl-btn ghost sm icon" onClick={onDel} aria-label="Retirer"><Ic n="trash" /></button>}</div>
    </article>
  );
}
function FwForm({ f, onClose, onSave }: { f: Fw; onClose: () => void; onSave: (f: Fw) => void }) {
  const [v, setV] = useState<Fw>(f); const s = (k: keyof Fw, x: any) => setV({ ...v, [k]: x });
  const T = (k: keyof Fw, l: string, ph = '', type = 'text') => <label className="vl-f"><span>{l}</span><input className="vl-in" type={type} value={(v[k] as any) ?? ''} placeholder={ph} onChange={(e) => s(k, type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} /></label>;
  return (
    <Sheet title={f.id ? 'Modifier le transitaire' : 'Ajouter un transitaire'} onClose={onClose}>
      <form className="vl-form" onSubmit={(e) => { e.preventDefault(); if (v.name.trim().length >= 2) onSave({ ...v, name: v.name.trim() }); }}>
        {T('name', 'Nom', 'Ex. Transit Express Bamako')}
        <div className="vl-fg">{T('country', 'Pays')}{T('city', 'Ville', 'Bamako')}</div>
        <div className="vl-fg">{T('phone', 'Téléphone')}{T('whatsapp', 'WhatsApp')}</div>
        <div className="vl-fg">{T('email', 'E-mail')}{T('website', 'Site')}</div>
        {T('china_office', 'Entrepôt en Chine', 'Guangzhou, Yiwu…')}
        <div className="vl-fg">{T('seniority', 'Ancienneté', 'Depuis 2012, récent…')}<label className="vl-f"><span>Type</span><select value={v.base ?? ''} onChange={(e) => s('base', e.target.value || null)}><option value="">—</option><option value="local">Bureau dans le pays</option><option value="chine">Société en Chine</option><option value="international">Groupe international</option></select></label></div>
        <div className="vl-fg">{T('air_kg', 'Avion (F/kg)', '', 'number')}{T('air_days', 'Délai avion', '10–15 j')}</div>
        <div className="vl-fg">{T('sea_cbm', 'Bateau (F/m³)', '', 'number')}{T('sea_days', 'Délai bateau', '45–70 j')}</div>
        <div className="vl-checksf"><label><input type="checkbox" checked={!!v.sensitive} onChange={(e) => s('sensitive', e.target.checked)} /> Accepte les batteries</label><label><input type="checkbox" checked={!!v.door} onChange={(e) => s('door', e.target.checked)} /> Livre à la porte</label><label><input type="checkbox" checked={!!v.verified} onChange={(e) => s('verified', e.target.checked)} /> J’ai déjà travaillé avec eux</label></div>
        <label className="vl-f"><span>Note</span><select value={v.rating ?? ''} onChange={(e) => s('rating', e.target.value ? Number(e.target.value) : null)}><option value="">—</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select></label>
        <label className="vl-f"><span>Remarques</span><textarea className="vl-in" rows={3} value={v.notes ?? ''} onChange={(e) => s('notes', e.target.value)} /></label>
        <button type="submit" className="vl-btn ink big">Enregistrer</button>
      </form>
    </Sheet>
  );
}

function KeySheet({ shop, toast, onClose, onSaved }: { shop: any; toast: (m: string) => void; onClose: () => void; onSaved: () => void }) {
  const [k, setK] = useState(''); const [busy, setBusy] = useState(false);
  async function save() { setBusy(true); const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, gemini_key: k.trim() }, { onConflict: 'shop_id' }); setBusy(false); if (error) return toast(errText(error)); toast('Clé enregistrée'); onSaved(); }
  return <Sheet title="Clé IA (Gemini ou OpenRouter)" onClose={onClose}>
    <p className="muted" style={{ margin: '0 0 8px' }}>Vous payez par OpenRouter ? Collez votre clé OpenRouter (elle commence par <b>sk-or-</b>) : Zelvo l’utilise automatiquement. Sinon, une clé Gemini :</p>
    <ol className="cf-steps"><li>Ouvrez <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> avec votre compte Google.</li><li>Cliquez « Create API key », puis copiez la clé.</li><li>Collez-la ici. Elle reste sur votre serveur et n’est jamais affichée sur la boutique.</li></ol>
    <input className="vl-in" type="password" autoComplete="off" value={k} onChange={(e) => setK(e.target.value)} placeholder="Clé Gemini (AIza…) ou OpenRouter (sk-or-…)" />
    <button type="button" className="vl-btn ink big" style={{ width: '100%', marginTop: 12 }} disabled={busy || k.trim().length < 20} onClick={save}>Enregistrer</button>
  </Sheet>;
}

/* ===================== Petits éléments ===================== */
function Sec({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return <section className="vl-sec" id={'vl-' + id}><div className="vl-sh"><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{children}</section>;
}
const CAT_IC: [RegExp, string][] = [
  [/cuisine/i, 'M5 11h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 11h18M9 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4'],
  [/beaut|soin/i, 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z'],
  [/sport|bien/i, 'M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21.5l8.8-8.8a5 5 0 0 0 0-7.1z'],
  [/t[ée]l[ée]phone/i, 'M7 3h10v18H7zM11 18h2'],
  [/[ée]lectron|gadget/i, 'M13 2 4 14h7l-1 8 9-12h-7z'],
  [/auto|moto/i, 'M5 16h14l-2-6H7zM7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01M3 16h18'],
  [/b[ée]b[ée]|enfant/i, 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 14c1.5 1.5 4.5 1.5 6 0M9 10h.01M15 10h.01'],
  [/mode|access/i, 'M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c0 2-2 3-4 3S8 5 8 3z'],
  [/outil|brico/i, 'M14 6a4 4 0 0 0 5 5L11 19a2 2 0 0 1-3-3l8-8a4 4 0 0 0-2-2z'],
  [/bureau|[ée]cole/i, 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3'],
  [/solaire|[ée]nergie/i, 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4'],
  [/maison|rangement/i, 'M3 11l9-7 9 7v9H3zM9 20v-6h6v6'],
];
function Thumb({ img, name, cat, size }: { img?: any; name: string; cat?: string; size: number }) {
  const [bad, setBad] = useState(false);
  const url = img?.url && !bad ? img.url : null;
  const path = (CAT_IC.find(([r]) => r.test(cat || '')) || [null, 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2'])[1];
  return <span className={'vl-thumb' + (url ? ' img' : '')} style={{ width: size, height: size }} aria-hidden="true">{url ? <img src={url} alt="" loading="lazy" onError={() => setBad(true)} /> : <svg viewBox="0 0 24 24" width={size * 0.42} height={size * 0.42} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>}</span>;
}
function Fact({ k, v }: { k: string; v: any }) { return v ? <div className="vl-fact"><span>{k}</span><p>{v}</p></div> : null; }
function Ring({ v, size }: { v: number | null; size: number }) {
  const p = Math.max(0, Math.min(100, v || 0));
  return <div className={'vl-ring t-' + tone(v)} style={{ width: size, height: size }} aria-label={'Note ' + (v ?? '—') + ' sur 100'}><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" /><circle cx="20" cy="20" r="16" pathLength="100" style={{ strokeDasharray: p + ' 100' }} /></svg><b style={{ fontSize: size * 0.3 }}>{v ?? '—'}</b></div>;
}
function Progress({ steps, big }: { steps: string[]; big?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => Math.min(steps.length - 1, x + 1)), 7000); return () => clearInterval(t); }, [steps.length]);
  return <div className={'vl-prog' + (big ? ' big' : '')} role="status" aria-live="polite"><div className="vl-pbar"><i style={{ width: ((i + 1) / steps.length) * 100 + '%' }} /></div><ul>{steps.map((s, j) => <li key={s} className={j < i ? 'is-done' : j === i ? 'now' : ''}><span>{j < i ? '✓' : j === i ? <i className="vl-spin" /> : ''}</span>{s}</li>)}</ul></div>;
}
const IC: Record<string, string> = {
  spark: 'M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  radar: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 12l6-6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', key: 'M14 7a4 4 0 1 1-3.5 6L4 19v-3h2v-2h2l1.5-1.5A4 4 0 0 1 14 7z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5', bag: 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', check: 'M20 6 9 17l-5-5',
  alert: 'M12 4 2 20h20zM12 10v4M12 17v.01', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', chat: 'M4 5h16v11H9l-5 4z', mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
};
function Ic({ n }: { n: string }) { return <svg className="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={IC[n]} /></svg>; }
