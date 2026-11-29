'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb, SHOP_SLUG } from '@/lib/supabase';
import { num } from '@/lib/format';
import { fmtPhone, waLink, smsLink } from '@/lib/phone';
import { uploadFile } from './admin/ui';

// Application du livreur : connexion par numéro + code, clients à appeler, colis à livrer, envois par car.
// Le livreur ne voit que ce que la boutique lui confie. Le numéro d'un client disparaît quand la course est terminée.

type Me = { id: string; shop_id: string; name: string; phone: string; area: string | null; shop: string; slug: string; logo: string | null; accent: string | null; shop_phone: string | null; pay_orange?: string[]; pay_wave?: string[]; boss_phones?: string[] };
type Call = { order_id: string; number: number; customer_name: string; customer_phone: string; city: string; zone_label: string; landmark: string; items: { name: string; option: string; quantity: number }[] | null; amount: number; status: string; call_attempts: number; scheduled_for: string | null; by_bus: boolean; created_at: string };
type Del = { order_id: string; number: number; customer_name: string; customer_phone: string | null; city: string; zone_label: string; landmark: string; items: { name: string; option: string; quantity: number }[] | null; amount_due: number; status: string; is_new: boolean; unreachable_count: number; created_at: string; by_bus: boolean; depot_company: string | null; depot_label: string | null; depot_lat: number | null; depot_lng: number | null; at_depot: boolean; handed: boolean; earning: number; course: number; bus_fee_paid: number | null; has_receipt: boolean; closed_at: string | null };

const ERR: Record<string, string> = {
  INVITE_INVALID: 'Numéro ou code incorrect, ou code expiré. Demandez un nouveau code à la boutique.',
  NOT_YOUR_CALL: 'Ce client n’est plus dans votre liste. Actualisez.', NOT_YOUR_DELIVERY: 'Ce colis n’est plus dans votre liste. Actualisez.',
  TICKET_REQUIRED: 'Entrez le numéro du ticket du car.', FEE_REQUIRED: 'Entrez le montant payé à la compagnie.', REASON_REQUIRED: 'Choisissez ce qui s’est passé.', ALREADY_TODAY: 'Déjà noté aujourd’hui pour ce colis.', BAD_DATE: 'Choisissez une date et une heure.', BUS_ORDER: 'Pour un envoi par car, la boutique confirme le retrait à l’arrivée.',
};
const msg = (e: any) => { const t = String(e?.message || e || ''); const k = Object.keys(ERR).find((x) => t.includes(x)); if (k) return ERR[k]; if (/anonymous/i.test(t)) return 'La connexion des livreurs n’est pas encore activée par la boutique.'; if (/fetch|network/i.test(t)) return 'Pas de connexion internet. Réessayez.'; return 'Une erreur est survenue. Réessayez.'; };
const items = (l: Call['items']) => (l || []).map((i) => (i.quantity > 1 ? i.quantity + ' × ' : '') + i.name + (i.option && i.option !== 'Standard' ? ' (' + i.option + ')' : '')).join(', ');
const hm = (t: string) => new Date(t).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const first = (n: string) => (n || '').trim().split(/\s+/)[0];
const maps = (q: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

export default function DriverApp() {
  const [state, setState] = useState<'load' | 'login' | 'owner' | 'app'>('load');
  const [me, setMe] = useState<Me | null>(null);
  const boot = useCallback(async () => {
    const { data: { session } } = await sb().auth.getSession();
    if (!session) return setState('login');
    const { data } = await sb().rpc('driver_me');
    if (data) { setMe(data); setState('app'); return; }
    setState(session.user?.is_anonymous ? 'login' : 'owner');
  }, []);
  useEffect(() => { boot(); }, [boot]);
  if (state === 'load') return <div className="lv lv-center"><i className="lv-spin" /></div>;
  if (state === 'owner') return <div className="lv lv-center"><div className="lv-card lv-narrow"><h1>Espace livreur</h1><p className="lv-mute">Vous êtes connecté comme vendeur sur ce téléphone. Cette page sert aux livreurs : ouvrez-la sur le téléphone du livreur.</p><a className="lv-btn ink" href="/admin">Aller à l’espace vendeur</a><button type="button" className="lv-btn ghost" onClick={async () => { await sb().auth.signOut(); setState('login'); }}>Se déconnecter et entrer comme livreur</button></div></div>;
  if (state === 'login') return <Login onDone={boot} />;
  return <Home me={me!} onOut={async () => { await sb().auth.signOut(); setMe(null); setState('login'); }} />;
}

function Login({ onDone }: { onDone: () => void }) {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const p = phone.replace(/\D/g, '').slice(-8); const c = code.replace(/\D/g, '');
    if (p.length !== 8) return setErr('Entrez votre numéro à 8 chiffres.');
    if (c.length !== 6) return setErr('Entrez le code à 6 chiffres reçu sur WhatsApp.');
    setBusy(true);
    try {
      const { data: { session } } = await sb().auth.getSession();
      if (!session) { const { error } = await sb().auth.signInAnonymously(); if (error) throw error; }
      const { error } = await sb().rpc('accept_invite', { p_shop_slug: SHOP_SLUG, p_phone: p, p_code: c });
      if (error) throw error;
      onDone();
    } catch (e) { setErr(msg(e)); setBusy(false); }
  }
  return (
    <div className="lv lv-center">
      <form className="lv-card lv-narrow lv-login" onSubmit={go}>
        <span className="lv-badge">Espace livreur</span>
        <h1>Connexion</h1>
        <p className="lv-mute">Entrez votre numéro et le code à 6 chiffres envoyé par la boutique sur WhatsApp.</p>
        <label className="lv-f"><span>Votre numéro</span><div className="lv-ph"><em>+223</em><input id="lv-phone" inputMode="tel" autoComplete="tel" placeholder="76 45 12 30" value={phone} onChange={(e) => setPhone(e.target.value)} /></div></label>
        <label className="lv-f"><span>Code</span><input id="lv-code" className="lv-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000 000" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {err && <p className="lv-err" role="alert">{err}</p>}
        <button type="submit" className="lv-btn acc big" disabled={busy}>{busy ? <i className="lv-spin" /> : 'Se connecter'}</button>
        <p className="lv-mute sm">Code perdu ou nouveau téléphone ? Demandez un nouveau code à la boutique.</p>
      </form>
    </div>
  );
}

function Home({ me, onOut }: { me: Me; onOut: () => void }) {
  const [calls, setCalls] = useState<Call[] | null>(null); const [dels, setDels] = useState<Del[] | null>(null); const [dg, setDg] = useState<Record<string, any>>({}); const [errs, setErrs] = useState<any[]>([]);
  const [tab, setTab] = useState<'appeler' | 'livrer' | 'fini'>('appeler'); const [toast, setToast] = useState(''); const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<{ k: string; o: any } | null>(null);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2600); };
  const load = useCallback(async () => {
    const [a, b, g, e] = await Promise.all([sb().rpc('driver_calls'), sb().rpc('driver_deliveries'), sb().rpc('driver_delegations'), sb().rpc('driver_errands_list')]);
    if (!e.error) setErrs(e.data || []);
    if (!a.error) setCalls(a.data || []); if (!b.error) setDels(b.data || []);
    if (!g.error) setDg(Object.fromEntries((g.data || []).map((x: any) => [x.order_id, x])));
    if (a.error && b.error) say(msg(a.error));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); const f = () => document.visibilityState === 'visible' && load(); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, [load]);
  useEffect(() => { if (me.accent) document.documentElement.style.setProperty('--lv-acc', me.accent); }, [me.accent]);

  const active = (dels || []).filter((d) => d.status === 'en_route' && !d.handed);
  const done = (dels || []).filter((d) => !(d.status === 'en_route' && !d.handed));
  const toGive = done.filter((d) => d.status === 'livree' && !d.by_bus).reduce((a, d) => a + d.amount_due, 0);
  const isToday = (t: string | null) => !!t && new Date(t).toDateString() === new Date().toDateString();
  const todayDone = done.filter((d) => isToday(d.closed_at));
  const errDone = errs.filter((x) => x.status === 'fait' && isToday(x.done_at));
  const gains = todayDone.reduce((a, d) => a + (d.earning || 0), 0) + errDone.reduce((a, x) => a + x.fee, 0);
  const refunds = todayDone.reduce((a, d) => a + (d.by_bus ? d.bus_fee_paid || 0 : 0), 0);
  const missing = (dels || []).filter((d) => d.by_bus && d.handed && (d.bus_fee_paid == null || !d.has_receipt));
  const dueCalls = (calls || []).filter((c) => !c.scheduled_for || new Date(c.scheduled_for) <= new Date(Date.now() + 30 * 60000));
  useEffect(() => { if (calls && dels && tab === 'appeler' && !calls.length && active.length) setTab('livrer'); }, [calls, dels]); // eslint-disable-line

  async function call(o: { order_id: string }, kind: 'appel' | 'whatsapp') { await sb().rpc('driver_log', { p_order: o.order_id, p_kind: kind }); }
  async function result(o: Call, r: string, extra: any = {}) {
    const { data, error } = await sb().rpc('driver_call', { p_order: o.order_id, p_result: r, p_when: extra.when || null, p_reason: extra.reason || null, p_note: extra.note || null });
    if (error) return say(msg(error));
    setSheet(null);
    say(r === 'confirme' ? (data === 'en_route' ? 'Confirmé : le colis est dans « À livrer »' : 'Confirmé : la boutique prépare l’envoi par car') : r === 'pas_reponse' ? (data === 'annulee' ? '3e essai sans réponse : commande annulée' : 'Noté : pas de réponse') : r === 'annule' ? 'Commande annulée' : 'Noté');
    load();
  }
  async function report(o: Del, r: string, ticket?: string, fee?: number, receipt?: string | null) {
    const { error } = await sb().rpc('driver_report', { p_order: o.order_id, p_result: r, p_ticket: ticket || null, p_fee: fee ?? null, p_receipt: receipt || null });
    if (error) { say(msg(error)); return false; }
    setSheet(null); say(r === 'livree' ? 'Livré : ' + num(o.amount_due) + ' F à remettre · vous gagnez ' + num(o.course) + ' F' : r === 'refusee' ? 'Refus noté' : r === 'remis' ? 'Colis remis au car' : 'Noté'); load(); return true;
  }

  return (
    <div className="lv">
      <header className="lv-top">
        {me.logo ? <img src={me.logo} alt="" className="lv-logo" /> : <span className="lv-logo lv-ini">{me.shop.slice(0, 1)}</span>}
        <div className="lv-who"><b>{me.shop}</b><span>{first(me.name)} · livreur</span></div>
        <button type="button" className="lv-ib" onClick={() => setMenu(!menu)} aria-label="Menu" aria-expanded={menu}>☰</button>
        {menu && <div className="lv-menu"><button type="button" onClick={() => { setMenu(false); load(); }}>Actualiser</button>{me.shop_phone && <a href={'tel:+223' + me.shop_phone}>Appeler la boutique</a>}<button type="button" onClick={onOut}>Se déconnecter</button></div>}
      </header>

      <section className="lv-sum">
        <button type="button" className={tab === 'appeler' ? 'on' : ''} onClick={() => setTab('appeler')}><b>{calls ? dueCalls.length : '–'}</b><span>À appeler</span>{calls && calls.length > dueCalls.length && <small>+{calls.length - dueCalls.length} plus tard</small>}</button>
        <button type="button" className={tab === 'livrer' ? 'on' : ''} onClick={() => setTab('livrer')}><b>{dels ? active.length + errs.filter((x) => x.status === 'a_faire').length : '–'}</b><span>À livrer</span>{errs.some((x) => x.status === 'a_faire') && <small>dont {errs.filter((x) => x.status === 'a_faire').length} course{errs.filter((x) => x.status === 'a_faire').length > 1 ? 's' : ''} d’appro</small>}</button>
        <button type="button" className={tab === 'fini' ? 'on' : ''} onClick={() => setTab('fini')}><b>{num(gains + refunds)}<small> F</small></b><span>Mes gains du jour</span>{toGive > 0 && <small>{num(toGive)} F à remettre</small>}</button>
      </section>

      {missing.length > 0 && <button type="button" className="lv-alert" onClick={() => setSheet({ k: 'receipt', o: missing[0] })}><b>⚠ Reçu du car à ajouter ({missing.length})</b><span>Colis n° {missing.map((m) => m.number).join(', ')} : prenez le reçu en photo et notez le montant payé, sinon les frais ne peuvent pas vous être remboursés.</span></button>}

      {tab === 'appeler' && (calls === null ? <Skel /> : !calls.length ? <Empty t="Aucun client à appeler" s="Quand la boutique vous confie des appels, ils arrivent ici." /> :
        <div className="lv-list">{calls.map((c) => {
          const later = c.scheduled_for && new Date(c.scheduled_for) > new Date(Date.now() + 30 * 60000);
          const wa = waLink(c.customer_phone, `Bonjour ${first(c.customer_name)}, c’est ${first(me.name)} de ${me.shop}. Je vous contacte pour votre commande n° ${c.number} (${items(c.items)}) de ${num(c.amount)} F, à payer à la livraison. Êtes-vous disponible pour la recevoir ?`);
          return (
            <article key={c.order_id} className={'lv-item' + (later ? ' later' : '')}>
              <div className="lv-ih"><span className="lv-no">#{c.number}</span>{c.status === 'pas_reponse' && <span className="lv-pill warn">{c.call_attempts} essai{c.call_attempts > 1 ? 's' : ''} sans réponse</span>}{c.status === 'a_rappeler' && c.scheduled_for && <span className="lv-pill vio">Rappeler {hm(c.scheduled_for)}</span>}{c.by_bus && <span className="lv-pill info">Envoi par car</span>}<b className="lv-amt">{num(c.amount)} F</b></div>
              <h3>{c.customer_name}</h3>
              <p className="lv-place">{c.city === 'Bamako' ? c.zone_label : c.city} · {c.landmark}</p>
              <p className="lv-prod">{items(c.items)}</p>
              <div className="lv-acts"><a className="lv-btn acc" href={'tel:+223' + c.customer_phone} onClick={() => call(c, 'appel')}>📞 Appeler</a>{wa && <a className="lv-btn wa" href={wa} target="_blank" rel="noopener" onClick={() => call(c, 'whatsapp')}>WhatsApp</a>}</div>
              <div className="lv-res">
                <button type="button" className="ok" onClick={() => result(c, 'confirme')}>✓ Confirmé</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'programme' } })}>Programmer</button>
                <button type="button" onClick={() => result(c, 'pas_reponse')}>Pas de réponse</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'rappeler' } })}>Rappeler</button>
                <button type="button" className="bad" onClick={() => setSheet({ k: 'cancel', o: c })}>Annuler</button>
              </div>
            </article>);
        })}</div>)}

      {tab === 'livrer' && errs.filter((x) => x.status === 'a_faire').length > 0 && <div className="lv-list" style={{ marginBottom: 10 }}>{errs.filter((x) => x.status === 'a_faire').map((x) => (
        <article key={x.id} className="lv-item lv-errand">
          <div className="lv-ih"><span className="lv-pill vio">🛒 Course d’approvisionnement</span><b className="lv-amt">+{num(x.fee)} F</b></div>
          <h3>{x.title}</h3>
          {x.place && <p className="lv-place">{x.place}</p>}
          {x.items && <p className="lv-prod">{x.items}</p>}
          {x.advance > 0 && <p className="lv-earn">Avance reçue de la boutique : <b>{num(x.advance)} F</b></p>}
          <div className="lv-acts">{x.place && <a className="lv-btn ghost" href={maps(x.place + ', Bamako, Mali')} target="_blank" rel="noopener">🧭 Itinéraire</a>}{x.contact && /\d{8}/.test(x.contact.replace(/\D/g, '')) && <a className="lv-btn ghost" href={'tel:+223' + x.contact.replace(/\D/g, '').slice(-8)}>📞 Appeler le vendeur</a>}</div>
          <button type="button" className="lv-btn acc big" onClick={() => setSheet({ k: 'errand', o: x })}>✓ Produits récupérés</button>
        </article>))}</div>}
      {tab === 'livrer' && (dels === null ? <Skel /> : !active.length ? (errs.some((x) => x.status === 'a_faire') ? null : <Empty t="Aucun colis à livrer" s="Les colis confirmés et ceux que la boutique vous confie arrivent ici." />) :
        <div className="lv-list">{active.map((d) => (
          <article key={d.order_id} className={'lv-item' + (d.is_new ? ' new' : '')}>
            <div className="lv-ih"><span className="lv-no">#{d.number}</span>{d.is_new && <span className="lv-pill acc">Nouveau</span>}{d.unreachable_count > 0 && <span className="lv-pill warn">Injoignable × {d.unreachable_count}</span>}{d.by_bus ? <span className="lv-pill info">À déposer à la gare</span> : <b className="lv-amt">{num(d.amount_due)} F</b>}</div>
            <h3>{d.customer_name}</h3>
            <p className="lv-place">{d.city === 'Bamako' ? d.zone_label : d.city} · {d.landmark}</p>
            <p className="lv-prod">{items(d.items)}</p>
            <p className="lv-earn">Votre course : <b>{num(d.course)} F</b>{d.by_bus ? ' + frais du car remboursés' : ' · si refus après votre appel : ' + num(Math.floor(d.course / 2)) + ' F'}</p>
            {d.by_bus ? <>
              <div className="lv-bus"><b>{d.depot_company}</b><span>{d.depot_label}</span>{d.depot_lat && d.depot_lng ? <a className="lv-btn ghost" href={maps(d.depot_lat + ',' + d.depot_lng)} target="_blank" rel="noopener">🧭 Aller à la gare</a> : null}</div>
              <button type="button" className="lv-btn acc big" onClick={() => setSheet({ k: 'ticket', o: d })}>Colis remis au car</button>
              <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'busfail', o: d })}>Envoi impossible aujourd’hui (car parti, gare fermée…)</button>
            </> : <>
              <div className="lv-acts">{d.customer_phone && <a className="lv-btn acc" href={'tel:+223' + d.customer_phone} onClick={() => call(d, 'appel')}>📞 Appeler</a>}{d.customer_phone && <a className="lv-btn wa" href={waLink(d.customer_phone, `Bonjour ${first(d.customer_name)}, c’est ${first(me.name)}, livreur de ${me.shop}. Je suis en route avec votre commande n° ${d.number}. ${num(d.amount_due)} F à payer à la livraison. Vous êtes bien à ${d.landmark} ?`) || '#'} target="_blank" rel="noopener" onClick={() => call(d, 'whatsapp')}>WhatsApp</a>}<a className="lv-btn ghost" href={maps(d.landmark + ', ' + d.zone_label + ', ' + d.city + ', Mali')} target="_blank" rel="noopener">🧭 Itinéraire</a>{d.customer_phone && <a className="lv-btn ghost" href={smsLink(d.customer_phone, `Bonjour ${first(d.customer_name)}, c’est ${first(me.name)}, livreur de ${me.shop}. Je suis en route avec votre commande n° ${d.number}. ${num(d.amount_due)} F à payer à la livraison.`) || '#'} onClick={() => call(d, 'whatsapp')}>💬 SMS</a>}</div>
              {dg[d.order_id] ? <div className="lv-dg"><span>{dg[d.order_id].status === 'acceptee' ? <>👤 Déléguée à <b>{dg[d.order_id].delegate_name}</b>{dg[d.order_id].km ? ' · à ' + String(dg[d.order_id].km).replace('.', ',') + ' km du client' : ''}</> : <>🔗 Lien de délégation envoyé · en attente</>}</span>
                <button type="button" onClick={() => setSheet({ k: 'delegate', o: d })}>Gérer</button></div>
                : <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'delegate', o: d })}>👥 Déléguer cette livraison</button>}
              <div className="lv-res">
                <button type="button" className="ok big" onClick={() => setSheet({ k: 'paid', o: d })}>✓ Livré et encaissé</button>
                <button type="button" onClick={() => report(d, 'injoignable')}>Injoignable</button>
                <button type="button" className="bad" onClick={() => setSheet({ k: 'refuse', o: d })}>Refusé</button>
              </div>
              <button type="button" className="lv-ask" onClick={() => setSheet({ k: 'remise', o: d })}>💬 Le client demande une réduction ?</button>
            </>}
          </article>))}</div>)}

      {tab === 'fini' && (dels === null ? <Skel /> : <>
        <div className="lv-gain"><span>Mes gains aujourd’hui</span><b>{num(gains + refunds)} F</b><small>{todayDone.length} course{todayDone.length > 1 ? 's' : ''} · courses {num(gains)} F{refunds ? ' · frais du car à rembourser ' + num(refunds) + ' F' : ''}</small></div>
        {errDone.length > 0 && <div className="lv-list" style={{ marginBottom: 10 }}>{errDone.map((x) => <article key={x.id} className="lv-item small"><div className="lv-ih"><span className="lv-pill vio">🛒 Appro</span><b className="lv-amt">+{num(x.fee)} F</b></div><h3>{x.title}</h3><p className="lv-earn">Payé au vendeur : <b>{num(x.spent || 0)} F</b> · avance {num(x.advance)} F · {x.fee + (x.spent || 0) - x.advance >= 0 ? 'la boutique vous doit ' + num(x.fee + (x.spent || 0) - x.advance) + ' F' : 'à rendre : ' + num(x.advance - x.fee - (x.spent || 0)) + ' F'}</p></article>)}</div>}
        <div className="lv-cash"><span>Argent à remettre à la boutique</span><b>{num(toGive)} F</b><small>{done.filter((d) => d.status === 'livree' && !d.by_bus).length} colis livrés ces dernières 24 h</small></div>
        {!done.length ? <Empty t="Rien de terminé pour l’instant" s="Vos livraisons des dernières 24 heures s’affichent ici." /> :
          <div className="lv-list">{done.map((d) => (
            <article key={d.order_id} className="lv-item small">
              <div className="lv-ih"><span className="lv-no">#{d.number}</span><span className={'lv-pill ' + (d.status === 'livree' ? 'ok' : d.handed ? 'info' : 'bad')}>{d.status === 'livree' ? 'Livré' : d.handed ? 'Remis au car' : 'Refusé'}</span>{d.status === 'livree' && !d.by_bus && <b className="lv-amt">{num(d.amount_due)} F</b>}</div>
              <h3>{d.customer_name}</h3><p className="lv-place">{d.city === 'Bamako' ? d.zone_label : d.city}</p>
              <p className="lv-earn">Gagné : <b>{num(d.earning)} F</b>{d.status === 'refusee' && d.earning === 0 ? ' (refus sans appel noté dans l’app)' : d.status === 'refusee' ? ' (50 % : refus)' : ''}{d.by_bus ? ' · frais du car : ' + (d.bus_fee_paid != null ? num(d.bus_fee_paid) + ' F' : 'à renseigner') : ''}</p>
              {d.by_bus && (d.bus_fee_paid == null || !d.has_receipt) && <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'receipt', o: d })}>Ajouter le reçu du car</button>}
            </article>))}</div>}
      </>)}

      <p className="lv-legal">Vos appels et messages aux clients sont notés dans le journal de la boutique. Le numéro d’un client disparaît de l’application quand sa course est terminée.</p>
      <Install />

      {sheet?.k === 'when' && <WhenSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(when) => result(sheet.o, sheet.o.mode, { when })} />}
      {sheet?.k === 'cancel' && <CancelSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(reason, note) => result(sheet.o, 'annule', { reason, note })} />}
      {sheet?.k === 'paid' && <Confirm title={'Livré à ' + first(sheet.o.customer_name)} text={'Vous avez encaissé ' + num(sheet.o.amount_due) + ' F ? Cet argent sera à remettre à la boutique.'} ok="Oui, livré et encaissé" onClose={() => setSheet(null)} onOk={() => report(sheet.o, 'livree')} />}
      {sheet?.k === 'refuse' && <Confirm title="Refusé à la porte" text={'Le client ' + first(sheet.o.customer_name) + ' refuse le colis. Rapportez-le à la boutique.'} ok="Confirmer le refus" danger onClose={() => setSheet(null)} onOk={() => report(sheet.o, 'refusee')} />}
      {sheet?.k === 'ticket' && <TicketSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onOk={async (t, fee, url) => { const o = sheet.o; const ok = await report(o, 'remis', t, fee, url); if (ok && o.customer_phone) setSheet({ k: 'tell', o: { ...o, ticket: t, fee, url } }); }} />}
      {sheet?.k === 'errand' && <ErrandSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onOk={async (spent, url, note) => { const { error } = await sb().rpc('driver_errand_done', { p_id: sheet.o.id, p_spent: spent, p_receipt: url, p_note: note }); if (error) return say(msg(error)); setSheet(null); say('Course enregistrée : +' + num(sheet.o.fee) + ' F'); load(); }} />}
      {sheet?.k === 'delegate' && <DelegateSheet o={sheet.o} me={me} cur={dg[sheet.o.order_id]} onClose={() => setSheet(null)} onChanged={load} say={say} />}
      {sheet?.k === 'remise' && <DiscountSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onRefresh={async () => { await load(); setSheet(null); say('Montant actualisé'); }} />}
      {sheet?.k === 'tell' && <TellSheet o={sheet.o} me={me} onClose={() => setSheet(null)} />}
      {sheet?.k === 'busfail' && <BusFailSheet o={sheet.o} onClose={() => setSheet(null)} onOk={async (r) => { const { error } = await sb().rpc('driver_bus_failed', { p_order: sheet.o.order_id, p_reason: r }); if (error) return say(msg(error)); setSheet(null); say('Noté : 1 000 F de dédommagement. Le colis reste chez vous pour demain.'); load(); }} />}
      {sheet?.k === 'receipt' && <ReceiptSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onOk={async (fee, url) => { const { error } = await sb().rpc('driver_receipt', { p_order: sheet.o.order_id, p_fee: fee, p_receipt: url }); if (error) return say(msg(error)); setSheet(null); say('Reçu enregistré'); load(); }} />}
      {toast && <div className="lv-toast" role="status">{toast}</div>}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="lv-veil" onClick={onClose}><div className="lv-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}><div className="lv-sh"><b>{title}</b><button type="button" className="lv-ib" onClick={onClose} aria-label="Fermer">✕</button></div>{children}</div></div>;
}
function Confirm({ title, text, ok, danger, onClose, onOk }: { title: string; text: string; ok: string; danger?: boolean; onClose: () => void; onOk: () => void }) {
  const [busy, setBusy] = useState(false);
  return <Sheet title={title} onClose={onClose}><p>{text}</p><button type="button" className={'lv-btn big ' + (danger ? 'bad' : 'acc')} disabled={busy} onClick={() => { setBusy(true); onOk(); }}>{ok}</button></Sheet>;
}
function WhenSheet({ o, onClose, onOk }: { o: any; onClose: () => void; onOk: (iso: string) => void }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const local = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const at = (days: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; };
  const presets: [string, Date][] = o.mode === 'rappeler' ? [['Dans 1 h', new Date(Date.now() + 3600e3)], ['Ce soir 18 h', at(0, 18)], ['Demain 9 h', at(1, 9)]] : [['Ce soir 18 h', at(0, 18)], ['Demain 10 h', at(1, 10)], ['Après-demain', at(2, 10)]];
  const [v, setV] = useState(local(presets[0][1]));
  return <Sheet title={o.mode === 'rappeler' ? 'Rappeler ' + first(o.customer_name) : 'Livraison programmée'} onClose={onClose}>
    <div className="lv-chips">{presets.map(([l, d]) => <button key={l} type="button" className={v === local(d) ? 'on' : ''} onClick={() => setV(local(d))}>{l}</button>)}</div>
    <label className="lv-f"><span>Date et heure</span><input id="lv-when" type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} /></label>
    <button type="button" className="lv-btn acc big" onClick={() => onOk(new Date(v).toISOString())}>Enregistrer</button>
  </Sheet>;
}
function CancelSheet({ o, onClose, onOk }: { o: any; onClose: () => void; onOk: (r: string, n: string) => void }) {
  const R: [string, string][] = [['trop_cher', 'Trop cher'], ['change_avis', 'A changé d’avis'], ['pas_dispo', 'Pas disponible'], ['faux_numero', 'Faux numéro'], ['doublon', 'Commande en double'], ['autre', 'Autre']];
  const [r, setR] = useState(''); const [n, setN] = useState('');
  return <Sheet title={'Annuler la commande #' + o.number} onClose={onClose}>
    <div className="lv-chips">{R.map(([k, l]) => <button key={k} type="button" className={r === k ? 'on' : ''} onClick={() => setR(k)}>{l}</button>)}</div>
    <label className="lv-f"><span>Précision (facultatif)</span><input id="lv-note" maxLength={200} value={n} onChange={(e) => setN(e.target.value)} placeholder="Ex. trouve moins cher au marché" /></label>
    <button type="button" className="lv-btn bad big" disabled={!r} onClick={() => onOk(r, n)}>Annuler la commande</button>
  </Sheet>;
}
// Photo du reçu : réduite à 1280 px avant l'envoi (moins de données mobiles).
async function shrink(f: File): Promise<File> {
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(f); });
    const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const b: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.72)); return b ? new File([b], 'recu.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}
function ReceiptFields({ me, fee, setFee, url, setUrl, label = 'Montant payé à la compagnie (F)' }: { me: Me; fee: string; setFee: (v: string) => void; url: string; setUrl: (v: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function pick(f?: File) { if (!f) return; setBusy(true); setErr(''); try { setUrl(await uploadFile(sb(), me.shop_id, await shrink(f), 'recus')); } catch { setErr('Photo non envoyée. Vérifiez la connexion et réessayez.'); } setBusy(false); }
  return <>
    <label className="lv-f"><span>{label}</span><input id="lv-fee" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, ''))} placeholder="Ex. 3 500" /></label>
    <label className={'lv-photo' + (url ? ' ok' : '')}>{busy ? <i className="lv-spin" /> : url ? <img src={url} alt="Reçu" /> : <span>📷 Prendre le reçu en photo</span>}<input type="file" accept="image/*" capture="environment" onChange={(e) => pick(e.target.files?.[0])} /></label>
    {err && <p className="lv-err">{err}</p>}
  </>;
}
function TicketSheet({ o, me, onClose, onOk }: { o: Del; me: Me; onClose: () => void; onOk: (t: string, fee: number, url: string | null) => void }) {
  const [t, setT] = useState(''); const [fee, setFee] = useState(''); const [url, setUrl] = useState('');
  return <Sheet title={'Remis au car · ' + (o.depot_company || '')} onClose={onClose}>
    <p className="lv-mute">C’est vous qui payez l’envoi au guichet : notez le montant et prenez le reçu en photo pour être remboursé. Le client paiera à l’arrivée.</p>
    <label className="lv-f"><span>N° du ticket</span><input id="lv-ticket" value={t} onChange={(e) => setT(e.target.value)} placeholder="Ex. 004512" /></label>
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} />
    {!url && fee && <p className="lv-mute sm">Sans photo du reçu, une alerte restera affichée jusqu’à ce que vous l’ajoutiez.</p>}
    <button type="button" className="lv-btn acc big" disabled={t.trim().length < 2 || fee === ''} onClick={() => onOk(t.trim(), Number(fee), url || null)}>Confirmer la remise</button>
  </Sheet>;
}
function ReceiptSheet({ o, me, onClose, onOk }: { o: Del; me: Me; onClose: () => void; onOk: (fee: number, url: string | null) => void }) {
  const [fee, setFee] = useState(o.bus_fee_paid != null ? String(o.bus_fee_paid) : ''); const [url, setUrl] = useState('');
  return <Sheet title={'Reçu du car · colis n° ' + o.number} onClose={onClose}>
    <p className="lv-mute">{o.depot_company ? o.depot_company + ' · ' : ''}Si le prix a changé au guichet, mettez le vrai montant payé.</p>
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} />
    <button type="button" className="lv-btn acc big" disabled={fee === '' || (!url && o.has_receipt === false)} onClick={() => onOk(Number(fee), url || null)}>Enregistrer</button>
  </Sheet>;
}
function ErrandSheet({ o, me, onClose, onOk }: { o: any; me: Me; onClose: () => void; onOk: (spent: number, url: string | null, note: string) => void }) {
  const [fee, setFee] = useState(''); const [url, setUrl] = useState(''); const [note, setNote] = useState('');
  const net = (Number(fee) || 0) + o.fee - o.advance;
  return <Sheet title={'Récupéré · ' + o.title} onClose={onClose}>
    <p className="lv-mute">Notez ce que vous avez payé au vendeur et prenez le reçu ou la facture en photo.</p>
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} label="Montant payé au vendeur (F)" />
    <label className="lv-f"><span>Remarque (facultatif)</span><input id="lv-en" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Ex. le prix a monté, 9 lampes au lieu de 10" /></label>
    {fee !== '' && <p className={'lv-msg'}>{net >= 0 ? 'La boutique vous doit ' + num(net) + ' F (prime ' + num(o.fee) + ' F + ' + num(Number(fee)) + ' F payés − ' + num(o.advance) + ' F d’avance).' : 'Vous devez rendre ' + num(-net) + ' F à la boutique (avance non dépensée, après votre prime).'}</p>}
    <button type="button" className="lv-btn acc big" disabled={fee === ''} onClick={() => onOk(Number(fee), url || null, note.trim())}>Enregistrer</button>
  </Sheet>;
}
function DelegateSheet({ o, me, cur, onClose, onChanged, say }: { o: Del; me: Me; cur: any; onClose: () => void; onChanged: () => void; say: (m: string) => void }) {
  const [link, setLink] = useState(''); const [busy, setBusy] = useState(false);
  async function create() { setBusy(true); const { data, error } = await sb().rpc('driver_delegate', { p_order: o.order_id }); setBusy(false); if (error) return say(msg(error)); setLink(location.origin + '/course/' + data); onChanged(); }
  async function cancel() { const { error } = await sb().rpc('driver_delegate_cancel', { p_order: o.order_id }); if (error) return say(msg(error)); say('Délégation annulée : la livraison revient à vous'); onChanged(); onClose(); }
  const text = 'Salut, peux-tu faire cette livraison pour moi (' + me.shop + ', colis n° ' + o.number + ', ' + (o.city === 'Bamako' ? o.zone_label : o.city) + ') ? Ouvre ce lien, mets ton nom et ta position, puis suis les étapes : ' + link;
  return <Sheet title={'Déléguer le colis n° ' + o.number} onClose={onClose}>
    <ul className="lv-rules"><li>Vous restez responsable du colis et de l’argent : la course est comptée sur vous, c’est vous qui payez votre délégué.</li><li>Il doit donner son nom, son prénom et sa position. Le client est prévenu du changement.</li><li>Le lien marche 24 h, pour cette livraison seulement. Il disparaît quand la livraison est terminée.</li></ul>
    {cur && !link && <p className="lv-msg">{cur.status === 'acceptee' ? 'En cours avec ' + cur.delegate_name + '.' : 'Un lien a déjà été envoyé. Créer un nouveau lien annule l’ancien.'}</p>}
    {link ? <>
      <div className="lv-msg lv-link">{link}</div>
      <a className="lv-btn wa big" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noopener">Envoyer le lien sur WhatsApp</a>
      <button type="button" className="lv-btn ghost" onClick={() => { navigator.clipboard?.writeText(link).then(() => say('Lien copié'), () => say('Copie impossible : sélectionnez le lien')); }}>Copier le lien</button>
    </> : <button type="button" className="lv-btn acc big" disabled={busy} onClick={create}>{cur ? 'Créer un nouveau lien' : 'Créer le lien de délégation'}</button>}
    {cur && <button type="button" className="lv-btn ghost" onClick={cancel}>Annuler la délégation (je la fais moi-même)</button>}
  </Sheet>;
}
function TellSheet({ o, me, onClose }: { o: any; me: Me; onClose: () => void }) {
  const base = typeof location !== 'undefined' ? location.origin : '';
  const text = `Bonjour ${first(o.customer_name)}, ici ${first(me.name)}, livreur de ${me.shop}. Votre colis n° ${o.number} est parti avec ${o.depot_company || 'le car'}${o.ticket ? ', ticket n° ' + o.ticket : ''}. Frais du car payés : ${num(o.fee)} F.${o.url ? ' Photo du reçu : ' + o.url : ''} Suivez votre colis ici : ${base}/suivi (n° ${o.number} + votre numéro). La boutique vous appelle à son arrivée.`;
  const full = text;
  const wa = waLink(o.customer_phone, full); const sms = smsLink(o.customer_phone, full);
  return <Sheet title="Prévenir le client" onClose={onClose}>
    <p className="lv-mute">Envoyez-lui le ticket et le reçu : il sait exactement ce qui a été payé. Il les retrouve aussi dans « Suivre ma commande ».</p>
    <div className="lv-msg">{full}</div>
    {wa && <a className="lv-btn wa big" href={wa} target="_blank" rel="noopener" onClick={() => setTimeout(onClose, 400)}>Envoyer sur WhatsApp</a>}
    {sms && <a className="lv-btn ghost" href={sms} onClick={() => setTimeout(onClose, 400)}>Pas de WhatsApp ? Envoyer par SMS</a>}
    <button type="button" className="lv-btn ghost" onClick={onClose}>Plus tard</button>
  </Sheet>;
}
function BusFailSheet({ o, onClose, onOk }: { o: Del; onClose: () => void; onOk: (r: string) => void }) {
  const R = ['Car déjà parti', 'Gare fermée', 'La compagnie refuse le colis', 'Plus de place dans le car', 'Autre']; const [r, setR] = useState(''); const [n, setN] = useState('');
  return <Sheet title={'Envoi impossible · colis n° ' + o.number} onClose={onClose}>
    <p className="lv-mute">Vous recevez 1 000 F pour le déplacement. Gardez le colis et réessayez au prochain départ.</p>
    <div className="lv-chips">{R.map((x) => <button key={x} type="button" className={r === x ? 'on' : ''} onClick={() => setR(x)}>{x}</button>)}</div>
    {r === 'Autre' && <label className="lv-f"><span>Précisez</span><input id="lv-bf" value={n} onChange={(e) => setN(e.target.value)} maxLength={150} /></label>}
    <button type="button" className="lv-btn acc big" disabled={!r || (r === 'Autre' && n.trim().length < 3)} onClick={() => onOk(r === 'Autre' ? n.trim() : r)}>Confirmer</button>
  </Sheet>;
}
function Skel() { return <div className="lv-list"><div className="lv-skel" /><div className="lv-skel" /></div>; }
function Empty({ t, s }: { t: string; s: string }) { return <div className="lv-empty"><b>{t}</b><span>{s}</span></div>; }
function Install() {
  const [show, setShow] = useState(false); const ios = useMemo(() => typeof navigator !== 'undefined' && /iphone|ipad/i.test(navigator.userAgent), []);
  useEffect(() => { try { const st = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone; setShow(!st && localStorage.getItem('lv-install') !== 'non'); } catch { setShow(false); } }, []);
  if (!show) return null;
  return <div className="lv-install"><b>Installez l’application</b><span>{ios ? 'Safari : bouton Partager, puis « Sur l’écran d’accueil ».' : 'Chrome : menu ⋮, puis « Ajouter à l’écran d’accueil » ou « Installer l’application ».'}</span><button type="button" onClick={() => { try { localStorage.setItem('lv-install', 'non'); } catch {} setShow(false); }}>Plus tard</button></div>;
}

// Demande de réduction : le livreur ne négocie jamais. Phrases prêtes, puis appel au responsable si le client insiste.
function DiscountSheet({ o, me, onClose, onRefresh }: { o: Del; me: Me; onClose: () => void; onRefresh: () => void }) {
  const boss = (me.boss_phones || [])[0] || me.shop_phone || '';
  return <Sheet title={'Réduction demandée · colis n° ' + o.number} onClose={onClose}>
    <p className="lv-msg lv-rule"><b>Vous ne baissez jamais le prix vous-même.</b> Le montant à remettre à la boutique reste {num(o.amount_due)} F : une réduction non validée sort de votre poche.</p>
    <p className="lv-mute" style={{ margin: '4px 0 6px' }}>Dites-lui calmement, avec le sourire :</p>
    <ul className="lv-say">
      <li>« Le prix est le même pour tous nos clients, c’est le prix affiché sur le site. »</li>
      <li>« Regardez et essayez le produit d’abord. S’il ne vous plaît pas, vous ne payez rien. »</li>
      <li>« En recommandant chez {me.shop}, vous avez la remise client fidèle sur vos prochaines commandes. »</li>
    </ul>
    <p className="lv-mute" style={{ margin: '10px 0 6px' }}>Il insiste ? Appelez le responsable devant lui. Lui seul peut accorder une remise : le nouveau montant s’affichera ici.</p>
    {boss && <a className="lv-btn acc big" href={'tel:+223' + boss}>📞 Appeler le responsable</a>}
    <button type="button" className="lv-btn ghost" onClick={onRefresh}>Actualiser le montant</button>
  </Sheet>;
}
