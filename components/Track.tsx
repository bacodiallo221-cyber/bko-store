'use client';
import { I } from '@/lib/icons';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { sb } from '@/lib/supabase';
import { useShop } from '@/lib/shopctx';
import { anyPhoneInput } from '@/lib/phone';
import { fmt } from '@/lib/format';

const STEP: Record<string, number> = { a_appeler: 0, pas_reponse: 0, a_rappeler: 0, confirmee: 1, en_route: 2, livree: 3 };

function Track() {
  const { slug: SLUG, base: B } = useShop();
  const qs = useSearchParams();
  const [num, setNum] = useState(qs.get('n') || ''); const [phone, setPhone] = useState('');
  const [res, setRes] = useState<any>(null); const [msg, setMsg] = useState('');
  useEffect(() => { if (qs.get('n')) document.getElementById('t-phone')?.focus(); }, [qs]);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setMsg(''); setRes(null);
    const ph = anyPhoneInput(phone);
    if (!/^\d{1,6}$/.test(num.trim()) || !ph) { setMsg('Entrez le n° de commande et le téléphone utilisé pour commander (hors du Mali : avec l’indicatif, ex. +221…).'); return; }
    const { data, error } = await sb().rpc('track_order', { p_slug: SLUG, p_number: Number(num), p_phone: ph });
    if (error || !data) { setMsg('Aucune commande trouvée avec ces informations.'); return; }
    setRes(data);
  }
  const k = res ? STEP[res.status] : -1;
  return (
    <div style={{ maxWidth: 560 }}>
      <section className="hero"><span className="kicker">Suivi</span><h1>Suivre ma commande</h1><p>Entrez le numéro reçu après votre commande et votre téléphone.</p></section>
      <form className="panel" style={{ marginTop: 14 }} onSubmit={go}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="t-num">N° de commande</label><input id="t-num" inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value)} placeholder="Ex. 1024" /></div>
        <div className="field"><label htmlFor="t-phone">Téléphone</label><input id="t-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="76 00 00 00" /></div>
        {msg && <p className="err">{msg}</p>}
        <div style={{ marginTop: 12 }}><button className="btn primary wide">Voir le suivi</button></div>
      </form>
      {res && (
        <div className="panel" style={{ marginTop: 12 }}>
          <strong>Commande n° {res.number}</strong> · {fmt(res.total)}{res.bus_fee_after && res.bus_fee == null ? ' + frais du car' : ''}
          <span className="muted">{(res.items || []).map((i: any) => i.quantity + ' × ' + i.name).join(', ')}</span>
          {res.status === 'refusee' || res.status === 'annulee'
            ? <p className="info-line t-bad">Commande {res.status === 'refusee' ? 'refusée' : 'annulée'}.</p>
            : <ol className="steps">{['Reçue', 'Confirmée', 'En route', 'Livrée'].map((s, i) => <li key={s} className={i <= k ? 'on' : ''}>{s}</li>)}</ol>}
          {res.status === 'livree' && res.review && <a className="tk-rev" href={B + '/avis/' + res.review}><b>⭐ Vous êtes content(e) de votre achat ?</b><span>Donnez votre avis en 30 secondes, il aide les autres clients.</span></a>}
          {res.delegate && res.status === 'en_route' && <div className="tk-bus"><b>{I.bike} {res.delegate.name} vous apporte votre colis</b><span>Il livre à la place de notre livreur habituel{res.delegate.km ? ', il était à environ ' + String(res.delegate.km).replace('.', ',') + ' km de chez vous' : ''}.</span><span className="muted">Le montant à payer ne change pas. Un doute ? Appelez la boutique avant de payer.</span></div>}
          {res.by_bus && res.handed_at && <div className="tk-bus">
            <b>{I.bus} Votre colis est dans le car</b>
            <span>{res.company || 'Compagnie de transport'}{res.ticket ? ' · ticket n° ' + res.ticket : ''}</span>
            {res.bus_fee != null && <span>Envoi payé à la compagnie : <b>{fmt(res.bus_fee)}</b>{res.bus_course ? <> · déplacement du livreur : <b>{fmt(res.bus_course)}</b></> : ''}{res.bus_fee_after ? ', compris dans le total' : ''}</span>}{res.bus_fee_after && res.bus_fee == null && <span>Les frais d’envoi seront ajoutés au total, avec la preuve.</span>}
            {res.receipt && <a href={res.receipt} target="_blank" rel="noopener"><img src={res.receipt} alt={res.no_receipt ? 'Votre colis' : 'Reçu de la compagnie'} /><small>{res.no_receipt ? 'Voir le colis' : 'Voir le reçu'}</small></a>}
            <span className="muted">Passez à la gare {res.company || 'de la compagnie'} de votre ville {res.no_receipt ? <>et demandez le colis à votre nom. Agent au départ : {res.contact}.</> : 'avec ce numéro de ticket.'}</span>
          </div>}
        </div>
      )}
    </div>
  );
}
export default function TrackBox() { return <Suspense><Track /></Suspense>; }
