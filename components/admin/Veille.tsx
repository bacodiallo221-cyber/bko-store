'use client';
import { api } from '@/lib/veilleApi';
import { safeNet, costsOf } from '@/lib/pricing';
import { loadCoach, type Coach } from './PriceCoach';
import { country as cname } from '@/lib/countries';
import { loadRules, ruleOf, saveRule, type Rule, type Rules } from '@/lib/rules';
import { enhancePhoto } from '@/lib/enhance';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb, shopBase } from '@/lib/supabase';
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

// ---- Vraies photos du produit (recherche d'images sur le web), vérifiées dans le navigateur ----
const FREE = /openverse|wikimedia|pexels|photo libre|x\.com|twitter|instagram|facebook|tiktok|reddit|youtube/i;
function loads(url: string) { return new Promise<boolean>((res) => { if (!url) return res(false); const im = new Image(); im.referrerPolicy = 'no-referrer'; const t = setTimeout(() => res(false), 6000); im.onload = () => { clearTimeout(t); res(im.naturalWidth >= 150); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = url; }); }
const picQuery = (it: Item) => String(it.data?.keywords_en || it.name || '').slice(0, 100);

export default function Veille({ shop, toast, onGo }: { shop: any; toast: (m: string) => void; onGo: (t: string) => void }) {
  const [tab, setTab] = useState<'radar' | 'ask' | 'dossiers' | 'carnet'>('radar');
  const [zone, setZone] = useState('fr'); const [country, setCountry] = useState('Mali');
  const [cat, setCat] = useState('Toutes'); const [prefs, setPrefs] = useState<{ usd: number; budget: number; air?: number; cpa?: number; sourcing?: string }>({ sourcing: 'local', usd: 600, budget: 300000, air: 10000, cpa: 2500 });
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [items, setItems] = useState<Item[] | null>(null); const [fws, setFws] = useState<Fw[]>([]);
  const [busy, setBusy] = useState(''); const [open, setOpen] = useState<Item | null>(null);
  const [ask, setAsk] = useState<{ name?: string; image?: any } | null>(null); const [keySheet, setKeySheet] = useState(false);
  const [sort, setSort] = useState<'verdict' | 'score' | 'marge' | 'hausse'>('verdict'); const [calm, setCalm] = useState(false);
  const [durable, setDurable] = useState(false); const [urgent, setUrgent] = useState(false); const [cfg, setCfg] = useState(false); const [inBudget, setInBudget] = useState(false); const [launchIt, setLaunchIt] = useState<Item | null>(null);

  // Photos des fiches du radar : cherchées après coup (vraie photo sur les pages du produit, sinon banque d'images libre),
  // pour ne pas ralentir le radar. Une seule tentative par fiche.
  const picAsked = useRef<Set<string>>(new Set()); const [picBusy, setPicBusy] = useState(false); const [picker, setPicker] = useState<Item | null>(null);
  // Photo à chercher : pas de photo, ou une photo d'illustration d'une banque libre (à remplacer par la vraie).
  const [hasSerper, setHasSerper] = useState(false); const [serperSheet, setSerperSheet] = useState(false);
  // Photo à chercher : pas de photo, photo d'illustration ou vignette de réseau social ; avec Google (Serper), on refait aussi les anciennes.
  const tryK = hasSerper ? 'pic_try_g' : 'pic_try';
  const picDue = (d: any) => { const by = String(d?.image?.by || ''); if (by === 'Votre photo' || d?.pic_v) return false;
    const need = !d?.image || FREE.test(by) || (hasSerper && !d?.pic_v); return need && (!d?.[tryK] || Date.now() - +new Date(d[tryK]) > 864e5); };
  const savePic = useCallback(async (x: Item, cand: any) => {
    const j: any = await api({ action: 'keep', shop: shop.id, item: x.id, cand });
    setItems((l) => (l || []).map((y) => (y.id === x.id ? { ...y, data: j.data || y.data } : y)));
    setOpen((o) => (o?.id === x.id ? { ...o, data: j.data || o!.data } : o));
    return j;
  }, [shop.id]);
  const askPics = useCallback(async (list: Item[], force = false) => {
    const todo = list.filter((x) => (force ? x.data?.image?.by !== 'Votre photo' && !x.data?.pic_v : picDue(x.data) && !picAsked.current.has(x.id))).slice(0, 10);
    if (!todo.length) { if (force) toast('Toutes les fiches ont déjà leur vraie photo. Pour en changer, cliquez sur la photo.'); return; }
    todo.forEach((x) => picAsked.current.add(x.id)); setPicBusy(true); let found = 0, apiErr = '';
    for (let i = 0; i < todo.length; i += 3) {
      await Promise.all(todo.slice(i, i + 3).map(async (x) => {
        try {
          const j: any = await api({ action: 'imgsearch', shop: shop.id, q: picQuery(x) });
          let pick: any = null;
          for (const c of (j.items || []).slice(0, 8)) { if (await loads(c.url)) { pick = c; break; } if (await loads(c.thumb)) { pick = { ...c, url: c.thumb }; break; } }
          if (pick) { await savePic(x, pick); found++; return; }
        } catch (e: any) { apiErr = e.message; }
        const data = { ...(x.data || {}), [tryK]: new Date().toISOString() };
        await sb().from('veille_items').update({ data }).eq('id', x.id);
        setItems((l) => (l || []).map((y) => (y.id === x.id ? { ...y, data } : y)));
      }));
    }
    setPicBusy(false);
    if (force) toast(found ? found + ' vraie' + (found > 1 ? 's' : '') + ' photo' + (found > 1 ? 's' : '') + ' ajoutée' + (found > 1 ? 's' : '') + '. Cliquez sur une photo pour en choisir une autre.' : apiErr || 'Pas de photo trouvée : cliquez sur la photo de la fiche pour chercher ou ajouter la vôtre.');
  }, [toast, shop.id, savePic, tryK]);
  useEffect(() => { if (!picBusy && items && hasKey) askPics(items.filter((x) => x.kind === 'radar')); }, [items, picBusy, askPics, hasKey]);
  // Avec Google (Serper) : la disponibilité sur place est vérifiée toute seule pour les 6 premières fiches.
  const locAsked = useRef<Set<string>>(new Set()); const [locBusy, setLocBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: it, error }, { data: fw }, { data: ig }] = await Promise.all([
      sb().from('veille_items').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(300),
      sb().from('forwarders').select('*').eq('shop_id', shop.id).order('verified', { ascending: false }).order('name'),
      sb().from('shop_integrations').select('*').eq('shop_id', shop.id).maybeSingle(),
    ]);
    if (error) { toast(errText(error)); setItems([]); } else setItems((it || []) as Item[]);
    setFws((fw || []) as Fw[]); setHasKey(!!ig?.gemini_key); setHasSerper(!!(ig as any)?.serper_key);
    const vp = (ig as any)?.veille_prefs || {};
    setPrefs({ sourcing: vp.sourcing || 'local', usd: Number(vp.usd) || 600, budget: Number(vp.budget) || 300000, air: Number(vp.air) || 10000, cpa: vp.cpa != null ? Number(vp.cpa) : 2500 });
    if (vp.country && ALLC.some((c) => c.name === vp.country)) { setCountry(vp.country); setZone(ZONES.find((z) => z.c.some((c) => c[0] === vp.country))!.k); }
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  // Les règles changent avec le pays choisi : bénéfice visé, seuil fragile, pub estimée, achat sur place ou à l'étranger.
  const [rules, setRules] = useState<Rules>({}); useEffect(() => { loadRules(shop.id).then(setRules); }, [shop.id]);
  const code = ALLC.find((c) => c.name === country)?.iso || 'ML'; const rule = ruleOf(rules, code); MIN_NET = rule.goal; SAFE_MIN = rule.safe; SUPPLY = rule.supply || 0; LOCAL_BUY = rule.sourcing !== 'import';
  useEffect(() => { setPrefs((x) => ({ ...x, cpa: rule.cpa, sourcing: rule.sourcing })); }, [rule.cpa, rule.sourcing]);
  const patchRule = async (p: Partial<Rule>) => { setRules((r) => ({ ...r, [code]: { ...(r[code] || {}), ...p } })); const { error } = await saveRule(shop.id, code, p); if (error) toast(errText(error)); };
  const savePrefs = async (p: any) => { await sb().from('shop_integrations').upsert({ shop_id: shop.id, veille_prefs: { usd: prefs.usd, budget: prefs.budget, air: prefs.air, cpa: prefs.cpa, sourcing: prefs.sourcing, country, ...p } }, { onConflict: 'shop_id' }); };
  const pickCountry = (c: string) => { setCountry(c); savePrefs({ country: c }); };

  const all = items || [];
  const radarAll = all.filter((i) => i.kind === 'radar' && i.country === country);
  const lastBatch = radarAll[0]?.created_at;
  const radar = useMemo(() => {
    let x = radarAll.filter((i) => !lastBatch || Math.abs(+new Date(i.created_at) - +new Date(lastBatch)) < 120000 || i.saved);
    if (cat !== 'Toutes') x = x.filter((i) => (i.data?.category || '').toLowerCase().includes(cat.split(' ')[0].toLowerCase()));
    if (calm) x = x.filter((i) => i.data?.saturation !== 'forte');
    if (urgent) x = x.filter((i) => i.data?.need === 'urgent');
    if (durable) x = x.filter((i) => i.data?.lasting === 'durable');
    if (inBudget && prefs.budget) x = x.filter((i) => { const u = unitCost(i.data || {}, prefs.usd, prefs.air || 0); return !u || u * 10 <= prefs.budget; });
    const ur = (i: Item) => (i.data?.need === 'urgent' ? 1 : 0);
    const vr = (i: Item) => ({ go: 2, watch: 1, no: 0 })[radarVerdict(i.data || {}, i.score)[0]];
    return [...x].sort((a, b) => sort === 'verdict' ? vr(b) - vr(a) || ur(b) - ur(a) || (b.score || 0) - (a.score || 0) : sort === 'marge' ? (LOCAL_BUY ? (maxBuy(b.data || {}) || 0) - (maxBuy(a.data || {}) || 0) : (b.data?.margin_fcfa || 0) - (a.data?.margin_fcfa || 0)) : sort === 'hausse' ? (b.data?.trend === 'hausse' ? 1 : 0) - (a.data?.trend === 'hausse' ? 1 : 0) || (b.score || 0) - (a.score || 0) : (b.score || 0) - (a.score || 0));
  }, [radarAll, lastBatch, cat, calm, sort, durable, urgent, inBudget, prefs, rules]);
  useEffect(() => {
    if (!hasSerper || locBusy) return;
    const next = radar.filter((x) => !x.data?.local_check && !locAsked.current.has(x.id)).slice(0, 6 - radar.slice(0, 6).filter((x) => x.data?.local_check).length);
    const it = next[0]; if (!it || radar.indexOf(it) > 5) return;
    locAsked.current.add(it.id); setLocBusy(true);
    api({ action: 'local', shop: shop.id, item: it.id }).then((j: any) => setItems((l) => (l || []).map((y) => (y.id === it.id ? { ...y, data: j.data || y.data } : y)))).catch(() => {}).finally(() => setLocBusy(false));
  }, [radar, hasSerper, locBusy, shop.id]);
  const season = radar[0]?.data?.season || radarAll[0]?.data?.season || [];
  const dossiers = all.filter((i) => (i.kind === 'dossier' || i.saved) && i.kind !== 'question');
  const questions = all.filter((i) => i.kind === 'question');
  const zoneObj = ZONES.find((z) => z.k === zone)!; const C = ALLC.find((c) => c.name === country) || ALLC[0];

  async function runRadar() {
    if (!hasKey) return setKeySheet(true);
    setBusy('radar');
    try { const j = await api({ action: 'radar', shop: shop.id, zone: zoneObj.l, country, category: cat === 'Toutes' ? '' : cat, budget: prefs.budget, usd: prefs.usd, air_kg: prefs.air, cpa: prefs.cpa, min_net: MIN_NET, sourcing: prefs.sourcing }); await load(); toast(j.partial ? 'Radar à jour, mais la recherche « ' + j.partial + ' » n’a pas répondu : relancez dans quelques minutes pour l’avoir aussi.' : 'Radar à jour : marges recalculées et liens vérifiés'); }
    catch (e: any) { toast(e.message); }
    setBusy('');
  }
  async function patch(it: Item, p: Partial<Item>) {
    const { data, error } = await sb().from('veille_items').update({ ...p, updated_at: new Date().toISOString() }).eq('id', it.id).select().single();
    if (error) return toast(errText(error));
    setItems((l) => (l || []).map((x) => (x.id === it.id ? (data as Item) : x))); if (open?.id === it.id) setOpen(data as Item);
  }
  // Relit une fiche après « Tester ce produit » (le serveur y a noté le produit créé).
  async function reloadItem(id: string) {
    const { data } = await sb().from('veille_items').select('*').eq('id', id).maybeSingle();
    if (!data) return; setItems((l) => (l || []).map((x) => (x.id === id ? (data as Item) : x))); setOpen((o) => (o?.id === id ? (data as Item) : o));
  }
  async function remove(it: Item) {
    const { error } = await sb().from('veille_items').delete().eq('id', it.id); if (error) return toast(errText(error));
    setItems((l) => (l || []).filter((x) => x.id !== it.id)); setOpen(null); toast('Supprimé');
  }

  if (open) return <Dossier it={open} shop={shop} toast={toast} prefs={prefs} fws={fws} onBack={() => setOpen(null)} onPatch={(p) => patch(open, p)} onRemove={() => remove(open)} onGo={onGo} onAnalyze={(n, im) => setAsk({ name: n, image: im })} onReload={() => reloadItem(open.id)} />;

  return (
    <div className="vl">
      <header className="vl-top">
        <div className="vl-tabs" role="tablist" aria-label="Veille">
          {([['radar', 'Radar des tendances'], ['ask', 'Question libre'], ['dossiers', 'Mes dossiers'], ['carnet', 'Transitaires']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'dossiers' && dossiers.length > 0 && <small>{dossiers.length}</small>}{k === 'carnet' && fws.length > 0 && <small>{fws.length}</small>}</button>))}
        </div>
        <button type="button" className="vl-btn ink" onClick={() => setAsk({})}><Ic n="spark" /> Analyser un produit</button>
      </header>

      {hasKey === false && <div className="vl-key"><Ic n="key" /><div><b>Branchez l’IA pour lancer la veille</b><span>Une clé OpenRouter (openrouter.ai, quelques dollars de crédit) suffit. Elle sert aussi au Studio IA.</span></div><button type="button" className="vl-btn lime" onClick={() => setKeySheet(true)}>Ajouter ma clé</button></div>}

      {hasKey && !hasSerper && <div className="vl-key"><Ic n="img" /><div><b>Vraies photos et annonces locales précises : branchez Google</b><span>Gratuit (2 500 recherches, sans carte). Zelvo trouve alors les vraies photos des produits sur Amazon, AliExpress, Alibaba… et les vraies annonces au pays (Coin Afrique, Facebook), avec les prix.</span></div><button type="button" className="vl-btn lime" onClick={() => setSerperSheet(true)}>Brancher Google</button></div>}
      {tab === 'radar' && <>
        <section className="vl-market">
          {radarAll.length > 0 && !cfg ? <div className="vl-sum">
            <div><b>{country}</b><span>{cat === 'Toutes' ? 'Toutes catégories' : cat} · {LOCAL_BUY ? 'achat sur place' : 'achat à l’étranger'} · budget {num(prefs.budget)} F · 1 $ = {prefs.usd} F · pub {num(prefs.cpa || 0)} F/vente</span></div>
            <button type="button" className="vl-btn ghost sm" onClick={() => setCfg(true)}>⚙ Modifier</button>
            <button type="button" className="vl-btn lime" disabled={busy === 'radar'} onClick={runRadar}>{busy === 'radar' ? <><i className="vl-spin" /> Recherche…</> : <><Ic n="radar" /> Actualiser le radar</>}</button>
          </div> : <>
          <div className="vl-zones" role="group" aria-label="Zone">{ZONES.map((z) => <button key={z.k} type="button" className={zone === z.k ? 'on' : ''} onClick={() => { setZone(z.k); pickCountry(z.c[0][0]); }}>{z.l}</button>)}</div>
          <div className="vl-mrow">
            <label className="vl-f"><span>Pays de vente</span><select value={country} onChange={(e) => pickCountry(e.target.value)}>{zoneObj.c.map((c) => <option key={c[0]}>{c[0]}</option>)}</select></label>
            <label className="vl-f"><span>Catégorie</span><select value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="vl-f"><span>J’achète surtout</span><select className="vl-in" value={prefs.sourcing || 'local'} onChange={(e) => { setPrefs({ ...prefs, sourcing: e.target.value }); patchRule({ sourcing: e.target.value as any }); }}><option value="local">Sur place, au marché</option><option value="import">À l’étranger (Chine…)</option></select></label>
            <label className="vl-f"><span>Budget stock (F)</span><input inputMode="numeric" value={num(prefs.budget)} onChange={(e) => setPrefs({ ...prefs, budget: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>1 $ =</span><input inputMode="numeric" value={prefs.usd} onChange={(e) => setPrefs({ ...prefs, usd: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>Avion F/kg</span><input inputMode="numeric" value={num(prefs.air || 0)} onChange={(e) => setPrefs({ ...prefs, air: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => savePrefs({})} /></label>
            <label className="vl-f sm"><span>Pub / vente</span><input inputMode="numeric" value={num(prefs.cpa || 0)} onChange={(e) => setPrefs({ ...prefs, cpa: Number(e.target.value.replace(/\D/g, '')) || 0 })} onBlur={() => patchRule({ cpa: prefs.cpa || 0 })} /></label>
            <button type="button" className="vl-btn lime big" disabled={busy === 'radar'} onClick={runRadar}>{busy === 'radar' ? <><i className="vl-spin" /> Recherche en cours…</> : <><Ic n="radar" /> Actualiser le radar</>}</button>
            {radarAll.length > 0 && <button type="button" className="vl-btn ghost" onClick={() => setCfg(false)}>Fermer</button>}
          </div></>}
          {lastBatch && Date.now() - +new Date(lastBatch) > 7 * 864e5 && <p className="vl-stale">Ce radar date de {Math.floor((Date.now() - +new Date(lastBatch)) / 864e5)} jours : les tendances bougent vite, actualisez-le avant de choisir.</p>}
          <p className="vl-mute">{lastBatch ? <>Dernière recherche : {fullDate(lastBatch)} · {radarAll.length} produits suivis pour {country}</> : <>Aucune recherche pour {country}. Lancez le radar : l’IA cherche sur le web ce qui se vend en ce moment et le note pour ce pays.</>}</p>
        </section>

        {busy === 'radar' && <Progress steps={['TikTok, Instagram, YouTube, Pinterest, Reddit : ce qui buzze dans le monde', 'Pubs Facebook qui tournent, Amazon, AliExpress, Temu', 'Afrique : pages et groupes Facebook, TikTok, Jumia, Jiji, Coin Afrique, Telegram', 'Concurrence et prix au ' + country, 'Fusion des deux recherches, marges et notes']} />}

        {season.length > 0 && <div className="vl-season">{season.map((s: any, i: number) => <div key={i}><Ic n="cal" /><b>{s.label}</b><span>{s.when}</span><p>{s.tip}</p></div>)}</div>}

        {radarAll.length > 0 && <div className="vl-filters">
          <div className="vl-seg">{([['verdict', 'À tester d’abord'], ['score', 'Meilleure note'], ['marge', 'Plus grosse marge'], ['hausse', 'En hausse']] as const).map(([k, l]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</div>
          <div className="vl-chips">
          <label className="vl-chip"><input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} /> Peu de concurrence au {country}</label>
          <label className="vl-chip"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> 🚨 Besoins urgents</label>
          <label className="vl-chip"><input type="checkbox" checked={durable} onChange={(e) => setDurable(e.target.checked)} /> Durables seulement</label>
          <label className="vl-chip" title="10 pièces de test, transport compris, dans votre budget stock"><input type="checkbox" checked={inBudget} onChange={(e) => setInBudget(e.target.checked)} /> Dans mon budget</label>
          </div>
          <div className="vl-tools">
          <button type="button" className="vl-ln" disabled={picBusy} onClick={() => askPics(radar, true)}>{picBusy ? 'Recherche des vraies photos…' : '📷 Chercher les vraies photos'}</button>
          <a className="vl-ln" href={L.cc} target="_blank" rel="noopener">TikTok Creative Center ↗</a>
          <a className="vl-ln" href={L.meta('livraison gratuite paiement à la livraison', C.iso)} target="_blank" rel="noopener">Pubs actives au {country} ↗</a>
          </div>
        </div>}

        {items === null ? <div className="cp-skel" style={{ height: 320 }} /> : !radar.length && radarAll.length > 0 && busy !== 'radar' ? (
          <div className="vl-empty"><Ic n="radar" /><b>Aucun produit avec ces filtres</b><span>Retirez un filtre (catégorie, durables, budget, concurrence) pour revoir toute la liste.</span><button type="button" className="vl-btn ghost sm" onClick={() => { setCat('Toutes'); setUrgent(false); setCalm(false); setDurable(false); setInBudget(false); }}>Tout afficher</button></div>
        ) : !radar.length && busy !== 'radar' ? (
          <div className="vl-empty"><Ic n="radar" /><b>Le radar est vide pour {country}</b><span>Cliquez sur « Actualiser le radar » : deux recherches en même temps, l’une sur les réseaux et boutiques du monde entier, l’autre sur les réseaux et marketplaces africains. Les produits vus des deux côtés passent en tête.</span></div>
        ) : (
          <>{radar.length > 0 && <p className="vl-mute vl-count">{radar.filter((i) => radarVerdict(i.data || {}, i.score)[0] === 'go').length} à tester en premier · {radar.filter((i) => radarVerdict(i.data || {}, i.score)[0] === 'watch').length} à surveiller · {radar.filter((i) => radarVerdict(i.data || {}, i.score)[0] === 'no').length} à éviter. Le verdict suit une règle fixe : besoin du client, note, prix, concurrence, durée.</p>}
          <div className="vl-grid">{radar.map((it) => <RadarCard key={it.id} it={it} C={C} onSave={() => patch(it, { saved: !it.saved, status: it.saved ? 'nouveau' : 'suivi' })} onAnalyze={() => setAsk({ name: it.name, image: it.data?.image })} onLaunch={() => setLaunchIt(it)} onOpen={() => onGo('products')} onPhoto={() => setPicker(it)} onData={(data) => setItems((l) => (l || []).map((y) => (y.id === it.id ? { ...y, data } : y)))} shopId={shop.id} />)}</div></>
        )}
      </>}

      {tab === 'ask' && <Questions shop={shop} toast={toast} country={country} C={C} zone={zoneObj.l} prefs={prefs} hasKey={!!hasKey} onKey={() => setKeySheet(true)} list={questions} onAdd={(it) => setItems((l) => [it, ...(l || []).filter((x) => x.id !== it.id)])} onRemove={remove} />}
      {tab === 'dossiers' && <Dossiers list={dossiers} onOpen={setOpen} onNew={() => setAsk({})} />}
      {tab === 'carnet' && <Carnet shop={shop} toast={toast} list={fws} country={country} hasKey={!!hasKey} onKey={() => setKeySheet(true)} reload={load} />}

      {ask && <Analyze shop={shop} toast={toast} init={ask.name || ''} initImage={ask.image} country={country} zone={zoneObj.l} prefs={prefs} hasKey={!!hasKey} onKey={() => { setAsk(null); setKeySheet(true); }} onClose={() => setAsk(null)} onDone={(it) => { setAsk(null); setItems((l) => [it, ...(l || [])]); setOpen(it); }} />}
      {serperSheet && <SerperSheet shop={shop} toast={toast} onClose={() => setSerperSheet(false)} onSaved={() => { setSerperSheet(false); setHasSerper(true); picAsked.current.clear(); locAsked.current.clear(); toast('Google branché : les vraies photos arrivent.'); }} />}
      {picker && <PhotoPicker it={picker} shop={shop} toast={toast} onClose={() => setPicker(null)} onPick={async (c) => { try { await savePic(picker, c); setPicker(null); toast('Photo enregistrée'); } catch (e: any) { toast(e.message); } }} />}
      {launchIt && <LaunchSheet it={launchIt} d={launchIt.data || {}} shop={shop} prefs={prefs} toast={toast} onClose={() => setLaunchIt(null)} onDone={() => reloadItem(launchIt.id)} onGo={onGo} />}
      {keySheet && <KeySheet shop={shop} toast={toast} onClose={() => setKeySheet(false)} onSaved={() => { setKeySheet(false); setHasKey(true); }} />}
    </div>
  );
}

// Verdict du radar, calculé à partir des chiffres de la fiche (note, marge calculée, concurrence, durée) : la règle est la même pour tous.
// Bénéfice minimum voulu par la boutique (Réglages), appliqué au verdict du radar et à « Tester ce produit ».
let MIN_NET = 7000; let LOCAL_BUY = true; let SAFE_MIN = 2500; let SUPPLY = 0;
// Achat sur place : ce qui compte n'est pas la marge d'import, c'est le prix d'achat à ne pas dépasser au marché.
const SAFE = () => safeNet(MIN_NET, SAFE_MIN);
const maxBuy = (d: any, soft = false) => d.sell_fcfa ? Math.max(0, Math.floor((d.sell_fcfa - (d.calc?.pub ?? 2500) - (d.calc?.liv ?? 1500) - SUPPLY - (soft ? SAFE() : MIN_NET)) / 100) * 100) : null;
function radarVerdict(d: any, score: number | null): ['go' | 'watch' | 'no', string, string] {
  const sc = score ?? 0; const m = LOCAL_BUY ? null : d.margin_fcfa; const mb = LOCAL_BUY ? maxBuy(d) : null;
  if (LOCAL_BUY && d.sell_fcfa && maxBuy(d, true)! < d.sell_fcfa * 0.15) return ['no', 'À éviter', 'prix de vente trop bas pour être rentable après pub et livraison'];
  if (m != null && m < 1000) return ['no', 'À éviter', 'marge trop faible après pub et livraison'];
  if (sc < 50) return ['no', 'À éviter', 'note trop basse pour ce pays'];
  if (d.need === 'gadget') return ['no', 'À éviter', 'gadget : personne n’en a vraiment besoin'];
  const minus: string[] = []; if (mb != null && mb < d.sell_fcfa * 0.2) minus.push('petit bénéfice, sous ' + num(MIN_NET) + ' F');
  if (d.saturation === 'forte') minus.push('beaucoup de concurrence'); if (d.lasting === 'mode') minus.push('buzz passager');
  if (m != null && m < MIN_NET) minus.push('petite marge, sous ' + num(MIN_NET) + ' F'); if (d.trend === 'baisse') minus.push('demande en baisse'); if (d.battery && !LOCAL_BUY) minus.push('batterie : transport plus cher');
  if (sc >= 70 && !minus.length) {
    const plus = [d.need === 'urgent' && 'besoin urgent', sc >= 80 && 'très bien noté', (LOCAL_BUY ? (mb || 0) >= d.sell_fcfa * 0.5 : m >= MIN_NET * 2) && 'grosse marge possible', d.saturation === 'faible' && 'peu de concurrence', d.lasting === 'durable' && 'besoin durable', d.cross && 'vu en Afrique et dans le monde'].filter(Boolean);
    return ['go', 'À tester en premier', (plus.length ? plus : ['bonne note', LOCAL_BUY ? 'à trouver au marché' : 'marge correcte']).join(', ')];
  }
  return ['watch', 'À surveiller', minus.join(', ') || 'note moyenne'];
}
const CA = ['ML', 'SN', 'CI', 'BJ', 'TG', 'BF', 'CM', 'GN', 'NE', 'GA', 'CG', 'CD'];
function LocalBox({ it, C, shopId, onData, compact }: { it: Item; C: Cn; shopId: string; onData: (d: any) => void; compact?: boolean }) {
  const d = it.data || {}; const name = it.name; const lc = d.local_check; const city = lc?.city || ({ ML: 'Bamako', BF: 'Ouagadougou', SN: 'Dakar', CI: 'Abidjan', GN: 'Conakry', NE: 'Niamey', BJ: 'Cotonou', TG: 'Lomé', CM: 'Douala', GA: 'Libreville', CG: 'Brazzaville', CD: 'Kinshasa', MR: 'Nouakchott', MA: 'Casablanca', TD: 'N’Djamena' } as Record<string, string>)[C.iso] || C.name;
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const status = lc?.status;
  const st = status === 'oui' ? ['ok', '📍 Déjà vendu au ' + C.name] : status === 'non' ? ['warn', '✈️ Pas trouvé au ' + C.name + ' : à importer'] : status === 'incertain' ? ['info', '❓ Pistes trouvées, non confirmées']
    : d.local === 'oui' ? ['mute', '❓ Peut-être vendu sur place (pas encore vérifié)'] : d.local === 'non' ? ['mute', '❓ Sans doute à importer (pas encore vérifié)'] : ['mute', '❓ Pas encore vérifié au ' + C.name];
  async function check() {
    setBusy(true); setErr('');
    try { const j: any = await api({ action: 'local', shop: shopId, item: it.id }); onData(j.data); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  const [open, setOpen] = useState(false);
  if (compact && !open) {
    const prices = (lc?.listings || []).map((x: any) => x.price_fcfa).filter(Boolean).sort((a: number, b: number) => a - b);
    const line = status === 'oui' ? `${lc.listings.length} annonce${lc.listings.length > 1 ? 's' : ''} à ${city}${prices.length ? ' · ' + (prices.length > 1 && prices[0] !== prices[prices.length - 1] ? num(prices[0]) + ' – ' + num(prices[prices.length - 1]) : num(prices[0])) + ' F' : ''}` : status === 'non' ? 'Aucune annonce trouvée : peu de concurrence' : busy ? 'Vérification…' : 'Cliquez pour vérifier';
    return <button type="button" className={'vc-loc l-' + st[0]} onClick={() => setOpen(true)}>
      <b>{status === 'oui' ? '📍 Déjà vendu sur place' : status === 'non' ? '✈️ À importer' : '❓ Vendu sur place ?'}</b><span>{line}</span><i>›</i></button>;
  }
  return <div className={'vl-local l-' + st[0]}>
    {compact && <button type="button" className="vc-x" onClick={() => setOpen(false)} aria-label="Réduire">×</button>}
    <b>{st[1]}</b>
    {lc?.summary ? <span>{lc.summary}</span> : !lc && d.local_source ? <span>Piste de la veille : {d.local_source}</span> : null}
    {lc?.listings?.length > 0 && <ul className="vl-lst">{lc.listings.map((x: any, i: number) => <li key={i}>
      <span className="w">{x.where}</span><span className="n">{[x.seller, x.city].filter(Boolean).join(' · ') || 'Annonce'}{x.date ? ' · ' + x.date : ''}</span>
      {x.price_fcfa ? <b>{num(x.price_fcfa)} F</b> : null}
      {x.url && <a href={x.url} target="_blank" rel="noopener">Voir ↗</a>}{(x.v === 'source' || x.v === 'ok') && <em>✓ {lc.by === 'google' ? 'trouvé par Google' : 'lien vérifié'}</em>}{x.snippet && <small className="sn">{x.snippet}</small>}</li>)}</ul>}
    {lc?.import_note && status !== 'oui' && <span>{lc.import_note}</span>}
    {err && <span className="t-bad" style={{ color: 'var(--bad)' }}>{err}</span>}
    <div className="vl-local-l">
      <button type="button" className="vl-btn sm ink" disabled={busy} onClick={check}>{busy ? <><i className="vl-spin" /> Recherche au {C.name}… (20 s)</> : lc ? '🔄 Revérifier' : '🔎 Vérifier si c’est vendu à ' + city}</button>
      {lc?.at && <small>vérifié le {fullDate(lc.at)}</small>}
    </div>
    <div className="vl-local-l"><span>Voir vous-même :</span>
      <a href={'https://www.facebook.com/marketplace/' + (C.iso === 'ML' ? 'bamako/' : '') + 'search?query=' + enc(name)} target="_blank" rel="noopener">Marketplace</a>
      {CA.includes(C.iso) && <a href={'https://' + C.iso.toLowerCase() + '.coinafrique.com/search?keyword=' + enc(name)} target="_blank" rel="noopener">Coin Afrique</a>}
      <a href={'https://www.facebook.com/search/posts/?q=' + enc(name + ' ' + city)} target="_blank" rel="noopener">Facebook</a>
      <a href={'https://www.tiktok.com/search?q=' + enc(name + ' ' + city)} target="_blank" rel="noopener">TikTok</a></div>
  </div>;
}
function SerperSheet({ shop, toast, onClose, onSaved }: { shop: any; toast: (m: string) => void; onClose: () => void; onSaved: () => void }) {
  const [k, setK] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    const v = k.trim(); if (v.length < 20) return toast('Collez la clé complète (une longue suite de lettres et de chiffres).');
    setBusy(true); const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, serper_key: v }, { onConflict: 'shop_id' }); setBusy(false);
    if (error) return toast(/serper_key/.test(error.message) ? 'Lancez d’abord le script Supabase à jour (il ajoute la place pour cette clé).' : errText(error));
    onSaved();
  }
  return <Sheet title="🔎 Brancher Google (Serper)" onClose={onClose}>
    <ol className="vl-steps2">
      <li>Ouvrez <a href="https://serper.dev" target="_blank" rel="noopener"><b>serper.dev</b> ↗</a> et cliquez <b>Sign up</b> : connectez-vous avec votre compte Google. Pas de carte bancaire.</li>
      <li>Une fois connecté, ouvrez <b>API Key</b> dans le menu de gauche et cliquez sur l’icône pour copier la clé.</li>
      <li>Collez-la ici puis enregistrez.</li>
    </ol>
    <input className="vl-in" value={k} onChange={(e) => setK(e.target.value)} placeholder="Votre clé Serper" autoComplete="off" spellCheck={false} />
    <p className="vl-mute">2 500 recherches gratuites, une seule fois. Une photo = 1 recherche ; une vérification « vendu sur place » = 3 ou 4. Ça fait environ 300 produits analysés. Ensuite : 50 $ pour 50 000 recherches, seulement si vous le voulez.</p>
    <button type="button" className="vl-btn lime big" style={{ width: '100%' }} disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer la clé'}</button>
  </Sheet>;
}
// Choisir la vraie photo : propositions du web, Google Images, ou votre propre photo.
function PhotoPicker({ it, shop, toast, onClose, onPick }: { it: Item; shop: any; toast: (m: string) => void; onClose: () => void; onPick: (c: any) => void }) {
  const [q, setQ] = useState(picQuery(it)); const [list, setList] = useState<any[] | null>(null); const [busy, setBusy] = useState(false); const [up, setUp] = useState(false);
  const search = useCallback(async (qq: string) => {
    setBusy(true); setList(null);
    try { const j: any = await api({ action: 'imgsearch', shop: shop.id, q: qq }); setList(j.items || []); } catch (e: any) { toast(e.message); setList([]); }
    setBusy(false);
  }, [shop.id, toast]);
  useEffect(() => { search(picQuery(it)); }, [it, search]);
  async function own(f?: File) {
    if (!f) return; if (f.size > 5_000_000) return toast('Photo trop lourde (5 Mo max).');
    setUp(true); try { const url = await uploadFile(sb(), shop.id, f, 'veille'); onPick({ url, by: 'Votre photo', page: null }); } catch (e: any) { toast(errText(e)); } setUp(false);
  }
  return <Sheet title="📷 Choisir la vraie photo" onClose={onClose} wide>
    <form className="vl-paste" onSubmit={(e) => { e.preventDefault(); search(q); }}><input className="vl-in" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Recherche" /><button type="submit" className="vl-btn ink" disabled={busy}>Chercher</button></form>
    <p className="vl-mute">Touchez la photo qui montre exactement le produit. Astuce : en anglais, on trouve plus de photos (ex. « neck fan portable »).</p>
    {list === null ? <div className="vl-picgrid">{Array.from({ length: 8 }).map((_, i) => <span key={i} className="cp-skel" style={{ aspectRatio: '1' }} />)}</div>
      : list.length ? <div className="vl-picgrid">{list.map((c, i) => <button key={i} type="button" onClick={() => onPick(c)} title={c.by}><img src={c.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} /><small>{c.by}</small></button>)}</div>
      : <p className="vl-note">Aucune photo trouvée avec cette recherche. Essayez d’autres mots, ou utilisez Google Images puis enregistrez la photo et ajoutez-la ci-dessous.</p>}
    <div className="ls-acts" style={{ marginTop: 12 }}>
      <a className="vl-btn ghost" href={'https://www.google.com/search?tbm=isch&q=' + enc(q)} target="_blank" rel="noopener">Google Images ↗</a>
      <a className="vl-btn ghost" href={'https://www.alibaba.com/trade/search?SearchText=' + enc(q)} target="_blank" rel="noopener">Alibaba ↗</a>
      <label className="vl-btn lime" style={{ cursor: 'pointer' }}>{up ? 'Envoi…' : '📷 Ma propre photo'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { own(e.target.files?.[0]); e.target.value = ''; }} /></label>
    </div>
  </Sheet>;
}
const unitCost = (d: any, usd: number, air: number) => d.calc ? (d.calc.buy || 0) + (d.calc.ship || 0) : Number(d.buy_usd) ? Number(d.buy_usd) * usd + (Number(d.weight_kg) || 0.3) * air : 0;

function RadarCard({ it, C, onSave, onAnalyze, onLaunch, onOpen, onPhoto, onData, shopId }: { it: Item; C: Cn; onSave: () => void; onAnalyze: () => void; onLaunch: () => void; onOpen: () => void; onPhoto: () => void; onData: (d: any) => void; shopId: string }) {
  const d = it.data || {}; const q = d.keywords_en || it.name; const seen = arr(d.seen_on); const v = radarVerdict(d, it.score);
  const [more, setMore] = useState(false);
  const url = d.image?.url;
  return (
    <article className={'vc v-' + v[0]}>
      {/* Photo en grand, verdict et note par-dessus */}
      <div className="vc-ph">
        {url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="vc-noph"><Thumb img={null} name={it.name} cat={d.category} size={64} /><span>Pas encore de photo</span></div>}
        <span className={'vc-vd v-' + v[0]}>{v[0] === 'go' ? '✓' : v[0] === 'no' ? '✕' : '~'} {v[1]}</span>
        <span className="vc-sc" title="Note sur 100">{it.score ?? '—'}</span>
        <button type="button" className="vc-chg" onClick={onPhoto}>{url ? '📷 Changer' : '📷 Ajouter'}</button>
        <button type="button" className={'vc-star' + (it.saved ? ' on' : '')} onClick={onSave} aria-pressed={it.saved} aria-label={it.saved ? 'Ne plus suivre' : 'Suivre ce produit'}><Ic n="star" /></button>
      </div>
      <div className="vc-bd">
        <div className="vc-meta"><span>{d.category || 'Produit'}</span>{d.need === 'urgent' && <em className="bad" title={d.need_why || ''}>🚨 Besoin urgent</em>}{d.trend === 'hausse' ? <em className="ok">↑ En hausse</em> : d.trend === 'baisse' ? <em className="bad">↓ En baisse</em> : <em>Stable</em>}{d.lasting && LASTING[d.lasting] && <em className={LASTING[d.lasting][1]}>{LASTING[d.lasting][0]}</em>}</div>
        <h3>{it.name}</h3>
        <p className="vc-why">{v[2].charAt(0).toUpperCase() + v[2].slice(1)}.</p>
        {/* Les 3 chiffres qui comptent */}
        <div className="vc-kpi">
          <div><span>Prix conseillé</span><b>{d.sell_fcfa ? num(d.sell_fcfa) + ' F' : '—'}</b></div>
          {LOCAL_BUY ? <div title={'Prix d’achat au marché à ne pas dépasser pour garder ' + num(MIN_NET) + ' F net, pub et livraison comprises'}><span>Achat max.</span><b>{maxBuy(d) == null ? '—' : num(maxBuy(d)!) + ' F'}</b></div>
          : <div title={d.calc ? `Calcul : ${num(d.sell_fcfa)} F − ${num(d.calc.buy)} F d’achat − ${num(d.calc.ship)} F d’avion − ${num(d.calc.pub)} F de pub − ${num(d.calc.liv)} F de livraison` : 'Estimation de l’IA'}><span>Marge / pièce</span><b className={d.margin_fcfa != null && d.margin_fcfa < 1000 ? 't-bad' : d.margin_fcfa >= MIN_NET ? 't-ok' : ''}>{d.margin_fcfa != null ? num(d.margin_fcfa) + ' F' : '—'}</b></div>}
          <div><span>Concurrence</span><b className={'t-' + lvl(d.saturation)}>{d.saturation ? d.saturation.charAt(0).toUpperCase() + d.saturation.slice(1) : '—'}</b></div>
        </div>
        <LocalBox it={it} C={C} shopId={shopId} onData={onData} compact />
        <div className="vc-act">
          {d.launched?.product_id ? <button type="button" className="vl-btn ghost" onClick={onOpen}>✓ Déjà en test</button>
            : <button type="button" className={'vl-btn ' + (v[0] === 'no' ? 'ghost' : 'lime')} onClick={onLaunch}>🚀 Tester ce produit</button>}
          <button type="button" className="vl-btn ghost" onClick={() => setMore((x) => !x)} aria-expanded={more}>{more ? 'Moins' : 'Détails'}</button>
        </div>
        {more && <div className="vc-more">
          {d.why && <p>{d.why}</p>}
          {d.offer && <p><b>Offre conseillée :</b> {d.offer}</p>}
          <div className="vc-kpi sm"><div><span>Achat Chine</span><b>{usd(d.buy_usd)}</b></div><div><span>Signal</span><b>{d.cross ? 'Afrique + monde' : arr(d.lenses)[0] === 'afrique' ? 'Vu en Afrique' : 'Tendance mondiale'}</b></div><div><span>Risque transport</span><b>{d.battery ? 'Batterie' : d.fragile ? 'Fragile' : 'Faible'}</b></div></div>
          {seen.length > 0 ? <><Reliab d={d} /><Proofs list={seen} /></> : arr(d.signals).length > 0 && <ul className="vl-sig">{arr(d.signals).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
          <div className="vl-tags">{d.video?.url && <a className="vl-pill ok" href={d.video.url} target="_blank" rel="noopener">▶ Vidéo {d.video.platform}</a>}{arr(d.platforms).map((p: string) => <span key={p} className={'vl-plat p-' + p.toLowerCase()}>Pub : {p}</span>)}</div>
          <Everywhere q={q} fr={it.name} zh={d.keywords_zh} C={C} />
          <div className="vl-links"><a href={L.tiktok(q)} target="_blank" rel="noopener">TikTok</a><a href={L.meta(it.name, C.iso)} target="_blank" rel="noopener">Pubs FB</a><a href={L.alibaba(q)} target="_blank" rel="noopener">Alibaba</a>{C.jumia && <a href={L.jumia(C.jumia, it.name)} target="_blank" rel="noopener">Jumia</a>}</div>
          <button type="button" className="vl-btn ink sm" onClick={onAnalyze}>Analyse complète (fournisseurs, transport, plan)</button>
        </div>}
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
const LASTING: Record<string, [string, string]> = { durable: ['Tient dans le temps', 'ok'], saison: ['Produit de saison', 'warn'], mode: ['Mode passagère', 'bad'] };
const SECTIONS: [string, string][] = [['pays', 'Pays'], ['marche', 'Marché'], ['gagnant', 'Client et vendeur'], ['concu', 'Concurrence'], ['local', 'Fournisseurs locaux'], ['sourcing', 'Alibaba'], ['medias', 'Vidéos et photos'], ['calc', 'Prix de revient'], ['pub', 'Pub'], ['plan', 'Plan d’action'], ['risques', 'Risques'], ['sources', 'Sources']];
function Dossier({ it, shop, toast, prefs, fws, onBack, onPatch, onRemove, onGo, onAnalyze, onReload }: { it: Item; shop: any; toast: (m: string) => void; prefs: { usd: number; budget: number; cpa?: number }; fws: Fw[]; onReload: () => void; onBack: () => void; onPatch: (p: Partial<Item>) => void; onRemove: () => void; onGo: (t: string) => void; onAnalyze: (n: string, im?: any) => void }) {
  const d = it.data || {}; const s = d.sourcing || {}; const radarOnly = it.kind === 'radar';
  const [launch, setLaunch] = useState(false);
  const [pbusy, setPbusy] = useState(false);
  async function photo(f?: File) {
    if (!f) return; if (f.size > 5_000_000) return toast('Photo trop lourde (5 Mo max).');
    setPbusy(true); try { const url = await uploadFile(sb(), shop.id, f, 'veille'); setData({ image: { url, by: 'Votre photo', page: null } }); toast('Photo mise à jour'); } catch (e: any) { toast(errText(e)); } setPbusy(false);
  }
  const [sec, setSec] = useState('pays'); const [del, setDel] = useState(false);
  const verdict = d.verdict === 'go' ? ['Go', 'ok', 'Lancez un test'] : d.verdict === 'non' ? ['Non', 'bad', 'À éviter pour l’instant'] : ['À tester', 'warn', 'Petit test avant de stocker'];
  const go = (id: string) => { setSec(id); document.getElementById('vl-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const setData = (p: any) => onPatch({ data: { ...d, ...p } });

  const text = () => [`${it.name} · ${it.country} · note ${it.score ?? '—'}/100 · ${verdict[0]}`, d.summary, '', 'Pays :', ...arr(d.countries).map((c: any) => `- ${c.country} : ${c.score}/100, prix ${num(c.price_fcfa)} F`), '', 'Pub :', ...arr(d.ads?.platforms).map((p: any) => `- ${p.name} ${p.score}/100 : ${p.why}`), '', 'Offre :', [d.offer?.price_fcfa ? num(d.offer.price_fcfa) + ' F' : '', d.offer?.bundle, d.offer?.bonus].filter(Boolean).join(' · '), '', 'Fournisseurs locaux :', ...arr(d.local_sourcing?.suppliers).map((x: any) => `- ${x.name} (${x.channel}, ${x.city || ''}) ${x.price_fcfa ? num(x.price_fcfa) + ' F' : ''} ${x.contact || ''} ${x.url || ''}`), '', 'Vidéos :', ...arr(d.media?.videos).map((v: any) => `- ${v.platform} : ${v.url}`), '', 'Plan :', ...arr(d.plan).map((p: any, i: number) => `${i + 1}. ${p.step} (${p.when}) : ${p.detail}`)].join('\n');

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
            {d.launched?.product_id ? <button type="button" className="vl-btn ghost" onClick={() => onGo('products')}><Ic n="bag" /> Voir le produit créé</button>
              : <button type="button" className="vl-btn lime" onClick={() => setLaunch(true)}>🚀 Tester ce produit</button>}
            {radarOnly ? <button type="button" className="vl-btn ghost" onClick={() => onAnalyze(it.name, d.image)}><Ic n="spark" /> Faire le dossier complet</button> : <>
              <button type="button" className="vl-btn ghost" onClick={() => onGo('studio')}><Ic n="spark" /> Affiches dans le Studio</button>
              <button type="button" className="vl-btn ghost" onClick={() => copy(text(), toast, 'Dossier copié')}><Ic n="copy" /> Copier</button></>}
            <button type="button" className="vl-btn ghost icon" onClick={() => setDel(true)} aria-label="Supprimer"><Ic n="trash" /></button>
          </div>
        </div>
        <div className={'vl-verdict t-' + (radarOnly ? ({ go: 'ok', watch: 'warn', no: 'bad' } as const)[radarVerdict(d, it.score)[0]] : verdict[1])}>
          <Ring v={it.score} size={112} />
          {radarOnly ? <><b>{radarVerdict(d, it.score)[1]}</b><span>{radarVerdict(d, it.score)[2]}</span></> : <><b>{verdict[0]}</b><span>{verdict[2]}</span></>}
        </div>
      </section>
      {launch && <LaunchSheet it={it} d={d} shop={shop} prefs={prefs} toast={toast} onClose={() => setLaunch(false)} onDone={onReload} onGo={onGo} />}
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

        <Sec id="gagnant" title="Gagnant pour le client et pour vous ?" sub="Un bon produit tient dans le temps, règle un vrai problème du client et vous laisse une marge saine.">
          <div className="vl-two">
            <div className="vl-box"><h4>Tient-il dans le temps ? {d.durability?.lasting && LASTING[d.durability.lasting] && <span className={'vl-pill ' + LASTING[d.durability.lasting][1]}>{LASTING[d.durability.lasting][0]}</span>}</h4>
              <p>{d.durability?.why || '—'}</p>{d.durability?.months ? <p className="vl-mute">Durée de vente estimée : environ {d.durability.months} mois</p> : null}{d.durability?.repeat && <p className="vl-note">Rachat : {d.durability.repeat}</p>}</div>
            <div className="vl-box"><h4>Ce que chacun y gagne</h4>
              <b className="vl-mute">Le client</b><ul className="vl-list check">{arr(d.benefits?.client).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
              <b className="vl-mute">Vous</b><ul className="vl-list check">{arr(d.benefits?.seller).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
          </div>
          {arr(d.scenarios).length > 0 && <div className="vl-box"><h4>Ce que ça peut rapporter par mois</h4><div className="vl-scen">{arr(d.scenarios).map((x: any, i: number) => {
            const rate = x.delivered_rate || 70; const sold = Math.round((x.orders_month || 0) * rate / 100); const mp = Number(d.unit_margin) || 0; const price = Number(d.offer?.price_fcfa) || 0;
            return <div key={i}><b>{x.name}</b><span>{num(x.orders_month)} commandes · {rate} % livrées = <b>{num(sold)} ventes</b></span>
              {mp ? <span>≈ <b className={mp > 0 ? 't-ok' : 't-bad'}>{num(sold * mp)} F</b> de bénéfice</span> : price ? <span>≈ <b>{num(sold * price)} F</b> encaissés</span> : null}{x.note && <em>{x.note}</em>}</div>; })}</div>
            <p className="vl-mute">Le bénéfice exact se calcule dans « Prix de revient » plus bas, avec vos vrais chiffres.</p></div>}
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

        <Sec id="local" title="Fournisseurs locaux et proches" sub="Acheter sans passer par la Chine : grossistes du pays et des voisins, Facebook Marketplace, WhatsApp, Dubaï. Vérifiez toujours avant de payer.">
          {arr(d.local_sourcing?.suppliers).length ? <div className="vl-locs">{arr(d.local_sourcing.suppliers).map((x: any, i: number) => {
            const wa = String(x.contact || '').replace(/\D/g, '');
            return <div key={i} className="vl-loc"><div className="h"><b>{x.name}</b><span className="vl-pill mute">{x.channel}</span></div>
              <span className="vl-mute">{[x.city, x.country].filter(Boolean).join(', ')}{x.price_fcfa ? ' · ' + num(x.price_fcfa) + ' F' : ''}{x.moq ? ' · min. ' + x.moq : ''}</span>
              {x.note && <p>{x.note}</p>}
              <div className="vl-links">{x.url && <a href={x.url} target="_blank" rel="noopener">Voir la page ↗</a>}{x.contact && x.contact_ok && wa.length >= 8 && <a href={'https://wa.me/' + wa} target="_blank" rel="noopener"><Ic n="chat" /> WhatsApp</a>}{x.contact && <span className={x.contact_ok ? '' : 'vl-mute'}>{x.contact}{x.contact_ok ? '' : ' (numéro à vérifier)'}</span>}{x.v && <span className={'vl-pill ' + (x.v === 'source' || x.v === 'ok' ? 'ok' : 'mute')}>{x.v === 'source' || x.v === 'ok' ? 'lien vérifié' : x.v}</span>}</div></div>; })}</div>
            : <p className="vl-mute">Aucun fournisseur local trouvé pour l’instant. Cherchez vous-même :</p>}
          <div className="vl-links" style={{ marginTop: 8 }}><a href={'https://www.facebook.com/marketplace/search/?query=' + encodeURIComponent(it.name)} target="_blank" rel="noopener">Facebook Marketplace ↗</a><a href={'https://www.facebook.com/search/groups/?q=' + encodeURIComponent('grossiste ' + it.name + ' ' + it.country)} target="_blank" rel="noopener">Groupes de grossistes ↗</a><a href={'https://www.google.com/search?q=' + encodeURIComponent('grossiste ' + it.name + ' ' + it.country + ' whatsapp')} target="_blank" rel="noopener">Google ↗</a></div>
          {arr(d.local_sourcing?.tips).length > 0 && <div className="vl-box"><h4>Acheter local sans se faire avoir</h4><ul className="vl-list check">{arr(d.local_sourcing.tips).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
        </Sec>

        <Sourcing it={it} d={d} s={s} toast={toast} shop={shop} setData={setData} />

        <Sec id="medias" title="Vidéos et photos du produit" sub="Pour voir le produit en vrai et vous inspirer pour vos pubs. Ne republiez pas les vidéos des autres : refaites les vôtres.">
          {arr(d.media?.videos).length > 0 ? <ul className="vl-vids">{arr(d.media.videos).map((v: any, i: number) => <li key={i}><a href={v.url} target="_blank" rel="noopener"><span className={'vl-plat p-' + String(v.platform).toLowerCase()}>▶ {v.platform}</span> {v.title || 'Voir la vidéo'} ↗</a>{v.why && <p>{v.why}</p>}</li>)}</ul>
            : <p className="vl-mute">Pas de vidéo trouvée automatiquement.</p>}
          <div className="vl-links" style={{ margin: '8px 0' }}><a href={L.tiktok(s.product?.keywords_en || it.name)} target="_blank" rel="noopener">Vidéos TikTok ↗</a><a href={'https://www.youtube.com/results?search_query=' + encodeURIComponent((s.product?.keywords_en || it.name) + ' review')} target="_blank" rel="noopener">Avis YouTube ↗</a><a href={L.meta(it.name, (ALLC.find((c) => c.name === it.country) || ALLC[0]).iso)} target="_blank" rel="noopener">Pubs Facebook actives ↗</a></div>
          {arr(d.media?.photos).length > 0 && <div className="vl-photos">{arr(d.media.photos).map((ph: any, i: number) => <a key={i} href={ph.page || ph.url} target="_blank" rel="noopener"><img src={ph.url} alt={'Photo ' + (i + 1) + ' de ' + it.name} loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} /></a>)}</div>}
        </Sec>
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
  return <Sec id="resume" title="Ce que dit le radar" sub="Résumé rapide. Le dossier complet ajoute l’analyse par pays, les fournisseurs locaux et Alibaba, les vidéos, le transport, le prix de revient et le plan pub.">
    <div className="vl-facts">{d.need_why && <Fact k="Le besoin" v={d.need_why} />}<Fact k={d.lasting && LASTING[d.lasting] ? LASTING[d.lasting][0] : 'Durée'} v={d.lasting_why} /><Fact k="Ce que le client y gagne" v={d.client_benefit} /><Fact k="Ce que le vendeur y gagne" v={d.seller_benefit} /><Fact k="Offre à appliquer" v={d.offer} /><Fact k="Où l’acheter près de chez vous" v={d.local_source} /></div>
    {d.video?.url && <p><a className="vl-btn ghost sm" href={d.video.url} target="_blank" rel="noopener">▶ Voir une vidéo du produit ({d.video.platform})</a></p>}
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
  // Bénéfice par vente gardé dans le dossier : il sert aux scénarios « Ce que ça peut rapporter par mois ».
  const um = Number.isFinite(margin) ? Math.round(margin) : 0;
  useEffect(() => { if (!um || um === Number(d.unit_margin)) return; const id = setTimeout(() => setData({ unit_margin: um }), 1500); return () => clearTimeout(id); }, [um]); // eslint-disable-line react-hooks/exhaustive-deps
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
  return <Sheet title="Clé IA (OpenRouter)" onClose={onClose}>
    <ol className="cf-steps"><li>Ouvrez <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">openrouter.ai/settings/keys</a> (connexion avec Google).</li><li>« Create key », mettez une limite de crédit, copiez la clé (elle commence par <b>sk-or-</b>).</li><li>Rechargez quelques dollars sur <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener">openrouter.ai/settings/credits</a>, puis collez la clé ici. Elle reste sur votre serveur et n’est jamais affichée sur la boutique.</li></ol>
    <p className="vl-mute" style={{ margin: '0 0 8px' }}>Une clé Google Gemini (AIza…) marche aussi, si vous en avez une.</p>
    <input className="vl-in" type="password" autoComplete="off" value={k} onChange={(e) => setK(e.target.value)} placeholder="Clé OpenRouter (sk-or-…)" />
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
  return <span className={'vl-thumb' + (url ? ' img' : '')} style={{ width: size, height: size }} aria-hidden="true">{url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <svg viewBox="0 0 24 24" width={size * 0.42} height={size * 0.42} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>}</span>;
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


/* ===================== Tester ce produit : page produit en un clic ===================== */
// Prix « commerce » : arrondi au 500 supérieur, puis 11 900 plutôt que 12 000.
const nicePrice = (x: number) => { if (!x) return 0; const r = Math.ceil(x / 500) * 500; return r % 1000 === 0 && r > 1000 ? r - 100 : r; };
const STYLES: [string, string, string][] = [['auto', 'Auto', 'Zelvo choisit selon le produit'], ['vente', 'Vente', 'Clair, efficace, pour tout'], ['impact', 'Impact', 'Gros titres, gadgets et sport'], ['luxe', 'Luxe', 'Élégant, beauté et cadeaux'], ['doux', 'Doux', 'Arrondi, bébé, maison, bien-être'], ['classique', 'Classique', 'Ancienne page à onglets']];
const YT = /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]{6,}/i;
const LAUNCH_STEPS = ['Lecture du dossier', 'Écriture du texte de vente', 'Copie des photos dans votre stockage', 'Création des offres et du script closeur'];

function LaunchSheet({ it, d, shop, prefs, toast, onClose, onDone, onGo }: { it: Item; d: any; shop: any; prefs: { cpa?: number; budget: number }; toast: (m: string) => void; onClose: () => void; onDone: () => void; onGo: (t: string) => void }) {
  const locals = arr(d.local_sourcing?.suppliers);
  const [step, setStep] = useState(0);
  const [pick, setPick] = useState<number>(locals.length ? 0 : -1);
  const [supName, setSupName] = useState(locals[0]?.name || ''); const [supTel, setSupTel] = useState(locals[0]?.contact || '');
  const advised = Number(d.offer?.price_fcfa || d.sell_fcfa) || 0;
  const [cost, setCost] = useState<string>(String(locals[0]?.price_fcfa || d.calc_cost || (d.calc?.buy ? d.calc.buy + (d.calc.ship || 0) : '') || ''));
  const [price, setPrice] = useState<string>(advised ? String(advised) : '');
  const [stock, setStock] = useState<string>('10');
  const [vars, setVars] = useState<string>(arr(d.sourcing?.product?.variants).slice(0, 6).join(', '));
  const [cpa, setCpa] = useState<string>(String(prefs.cpa ?? 2500)); const [coach, setCoach] = useState<Coach | null>(null); useEffect(() => { loadCoach(shop.id).then(setCoach); }, [shop.id]);
  const [style, setStyle] = useState('auto'); const [accent, setAccent] = useState('');
  const [web, setWeb] = useState(true); const [own, setOwn] = useState<string[]>([]); const [vids, setVids] = useState<string[]>([]); const [yt, setYt] = useState('');
  const [up, setUp] = useState(''); const [busy, setBusy] = useState(false); const [tick, setTick] = useState(0);
  const [o2, setO2] = useState({ on: true, price: '', free: false }); const [o3, setO3] = useState({ on: true, price: '', free: false });
  const [zone, setZone] = useState<{ fee: number; driver: number; label: string } | null>(null);
  const [res, setRes] = useState<any>(null); const [dup, setDup] = useState(false); const [live, setLive] = useState(false);

  useEffect(() => {
    sb().from('delivery_zones').select('label,fee,driver_cost,mode,country').eq('shop_id', shop.id).eq('active', true).order('fee').then(({ data }: any) => {
      const z = (data || []).find((x: any) => x.mode !== 'bus' && (!x.country || x.country === 'ML')) || (data || [])[0];
      if (z) setZone({ fee: Number(z.fee) || 0, driver: Number(z.driver_cost) || 0, label: z.label });
    });
  }, [shop.id]);
  useEffect(() => { if (!busy) return; const t = setInterval(() => setTick((x) => Math.min(LAUNCH_STEPS.length - 1, x + 1)), 7000); return () => clearInterval(t); }, [busy]);

  const choose = (i: number) => { setPick(i); const x = locals[i]; if (x) { setSupName(x.name || ''); setSupTel(x.contact || ''); if (x.price_fcfa) setCost(String(x.price_fcfa)); } else { setSupName(''); setSupTel(''); } };
  const P = Number(price) || 0, C = Number(cost) || 0, A = Number(cpa) || 0, S = Number(stock) || 0;
  // Mêmes coûts que la fiche prix (zone, closeur, appro, refus) quand on vend dans le pays de la boutique.
  const kc = coach && (it.country || 'Mali') === cname(shop.country_code || 'ML').name ? costsOf(coach.facts, { delivered: 0, refused: 0, ads: 0 }, A) : null;
  const dl = kc ? kc.fee - kc.driver : zone ? zone.fee - zone.driver : 0; const extra = kc ? kc.closer + kc.supply + kc.refus : 0;
  const net = P ? P - C + dl - extra - A : 0; const maxCpa = P ? P - C + dl - extra : 0; const stockCost = C * S;
  // Packs conseillés : seulement des prix qui rapportent. Sans pack rentable, on n'en propose pas.
  const drv = kc ? kc.driverMax : zone?.driver || 0; const cNet = (q: number, pr: number, free: boolean) => pr - C * q + (free ? -drv : dl) - extra - A;
  const sug = (q: number, off: number, free: boolean) => P ? Math.max(nicePrice(P * q * (1 - off)), nicePrice(C * q + (free ? drv : -dl) + extra + A + SAFE() + 499)) : 0;
  const pk = (q: number, o: { on: boolean; price: string; free: boolean }) => { const pr = Number(o.price) || sug(q, q === 2 ? 0.12 : 0.18, o.free); return { q, pr, net: cNet(q, pr, o.free), save: P * q - pr, ok: pr > C * q && pr < P * q && cNet(q, pr, o.free) > 0 }; };
  const pack2 = pk(2, o2), pack3 = pk(3, o3);
  const webCount = new Set([d.image?.url && !/pexels|openverse/i.test(String(d.image?.by || '')) ? d.image.url : null, ...arr(d.media?.photos).map((x: any) => x?.url)].filter(Boolean)).size;
  const ok1 = P > 0 && C < P;

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return; setUp('p');
    try { const urls: string[] = []; for (const f of Array.from(files).slice(0, 8 - own.length)) { if (f.size > 5_000_000) { toast('« ' + f.name + ' » dépasse 5 Mo'); continue; } urls.push(await uploadFile(sb(), shop.id, f, 'produits')); } setOwn((l) => [...l, ...urls]); }
    catch (e: any) { toast(errText(e)); }
    setUp('');
  }
  async function addVideo(f?: File) {
    if (!f) return; if (f.size > 25 * 1024 * 1024) return toast('Vidéo trop lourde (25 Mo maximum). Compressez-la avec CapCut ou envoyez-la sur YouTube et collez le lien.');
    setUp('v'); try { const u = await uploadFile(sb(), shop.id, f, 'pages'); setVids((l) => [...l, u].slice(0, 4)); } catch (e: any) { toast(errText(e)); } setUp('');
  }
  const addYt = () => { const u = yt.trim(); if (!YT.test(u)) return toast('Collez un lien YouTube (vidéo ou Short). Les liens TikTok ne s’affichent pas dans une page : envoyez plutôt le fichier.'); setVids((l) => [...l, u].slice(0, 4)); setYt(''); };

  async function go(again = false) {
    if (!ok1) { setStep(0); return toast(P ? 'Le prix d’achat doit être plus petit que le prix de vente.' : 'Indiquez votre prix de vente.'); }
    const offers = [o2.on && pack2.ok ? { quantity: 2, price: pack2.pr, free_shipping: o2.free } : null, o3.on && pack3.ok ? { quantity: 3, price: pack3.pr, free_shipping: o3.free } : null].filter(Boolean);
    setBusy(true); setTick(0); setDup(false);
    try {
      const j = await api({ action: 'launch', shop: shop.id, item: it.id, again, price: P, cost: C, stock: S, variants: vars.split(',').map((x) => x.trim()).filter(Boolean), images: own, videos: vids, web_photos: web, style: style === 'auto' ? null : style, accent: accent || null, offers, supplier: supName ? { name: supName, contact: supTel } : null });
      setRes(j); onDone();
    } catch (e: any) { if (/déjà/i.test(e.message)) setDup(true); else toast(e.message); }
    setBusy(false);
  }
  async function goLive() {
    const { error } = await sb().from('products').update({ active: true }).eq('id', res.product.id).eq('shop_id', shop.id);
    if (error) return toast(errText(error)); setLive(true); toast('Page en ligne : copiez le lien pour votre pub. L’analyse de prix se fait en arrière-plan (Produits).');
    api({ action: 'price', shop: shop.id, product: res.product.id, country: it.country || 'Mali' }).catch(() => {});
  }
  const url = res ? (typeof window !== 'undefined' ? location.origin : '') + shopBase(shop.slug) + '/produit/' + res.product.id : '';
  const [ai, setAi] = useState('');
  // Photos pro avec l'IA : chaque photo est retouchée (même produit, plus nette, lumière studio) et passe devant l'originale.
  async function proPhotos() {
    const { data: pr } = await sb().from('products').select('images,name').eq('id', res.product.id).single(); const src: string[] = (pr?.images || []).slice(0, 4);
    if (!src.length) return toast('Ajoutez d’abord une photo dans la fiche.');
    const out: string[] = [];
    for (let i = 0; i < src.length; i++) { setAi('Photo ' + (i + 1) + ' sur ' + src.length + '…'); try { out.push(await enhancePhoto(shop.id, src[i], 'hd', pr?.name || '')); } catch (e: any) { toast(e.message); break; } }
    if (out.length) { const { error } = await sb().from('products').update({ images: [...out, ...(pr?.images || [])] }).eq('id', res.product.id); if (error) toast(errText(error)); else { setRes((r: any) => ({ ...r, product: { ...r.product, images: [...out, ...(r.product.images || [])] } })); toast(out.length + ' photo' + (out.length > 1 ? 's' : '') + ' pro ajoutée' + (out.length > 1 ? 's' : '') + ' en tête de la page'); } }
    setAi('');
  }

  if (res) {
    const pr = res.product; const todo = [!res.videos && 'Ajoutez 1 ou 2 vidéos du produit (dans la fiche, bloc « Vidéo »)', web && webCount > 0 && 'Remplacez les photos du web par les vôtres dès que vous avez le produit', 'Relisez le texte et la garantie', !live && 'Mettez la page en ligne, puis lancez la pub'].filter(Boolean) as string[];
    return <Sheet title="✅ Page produit créée" onClose={onClose}>
      <div className="ls-done">
        <div className="ls-dh">{pr.images?.[0] ? <img src={pr.images[0]} alt="" /> : <Thumb img={d.image} name={pr.name} cat={d.category} size={72} />}
          <div><b>{pr.name}</b>{res.tagline && <span>{res.tagline}</span>}<em className={'vl-pill ' + (live ? 'ok' : 'warn')}>{live ? 'En ligne' : 'Brouillon : invisible pour les clients'}</em></div></div>
        <ul className="ls-got">
          <li><b>{res.images}</b> photo{res.images > 1 ? 's' : ''}</li><li><b>{res.videos}</b> vidéo{res.videos > 1 ? 's' : ''}</li><li><b>{res.offers}</b> offre{res.offers > 1 ? 's' : ''} en pack</li>
          <li><b>{res.benefits}</b> bénéfices</li><li><b>{res.faq}</b> questions</li><li>{res.guarantee ? '✓' : '—'} Garantie</li><li>{res.gift ? '✓' : '—'} Cadeau</li><li>{res.pitch ? '✓' : '—'} Script closeur</li>
        </ul>
        <div className="ls-todo"><b>Il vous reste :</b><ol>{todo.map((t) => <li key={t}>{t}</li>)}</ol></div>
        <div className="ls-acts">
          <a className="vl-btn ink" href={shopBase(shop.slug) + '/produit/' + pr.id + (live ? '' : '?apercu=' + pr.preview_token)} target="_blank" rel="noopener">👁 {live ? 'Voir la page' : 'Voir l’aperçu'}</a>
          <button type="button" className="vl-btn ghost" disabled={!!ai} onClick={proPhotos}>{ai ? <><i className="vl-spin" /> {ai}</> : '✨ Photos pro (IA)'}</button>
          <button type="button" className="vl-btn ghost" onClick={() => { onClose(); onGo('products'); }}>✏️ Ouvrir la fiche</button>
          {live ? <button type="button" className="vl-btn lime" onClick={() => copy(url, toast, 'Lien copié : collez-le dans votre pub')}>🔗 Copier le lien pour la pub</button>
            : <button type="button" className="vl-btn lime" onClick={goLive}>🚀 Mettre en ligne maintenant</button>}
        </div>
        <p className="vl-mute">Les avis clients ne sont pas inventés : après chaque livraison, le bouton « ⭐ Demander un avis » des commandes envoie le lien au client.</p>
      </div>
    </Sheet>;
  }

  const Bar = ({ k, v, cls }: { k: string; v: number; cls?: string }) => <div className={'ls-row' + (cls ? ' ' + cls : '')}><span>{k}</span><b>{v > 0 ? '+ ' : v < 0 ? '− ' : ''}{num(Math.abs(v))} F</b></div>;
  return <Sheet title="🚀 Tester ce produit" onClose={onClose}>
    <ol className="ls-steps">{['Prix et stock', 'Page et vidéos', 'Offres'].map((l, i) => <li key={l} className={i === step ? 'on' : i < step ? 'done' : ''}><button type="button" onClick={() => (i === 0 || ok1) && setStep(i)} disabled={busy}><i>{i < step ? '✓' : i + 1}</i>{l}</button></li>)}</ol>

    {busy ? <div className="ls-busy"><i className="vl-spin" /><b>Zelvo écrit votre page…</b><ul>{LAUNCH_STEPS.map((l, i) => <li key={l} className={i < tick ? 'done' : i === tick ? 'on' : ''}>{i < tick ? '✓' : i === tick ? '…' : '·'} {l}</li>)}</ul><span className="vl-mute">20 à 40 secondes. Ne fermez pas cette fenêtre.</span></div>

    : step === 0 ? <>
      <div className="vl-f"><span>Fournisseur</span>
        {locals.length > 0 && <select className="vl-in" value={pick} onChange={(e) => choose(Number(e.target.value))}>{locals.map((x: any, i: number) => <option key={i} value={i}>{x.name}{x.city ? ' · ' + x.city : ''}{x.price_fcfa ? ' · ' + num(x.price_fcfa) + ' F' : ''}</option>)}<option value={-1}>Un autre fournisseur</option></select>}
        <div className="vl-two"><input className="vl-in" value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Nom du fournisseur" /><input className="vl-in" value={supTel} onChange={(e) => setSupTel(e.target.value)} placeholder="Son numéro (facultatif)" inputMode="tel" /></div></div>
      <div className="vl-two">
        <label className="vl-f"><span>Prix d’achat par pièce, rendu Bamako (F)</span><input className="vl-in" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} placeholder="ex. 4500" /></label>
        <label className="vl-f"><span>Prix de vente (F)</span><input className="vl-in" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} placeholder="ex. 9900" /></label>
      </div>
      {C > 0 && <div className="ls-chips"><span>Idées de prix :</span>{[2.5, 3].map((k) => { const v = nicePrice(C * k); return <button key={k} type="button" className={P === v ? 'on' : ''} onClick={() => setPrice(String(v))}>{num(v)} F <small>(achat × {String(k).replace('.', ',')})</small></button>; })}{advised > 0 && <button type="button" className={P === advised ? 'on' : ''} onClick={() => setPrice(String(advised))}>{num(advised)} F <small>(prix vu par la veille)</small></button>}</div>}
      <div className="vl-two">
        <label className="vl-f"><span>Pièces achetées pour le test</span><input className="vl-in" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="vl-f"><span>Variantes (séparées par des virgules)</span><input className="vl-in" value={vars} onChange={(e) => setVars(e.target.value)} placeholder="ex. Noir, Blanc, Rose" /></label>
      </div>
      {P > 0 && C > 0 && <div className={'ls-calc ' + (net >= SAFE() ? 'good' : net > 0 ? 'mid' : 'bad')}>
        <b className="ls-h">Ce que vous gagnez par vente livrée</b>
        <Bar k="Prix de vente" v={P} /><Bar k="Prix d’achat" v={-C} />
        {zone && <Bar k={`Livraison (${zone.label} : le client paie ${num(zone.fee)} F, le livreur coûte ${num(zone.driver)} F)`} v={dl} />}
        {extra > 0 && <Bar k="Closeur, appro et refus" v={-extra} />}
        <div className="ls-row"><span>Pub par vente <small>(estimation, à ajuster)</small></span><b>− <input className="ls-mini" inputMode="numeric" value={cpa} onChange={(e) => setCpa(e.target.value.replace(/\D/g, ''))} aria-label="Pub par vente" /> F</b></div>
        <div className="ls-row tot"><span>Bénéfice net</span><b>{net < 0 ? '− ' : ''}{num(Math.abs(net))} F{P ? ' · ' + Math.round((net / P) * 100) + ' %' : ''}</b></div>
        <p>{net <= 0 ? 'À ce prix, chaque vente vous fait perdre de l’argent : montez le prix ou trouvez moins cher.' : net < MIN_NET ? (net < SAFE() ? 'Trop fragile : un seul refus de plus et vous perdez. Montez le prix ou négociez l’achat.' : 'Rentable, mais sous votre objectif de ' + num(MIN_NET) + ' F : à prendre s’il se vend vite ou en pack.') : 'Bonne marge pour un test.'} Votre pub ne doit pas dépasser <b>{num(Math.max(0, maxCpa))} F par vente</b>, sinon vous perdez.</p>
        {S > 0 && <p>Stock du test : {S} × {num(C)} F = <b>{num(stockCost)} F</b>{prefs.budget ? (stockCost > prefs.budget ? ' · au-dessus de votre budget de ' + num(prefs.budget) + ' F' : ' · dans votre budget') : ''}. Tout vendu : ≈ <b>{num(Math.max(0, net) * S)} F</b> de bénéfice.</p>}
        {!zone && <p className="vl-mute">Ajoutez votre zone de livraison (Livraison) pour inclure le coût du livreur.</p>}
      </div>}
      <div className="ls-nav"><span /><button type="button" className="vl-btn lime" disabled={!ok1} onClick={() => setStep(1)}>Suivant : la page →</button></div>
    </>

    : step === 1 ? <>
      <div className="vl-f"><span>Modèle de page</span><div className="ls-styles">{STYLES.map(([k, l, t]) => <button key={k} type="button" className={'ls-st s-' + k + (style === k ? ' on' : '')} onClick={() => setStyle(k)} aria-pressed={style === k}><i /><b>{l}</b><small>{t}</small></button>)}</div></div>
      <div className="vl-f"><span>Couleur de la page</span><div className="ls-chips"><button type="button" className={!accent ? 'on' : ''} onClick={() => setAccent('')}>Auto <small>(prise sur la photo)</small></button>{['#169B45', '#E11D48', '#7C3AED', '#0EA5E9', '#F59E0B', '#111827'].map((c) => <button key={c} type="button" className={'sw' + (accent === c ? ' on' : '')} style={{ background: c }} onClick={() => setAccent(c)} aria-label={'Couleur ' + c} />)}<label className="sw pick" title="Autre couleur"><input type="color" value={accent || '#169B45'} onChange={(e) => setAccent(e.target.value.toUpperCase())} />+</label></div></div>
      <div className="vl-f"><span>Vos photos <small>(conseillé : 3 à 6, fond simple, produit en main)</small></span>
        <label className="vl-btn ghost sm" style={{ cursor: 'pointer', justifySelf: 'start' }}>{up === 'p' ? 'Envoi…' : '📷 Ajouter des photos'}<input type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} /></label>
        {own.length > 0 && <div className="vl-photos">{own.map((u) => <span key={u} className="ls-ph"><img src={u} alt="" /><button type="button" aria-label="Retirer" onClick={() => setOwn((l) => l.filter((x) => x !== u))}>×</button></span>)}</div>}
        <label className="vl-cbx"><input type="checkbox" checked={web && webCount > 0} disabled={!webCount} onChange={(e) => setWeb(e.target.checked)} /> {webCount ? `Ajouter les ${webCount} photo${webCount > 1 ? 's' : ''} trouvée${webCount > 1 ? 's' : ''} par la veille (à remplacer par les vôtres dès que possible)` : 'La veille n’a pas trouvé de photo : ajoutez les vôtres'}</label></div>
      <div className="vl-f"><span>Vos vidéos <small>(la vidéo vend plus que la photo)</small></span>
        <div className="ls-vrow"><label className="vl-btn ghost sm" style={{ cursor: 'pointer' }}>{up === 'v' ? 'Envoi…' : '🎬 Envoyer une vidéo (MP4, 25 Mo max)'}<input type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => { addVideo(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <input className="vl-in" value={yt} onChange={(e) => setYt(e.target.value)} placeholder="…ou collez un lien YouTube" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addYt(); } }} /><button type="button" className="vl-btn ghost sm" disabled={!yt.trim()} onClick={addYt}>Ajouter</button></div>
        {vids.length > 0 && <ul className="ls-vids">{vids.map((u, i) => <li key={u}>🎬 {YT.test(u) ? 'YouTube' : 'Vidéo ' + (i + 1)} <span>{u.split('/').pop()?.slice(-28)}</span><button type="button" aria-label="Retirer" onClick={() => setVids((l) => l.filter((x) => x !== u))}>×</button></li>)}</ul>}
        {!vids.length && <small className="vl-mute">Pas encore de vidéo ? Vous pourrez l’ajouter plus tard dans la fiche.</small>}</div>
      <div className="ls-nav"><button type="button" className="vl-btn ghost" onClick={() => setStep(0)}>← Retour</button><button type="button" className="vl-btn lime" disabled={!!up} onClick={() => setStep(2)}>Suivant : les offres →</button></div>
    </>

    : <>
      <p className="vl-mute" style={{ marginTop: 0 }}>Les packs font monter le panier moyen. Zelvo propose seulement des prix qui vous laissent un bénéfice. Modifiez-les si vous voulez.</p>
      {([[o2, setO2, pack2], [o3, setO3, pack3]] as const).map(([o, set, pk2]) => <div key={pk2.q} className={'ls-pack' + (o.on ? '' : ' off')}>
        <label className="vl-cbx"><input type="checkbox" checked={o.on} onChange={(e) => (set as any)({ ...o, on: e.target.checked })} /> <b>{pk2.q} pièces</b></label>
        <input className="vl-in" inputMode="numeric" disabled={!o.on} value={o.price || (pk2.pr ? String(pk2.pr) : '')} onChange={(e) => (set as any)({ ...o, price: e.target.value.replace(/\D/g, '') })} aria-label={'Prix pour ' + pk2.q + ' pièces'} />
        <label className="vl-cbx"><input type="checkbox" disabled={!o.on} checked={o.free} onChange={(e) => (set as any)({ ...o, free: e.target.checked })} /> Livraison offerte</label>
        {o.on && (pk2.ok ? <small>{num(Math.round(pk2.pr / pk2.q))} F la pièce · le client économise {num(pk2.save)} F · <b className={pk2.net > 0 ? 't-ok' : 't-bad'}>bénéfice net {pk2.net < 0 ? '− ' : ''}{num(Math.abs(pk2.net))} F</b></small>
          : <small className="t-bad">Pack non rentable à ce prix : il ne sera pas créé. Il doit rester sous {num(P * pk2.q)} F et vous laisser un bénéfice.</small>)}
      </div>)}
      <div className="ls-recap"><b>Zelvo va écrire :</b> nom vendeur, accroche et badge, texte Problème → Solution, bénéfices, mode d’emploi, cadeau, garantie, questions fréquentes, script du closeur. Modèle <b>{STYLES.find((x) => x[0] === style)?.[1]}</b> · {own.length + (web ? webCount : 0)} photo{own.length + (web ? webCount : 0) > 1 ? 's' : ''} · {vids.length} vidéo{vids.length > 1 ? 's' : ''}. Créée en <b>brouillon</b> : vous verrez l’aperçu avant de la mettre en ligne.{own.length + (web ? webCount : 0) === 0 && <p style={{ margin: "6px 0 0", fontWeight: 600, color: "var(--bad)" }}>Aucune photo : la page sera vide en haut. Ajoutez au moins une photo (étape 2) avant de la mettre en ligne.</p>}</div>
      {dup && <div className="vl-confirm"><span>Une page a déjà été créée à partir de ce produit.</span><button type="button" className="vl-btn ghost sm" onClick={() => { onClose(); onGo('products'); }}>Voir la fiche</button><button type="button" className="vl-btn ink sm" onClick={() => go(true)}>En créer une autre</button></div>}
      <div className="ls-nav"><button type="button" className="vl-btn ghost" onClick={() => setStep(1)}>← Retour</button><button type="button" className="vl-btn lime big" disabled={!!up} onClick={() => go()}>✨ Créer la page produit</button></div>
    </>}
  </Sheet>;
}
