'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num } from '@/lib/format';
import { waLink, smsLink, telHref } from '@/lib/phone';

// Page du délégué : une seule livraison, confiée par un livreur de la boutique avec un lien.
// Il donne son nom et sa position, prévient le client, livre, puis indique le résultat. Ensuite la page se ferme.
const first = (n: string) => (n || '').trim().split(/\s+/)[0];
const items = (l: any[] | null) => (l || []).map((i) => (i.quantity > 1 ? i.quantity + ' × ' : '') + i.name + (i.option && i.option !== 'Standard' ? ' (' + i.option + ')' : '')).join(', ');
const E: Record<string, string> = { NAME_REQUIRED: 'Entrez votre nom et votre prénom.', POSITION_REQUIRED: 'Partagez votre position pour continuer.', LINK_INVALID: 'Ce lien n’est plus valable.' };
const msg = (e: any) => { const t = String(e?.message || e || ''); const k = Object.keys(E).find((x) => t.includes(x)); return k ? E[k] : /fetch|network/i.test(t) ? 'Pas de connexion internet. Réessayez.' : 'Une erreur est survenue. Réessayez.'; };

export default function DelegateApp({ token }: { token: string }) {
  const [v, setV] = useState<any>(null); const [name, setName] = useState(''); const [pos, setPos] = useState<[number, number] | null>(null);
  const [gps, setGps] = useState<'idle' | 'wait' | 'ok' | 'no'>('idle'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [told, setTold] = useState(false); const [ask, setAsk] = useState('');
  const load = useCallback(async () => { const { data, error } = await sb().rpc('delegate_view', { p_token: token }); setV(error ? { state: 'invalide' } : data); }, [token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (v?.accent) document.documentElement.style.setProperty('--lv-acc', v.accent); }, [v?.accent]);
  function locate(then?: (p: [number, number]) => void) {
    setGps('wait'); setErr('');
    if (!navigator.geolocation) { setGps('no'); return; }
    navigator.geolocation.getCurrentPosition((p) => { const x: [number, number] = [p.coords.latitude, p.coords.longitude]; setPos(x); setGps('ok'); then?.(x); }, () => setGps('no'), { enableHighAccuracy: true, timeout: 12000 });
  }
  async function accept(p = pos) {
    setErr('');
    if (name.trim().length < 5 || !/\s/.test(name.trim())) return setErr(E.NAME_REQUIRED);
    if (!p) return setErr(E.POSITION_REQUIRED);
    setBusy(true); const { data, error } = await sb().rpc('delegate_accept', { p_token: token, p_name: name.trim(), p_lat: p[0], p_lng: p[1] }); setBusy(false);
    if (error) return setErr(msg(error)); setV(data);
  }
  async function log(kind: string) { await sb().rpc('delegate_log', { p_token: token, p_kind: kind }); }
  async function result(r: string) { setBusy(true); const { error } = await sb().rpc('delegate_report', { p_token: token, p_result: r }); setBusy(false); setAsk(''); if (error) return setErr(msg(error)); load(); }

  if (!v) return <div className="lv lv-center"><i className="lv-spin" /></div>;
  if (v.state === 'invalide' || v.state === 'expiree') return <div className="lv lv-center"><div className="lv-card lv-narrow"><span className="lv-badge">Livraison confiée</span><h1>Lien plus valable</h1><p className="lv-mute">{v.principal ? 'Cette livraison n’est plus confiée par ce lien. Contactez ' + v.principal + ' si besoin.' : 'Ce lien est inconnu. Vérifiez le message reçu.'}</p></div></div>;
  if (v.state === 'terminee') return <div className="lv lv-center"><div className="lv-card lv-narrow"><span className="lv-badge">Course terminée</span><h1>{v.result === 'livree' ? 'Merci, colis livré ✓' : 'Refus enregistré'}</h1><p className="lv-mute">{v.result === 'livree' ? 'Remettez ' + num(v.amount) + ' F à ' + v.principal + '. Ce lien ne sert plus.' : 'Rapportez le colis à ' + v.principal + ' aujourd’hui. Ce lien ne sert plus.'}</p></div></div>;

  const head = <header className="lv-top">{v.logo ? <img src={v.logo} alt="" className="lv-logo" /> : <span className="lv-logo lv-ini">{(v.shop || 'B').slice(0, 1)}</span>}<div className="lv-who"><b>{v.shop}</b><span>Livraison confiée par {v.principal}</span></div></header>;
  if (v.state === 'ouverte') return (
    <div className="lv">{head}
      <section className="lv-card lv-narrow" style={{ margin: '0 auto' }}>
        <h1 style={{ fontSize: 24 }}>{v.principal} vous confie une livraison</h1>
        <p className="lv-mute">Colis n° {v.number} · {v.city === 'Bamako' ? v.zone : v.city} · {num(v.amount)} F à encaisser. Vous agissez pour {v.principal}, qui reste responsable du colis et de l’argent.</p>
        <label className="lv-f"><span>Votre nom et prénom</span><input id="dg-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Moussa Keïta" /></label>
        <div className={'lv-gps ' + gps}>
          {gps === 'ok' ? <><b>✓ Position partagée</b><span>Elle sert à calculer votre trajet et à prévenir le client.</span></>
            : <button type="button" onClick={() => locate()} disabled={gps === 'wait'}>{gps === 'wait' ? <><i className="lv-spin" /> Recherche de votre position…</> : '📍 Partager ma position (obligatoire)'}</button>}
          {gps === 'no' && <span className="bad">Position refusée ou introuvable. Autorisez la localisation (cadenas à côté de l’adresse → Position), puis réessayez.</span>}
        </div>
        {err && <p className="lv-err" role="alert">{err}</p>}
        <button type="button" className="lv-btn acc big" disabled={busy} onClick={() => (pos ? accept() : locate((p) => accept(p)))}>{busy ? <i className="lv-spin" /> : 'Je prends la livraison'}</button>
      </section>
    </div>);

  const note = (t: string) => t;
  const wa = waLink(v.customer_phone, note(`Bonjour ${first(v.customer_name)}, je suis ${name || 'le livreur'}, je livre votre commande n° ${v.number} de ${v.shop} à la place de ${v.principal}.${v.km ? ' Je suis à environ ' + String(v.km).replace('.', ',') + ' km de chez vous.' : ''} Montant à payer à la livraison : ${num(v.amount)} F. Vous pouvez vérifier mon arrivée dans « Suivre ma commande » sur le site.`));
  const sms = smsLink(v.customer_phone, note(`Bonjour ${first(v.customer_name)}, je suis ${name || 'le livreur'}, je livre votre commande n° ${v.number} de ${v.shop} à la place de ${v.principal}. Montant à payer à la livraison : ${num(v.amount)} F.`));
  const dest = v.client_lat ? v.client_lat + ',' + v.client_lng : v.landmark + ', ' + v.zone + ', ' + v.city + ', Mali';
  return (
    <div className="lv">{head}
      <article className="lv-item new">
        <div className="lv-ih"><span className="lv-no">#{v.number}</span><span className="lv-pill acc">Confiée par {v.principal}</span><b className="lv-amt">{num(v.amount)} F</b></div>
        <h3>{v.customer_name}</h3>
        <p className="lv-place">{v.city === 'Bamako' ? v.zone : v.city} · {v.landmark}</p>
        <p className="lv-prod">{items(v.items)}</p>
        {v.km && <p className="lv-earn">Trajet estimé : <b>{String(v.km).replace('.', ',')} km</b> depuis votre position</p>}
        <div className={'lv-step' + (told ? ' done' : '')}><b>1. Prévenez le client du changement de livreur</b>{wa && <a className="lv-btn wa" href={wa} target="_blank" rel="noopener" onClick={() => { log('whatsapp'); setTold(true); }}>{told ? '✓ Message envoyé' : 'Envoyer sur WhatsApp'}</a>}{sms && <a className="lv-btn ghost" href={sms} onClick={() => { log('whatsapp'); setTold(true); }}>Pas de WhatsApp ? Envoyer par SMS</a>}<span className="lv-mute sm">Sans réponse, appelez-le.</span></div>
        <div className="lv-acts"><a className="lv-btn acc" href={telHref(v.customer_phone)} onClick={() => { log('appel'); setTold(true); }}>📞 Appeler</a><a className="lv-btn ghost" href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest)} target="_blank" rel="noopener">🧭 Itinéraire</a></div>
        <div className="lv-res">
          <button type="button" className="ok big" disabled={busy} onClick={() => setAsk('livree')}>✓ Livré et encaissé</button>
          <button type="button" disabled={busy} onClick={() => result('injoignable')}>Injoignable</button>
          <button type="button" className="bad" disabled={busy} onClick={() => setAsk('refusee')}>Refusé</button>
        </div>
        {ask && <div className="lv-confirm"><span>{ask === 'livree' ? 'Vous avez encaissé ' + num(v.amount) + ' F ? Vous les remettrez à ' + v.principal + '.' : 'Le client refuse le colis ? Rapportez-le à ' + v.principal + '.'}</span><button type="button" className="lv-btn ghost" onClick={() => setAsk('')}>Non</button><button type="button" className={'lv-btn ' + (ask === 'livree' ? 'acc' : 'bad')} onClick={() => result(ask)}>Oui, confirmer</button></div>}
        {err && <p className="lv-err">{err}</p>}
      </article>
      <p className="lv-legal">Vos appels et messages au client sont notés pour la boutique. Ce lien se ferme quand la livraison est terminée.</p>
    </div>
  );
}
