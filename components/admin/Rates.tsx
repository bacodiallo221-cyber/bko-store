'use client';
// Taux de livraison : global, par pays, par produit. Livrés ÷ (livrés + refusés à la livraison). Les essais ne comptent jamais.
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { country } from '@/lib/countries';
import { keep, seen } from '@/lib/memo';

type R = { id?: string; k: string; n: number; conf: number; ok: number; ref: number; ann: number; att: number; run: number; by?: R[] };
type D = { all: R; countries: R[]; modes: R[]; products: R[]; skipped: number; zero: number; since: string | null };
const s = (n: number) => (n > 1 ? 's' : '');
const rate = (r: R) => (r.ok + r.ref ? Math.round((r.ok / (r.ok + r.ref)) * 100) : null);
const tone = (r: R) => { const v = rate(r); return v == null || r.ok + r.ref < 5 ? '' : v >= 70 ? ' ok' : v >= 50 ? ' mid' : ' bad'; };
const flag = (c: string) => country(c).flag + ' ' + country(c).name;

function Line({ r, name, sub }: { r: R; name: string; sub?: boolean }) {
  const v = rate(r), end = r.ok + r.ref; const more = [r.run ? r.run + ' en cours' : '', r.att ? r.att + ' à appeler' : '', r.ann ? r.ann + ' annulée' + s(r.ann) : ''].filter(Boolean).join(', ');
  return <li className={'rt' + tone(r) + (sub ? ' sub' : '')}><div><b>{name}</b><strong>{v == null ? '–' : v + ' %'}</strong></div>{!sub && <i><u style={{ width: (v || 0) + '%' }} /></i>}
    <small>{end ? r.ok + ' livrée' + s(r.ok) + ', ' + r.ref + ' refusée' + s(r.ref) : 'Aucun colis terminé'}{more ? ' · ' + more : ''}{end > 0 && end < 5 ? ' · trop tôt pour juger' : ''}</small></li>;
}

export default function Rates({ shop, days, onReset }: { shop: any; days: number; onReset: () => void }) {
  const key = 'rates' + shop.id + days; const [d, setD] = useState<D | null | undefined>(() => seen(key)); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const load = useCallback(() => sb().rpc('delivery_rates', { p_shop: shop.id, p_days: days }).then(({ data, error }: any) => setD(error ? null : keep(key, data))), [shop.id, days, key]);
  useEffect(() => { setD(seen(key)); load(); }, [load, key]);
  async function reset(undo: boolean) {
    setBusy(true); const { data, error } = await sb().rpc('counters_reset', { p_shop: shop.id, p_undo: undo }); setBusy(false); setAsk(false);
    if (error) return setMsg(errText(error)); setMsg(undo ? 'C’est annulé : ' + data.n + ' commande' + s(data.n) + ' compte' + (data.n > 1 ? 'nt' : '') + ' de nouveau.' : 'Compteurs à zéro. Vos chiffres repartent de maintenant.'); load(); onReset();
  }
  if (d === undefined) return <div className="cp-skel s2" />; if (!d) return <p className="empty">Lancez le dernier script Supabase : il ajoute les taux de livraison.</p>;
  const a = d.all, conf = a.n - a.att ? Math.round((a.conf / Math.max(1, a.n - a.att)) * 100) : null;
  return <section className="cap-plan rts"><h2>Taux de livraison</h2>
    <ul><Line r={a} name="Toute la boutique" />{d.modes.length > 1 && d.modes.map((m) => <Line key={m.k} r={m} name={m.k === 'villes' ? 'Envois vers les autres villes' : 'Livraison directe'} sub />)}</ul>
    {conf != null && <p className="muted">Au téléphone, {conf} % des clients joints ont confirmé.</p>}
    {d.countries.length > 0 && <><h3>Par pays</h3><ul>{d.countries.map((c) => <Line key={c.k} r={c} name={flag(c.k)} />)}</ul></>}
    {d.products.length > 0 && <><h3>Par produit</h3><ul>{d.products.map((p) => [<Line key={p.id || p.k} r={p} name={p.k} />, ...((p.by || []).length > 1 ? p.by!.map((c) => <Line key={(p.id || p.k) + c.k} r={c} name={flag(c.k)} sub />) : [])])}</ul></>}
    <details className="rt-how"><summary>Ce qui compte et ce qui ne compte pas</summary><p><b>Compte :</b> les colis livrés et payés, et les colis refusés à la porte ou à la gare.</p><p><b>Affiché à part :</b> les commandes en cours, à appeler, ou annulées avant le départ. Un client qui annule au téléphone n’est pas un colis refusé.</p><p><b>Ne compte jamais :</b> vos essais. Zelvo les reconnaît avec le numéro de la boutique ou de l’équipe, ou le mot « test » dans le nom.</p></details>
    <div className="rt-zero"><p className="muted">{d.skipped ? d.skipped + ' commande' + s(d.skipped) + ' hors des calculs.' : 'Toutes vos commandes comptent.'}{d.since ? ' Compteurs remis à zéro le ' + new Date(d.since).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + '.' : ''}</p>
      {!ask ? <><button type="button" className="btn" disabled={busy} onClick={() => { setMsg(''); setAsk(true); }}>Remettre les compteurs à zéro</button>{d.since && <button type="button" className="linkish" disabled={busy} onClick={() => reset(true)}>Annuler la remise à zéro</button>}</>
        : <div className="ts-ok"><b>Les {a.n} commande{s(a.n)} de cette période et toutes les plus anciennes ne compteront plus, même celles en cours.</b><p className="muted">La pub d’avant aujourd’hui non plus. Rien n’est effacé et vous pouvez revenir en arrière. L’argent dû au livreur ne change pas.</p><div className="oc-2"><button type="button" className="btn primary" disabled={busy} onClick={() => reset(false)}>{busy ? 'Un instant…' : 'Oui, repartir de zéro'}</button><button type="button" className="btn" disabled={busy} onClick={() => setAsk(false)}>Non</button></div></div>}
      {msg && <p role="status">{msg}</p>}</div>
  </section>;
}
