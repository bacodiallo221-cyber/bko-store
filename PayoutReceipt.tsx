'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, enLettres } from '@/lib/format';
import { fmtPhone, showPhone } from '@/lib/phone';
import { accountText, frDate } from '@/lib/payout';

// Reçu de paiement d'un closeur : visible par la boutique et par le closeur concerné. Imprimable en PDF.
export default function PayoutReceipt({ id }: { id: string }) {
  const [d, setD] = useState<any>(undefined); const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const { data, error } = await sb().rpc('closer_payout_receipt', { p_id: id });
    if (error) { setErr(String(error.message).includes('FORBIDDEN') ? 'Ce reçu ne vous concerne pas.' : 'Reçu introuvable.'); setD(null); return; }
    setD(data); document.title = (data.payout.number || 'Reçu') + ' · ' + data.shop.name;
  })(); }, [id]);
  const back = () => { if (history.length > 1) history.back(); else location.href = '/livreur'; };
  if (d === undefined) return <main className="docpage"><p className="muted" style={{ marginTop: 40 }}>Chargement du reçu…</p></main>;
  if (!d) return <main className="docpage"><div className="sti-err"><b>Reçu de paiement</b><p>{err}</p><button type="button" className="btn" onClick={back}>← Retour</button></div></main>;
  return (
    <main className="docpage">
      <div className="doc-tools noprint">
        <button type="button" className="btn sm" onClick={back}>← Retour</button>
        <div className="right"><button type="button" className="btn sm primary" onClick={() => window.print()}>PDF / Imprimer</button></div>
      </div>
      <ReceiptPaper d={d} />
    </main>
  );
}

export function ReceiptPaper({ d }: { d: any }) {
  const p = d.payout; const s = d.shop;
  return (
    <article className="paper">
      <header className="pp-top">
        <div>
          {s.logo_url ? <img src={s.logo_url} alt={s.name} className="pp-logo" /> : <div className="pp-name">{s.name}</div>}
          <div className="pp-addr">{s.legal_name && <div>{s.legal_name}</div>}{s.address && <div>{s.address}</div>}{s.whatsapp && <div>{showPhone(s.whatsapp)}</div>}{s.email && <div>{s.email}</div>}</div>
        </div>
        <div className="pp-meta"><h1>REÇU DE PAIEMENT</h1><div>N° {p.number || '—'}</div><div>{frDate(p.paid_at)}</div></div>
      </header>
      <section className="pp-client"><span>Payé à</span><strong>{d.closer.name}</strong>{d.closer.phone && <div>{showPhone(d.closer.phone)}</div>}<div>Closeur · {s.name}</div></section>
      <table className="pp-table">
        <thead><tr><th>Commande</th><th>Client</th><th className="r">Date</th><th className="r">Montant</th></tr></thead>
        <tbody>{(d.lines || []).map((l: any) => <tr key={l.number}><td>n° {l.number}</td><td>{l.customer}</td><td className="r">{l.day ? new Date(l.day).toLocaleDateString('fr-FR') : ''}</td><td className="r">{num(l.amount)}</td></tr>)}</tbody>
      </table>
      <div className="pp-total"><span>TOTAL PAYÉ</span><span>{num(p.amount)} FCFA</span></div>
      <p className="pp-words">Arrêté le présent reçu à la somme de <b>{enLettres(p.amount)} francs CFA</b>, pour {p.orders} commande{p.orders > 1 ? 's' : ''} traitée{p.orders > 1 ? 's' : ''}.</p>
      <p className="pp-note">Moyen de paiement : <b>{accountText(p.method, p.account, p.account_name)}</b>{p.reference ? <> · Référence de la transaction : <b>{p.reference}</b></> : null}</p>
      <footer className="pp-foot"><div><div>Paiement effectué le {frDate(p.paid_at)}</div><div className="pp-sign">Signature et cachet</div></div>{s.stamp_url && <img src={s.stamp_url} alt="" className="pp-stamp" />}</footer>
      <div className="pp-zelvo">Édité avec Zelvo</div>
    </article>
  );
}
