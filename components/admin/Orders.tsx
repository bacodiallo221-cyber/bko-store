'use client';
import { keep, seen as seenMemo } from '@/lib/memo';
import { I } from '@/lib/icons';
import { Q, find, km, norm, tier } from '@/lib/places';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pushState, enablePush, refreshPush, pushHelp, type PushState } from '@/lib/push';
import { country } from '@/lib/countries';
import { sb } from '@/lib/supabase';
import { fmt, num, zoneName, errText } from '@/lib/format';
import { fmtPhone, waLink, mlPhone, telHref, showPhone } from '@/lib/phone';
import { QuickMsgs } from './Daily';
import EditOrder from '@/components/EditOrder';
import { TestAlert, muteAlarm } from '@/components/OrderAlarm';
import { playSound, getPref } from '@/lib/sounds';
import { Sheet, copy, when, fullDate } from './ui';

const CALL = ['a_appeler', 'pas_reponse', 'a_rappeler'];
const LABEL: Record<string, string> = { a_appeler: 'À appeler', pas_reponse: 'Pas de réponse', a_rappeler: 'À rappeler', confirmee: 'Confirmée', en_route: 'Chez le livreur', livree: 'Livrée', refusee: 'Refusée', annulee: 'Annulée' };
const TONE: Record<string, string> = { a_appeler: 'warn', pas_reponse: 'warn', a_rappeler: 'info', confirmee: 'info', en_route: 'ship', livree: 'ok', refusee: 'bad', annulee: 'mute' };
const total = (o: any) => (o.order_items || []).reduce((a: number, i: any) => a + i.amount, 0) + o.shipping_fee - (o.discount || 0);
const itemsText = (o: any) => (o.order_items || []).map((i: any) => i.product_name + ' × ' + i.quantity).join(', ');
const stLabel = (o: any) => o.status === 'en_route' && o.depot_id ? (o.handed_at ? 'Dans le car' : o.at_depot_at ? 'À la gare' : 'Vers la gare') : o.status === 'livree' && o.depot_id ? 'Récupérée' : LABEL[o.status];
const WHY: [string, string][] = [['trop_cher', 'Trop cher'], ['change_avis', 'A changé d’avis'], ['pas_dispo', 'Pas disponible'], ['faux_numero', 'Faux numéro'], ['doublon', 'Doublon'], ['autre', 'Autre raison']];
const localDT = (h = 24) => { const d = new Date(Date.now() + h * 3600000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const hm = (t: string) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export default function Orders({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [phoneOrder, setPhoneOrder] = useState(false);
  const [orders, setOrders] = useState<any[]>(() => seenMemo('ord' + shop.id) || []); const [loaded, setLoaded] = useState(() => !!seenMemo('ord' + shop.id));
  const [show, setShow] = useState<'todo' | 'done'>('todo'); const [cc, setCc] = useState('');
  const [sheet, setSheet] = useState<any>(null);
  const [banner, setBanner] = useState<any>(null);
  const seen = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    // Les 400 dernières, plus les plus anciennes encore à traiter : aucune commande en attente ne disparaît quand il y en a beaucoup.
    const q = () => sb().from('orders')
      .select('*, order_items(*), delivery_zones(city,label,mode,driver_cost), driver:shop_members!orders_driver_id_fkey(display_name), closer:shop_members!orders_closer_id_fkey(display_name), depot:transport_depots(company,label)')
      .eq('shop_id', shop.id);
    const { data: last, error } = await q().order('created_at', { ascending: false }).limit(400);
    if (error) { toast(errText(error)); return; }
    let data: any[] = last || [];
    if (data.length === 400) { const { data: old } = await q().in('status', ['a_appeler', 'pas_reponse', 'a_rappeler', 'confirmee', 'en_route']).lt('created_at', data[399].created_at).order('created_at').limit(300); data = [...data, ...(old || []).filter((o: any) => !data.some((x) => x.id === o.id)).reverse()]; }
    setOrders(keep('ord' + shop.id, data || [])); setLoaded(true);
    if (shop.closers_on) { const c = await sb().from('shop_members').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id).eq('kind', 'closeur').eq('status', 'active'); setClosers(c.count || 0); } else setClosers(0);
  }, [shop.id, shop.closers_on, toast]);
  const [closers, setClosers] = useState(0);
  // Commandes écartées des calculs (essais) : lecture à part, sans le script rien ne casse.
  const [skips, setSkips] = useState<Set<string>>(new Set()); const loadSkips = useCallback(() => { sb().from('order_skips').select('order_id').eq('shop_id', shop.id).order('at', { ascending: false }).limit(1000).then(({ data }: any) => setSkips(new Set((data || []).map((x: any) => x.order_id)))); }, [shop.id]); useEffect(() => { loadSkips(); }, [loadSkips, orders.length]);
  async function count(o: any) { const { error } = await sb().rpc('orders_count_set', { p_shop: shop.id, p_ids: [o.id], p_on: true }); if (error) return toast(errText(error)); loadSkips(); toast('n° ' + o.number + ' compte de nouveau dans vos chiffres'); }
  // Zones où le livreur est payé selon le quartier (lecture à part : sans le script, rien ne casse).
  const [areaZ, setAreaZ] = useState<Set<string>>(new Set()); const [areaOk, setAreaOk] = useState(false);
  useEffect(() => { sb().from('delivery_zones').select('id, driver_areas').eq('shop_id', shop.id).then(({ data, error }) => { setAreaOk(!error); setAreaZ(new Set((data || []).filter((z: any) => z.driver_areas?.length).map((z: any) => z.id))); }); }, [shop.id]);

  useEffect(() => {
    load();
    const ch = sb().channel('orders-' + shop.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: 'shop_id=eq.' + shop.id }, (p: any) => {
        seen.current.add(p.new.id);
        // le son, la vibration et la notification sont gérés par l'espace vendeur (Admin.tsx)
        setBanner({ n: p.new.number, name: p.new.customer_name });
        setTimeout(() => setBanner(null), 8000);
        setTimeout(load, 600);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'shop_id=eq.' + shop.id }, (p: any) => {
        if (p.new.at_depot_at && !p.old?.at_depot_at) { playSound(getPref('snd', 'tching'), 1); toast('Livreur arrivé à la gare · n° ' + p.new.number); }
        load();
      })
      .subscribe();
    return () => { sb().removeChannel(ch); };
  }, [shop.id, load, toast]);

  async function update(o: any, patch: any, msg: string) {
    const { error } = await sb().from('orders').update(patch).eq('id', o.id);
    if (error) { toast(errText(error)); return false; }
    setSheet(null); toast(msg); load(); return true;
  }
  async function noAnswer(o: any) {
    const { data, error } = await sb().rpc('record_no_answer', { p_order: o.id });
    if (error) return toast(errText(error));
    setSheet(null); toast(data === 'annulee' ? 'n° ' + o.number + ' annulée après 3 appels sans réponse' : 'n° ' + o.number + ' : à rappeler (' + (o.call_attempts + 1) + '/3)'); load();
  }

  const byPhone = (ph: string, self: string) => {
    let d = 0, r = 0; orders.forEach((x) => { if (x.id !== self && x.customer_phone === ph) { if (x.status === 'livree') d++; if (x.status === 'refusee') r++; } });
    return r >= 2 ? ['bad', r + ' refus chez vous'] : r === 1 ? ['warn', (d ? d + (d > 1 ? ' livrées' : ' livrée') + ', ' : '') + '1 refus'] : d ? ['ok', 'Fidèle · ' + d + (d > 1 ? ' livrées' : ' livrée')] : ['mute', 'Nouveau client'];
  };
  const badges = (o: any) => {
    const h = byPhone(o.customer_phone, o.id), b: [string, string][] = [h as [string, string]];
    if (o.whatsapp === 'oui') b.push(['ok', 'WhatsApp ✓']); else if (o.whatsapp === 'non') b.push(['warn', 'Pas sur WhatsApp · appeler']);
    if (CALL.includes(o.status) && orders.some((x) => x.id !== o.id && x.customer_phone === o.customer_phone && CALL.includes(x.status))) b.push(['bad', 'En double']);
    if (o.customer_lat) b.push(['info', 'Position GPS']);
    if (o.unreachable_count) b.push(['bad', 'Injoignable ×' + o.unreachable_count + ' (livreur)']);
    if (o.at_depot_at) b.push(['ok', 'Livreur à la gare à ' + hm(o.at_depot_at)]);
    if (o.handed_at && !o.at_depot_at && o.depot?.company !== 'Autre compagnie') b.push(['warn', 'Remis sans passage détecté à la gare']);
    return <div className="badges">{b.map(([t, l]) => <span key={l} className={'badge t-' + t}>{l}</span>)}</div>;
  };
  const action = (o: any) => {
    if (CALL.includes(o.status)) return <div className="oc-2"><button className="btn cta wide" onClick={() => setSheet({ k: 'call', o })}>{I.phone} Appeler{o.call_attempts ? ' (essai ' + (o.call_attempts + 1) + '/3)' : ''}</button><button className="btn wide" onClick={() => setSheet({ k: 'hand', list: [o] })}>{o.driver ? 'Relancer ' + o.driver.display_name.split(' ')[0] : 'Confier'}</button></div>;
    if (o.status === 'confirmee' && o.driver_id) return <button className="btn wide" onClick={() => setSheet({ k: 'ship', o })}>Changer de livreur</button>;
    if (o.status === 'confirmee') return <button className="btn primary wide" onClick={() => setSheet({ k: 'ship', o })}>{o.depot_id ? 'Envoyer par car' : 'Envoyer au livreur'}</button>;
    if (o.status === 'en_route' && o.depot_id && o.handed_at) return <button className="btn primary wide" onClick={() => setSheet({ k: 'pickup', o })}>Le client a-t-il payé ?</button>;
    if (o.status === 'en_route') return <button className="btn wide" onClick={() => setSheet({ k: 'result', o })}>{o.depot_id ? 'Suivre le dépôt à la gare' : 'Résultat de la livraison'}</button>;
    return null;
  };
  async function invoice(o: any) {
    const kind = o.status === 'livree' ? 'facture' : 'proforma';
    const { data, error } = await sb().rpc('invoice_from_order', { p_order: o.id, p_kind: kind });
    if (error) return toast(errText(error));
    location.href = '/admin/facture/' + data.id;
  }
  const CLOSED = ['livree', 'refusee', 'annulee']; const course = (o: any) => Number(o.course_cost ?? o.delivery_zones?.driver_cost ?? 0);
  const direct = (o: any) => o.course_manual !== undefined && !o.depot_id && o.delivery_zones?.mode !== 'bus' && (!o.country || o.country === (shop.country_code || 'ML'));
  const Card = (o: any) => (
    <li key={o.id} className={'oc' + (seen.current.has(o.id) && CALL.includes(o.status) ? ' fresh' : '')}>
      <div className="oc-top"><span className={'pill t-' + TONE[o.status]}>{stLabel(o)}</span><span className="amt">{fmt(total(o), o.currency)}</span></div>
      <div><strong>{o.customer_name}</strong><span className="muted">{o.country && o.country !== (shop.country_code || 'ML') ? country(o.country).flag + ' ' + (o.city || country(o.country).name) + ' · ' : (o.landmark || zoneName(o.delivery_zones)) + ' · '}n° {o.number} · {when(o.created_at)}</span></div>
      <div style={{ fontSize: 14 }}>{itemsText(o)}
        {o.scheduled_for && <span className="sched-tag">{I.calendar} {o.status === 'confirmee' ? 'Livraison programmée' : 'À rappeler'} : {fullDate(o.scheduled_for)}</span>}
        {o.channel === 'appel' && <span className="muted">{I.phone} Commande reçue par appel{({ facebook: ' (pub Facebook)', tiktok: ' (pub TikTok)', tiktok_organique: ' (vidéo TikTok sans pub)', facebook_organique: ' (publication Facebook sans pub)' } as any)[o.source] || ''}</span>}
        {o.channel === 'whatsapp' && <span className="muted">{I.messageCircle} Commande reçue sur WhatsApp{o.source === 'facebook' ? ' (pub Facebook)' : ''}</span>}
        {(o.driver || o.closer) && <span className="muted">{[o.closer ? 'Closeur : ' + o.closer.display_name : '', o.driver ? 'Livreur : ' + o.driver.display_name + (o.delegate_name ? ' · délégué à ' + o.delegate_name : '') : ''].filter(Boolean).join(' · ')}</span>}
{direct(o) && (() => { const c = course(o), pays = Number(o.shipping_fee || 0), open = !CLOSED.includes(o.status), gone = o.status === 'refusee' || o.status === 'annulee'; return <span className="oc-pay">
          <span>{I.bike} Le livreur touche <b>{num(o.status === 'refusee' ? Math.floor(c / 2) : o.status === 'annulee' ? 0 : c)} F</b>{o.status === 'refusee' ? ' au plus (refus : moitié de la course)' : ''} {open && <button type="button" className="linkish" onClick={() => setSheet({ k: 'course', o })}>Changer</button>}</span>
          {!gone && <span>Le client paie {pays ? <b>{num(pays)} F</b> : <b>la livraison 0 F (offerte)</b>} · {c > pays ? <>à votre charge <b>{num(c - pays)} F</b></> : <>reste pour vous <b>{num(pays - c)} F</b></>}</span>}
          {open && areaZ.has(o.zone_id) && o.course_cost == null && <em>Quartier non reconnu : prix de base. Touchez « Changer » pour mettre le bon.</em>}
          {open && areaOk && !areaZ.has(o.zone_id) && <em>Les prix par quartier ne sont pas activés. <a href="#zones" onClick={() => setTimeout(() => location.reload(), 0)}>Les activer</a></em>}</span>; })()}
        {skips.has(o.id) && <span className="muted oc-skip">Essai : ne compte pas dans vos chiffres. <button type="button" className="linkish" onClick={() => count(o)}>La compter</button></span>}
        {o.closer_discount > 0 && <span className="muted">Réduction donnée par l’équipe : <b>−{num(o.closer_discount)} F</b></span>}
        {o.edit_note && <span className="muted">{I.pencil} {o.edit_note}</span>}
        {o.depot && <span className="muted">{I.bus} {o.bus_company || (o.depot.company !== 'Autre compagnie' ? o.depot.company : (o.landmark || '').split(' · ')[1] || 'Compagnie à confirmer avec le client')}{o.bus_place ? ' · déposé à ' + o.bus_place : ''}{o.bus_ticket && !o.bus_no_receipt ? ' · ticket ' + o.bus_ticket : ''}</span>}
        {o.bus_no_receipt && <span className="muted">Sans reçu · {num(o.bus_fee_paid || 0)} F{o.bus_usual_fee ? ' (d’habitude ' + num(o.bus_usual_fee) + ' F)' : ''} · <a href={telHref(o.bus_contact)}>{I.phone} agent</a>{o.bus_receipt_url && <> · <a href={o.bus_receipt_url} target="_blank" rel="noopener">{I.camera} photo</a></>}{o.bus_usual_fee && o.bus_fee_paid > o.bus_usual_fee * 1.3 ? <b className="t-bad"> · à vérifier</b> : null}</span>}</div>
      <Rail o={o} />{badges(o)}{action(o)}
      {CALL.includes(o.status) && <button type="button" className="linkish oc-test" onClick={() => setSheet({ k: 'remise', o })}>{o.discount ? 'Remise · −' + num(o.discount) + ' F' : 'Il demande une réduction ?'}</button>}
      {!CALL.includes(o.status) && o.status !== 'annulee' && <div className="oc-m">{waLink(o.customer_phone, '') && <button className="btn sm" onClick={() => setSheet({ k: 'msg', o })}>{I.messageCircle} Message</button>}<button className="btn sm" onClick={() => invoice(o)}>{o.status === 'livree' ? 'Facture' : 'Proforma'}</button>
        {o.status === 'livree' && o.review_token && waLink(o.customer_phone, '') && <a className="btn sm" href={waLink(o.customer_phone, 'Bonjour ' + o.customer_name.split(' ')[0] + ', merci pour votre commande chez ' + shop.name + ' ! 🙏 Votre avis compte beaucoup pour nous : donnez une note en 30 secondes ici 👉 ' + location.origin + '/avis/' + o.review_token)} target="_blank" rel="noopener">⭐ Demander un avis</a>}
        {['confirmee', 'en_route'].includes(o.status) && !o.handed_at && (!o.country || o.country === (shop.country_code || 'ML')) && <button className="btn sm" onClick={() => setSheet({ k: 'edit', o })}>{I.pencil} Modifier</button>}
        {['confirmee', 'en_route'].includes(o.status) && <button className="btn sm" onClick={() => setSheet({ k: 'remise', o })}>Remise{o.discount ? ' · −' + num(o.discount) + ' F' : ''}</button>}
        {(o.status === 'livree' || o.status === 'refusee') && o.driver && waLink(o.customer_phone, '') && <a className="btn sm" href={waLink(o.customer_phone, 'Bonjour ' + o.customer_name.split(' ')[0] + ', ici ' + shop.name + '. ' + (o.status === 'livree' ? 'Votre commande n° ' + o.number + ' a été livrée par ' + o.driver.display_name.split(' ')[0] + '. Tout est en ordre ? Vous avez bien payé ' + num(total(o)) + ' F et rien de plus ?' : 'Notre livreur ' + o.driver.display_name.split(' ')[0] + ' nous dit que vous avez refusé la commande n° ' + o.number + '. Est-ce bien le cas ? Pouvez-vous nous dire pourquoi ?') + ' Merci !') || '#'} target="_blank" rel="noopener" title="Contrôle qualité : vérifier auprès du client">Vérifier auprès du client</a>}</div>}
      <button type="button" className="oc-del" onClick={() => setSheet({ k: 'tests', ids: [o.id] })}>C’est un test ? Supprimer</button>
    </li>
  );
  const group = (title: string, list: any[], why = '') => (
    <section className="group"><h2>{title} <span className="badge t-mute">{list.length}</span>{why && <span className="muted" style={{ display: 'inline', fontWeight: 400 }}>{why}</span>}</h2>
      {list.length ? <ul className="cards">{list.map(Card)}</ul> : <p className="empty">Rien à faire ici.</p>}</section>
  );
  const asc = (a: any, b: any) => +new Date(a.created_at) - +new Date(b.created_at);
  const ccs = Array.from(new Set(orders.map((o) => o.country || 'ML')));
  const shown = cc ? orders.filter((o) => (o.country || 'ML') === cc) : orders;
  const calls = shown.filter((o) => CALL.includes(o.status)).sort(asc);
  const toShip = shown.filter((o) => o.status === 'confirmee' && !o.driver_id).sort(asc);
  const road = shown.filter((o) => (o.status === 'en_route' && !o.handed_at) || (o.status === 'confirmee' && o.driver_id)).sort(asc);
  const bus = shown.filter((o) => o.status === 'en_route' && o.handed_at).sort(asc);
  const done = shown.filter((o) => ['livree', 'refusee', 'annulee'].includes(o.status));

  return (
    <>
      <div className="kpis">
        <div className={'k' + (calls.length ? ' hot' : '')}><div className="l">À appeler</div><div className="v">{calls.length}</div></div>
        <div className="k"><div className="l">À livrer</div><div className="v">{toShip.length + road.length}</div></div>
        <div className="k"><div className="l">En région</div><div className="v">{bus.length}</div></div>
      </div>
      <div className="toolbar">
        <div style={{ display: 'flex', gap: 6 }}>
          <button className={'btn sm' + (show === 'todo' ? ' primary' : '')} onClick={() => setShow('todo')}>À faire</button>
          <button className={'btn sm' + (show === 'done' ? ' primary' : '')} onClick={() => setShow('done')}>Terminées</button>
          {ccs.length > 1 && <select className="oc-cc" aria-label="Pays" value={cc} onChange={(e) => setCc(e.target.value)}><option value=""> Tous les pays</option>{ccs.map((c) => <option key={c} value={c}>{country(c).flag} {country(c).name}</option>)}</select>}
        </div>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="btn sm primary" onClick={() => setPhoneOrder(true)}>{I.phone} Commande reçue par appel</button><button className="btn sm" onClick={() => setSheet({ k: 'tests', ids: null })}>Commandes test</button><NotifButton toast={toast} /></span>
      </div>
      {phoneOrder && <PhoneOrder shop={shop} toast={toast} onClose={() => setPhoneOrder(false)} onDone={() => { setPhoneOrder(false); load(); }} />}
      {!loaded ? <p className="muted">Chargement…</p> : show === 'done' ? group('Terminées', done) : <>
        {calls.length > 0 && closers > 0 && <div className="hand-bar cl-bar"><div><b>{I.phone} Vos closeurs s’occupent des appels</b><span className="muted">{closers} closeur{closers > 1 ? 's' : ''} connecté{closers > 1 ? 's' : ''} : ils confirment et envoient au livreur.</span></div></div>}
        {calls.length > 0 && closers === 0 && <div className="hand-bar"><div><b>Pas le temps d’appeler ?</b><span className="muted">Envoyez {calls.length > 1 ? 'les ' + calls.length + ' clients' : 'le client'} à appeler à un livreur sur WhatsApp. Il appelle, confirme et livre.</span></div>
          <button className="btn primary" onClick={() => setSheet({ k: 'hand', list: calls })}>{I.smartphone} {calls.length > 1 ? 'Confier les ' + calls.length + ' appels' : 'Confier l’appel'} à un livreur</button></div>}
        {group('1. Appeler', calls, 'du plus ancien au plus récent')}
        {group('2. Envoyer', toShip)}
        {group('3. Chez le livreur', road)}
        {group('4. Envoyés en région', bus, 'en attente du paiement')}
      </>}
      {banner && <div className="notif" role="status"><span style={{ flex: 1 }}><strong>Tching ! Nouvelle commande n° {banner.n}</strong>{banner.name}</span><button className="btn sm cta" onClick={() => setBanner(null)}>OK</button></div>}
      {sheet?.k === 'call' && <CallSheet onEdited={load} onMsg={() => setSheet({ k: 'msg', o: sheet.o })} o={sheet.o} shop={shop} onClose={() => setSheet(null)} toast={toast}
        confirm={() => update(sheet.o, { status: 'confirmee' }, 'n° ' + sheet.o.number + ' confirmée')}
        later={(at: string | null) => update(sheet.o, { status: 'a_rappeler', scheduled_for: at }, 'n° ' + sheet.o.number + (at ? ' à rappeler le ' + fullDate(at) : ' à rappeler'))}
        plan={(at: string) => update(sheet.o, { status: 'confirmee', scheduled_for: at }, 'n° ' + sheet.o.number + ' programmée le ' + fullDate(at))}
        cancel={(why: string, note: string) => update(sheet.o, { status: 'annulee', outcome: why, outcome_note: note || null }, 'n° ' + sheet.o.number + ' annulée (' + (WHY.find((w) => w[0] === why)?.[1] || 'autre') + '), stock remis')}
        noAnswer={() => noAnswer(sheet.o)} badges={badges(sheet.o)} />}
      {sheet?.k === 'ship' && <ShipSheet o={sheet.o} shop={shop} onClose={() => setSheet(null)}
        assign={(id: string, name: string) => update(sheet.o, { driver_id: id, status: 'en_route' }, 'Colis confié à ' + name)} />}
      {sheet?.k === 'hand' && <HandSheet list={sheet.list} shop={shop} toast={toast} onClose={() => setSheet(null)} onDone={() => { setSheet(null); load(); }} />}
      {sheet?.k === 'tests' && <TestOrders shop={shop} orders={orders} first={sheet.ids} onClose={() => setSheet(null)} onDone={(m: string) => { setSheet(null); toast(m); load(); loadSkips(); }} />}
      {sheet?.k === 'course' && <CourseSheet o={sheet.o} now={course(sheet.o)} onClose={() => setSheet(null)} update={update} />}
      {sheet?.k === 'remise' && <RemiseSheet o={sheet.o} onClose={() => setSheet(null)} update={update} />}
      {sheet?.k === 'result' && <ResultSheet o={sheet.o} onClose={() => setSheet(null)} update={update} />}
      {sheet?.k === 'msg' && <QuickMsgs o={sheet.o} shop={shop} total={total(sheet.o)} onClose={() => setSheet(null)} />}
      {sheet?.k === 'edit' && <Sheet title={'Modifier · commande n° ' + sheet.o.number} onClose={() => setSheet(null)}><EditOrder id={sheet.o.id} onDone={(m) => { toast(m); setSheet(null); load(); }} /></Sheet>}
      {sheet?.k === 'pickup' && <PickupSheet o={sheet.o} shop={shop} onClose={() => setSheet(null)} update={update} toast={toast} />}
    </>
  );
}

// Les livreurs appellent eux-mêmes les clients : la liste part sur leur WhatsApp et les commandes leur sont attribuées.
function HandSheet({ list, shop, toast, onClose, onDone }: any) {
  const [drivers, setDrivers] = useState<any[] | null>(null); const [pick, setPick] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { (async () => {
    const { data } = await sb().from('shop_members').select('id,display_name,phone,area,status').eq('shop_id', shop.id).eq('role', 'driver').eq('kind', 'livreur').neq('status', 'removed').order('display_name');
    setDrivers(data || []); if (data?.length === 1) setPick(data[0].id);
  })(); }, [shop.id]);
  const d = (drivers || []).find((x) => x.id === pick);
  const place = (o: any) => (o.delivery_zones?.mode === 'bus' ? (o.city || o.delivery_zones?.city) + ' (car ' + (o.delivery_zones?.label || '') + ')' : o.landmark);
  const text = d ? 'Bonjour ' + d.display_name.split(' ')[0] + ', voici ' + (list.length > 1 ? 'les ' + list.length + ' clients' : 'le client') + ' à appeler pour ' + shop.name + ' :\n\n'
    + list.map((o: any, i: number) => (i + 1) + ') N° ' + o.number + ' · ' + o.customer_name + ' · 📞 ' + fmtPhone(o.customer_phone)
      + '\n   📍 ' + place(o) + (o.customer_lat ? ' · https://maps.google.com/?q=' + o.customer_lat + ',' + o.customer_lng : '')
      + '\n   📦 ' + itemsText(o) + ' · 💵 ' + fmt(total(o)) + ' à encaisser' + (o.call_slot && o.call_slot !== 'indifferent' ? '\n   ⏰ préfère être appelé le ' + o.call_slot : '')).join('\n\n')
    + '\n\nAppelle chaque client, confirme l’adresse et l’heure, puis livre. Réponds-moi avec les numéros : ✅ confirmé · 📵 pas de réponse · ❌ annulé.' : '';
  async function send() {
    if (!d) return; setBusy(true);
    const href = waLink(d.phone, text); if (href) window.open(href, '_blank', 'noopener');
    let ok = 0, ko = 0;
    for (const o of list) { const { error } = await sb().from('orders').update({ driver_id: d.id }).eq('id', o.id); if (error) ko++; else ok++; }
    setBusy(false);
    toast(ok + ' commande' + (ok > 1 ? 's' : '') + ' confiée' + (ok > 1 ? 's' : '') + ' à ' + d.display_name + (ko ? ' · ' + ko + ' non autorisée' + (ko > 1 ? 's' : '') + ' (produits)' : ''));
    onDone();
  }
  return (
    <Sheet title={list.length > 1 ? 'Confier ' + list.length + ' appels à un livreur' : 'Confier n° ' + list[0].number + ' à un livreur'} onClose={onClose}>
      {!drivers ? <p className="muted">Chargement…</p> : !drivers.length ? <p className="info-line t-warn">Aucun livreur. Ajoutez-en un dans « Équipe et livreurs » avec son numéro WhatsApp.</p> : <>
        <div className="packs">{drivers.map((x) => (
          <label key={x.id} className={'pack' + (pick === x.id ? ' on' : '')}><input type="radio" name="hd" checked={pick === x.id} onChange={() => setPick(x.id)} />
            <span className="grow"><strong>{x.display_name}</strong><span className="muted">{x.phone ? '+223 ' + fmtPhone(x.phone) : 'pas de numéro'}{x.area ? ' · ' + x.area : ''}{x.status !== 'active' ? ' · pas encore connecté à l’app' : ''}</span></span></label>))}</div>
        {d && <><p className="muted" style={{ margin: '12px 0 6px' }}>Message envoyé sur son WhatsApp :</p><div className="msg" style={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto' }}>{text}</div></>}
        <div className="stack" style={{ marginTop: 14 }}>
          <button className="btn primary wide" disabled={!d || busy || !waLink(d?.phone, 'x')} onClick={send}>{busy ? 'Envoi…' : 'Envoyer sur WhatsApp à ' + (d?.display_name.split(' ')[0] || 'livreur')}</button>
          {d && <button className="btn wide" onClick={() => copy(text, toast, 'Message copié')}>Copier le message</button>}
        </div>
        <p className="muted" style={{ marginTop: 10 }}>Quand il répond, notez le résultat dans chaque commande.</p></>}
    </Sheet>
  );
}

function NotifButton({ toast }: { toast: (m: string) => void }) {
  const [st, setSt] = useState<PushState | null>(null);
  useEffect(() => { refreshPush().then(() => pushState()).then(setSt); }, []);
  if (st === 'on') return <TestAlert />;
  return <button className="btn sm" onClick={async () => { try { const r = await enablePush(); setSt(r); toast(r === 'on' ? 'Alertes activées : vous serez prévenu même app fermée' : pushHelp(r) || 'Notifications refusées'); playSound(getPref('snd', 'tching'), 1); } catch { toast('Activation impossible. Réessayez.'); } }}>Activer les notifications</button>;
}

// Le chemin de la commande en quatre temps : appel, livreur, route, argent encaissé.
function Rail({ o }: { o: any }) {
  const s = CALL.includes(o.status) ? 0 : o.status === 'confirmee' ? 1 : o.status === 'en_route' ? 2 : o.status === 'livree' ? 4 : -1;
  if (s < 0) return null;
  return <ol className="rail4" aria-label="Avancement">{['Appel', 'Livreur', o.depot_id ? 'Car' : 'En route', 'Payé'].map((l, i) => <li key={l} className={i < s ? 'ok' : i === s ? 'now' : ''}>{l}</li>)}</ol>;
}

// Commandes test : on les efface complètement, pour ne garder que les vraies ventes dans les chiffres.
export function TestOrders({ shop, orders, first, who, onClose, onDone }: { shop: any; orders: any[]; first: string[] | null; who?: string; onClose: () => void; onDone: (m: string) => void }) {
  const [force, setForce] = useState(false); const already = (o: any) => !!(o.driver_paid_at || o.closer_paid_at);
  const mine = [shop.whatsapp, shop.phone2, shop.phone3, ...(shop.boss_phones || [])].map((x: any) => String(x || '').replace(/\D/g, '').slice(-8)).filter((x: string) => x.length === 8);
  const looks = (o: any) => /\btest/i.test(o.customer_name || '') || mine.includes(String(o.customer_phone || '').replace(/\D/g, '').slice(-8));
  const [sel, setSel] = useState<string[]>(() => first || orders.filter(looks).map((o) => o.id)); const [sure, setSure] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const list = first ? orders.filter((o) => first.includes(o.id)) : orders.slice().sort((a, b) => Number(sel.includes(b.id)) - Number(sel.includes(a.id)) || b.number - a.number).slice(0, 200);
  const [order] = useState(() => list.map((o) => o.id)); const shown = order.map((id) => orders.find((o) => o.id === id)).filter(Boolean); const n = sel.length;
  async function go() {
    setBusy(true); setErr(''); const { data, error } = await sb().rpc('delete_test_orders', { p_shop: shop.id, p_ids: sel, ...(force ? { p_paid: true } : {}) });
    if (error) { setBusy(false); setSure(false); return setErr(/delete_test_orders/.test(error.message) ? 'Lancez d’abord le petit script Supabase.' : errText(error)); }
    const sk = data.skipped || []; if (!data.deleted) { setBusy(false); setSure(false); return setErr('Rien n’a été supprimé : le livreur ou le closeur a déjà été payé pour ' + sk.map((x: any) => 'n° ' + x.number).join(', ') + '.'); }
    onDone(data.deleted + ' commande' + (data.deleted > 1 ? 's' : '') + ' test supprimée' + (data.deleted > 1 ? 's' : '') + (data.stock ? ', ' + data.stock + ' pièce' + (data.stock > 1 ? 's' : '') + ' remise' + (data.stock > 1 ? 's' : '') + ' en stock' : '') + (sk.length ? '. Gardée' + (sk.length > 1 ? 's' : '') + ' car déjà payée' + (sk.length > 1 ? 's' : '') + ' : ' + sk.map((x: any) => 'n° ' + x.number).join(', ') : ''));
  }
  async function skip() { setBusy(true); setErr(''); const { error } = await sb().rpc('orders_count_set', { p_shop: shop.id, p_ids: sel, p_on: false }); if (error) { setBusy(false); return setErr(/orders_count_set/.test(error.message) ? 'Lancez d’abord le script Supabase.' : errText(error)); } onDone(n + ' commande' + (n > 1 ? 's' : '') + ' gardée' + (n > 1 ? 's' : '') + ', hors de vos chiffres'); }
  return <Sheet title={who ? 'Remettre à zéro : ' + who : first ? 'Supprimer cette commande test' : 'Supprimer des commandes test'} onClose={onClose}>
    <p className="muted" style={{ marginTop: 0 }}>Elle disparaît des commandes, des clients, des bénéfices et de la paie. Le stock revient. Pour un vrai client qui renonce, utilisez « Annuler » : la commande reste notée.</p>
    {!first && shown.length > 1 && <button type="button" className="btn sm" disabled={busy} onClick={() => { setSure(false); setSel(n >= shown.length ? [] : shown.map((o: any) => o.id)); }}>{n >= shown.length ? 'Tout décocher' : 'Tout cocher (' + shown.length + ')'}</button>}
    {!shown.length ? <p className="empty">Aucune commande.</p> : <div className="ts-l">{shown.map((o: any) => <label key={o.id} className={sel.includes(o.id) ? 'on' : ''}><input type="checkbox" checked={sel.includes(o.id)} disabled={busy} onChange={(e) => { setSure(false); setSel(e.target.checked ? [...sel, o.id].slice(0, 500) : sel.filter((x) => x !== o.id)); }} /><span><b>n° {o.number} · {o.customer_name}</b><small>{showPhone(o.customer_phone)} · {when(o.created_at)} · {fmt(total(o), o.currency)} · {stLabel(o)}</small></span></label>)}</div>}
    {orders.some((o) => sel.includes(o.id) && already(o)) && <label className="check"><input type="checkbox" checked={force} onChange={(e) => { setForce(e.target.checked); setSure(false); }} /><span>Effacer aussi celles déjà marquées « payé » (seulement si c’était un essai)</span></label>}
    {err && <p className="err" role="alert">{err}</p>}
    {!sure ? <button type="button" className="btn danger wide" disabled={!n} onClick={() => setSure(true)}>{n ? 'Supprimer ' + n + ' commande' + (n > 1 ? 's' : '') : 'Cochez les commandes test'}</button>
      : <div className="ts-ok"><b>Supprimer définitivement ? Impossible de revenir en arrière.</b><div className="oc-2"><button type="button" className="btn danger" disabled={busy} onClick={go}>{busy ? 'Suppression…' : 'Oui, supprimer'}</button><button type="button" className="btn" disabled={busy} onClick={() => setSure(false)}>Non</button></div></div>}
    {n > 0 && !sure && <button type="button" className="btn wide" style={{ marginTop: 8 }} disabled={busy} onClick={skip}>Garder, mais ne plus compter</button>}
  </Sheet>;
}

// Ce que touche le livreur pour cette commande. Le client paie toujours le même prix ; un refus lui donne la moitié.
function CourseSheet({ o, now, onClose, update }: any) {
  const [v, setV] = useState(String(now)); const [busy, setBusy] = useState(false); const n = Number(v.replace(/\D/g, '') || 0); const pays = Number(o.shipping_fee || 0);
  return <Sheet title={'Course du livreur · n° ' + o.number} onClose={onClose}>
    <p className="muted" style={{ marginTop: 0 }}>{o.landmark}</p>
    <div className="chips2">{[1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000].map((x) => <button key={x} type="button" className={'btn sm' + (n === x ? ' primary' : '')} onClick={() => setV(String(x))}>{num(x)} F</button>)}</div>
    <div className="field"><label htmlFor="cr-v">Le livreur touche (F)</label><input id="cr-v" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} /></div>
    <dl className="sum"><div><dt>Le client paie la livraison</dt><dd>{pays ? num(pays) + ' F' : 'Offerte'}</dd></div><div><dt>{n > pays ? 'Déduit de votre bénéfice' : 'Reste pour vous'}</dt><dd>{num(Math.abs(n - pays))} F</dd></div><div><dt>Si le client refuse</dt><dd>{num(Math.floor(n / 2))} F au livreur</dd></div></dl>
    <button type="button" className="btn primary wide" disabled={busy || n > 50000} onClick={async () => { setBusy(true); if (!(await update(o, { course_cost: n, course_manual: true }, 'Course du livreur : ' + num(n) + ' F'))) setBusy(false); }}>Enregistrer la course</button>
  </Sheet>;
}

function CallSheet({ o, shop, onClose, toast, confirm, later, plan, cancel, noAnswer, badges, onEdited, onMsg }: any) {
  const [mode, setMode] = useState<'' | 'plan' | 'later' | 'cancel' | 'edit'>(''); const [at, setAt] = useState(localDT(24)); const [why, setWhy] = useState(''); const [note, setNote] = useState('');
  const text = 'Bonjour ' + o.customer_name.split(' ')[0] + ', ici ' + shop.name + '. Vous avez commandé ' + itemsText(o) + ' pour ' + fmt(total(o)) + ', livraison à ' + zoneName(o.delivery_zones) + '.\nSerez-vous disponible pour recevoir le colis ? Répondez OUI pour confirmer.';
  const iso = (v: string) => new Date(v).toISOString();
  return (
    <Sheet title={o.customer_name} onClose={onClose}>
      <div className="cs-tel"><p>{showPhone(o.customer_phone)}<button className="cs-ic" aria-label="Copier le numéro" onClick={() => copy('+223' + o.customer_phone, toast, 'Numéro copié')}>{I.copy}</button></p>
        <a className="btn primary" href={telHref(o.customer_phone)}>{I.phone} Appeler</a>
        {o.whatsapp !== 'non' && <a className="btn wa" href={'https://wa.me/223' + o.customer_phone + '?text=' + encodeURIComponent(text)} target="_blank" rel="noopener">WhatsApp</a>}</div>
      <dl className="sum"><div><dt>Commande</dt><dd>{itemsText(o)}</dd></div><div><dt>Passée le</dt><dd>{fullDate(o.created_at)}</dd></div><div><dt>Adresse</dt><dd>{zoneName(o.delivery_zones)}, {o.landmark}</dd></div><div className="tot"><dt>À encaisser</dt><dd>{fmt(total(o))}</dd></div></dl>
      {badges}
      {mode === '' && <div className="cs-acts">
        <button className="btn cta" onClick={confirm}>✓ Le client confirme</button>
        {(!o.country || o.country === (shop.country_code || 'ML')) && <button className="btn" onClick={() => setMode('edit')}>{I.pencil} Modifier</button>}
        <button className="btn" onClick={noAnswer}>{I.phoneOff} Pas de réponse</button>
        <button className="btn" onClick={() => setMode('later')}>{I.alarmClock} Rappeler</button>
        <button className="btn" onClick={() => setMode('plan')}>{I.calendar} Programmer</button>
        {waLink(o.customer_phone, '') && <button className="btn full" onClick={() => onMsg?.()}>{I.messageCircle} Messages prêts</button>}
        <button className="btn danger" onClick={() => setMode('cancel')}>✕ Annuler</button>
      </div>}
      {mode === 'edit' && <div className="stack" style={{ marginTop: 14 }}><EditOrder id={o.id} onDone={(m) => { toast(m); onClose(); onEdited?.(); }} /><button className="btn sm" onClick={() => setMode('')}>← Retour</button></div>}
      {(mode === 'plan' || mode === 'later') && <div className="stack" style={{ marginTop: 14 }}>
        <label className="field" style={{ marginTop: 0 }}><span>{mode === 'plan' ? 'Livrer le' : 'Rappeler le'}</span><input type="datetime-local" value={at} min={localDT(0)} onChange={(e) => setAt(e.target.value)} /></label>
        <div className="chips2">{[['Ce soir', 4], ['Demain', 24], ['Après-demain', 48], ['Dans 1 semaine', 168]].map(([l, h]: any) => <button key={l} type="button" className="btn sm" onClick={() => setAt(localDT(h))}>{l}</button>)}</div>
        <button className="btn primary wide" disabled={!at} onClick={() => (mode === 'plan' ? plan(iso(at)) : later(iso(at)))}>{mode === 'plan' ? 'Programmer · ' : 'Rappeler · '}{at ? fullDate(at) : ''}</button>
        {mode === 'later' && <button className="btn wide" onClick={() => later(null)}>Sans date précise</button>}
        <button className="btn sm" onClick={() => setMode('')}>← Retour</button>
      </div>}
      {mode === 'cancel' && <div className="stack" style={{ marginTop: 14 }}>
        <p className="muted" style={{ margin: 0 }}>Pourquoi le client annule ? (pour vos statistiques et le fichier clients)</p>
        <div className="chips2">{WHY.map(([k, l]) => <button key={k} type="button" className={'btn sm' + (why === k ? ' primary' : '')} onClick={() => setWhy(k)}>{l}</button>)}</div>
        <input className="input" placeholder="Note (facultatif) : ex. a trouvé moins cher au marché" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn danger wide" disabled={!why} onClick={() => cancel(why, note.trim())}>Annuler la commande</button>
        <button className="btn sm" onClick={() => setMode('')}>← Retour</button>
      </div>}
    </Sheet>
  );
}

function ShipSheet({ o, shop, onClose, assign }: any) {
  const [drivers, setDrivers] = useState<any[] | null>(null); const [pick, setPick] = useState('');
  useEffect(() => { (async () => {
    const { data } = await sb().from('shop_members').select('id,display_name,kind,area,status,all_products,driver_products(product_id)').eq('shop_id', shop.id).eq('role', 'driver').in('kind', ['livreur', 'agence']).neq('status', 'removed');
    const ids = (o.order_items || []).map((i: any) => i.product_id);
    const list = (data || []).map((d: any) => { const allowed = d.all_products || ids.every((id: string) => d.driver_products.some((x: any) => x.product_id === id)); return { ...d, ok: d.status === 'active' && allowed, allowed }; });
    setDrivers(list); const first = list.find((d: any) => d.ok && !d.all_products) || list.find((d: any) => d.ok); if (first) setPick(first.id);
  })(); }, [o, shop.id]);
  return (
    <Sheet title={o.depot_id ? 'Envoyer par car' : 'Confier au livreur'} onClose={onClose}>
      <p className="muted">{o.customer_name} · {zoneName(o.delivery_zones)} · {fmt(total(o))}</p>
      {o.depot && <p className="info-line t-info">Le livreur apporte le colis à {o.depot.label}. Son arrivée dans l’enceinte de la gare vous sera signalée.</p>}
      {!drivers ? <p className="muted">Chargement…</p> : !drivers.length ? <p className="info-line t-warn">Aucun livreur. Ajoutez-en un dans l’onglet Équipe.</p> :
        <div className="packs" style={{ marginTop: 12 }}>{drivers.map((d) => (
          <label key={d.id} className={'pack' + (pick === d.id ? ' on' : '')} style={{ opacity: d.ok ? 1 : 0.5 }}>
            <input type="radio" name="drv" disabled={!d.ok} checked={pick === d.id} onChange={() => setPick(d.id)} />
            <span className="lbl"><strong>{d.display_name}{d.kind === 'agence' ? (' ' + I.building2 + ' agence') : ''}</strong><span className="muted">{d.status !== 'active' ? 'Pas encore connecté à l’application' : !d.allowed ? 'Pas autorisé pour ces produits' : (d.area || '') + (d.all_products ? '' : ' · dédié à ces produits')}</span></span>
          </label>))}</div>}
      <div style={{ marginTop: 14 }}><button className="btn primary wide" disabled={!pick} onClick={() => { const d = drivers.find((x) => x.id === pick); assign(pick, d.display_name); }}>Confier le colis</button></div>
    </Sheet>
  );
}

function ResultSheet({ o, onClose, update }: any) {
  const [ticket, setTicket] = useState(''); const [err, setErr] = useState('');
  if (o.depot_id) return (
    <Sheet title="Dépôt à la gare" onClose={onClose}>
      <dl className="sum"><div><dt>Gare</dt><dd>{o.depot?.label}</dd></div><div><dt>Livreur</dt><dd>{o.driver?.display_name}</dd></div>
        <div><dt>Arrivée</dt><dd>{o.at_depot_at ? 'À la gare depuis ' + hm(o.at_depot_at) : 'Pas encore arrivé'}</dd></div></dl>
      <p className="muted">Normalement, le livreur saisit le n° de ticket dans son application. S’il vous l’a donné autrement :</p>
      <div className="field"><label htmlFor="vtk">N° de ticket du transporteur</label><input id="vtk" value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="Ex. DT-458712" /></div>
      {err && <p className="err">{err}</p>}
      <div className="stack" style={{ marginTop: 12 }}>
        <button className="btn primary wide" onClick={() => { if (ticket.trim().length < 2) return setErr('Saisissez le n° de ticket.'); update(o, { handed_at: new Date().toISOString(), bus_ticket: ticket.trim() }, 'Colis remis au car · ticket ' + ticket.trim()); }}>Enregistrer la remise au car</button>
        <button className="btn danger wide" onClick={() => update(o, { status: 'annulee' }, 'Envoi annulé, stock remis')}>Annuler l’envoi (retour en stock)</button>
      </div>
    </Sheet>
  );
  return (
    <Sheet title="Résultat de la livraison" onClose={onClose}>
      <p className="muted">Normalement, {o.driver?.display_name || 'le livreur'} le fait depuis son application. Utilisez ces boutons s’il vous a prévenu autrement.</p>
      <dl className="sum"><div><dt>Client</dt><dd>{o.customer_name}</dd></div><div className="tot"><dt>À encaisser</dt><dd>{fmt(total(o))}</dd></div></dl>
      <div className="stack"><button className="btn primary wide" onClick={() => update(o, { status: 'livree' }, 'n° ' + o.number + ' livrée')}>Livré, argent encaissé</button>
        <button className="btn danger wide" onClick={() => update(o, { status: 'refusee' }, 'n° ' + o.number + ' refusée, stock remis')}>Refusé par le client</button></div>
    </Sheet>
  );
}

function PickupSheet({ o, shop, onClose, update, toast }: any) {
  const comp = o.bus_company || (o.depot?.company !== 'Autre compagnie' && o.depot?.company) || '';
  const pays = [(shop?.pay_orange || [])[0] ? 'Orange Money ' + shop.pay_orange[0] : '', (shop?.pay_wave || [])[0] ? 'Wave ' + shop.pay_wave[0] : ''].filter(Boolean).join(' ou ');
  const text = 'Bonjour ' + o.customer_name.split(' ')[0] + ', votre colis n° ' + o.number + ' (' + itemsText(o) + ') est parti' + (comp ? ' avec ' + comp : '') + ' pour ' + (o.city || o.delivery_zones?.city || 'votre ville') + '.' + (o.bus_ticket && o.bus_ticket !== 'sans ticket' ? ' Ticket n° ' + o.bus_ticket + '.' : '') + (o.bus_receipt_url ? ' Preuve : ' + o.bus_receipt_url : '') + ' Total à payer maintenant : ' + fmt(total(o)) + (pays ? ', par ' + pays : '') + '. Envoyez-nous la preuve de votre paiement.';
  return (
    <Sheet title={'Paiement du client · n° ' + o.number} onClose={onClose}>
      <p className="muted">Prévenez le client avec ce message, puis indiquez quand vous avez reçu l’argent.</p>
      <div className="msg">{text}</div>
      <div className="stack">
        <a className="btn wa wide" href={'https://wa.me/223' + o.customer_phone + '?text=' + encodeURIComponent(text)} target="_blank" rel="noopener">Envoyer sur WhatsApp</a>
        <button className="btn wide" onClick={() => copy(text, toast, 'Message copié')}>Copier le message</button>
        <button className="btn primary wide" onClick={() => update(o, { status: 'livree' }, 'n° ' + o.number + ' payée')}>Argent reçu : commande terminée</button>
        <button className="btn danger wide" onClick={() => update(o, { status: 'refusee' }, 'Retour du colis enregistré')}>Pas payé, le colis revient</button>
      </div>
    </Sheet>
  );
}

// Un client appelle (ou écrit) directement depuis une pub sans passer par le site : on enregistre sa commande ici,
// elle suit ensuite le même parcours (numéro, livreur, fichier clients, contacts). S'il hésite, on le garde pour le relancer.
const SRC: [string, string, string][] = [['tiktok_organique', 'appel', 'Appel depuis une vidéo TikTok SANS pub'], ['tiktok', 'appel', 'Appel depuis une pub TikTok'], ['facebook_organique', 'appel', 'Appel depuis une publication Facebook SANS pub'], ['facebook', 'appel', 'Appel depuis une pub Facebook / Instagram'], ['facebook', 'whatsapp', 'WhatsApp depuis une pub Facebook / Instagram'], ['whatsapp', 'whatsapp', 'WhatsApp de la boutique'], ['direct', 'appel', 'Appel direct (bouche-à-oreille, ancien client)']];
function PhoneOrder({ shop, toast, onClose, onDone }: { shop: any; toast: (m: string) => void; onClose: () => void; onDone: () => void }) {
  const [products, setProducts] = useState<any[]>([]); const [zones, setZones] = useState<any[]>([]);
  const [mode, setMode] = useState<'order' | 'lead'>('order'); const [src, setSrc] = useState(0);
  const [pid, setPid] = useState(''); const [opt, setOpt] = useState(''); const [qty, setQty] = useState(1);
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [zid, setZid] = useState(''); const [where, setWhere] = useState('');
  const [confirmed, setConfirmed] = useState(true); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([
      sb().from('products').select('id,name,price,options,free_delivery').eq('shop_id', shop.id).eq('active', true).order('name'),
      sb().from('delivery_zones').select('id,city,label,fee,mode,by_distance').eq('shop_id', shop.id).eq('country', shop.country_code || 'ML').eq('active', true).order('city').order('label'),
    ]).then(([p, z]: any) => { setProducts(p.data || []); setZones(z.data || []); });
  }, [shop.id]);
  const prod = products.find((p) => p.id === pid);
  // Prix selon la distance : le quartier du client donne le prix de livraison et la paie du livreur.
  const [qn, setQn] = useState(''); const isDist = !!zones.find((z) => z.id === zid)?.by_distance; const spot = isDist ? Q.find((q) => norm(q[0]) === norm(qn)) || (norm(qn).length > 3 ? find(Q, qn)[0]?.[1] : undefined) : undefined;
  const dkm = spot ? km({ lat: Number(shop.base_lat) || 12.676, lng: Number(shop.base_lng) || -7.979 }, { lat: spot[1], lng: spot[2] }) : null; const dfee = dkm != null ? tier(shop.fee_tiers || [], dkm) : null;
  useEffect(() => { if (!zid && zones.length === 1) setZid(zones[0].id); else if (!zid) { const z = zones.find((x) => x.by_distance); if (z) setZid(z.id); } }, [zones]); // eslint-disable-line
  useEffect(() => { setOpt(prod?.options?.[0] || ''); }, [pid]); // eslint-disable-line
  async function save() {
    setErr('');
    const ph = mlPhone(phone); if (!ph.ok) return setErr('Numéro malien à 8 chiffres.');
    if (name.trim().length < 3) return setErr('Nom du client (3 lettres minimum).');
    if (!pid) return setErr('Choisissez le produit.');
    setBusy(true);
    if (mode === 'lead') {
      const { error } = await sb().rpc('save_lead', { p_slug: shop.slug, p_product: pid, p_name: name.trim(), p_phone: ph.digits, p_qty: qty, p_place: where.trim() || null });
      setBusy(false); if (error) return setErr(errText(error));
      toast('Prospect gardé : il apparaît dans « Paniers abandonnés » du fichier clients pour la relance'); return onDone();
    }
    if (!zid) { setBusy(false); return setErr('Choisissez le quartier ou la ville.'); }
    if (isDist && !spot) { setBusy(false); return setErr('Tapez le quartier du client et choisissez-le dans la liste : il fixe le prix de la livraison.'); }
    const byBus = zones.find((x) => x.id === zid)?.mode === 'bus';
    if (!spot && where.trim().length < 2) { setBusy(false); return setErr(byBus ? 'Indiquez la ville et la compagnie.' : 'Indiquez le quartier du client.'); }
    const z = zones.find((x) => x.id === zid);
    muteAlarm();
    const { data, error } = await sb().rpc('place_order', { p_slug: shop.slug, p_product: pid, p_quantity: qty, p_option: opt || 'Standard', p_name: name.trim(), p_phone: ph.digits, p_zone: zid, p_landmark: spot ? spot[0] + (where.trim() ? ' · ' + where.trim() : '') : where.trim(), p_optin: true, p_ready: true, ...(spot ? { p_qlat: spot[1], p_qlng: spot[2] } : {}), p_source: SRC[src][0], p_city: z?.mode === 'bus' ? z.city : null });
    if (error) { setBusy(false); return setErr(errText(error)); }
    const { data: row } = await sb().from('orders').select('id').eq('shop_id', shop.id).eq('number', data.number).maybeSingle();
    if (row) await sb().from('orders').update({ channel: SRC[src][1], ...(confirmed ? { status: 'confirmee' } : {}) }).eq('id', row.id);
    setBusy(false); toast('Commande n° ' + data.number + ' enregistrée · ' + num(data.total) + ' F'); onDone();
  }
  return (
    <Sheet title="Client qui appelle sans passer par le site" onClose={onClose}>
      <div className="chips2" style={{ marginBottom: 10 }}><button type="button" className={'btn sm' + (mode === 'order' ? ' primary' : '')} onClick={() => setMode('order')}>Il commande</button><button type="button" className={'btn sm' + (mode === 'lead' ? ' primary' : '')} onClick={() => setMode('lead')}>Il hésite : à relancer</button></div>
      <div className="field"><label htmlFor="po-src">D’où vient l’appel ?</label><select id="po-src" value={src} onChange={(e) => setSrc(Number(e.target.value))}>{SRC.map((x, i) => <option key={i} value={i}>{x[2]}</option>)}</select></div>
      <div className="two"><div className="field"><label htmlFor="po-n">Nom du client</label><input id="po-n" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aminata Cissé" /></div>
        <div className="field"><label htmlFor="po-p">Téléphone</label><input id="po-p" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="76 11 22 33" /></div></div>
      <div className="two"><div className="field"><label htmlFor="po-pr">Produit</label><select id="po-pr" value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choisir…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {num(p.price)} F</option>)}</select></div>
        <div className="field"><label htmlFor="po-q">Quantité</label><input id="po-q" type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></div></div>
      {prod?.options?.length > 1 && <div className="field"><label htmlFor="po-o">Option</label><select id="po-o" value={opt} onChange={(e) => setOpt(e.target.value)}>{prod.options.map((o: string) => <option key={o}>{o}</option>)}</select></div>}
      {mode === 'order' && <div className="field"><label htmlFor="po-z">Quartier ou ville</label><select id="po-z" value={zid} onChange={(e) => setZid(e.target.value)}><option value="">Choisir…</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.city === 'Bamako' ? 'Bamako · ' + z.label : z.city + (z.mode === 'bus' ? ' (par car)' : '')}{z.by_distance ? '' : ' · ' + num(z.fee) + ' F'}</option>)}</select></div>}
      {mode === 'order' && isDist && <div className="field"><label htmlFor="po-qn">Quartier du client</label><input id="po-qn" list="po-ql" value={qn} onChange={(e) => setQn(e.target.value)} placeholder="Ex. Kalaban Coura" /><datalist id="po-ql">{Q.map((q) => <option key={q[0]} value={q[0]} />)}</datalist>{spot && dfee != null && <small className="muted">{spot[0]} · environ {Math.round(dkm!)} km · livraison {prod?.free_delivery ? <b>gratuite pour le client (la boutique paie le livreur)</b> : <><b>{num(dfee)} F</b> à annoncer au client</>}</small>}</div>}
      <div className="field"><label htmlFor="po-w">{mode !== 'order' ? 'Quartier (facultatif)' : isDist ? 'Précision pour le livreur (facultatif)' : zones.find((z) => z.id === zid)?.mode === 'bus' ? 'Ville et compagnie' : 'Quartier du client'}</label><input id="po-w" list={mode === 'order' && isDist ? undefined : 'po-wl'} value={where} onChange={(e) => setWhere(e.target.value)} placeholder={zones.find((z) => z.id === zid)?.mode === 'bus' ? 'Ex. Koutiala · Somatra' : 'Ex. Kalaban Coura'} />{zones.find((z) => z.id === zid)?.mode !== 'bus' && <datalist id="po-wl">{Q.map((q) => <option key={q[0]} value={q[0]} />)}</datalist>}</div>
      {mode === 'order' && <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Déjà confirmée au téléphone (pas besoin de rappeler)</label>}
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="btn primary wide" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : mode === 'order' ? 'Enregistrer la commande' : 'Garder pour la relance'}</button>
      <p className="muted" style={{ fontSize: 12.5 }}>Elle compte dans vos statistiques et votre fichier clients.</p>
    </Sheet>
  );
}

// Remise accordée par le responsable quand un client insiste : montants calculés sur le bénéfice réel de cette commande. Le livreur voit tout de suite le nouveau montant à encaisser.
function RemiseSheet({ o, onClose, update }: any) {
  const items = (o.order_items || []).reduce((a: number, i: any) => a + i.amount, 0); const done = o.discount || 0;
  const [r, setR] = useState<any>(null); const [v, setV] = useState(''); const [err, setErr] = useState(''); const [sure, setSure] = useState(false);
  useEffect(() => { sb().rpc('discount_room', { p_order: o.id }).then(({ data }: any) => setR(data || { off: true })); }, [o.id]);
  const max = Math.max(0, Math.floor(items * 0.3 / 500) * 500 - done); const n = Number(String(v).replace(/\D/g, '')) || 0;
  const ok1 = r && !r.off && r.known; const good = ok1 ? Math.max(0, r.good - done) : 0, limit = ok1 ? Math.max(0, r.limit - done) : 0;
  const left = ok1 ? r.net - n : 0; const over = ok1 && n > limit;
  const steps = (ok1 ? [...new Set([500, 1000, good, 1500, 2000, limit])].filter((x) => x > 0 && x <= limit) : [500, 1000, 1500, 2000].filter((x) => x <= max)).sort((a, b) => a - b);
  const pick = (x: string) => { setV(x); setErr(''); setSure(false); };
  function ok() {
    if (n < 100) return setErr('Indiquez le montant de la remise.');
    if (n > max) return setErr('Au-delà de ' + num(done + max) + ' F de remise en tout (30 % des produits), mieux vaut refuser.');
    if (over && !sure) return setSure(true);
    update(o, { discount: done + n }, 'Remise de ' + num(n) + ' F accordée · le livreur voit le nouveau montant');
  }
  return (
    <Sheet title={'Remise · commande n° ' + o.number} onClose={onClose}>
      <div className="rm-now"><span>Montant actuel</span><b>{fmt(total(o))}</b></div>
      {!r ? <p className="muted">Calcul de votre bénéfice…</p> : ok1 ? <>
        <div className="rm-lim"><div className="ok"><span>Conseillée</span><b>{good ? '−' + num(good) + ' F' : 'Aucune'}</b><small>{good ? 'Vous gardez ' + num(r.net - good) + ' F' : 'Le bénéfice est trop petit'}</small></div>
          <div className="warn"><span>Limite à ne pas dépasser</span><b>{limit ? '−' + num(limit) + ' F' : 'Aucune'}</b><small>{limit ? 'Vous gardez ' + num(r.net - limit) + ' F' : 'Refusez poliment'}</small></div></div>
        <details className="rm-det"><summary>Bénéfice sans nouvelle remise : {num(r.net)} F</summary><ul><li><span>Payé par le client</span><b>{num(total(o))} F</b></li><li><span>Achat</span><b>−{num(r.cost)} F</b></li><li><span>Course du livreur</span><b>−{num(r.course)} F</b></li><li><span>Appel</span><b>−{num(r.closer)} F</b></li><li><span>Refus et appro</span><b>−{num(r.other)} F</b></li><li><span>Pub {r.cpa_real ? 'réelle' : 'estimée'}</span><b>−{num(r.cpa)} F</b></li></ul></details></>
        : !r.off && <p className="err">Indiquez le prix d’achat du produit : Zelvo calculera jusqu’où descendre.</p>}
      <div className="rm-chips">{steps.map((x) => <button key={x} type="button" className={'btn sm' + (n === x ? ' primary' : '')} onClick={() => pick(String(x))}>−{num(x)} F</button>)}</div>
      <div className="field"><label htmlFor="rm-v">Autre montant (F)</label><input id="rm-v" inputMode="numeric" value={v} onChange={(e) => pick(e.target.value)} placeholder="Ex. 1000" /></div>
      {n > 0 && <div className={'rm-now ' + (over ? 'over' : 'new')}><span>Nouveau montant à encaisser{ok1 && <small>{left < 0 ? 'Vous perdez ' + num(-left) + ' F' : 'Il vous reste ' + num(left) + ' F'}</small>}</span><b>{fmt(total(o) - n)}</b></div>}
      {over && sure && <p className="err" role="alert">{left < 0 ? 'Cette remise vous fait perdre de l’argent.' : 'Cette remise passe sous votre limite.'} Touchez encore pour confirmer.</p>}
      {err && <p className="err">{err}</p>}
      <div style={{ marginTop: 14 }}><button className="btn primary wide" onClick={ok}>{over && sure ? 'Accorder quand même' : 'Accorder la remise'}</button></div>
    </Sheet>
  );
}
