'use client';
import { I } from '@/lib/icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, errText } from '@/lib/format';
import { periodRange } from '@/lib/period';

// Bénéfices et dépenses : le vrai bénéfice d'une période, après TOUT ce que les ventes ont coûté
// (produits achetés, livreurs, closeurs, pub, IA, emballages…), plus un calculateur par produit.

const PER: [string, string][] = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['3m', '3 derniers mois'], ['year', 'Cette année']];
export const CATS: [string, string, string][] = [
  ['ia', I.sparkles, 'IA (OpenRouter, Studio, images)'], ['pub', I.megaphone, 'Pub hors Meta (TikTok manuel, affiches…)'], ['produits', I.package, 'Achats hors commandes (échantillons, stock perdu)'],
  ['emballage', I.gift, 'Emballages'], ['transport', I.truck, 'Transport, transitaire, dédouanement'], ['salaire', I.users, 'Salaires et primes'], ['abonnement', I.creditCard, 'Abonnements (internet, site, outils)'], ['autre', I.receiptText, 'Autre'],
];
const catOf = (k: string) => CATS.find((c) => c[0] === k) || CATS[CATS.length - 1];

export default function Finance({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPer] = useState('month'); const [d, setD] = useState<any>(null); const [ex, setEx] = useState<any[] | null>(null);
  const [a, b] = periodRange(per);
  const load = useCallback(async () => {
    const [f, e] = await Promise.all([
      sb().rpc('shop_finance', { p_shop: shop.id, p_from: a, p_to: b }),
      sb().from('shop_expenses').select('*').eq('shop_id', shop.id).gte('spent_on', a).lte('spent_on', b).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
    ]);
    if (f.error) return toast(errText(f.error)); setD(f.data); setEx(e.data || []);
  }, [shop.id, a, b, toast]);
  useEffect(() => { setD(null); load(); }, [load]);

  const lines = useMemo(() => {
    if (!d) return [];
    const l: [string, string, number, string][] = [
      ['goods', I.package, d.goods, 'Produits achetés (coût des produits livrés)'],
      ['drivers', I.bike, d.drivers, 'Livreurs (courses, refus payés, car, appro)'],
      ['closers', I.phone, d.closers, 'Closeurs'],
      ['ads', I.megaphone, d.ads_meta, 'Pub Meta et TikTok (synchronisée)'],
      ...CATS.filter(([k]) => (d.expenses || {})[k]).map(([k, ic, t]) => ['x-' + k, ic, d.expenses[k], t] as [string, string, number, string]),
    ];
    return l;
  }, [d]);
  const costs = lines.reduce((x, l) => x + (l[2] || 0), 0);
  const net = d ? d.sales - costs : 0;
  const margin = d && d.sales ? Math.round((net / d.sales) * 100) : null;

  return (
    <div className="fi">
      <div className="fi-per" role="tablist" aria-label="Période">{PER.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={per === k} className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div>

      {!d ? <p className="muted">Calcul en cours…</p> : <>
        <section className="fi-top">
          <div className={'fi-net' + (net < 0 ? ' neg' : '')}>
            <span>Bénéfice net</span><b>{num(net)} F</b>
            <small>{d.delivered} commande{d.delivered > 1 ? 's' : ''} livrée{d.delivered > 1 ? 's' : ''}{d.delivered ? ' · ' + num(Math.round(net / d.delivered)) + ' F par commande' : ''}{margin != null ? ' · marge ' + margin + ' %' : ''}</small>
          </div>
          <div className="fi-kpi"><span>Ventes encaissées</span><b>{num(d.sales)} F</b><small>après {num(d.discounts)} F de réductions</small></div>
          <div className="fi-kpi"><span>Toutes les dépenses</span><b>{num(costs)} F</b><small>{d.sales ? Math.round((costs / d.sales) * 100) + ' % des ventes' : '—'}</small></div>
        </section>

        <section className="panel fi-bd">
          <h2>D’où vient le bénéfice</h2>
          <div className="fi-row in"><span className="ic">{I.wallet}</span><span className="t">Ventes encaissées</span><b>+{num(d.sales)} F</b><i style={{ width: '100%' }} /></div>
          {lines.map(([k, ic, v, t]) => (
            <div key={k} className="fi-row"><span className="ic">{ic}</span><span className="t">{t}</span><b>{v ? '−' + num(v) + ' F' : '0 F'}</b>
              <i style={{ width: (d.sales ? Math.min(100, (v / d.sales) * 100) : 0) + '%' }} /><em>{d.sales && v ? Math.round((v / d.sales) * 100) + ' %' : ''}</em></div>))}
          <div className={'fi-row tot' + (net < 0 ? ' neg' : '')}><span className="ic">=</span><span className="t">Bénéfice net</span><b>{num(net)} F</b></div>
          {d.refused > 0 && <p className="muted fi-note">{d.refused} colis refusé{d.refused > 1 ? 's' : ''} sur la période : leurs frais de livreur sont déjà comptés, les produits sont revenus en stock.</p>}
        </section>

        <Expenses shop={shop} list={ex} toast={toast} onChanged={load} from={a} to={b} />
      </>}

      <Simulator shop={shop} />
    </div>
  );
}

function Expenses({ shop, list, toast, onChanged, from, to }: { shop: any; list: any[] | null; toast: (m: string) => void; onChanged: () => void; from: string; to: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [cat, setCat] = useState('ia'); const [amt, setAmt] = useState(''); const [note, setNote] = useState(''); const [day, setDay] = useState(today); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault(); const v = Number(amt.replace(/\D/g, ''));
    if (!v) return setErr('Indiquez le montant.');
    setBusy(true); const { error } = await sb().from('shop_expenses').insert({ shop_id: shop.id, category: cat, amount: v, note: note.trim() || null, spent_on: day });
    setBusy(false); if (error) return setErr(errText(error));
    setAmt(''); setNote(''); setErr(''); toast('Dépense ajoutée' + (day < from || day > to ? ' (hors de la période affichée)' : '')); onChanged();
  }
  async function del(x: any) { const { error } = await sb().from('shop_expenses').delete().eq('id', x.id); if (error) return toast(errText(error)); toast('Dépense supprimée'); onChanged(); }
  return (
    <section className="panel fi-ex">
      <h2>Autres dépenses</h2>
      <p className="muted">Seulement ce que Zelvo ne compte pas : IA, emballages, transitaire, abonnements.</p>
      <form className="fi-form" onSubmit={add}>
        <div className="fi-cats">{CATS.map(([k, ic, t]) => <button key={k} type="button" className={cat === k ? 'on' : ''} onClick={() => setCat(k)} title={t}><span aria-hidden="true">{ic}</span>{t.split(' (')[0]}</button>)}</div>
        <div className="fi-in">
          <label><span>Montant (F)</span><input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="Ex. 5 000" /></label>
          <label><span>Date</span><input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="w"><span>Détail (facultatif)</span><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={cat === 'ia' ? 'Ex. OpenRouter, crédits images' : 'Ex. 200 sachets'} /></label>
          <button className="btn primary" disabled={busy}>Ajouter</button>
        </div>
        {err && <p className="err">{err}</p>}
      </form>
      {list && list.length > 0 && <ul className="fi-list">{list.map((x) => { const c = catOf(x.category); return (
        <li key={x.id}><span className="ic" aria-hidden="true">{c[1]}</span><span className="t"><b>{c[2].split(' (')[0]}</b><small>{new Date(x.spent_on).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}{x.note ? ' · ' + x.note : ''}</small></span><b>−{num(x.amount)} F</b><button type="button" className="btn sm" onClick={() => del(x)} aria-label="Supprimer">✕</button></li>); })}</ul>}
    </section>
  );
}

// Calculateur : combien me rapporte vraiment une commande livrée de ce produit ?
function Simulator({ shop }: { shop: any }) {
  const [v, setV] = useState<Record<string, string>>({ price: '15000', cost: '6000', driver: '1000', closer: String(shop.closer_rate || 300), cpo: '1500', rate: '70', other: '200' });
  const n = (k: string) => Number(String(v[k]).replace(/\D/g, '')) || 0;
  const rate = Math.max(1, Math.min(100, n('rate'))) / 100;
  const adsPer = Math.round(n('cpo') / rate); const refusalCost = Math.round(n('driver') * 0.5 * (1 - rate) / rate);
  const profit = n('price') - n('cost') - n('driver') - n('closer') - adsPer - refusalCost - n('other');
  const maxCpo = Math.max(0, Math.round((n('price') - n('cost') - n('driver') - n('closer') - refusalCost - n('other')) * rate));
  const F: [string, string, string][] = [['price', 'Prix de vente', 'F'], ['cost', 'Coût d’achat du produit', 'F'], ['driver', 'Livreur par livraison', 'F'], ['closer', 'Closeur par commande', 'F'], ['cpo', 'Pub par commande reçue', 'F'], ['rate', 'Commandes livrées sur 100 reçues', '%'], ['other', 'Emballage, IA, divers', 'F']];
  return (
    <section className="panel fi-sim">
      <h2>{I.calculator} Calculateur par produit</h2>
      <p className="muted">Testez un prix avant de lancer une pub : ce qui reste vraiment par commande livrée.</p>
      <div className="fi-sg">{F.map(([k, l, u]) => <label key={k}><span>{l}</span><div><input inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /><em>{u}</em></div></label>)}</div>
      <div className="fi-res">
        <div className={'fi-net sm' + (profit < 0 ? ' neg' : '')}><span>Bénéfice par commande livrée</span><b>{num(profit)} F</b><small>{n('price') ? 'marge ' + Math.round((profit / n('price')) * 100) + ' %' : ''}</small></div>
        <ul className="fi-why">
          <li>Pub réelle par commande livrée : <b>{num(adsPer)} F</b> (les commandes non livrées coûtent aussi de la pub)</li>
          <li>Refus payés au livreur, répartis : <b>{num(refusalCost)} F</b></li>
          <li>Pub maximum par commande reçue pour ne pas perdre d’argent : <b>{num(maxCpo)} F</b></li>
        </ul>
      </div>
    </section>
  );
}
