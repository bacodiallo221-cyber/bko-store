'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, errText } from '@/lib/format';
import { Sheet } from './ui';

// Pub : Meta contre TikTok (sur les commandes LIVRÉES) + conseils du jour (pilote).
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (n: number) => iso(new Date(Date.now() - n * 864e5));
const PER: [string, string, () => [string, string]][] = [['7d', '7 jours', () => [day(6), day(0)]], ['14d', '14 jours', () => [day(13), day(0)]], ['30d', '30 jours', () => [day(29), day(0)]], ['month', 'Ce mois', () => [day(0).slice(0, 8) + '01', day(0)]]];
const SRC: Record<string, { n: string; c: string; d: string; ic: string }> = { meta: { n: 'Meta', c: '#257de0', d: '#338ced', ic: 'f' }, tiktok: { n: 'TikTok', c: '#e24d8b', d: '#e24d8b', ic: '♪' } };
type Tot = { spend: number; orders: number; confirmed: number; delivered: number; revenue: number; goods: number; clicks: number; imp: number };
const zero = (): Tot => ({ spend: 0, orders: 0, confirmed: 0, delivered: 0, revenue: 0, goods: 0, clicks: 0, imp: 0 });
const add = (t: Tot, r: any) => { t.spend += r.spend; t.orders += r.orders; t.confirmed += r.confirmed; t.delivered += r.delivered; t.revenue += r.revenue; t.goods += r.goods; t.clicks += r.clicks; t.imp += r.impressions; return t; };
const cpl = (t: Tot) => (t.delivered ? Math.round(t.spend / t.delivered) : null);
const profit = (t: Tot) => t.revenue - t.goods - t.spend;

async function call(path: string, body: any) {
  const { data } = await sb().auth.getSession();
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ error: 'Connexion impossible' }));
}

export default function Ads({ shop, toast, onStudio }: { shop: any; toast: (m: string) => void; onStudio: () => void }) {
  const [per, setPer] = useState('7d'); const [d, setD] = useState<any>(null); const [integ, setInteg] = useState<any>(null); const [busy, setBusy] = useState(false); const [tk, setTk] = useState(false);
  const range = useMemo(() => PER.find((p) => p[0] === per)![2](), [per]);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([sb().rpc('ads_compare', { p_shop: shop.id, p_from: range[0], p_to: range[1] }), sb().from('shop_integrations').select('meta_token,meta_account,last_sync_at,last_sync_note,tiktok_advertiser,tiktok_token,tiktok_last_sync_at,tiktok_note').eq('shop_id', shop.id).maybeSingle()]);
    if (a.error) return toast(errText(a.error)); setD(a.data); setInteg(b.data || {});
  }, [shop.id, range, toast]);
  useEffect(() => { load(); }, [load]);

  async function sync() {
    setBusy(true); const msgs: string[] = [];
    if (integ?.meta_token) { const r = await call('/api/meta-sync', { shop: shop.id, from: range[0], to: range[1] }); msgs.push(r.error ? 'Meta : ' + (r.error === 'NOT_CONNECTED' ? 'non connecté' : r.error) : 'Meta ' + num(r.total) + ' F'); }
    if (integ?.tiktok_token) { const r = await call('/api/tiktok-sync', { shop: shop.id, from: range[0], to: range[1] }); msgs.push(r.error ? 'TikTok : ' + (r.error === 'NOT_CONNECTED' ? 'non connecté' : r.error) : 'TikTok ' + num(r.total) + ' F'); }
    setBusy(false); toast(msgs.length ? 'Synchronisé · ' + msgs.join(' · ') : 'Connectez d’abord Meta ou TikTok'); load();
  }

  const rows: any[] = d?.rows || [];
  const tot = useMemo(() => ({ meta: rows.filter((r) => r.source === 'meta').reduce(add, zero()), tiktok: rows.filter((r) => r.source === 'tiktok').reduce(add, zero()) }), [rows]);
  const both = tot.meta.spend > 0 && tot.tiktok.spend > 0;
  const win = both && cpl(tot.meta) !== null && cpl(tot.tiktok) !== null ? (cpl(tot.tiktok)! < cpl(tot.meta)! ? 'tiktok' : 'meta') : null;
  const prods = useMemo(() => {
    const m = new Map<string, any>(); rows.forEach((r) => { const k = r.product_id || 'none'; const x = m.get(k) || { name: r.name, meta: zero(), tiktok: zero() }; add(x[r.source], r); m.set(k, x); });
    return Array.from(m.values()).filter((x) => x.meta.spend + x.tiktok.spend > 0).sort((a, b) => b.meta.spend + b.tiktok.spend - a.meta.spend - a.tiktok.spend);
  }, [rows]);
  const maxCpl = Math.max(1, ...prods.flatMap((x) => [cpl(x.meta) || 0, cpl(x.tiktok) || 0]));

  // Pilote : conseils concrets, triés du plus urgent au moins urgent
  const recos = useMemo(() => {
    const out: { lvl: number; e: string; bg: string; t: string; d: string; a?: string; go?: () => void }[] = [];
    rows.forEach((r) => {
      const s = SRC[r.source].n;
      if (r.spend2 >= 5000 && r.orders2 === 0) out.push({ lvl: 0, e: '✂️', bg: 'bad', t: r.name + ' sur ' + s + ' : à couper ou à changer', d: num(r.spend2) + ' F dépensés ces 2 derniers jours sans aucune commande.' });
      if (r.orders >= 5 && r.delivered / r.orders < 0.4) out.push({ lvl: 1, e: '📞', bg: 'warn', t: r.name + ' (' + s + ') : beaucoup de commandes perdues', d: 'Seulement ' + r.delivered + ' livrées sur ' + r.orders + '. Appelez plus vite et confirmez l’adresse : la pub n’est pas le problème.' });
      if (r.clicks >= 300 && r.orders / r.clicks < 0.006) out.push({ lvl: 1, e: '🎨', bg: 'warn', t: r.name + ' (' + s + ') : beaucoup de clics, peu de commandes', d: num(r.clicks) + ' clics pour ' + r.orders + ' commande(s). Changez l’affiche ou l’accroche de la page produit.', a: 'Ouvrir le Studio', go: onStudio });
      const pr = r.revenue - r.goods - r.spend; if (r.spend > 0 && r.delivered >= 2 && pr < 0) out.push({ lvl: 0, e: '⚠️', bg: 'bad', t: r.name + ' perd de l’argent sur ' + s, d: 'Marge après pub : ' + num(pr) + ' F. Montez le prix, faites un pack ou baissez le budget.' });
    });
    prods.forEach((x) => { const a = cpl(x.meta), b = cpl(x.tiktok); if (a && b && x.meta.delivered >= 2 && x.tiktok.delivered >= 2) { const best = a < b ? 'meta' : 'tiktok', lo = Math.min(a, b), hi = Math.max(a, b); if (lo <= hi * 0.75) out.push({ lvl: 2, e: '🚀', bg: 'ok', t: x.name + ' : augmentez le budget ' + SRC[best].n, d: num(lo) + ' F par colis livré sur ' + SRC[best].n + ', contre ' + num(hi) + ' F sur ' + SRC[best === 'meta' ? 'tiktok' : 'meta'].n + '.' }); } });
    if (!d?.tiktok_on) out.push({ lvl: 3, e: '♪', bg: 'info', t: 'Connectez TikTok Ads', d: 'Pour comparer avec Meta et savoir où chaque franc rapporte le plus.', a: 'Connecter', go: () => setTk(true) });
    return out.sort((a, b) => a.lvl - b.lvl).slice(0, 6);
  }, [rows, prods, d, onStudio]);

  const Side = ({ k }: { k: 'meta' | 'tiktok' }) => { const t = tot[k]; const on = k === 'meta' ? d?.meta_on : d?.tiktok_on; return (
    <div className={'ad-side' + (win === k ? ' win' : '')}>
      <h3><span className={'ad-ic ' + k}>{SRC[k].ic}</span>{SRC[k].n}{win === k && <span className="ad-win">🏆 Plus rentable</span>}</h3>
      {!on && !t.spend ? <p className="muted">Non connecté.{k === 'tiktok' && <> <button type="button" className="btn sm" onClick={() => setTk(true)}>Connecter</button></>}</p> : <>
        {[['Dépensé', num(t.spend) + ' F'], ['Clics', num(t.clicks)], ['Commandes', t.orders], ['Livrées', t.delivered], ['Coût par colis livré', cpl(t) ? num(cpl(t)!) + ' F' : '—'], ['Marge après pub', num(profit(t)) + ' F']].map(([l, v]) => <div key={l} className="ad-k"><span>{l}</span><b className={l === 'Marge après pub' && profit(t) < 0 ? 'neg' : ''}>{v}</b></div>)}</>}
    </div>); };

  return (
    <div className="ad">
      <div className="ad-hd">
        <div className="cf-per">{PER.map(([k, l]) => <button key={k} type="button" className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div>
        <div className="ad-conn">
          <span className={'ad-pill' + (integ?.meta_token ? ' on' : '')}>{integ?.meta_token ? '●' : '○'} Meta</span>
          <button type="button" className={'ad-pill' + (integ?.tiktok_token ? ' on' : '')} onClick={() => setTk(true)}>{integ?.tiktok_token ? '●' : '○'} TikTok {integ?.tiktok_token ? '' : '· connecter'}</button>
          <button type="button" className="btn primary" disabled={busy} onClick={sync}>{busy ? 'Synchronisation…' : '⟳ Synchroniser'}</button>
        </div>
      </div>
      <section className="ad-reco"><h2>☀️ Conseils du jour</h2>
        {!d ? <div className="cp-skel" style={{ height: 120 }} /> : !recos.length ? <p className="muted">Rien d’urgent : vos pubs tournent bien sur cette période. 👌</p> :
          recos.map((r, i) => <div key={i} className={'ad-rc ' + r.bg}><span className="e">{r.e}</span><div><b>{r.t}</b><small>{r.d}</small></div>{r.a && <button type="button" className="btn sm" onClick={r.go}>{r.a} →</button>}</div>)}
        <p className="muted ad-note">Les conseils ne changent rien tout seuls : c’est vous qui décidez dans Meta ou TikTok. Ils se basent sur les commandes livrées, pas seulement sur les clics.</p>
      </section>
      <section><h2 className="ad-h">Meta contre TikTok</h2><div className="ad-vs"><Side k="meta" /><Side k="tiktok" /></div></section>
      {prods.length > 0 && <section><h2 className="ad-h">Coût par colis livré, par produit</h2>
        <div className="ad-lg"><span><i style={{ background: SRC.meta.c }} />Meta</span><span><i style={{ background: SRC.tiktok.c }} />TikTok</span></div>
        <div className="ad-bars">{prods.map((x) => <div key={x.name} className="ad-b"><b>{x.name}</b><div>
          {(['meta', 'tiktok'] as const).map((k) => { const v = cpl(x[k]); return <div key={k} className="ad-bar"><i style={{ width: (v ? (v / maxCpl) * 100 : 0) + '%', background: SRC[k].c }} /><small>{SRC[k].n} : {x[k].spend ? (v ? num(v) + ' F par livraison' : num(x[k].spend) + ' F dépensés, 0 livrée') : 'pas de pub'}</small></div>; })}
        </div></div>)}</div></section>}
      {tk && <TikTokConnect shop={shop} toast={toast} onClose={() => { setTk(false); load(); }} />}
    </div>
  );
}

// Connexion TikTok Ads en 2 clics : App ID + Secret de l'app créée sur business-api.tiktok.com, puis « Autoriser ».
// TikTok renvoie sur /admin/tiktok avec un code, que le serveur échange contre le jeton (rien à copier à la main).
function TikTokConnect({ shop, toast, onClose }: any) {
  const [a, setA] = useState(''); const [t, setT] = useState(''); const [busy, setBusy] = useState(false);
  const [app, setApp] = useState(''); const [sec, setSec] = useState(''); const [hand, setHand] = useState(false);
  const back = typeof location !== 'undefined' ? location.origin + '/admin/tiktok' : '';
  function authorize() {
    if (!/^\d{6,}$/.test(app.trim())) return toast('App ID invalide : une suite de chiffres.');
    if (sec.trim().length < 10) return toast('Collez le Secret de l’app.');
    try { sessionStorage.setItem('tt-app', JSON.stringify({ app: app.trim(), sec: sec.trim(), shop: shop.id })); } catch { return toast('Votre navigateur bloque le stockage : réessayez sans navigation privée.'); }
    location.href = 'https://business-api.tiktok.com/portal/auth?app_id=' + app.trim() + '&state=bko&redirect_uri=' + encodeURIComponent(back);
  }
  async function save() {
    const adv = a.replace(/\D/g, ''); if (adv.length < 5) return toast('Identifiant de compte TikTok invalide.');
    if (t.trim().length < 20) return toast('Collez le jeton d’accès TikTok.');
    setBusy(true); const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, tiktok_advertiser: adv, tiktok_token: t.trim() }, { onConflict: 'shop_id' }); setBusy(false);
    if (error) return toast(errText(error)); toast('TikTok Ads connecté : touchez « Synchroniser »'); onClose();
  }
  const cp = async () => { try { await navigator.clipboard.writeText(back); toast('Adresse copiée'); } catch { toast(back); } };
  return (
    <Sheet title="Connecter TikTok Ads" onClose={onClose}>
      <ol className="cf-steps">
        <li>Sur <a href="https://business-api.tiktok.com/portal" target="_blank" rel="noopener">business-api.tiktok.com/portal</a> : <b>My Apps → Create an App</b>.</li>
        <li>Dans « Advertiser redirect URL », collez exactement : <code className="tk-url">{back}</code> <button type="button" className="link" onClick={cp}>Copier</button></li>
        <li>Cochez en lecture : <b>Ad Account Management</b>, <b>Ads Management</b> et <b>Reporting</b>. Envoyez, puis attendez la validation de TikTok (2 à 5 jours).</li>
        <li>Une fois validée, ouvrez l’app : copiez son <b>App ID</b> et son <b>Secret</b> ci-dessous, puis touchez « Autoriser avec TikTok ».</li>
      </ol>
      <div className="field"><label htmlFor="tkapp">App ID</label><input id="tkapp" inputMode="numeric" value={app} onChange={(e) => setApp(e.target.value)} placeholder="7451234567890123456" /></div>
      <div className="field"><label htmlFor="tksec">Secret</label><input id="tksec" type="password" autoComplete="off" value={sec} onChange={(e) => setSec(e.target.value)} /></div>
      <button type="button" className="btn primary wide" onClick={authorize}>Autoriser avec TikTok</button>
      <p className="muted">Le Secret sert une seule fois, n’est pas enregistré, et ne doit jamais être envoyé dans une discussion. Dans chaque pub TikTok, mettez le lien de la page produit : c’est ainsi que la dépense est rattachée au bon produit.</p>
      <button type="button" className="link" onClick={() => setHand(!hand)}>{hand ? 'Masquer' : 'J’ai déjà un jeton d’accès (avancé)'}</button>
      {hand && <>
        <div className="field"><label htmlFor="tka">Identifiant du compte publicitaire</label><input id="tka" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} placeholder="7123456789012345678" /></div>
        <div className="field"><label htmlFor="tkt">Jeton d’accès (Access Token)</label><input id="tkt" type="password" autoComplete="off" value={t} onChange={(e) => setT(e.target.value)} /></div>
        <button type="button" className="btn wide" disabled={busy} onClick={save}>Enregistrer</button>
      </>}
    </Sheet>
  );
}
