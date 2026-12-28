'use client';
import { mob } from '@/lib/img';
import { I } from '@/lib/icons';
import { useShop } from '@/lib/shopctx';
import PayNotice from './PayNotice';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { pub } from '@/lib/env';
import { mlPhone, fmtPhone, waLink, showPhone, intlDigits } from '@/lib/phone';
import { fmt, num, errText } from '@/lib/format';
import { feeAt } from '@/lib/fees';
import { DayTimer, RollNum } from './Convert';
import { promesse, prochaineLivraison } from '@/lib/livraison';
import { Q, T, HUBS, find, km, tier, norm } from '@/lib/places';

type Pt = { name: string; lat: number; lng: number };
const SLOTS: [string, string][] = [['matin', I.sunrise + ' Matin'], ['apres_midi', I.sun + ' Midi'], ['soir', I.moon + ' Soir'], ['indifferent', I.thumbsUp + ' Libre']];
const COLORS = ['#1F3A93', '#C9302C', '#0C7C59', '#B8860B', '#7A3EB1', '#D35400', '#3A3A3A'];
const initials = (s: string) => String(s || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export default function OrderForm({ product, zones, shop }: { product: any; zones: any[]; shop: any }) {
  const { base: B, slug: SLUG } = useShop();
  const distZone = zones.find((z) => z.by_distance);
  const legacyBko = zones.filter((z) => z.mode !== 'bus' && !z.by_distance);
  const flat = !distZone && legacyBko.length === 1 ? legacyBko[0] : null; // prix unique pour toute la ville
  const busZones = zones.filter((z) => z.mode === 'bus');
  const base = { lat: Number(shop.base_lat) || 12.676, lng: Number(shop.base_lng) || -7.979, name: shop.base_label || 'Boulkassoumbougou' };
  const tiers: [number, number][] = Array.isArray(shop.fee_tiers) ? shop.fee_tiers : [[10, 1500], [15, 2000], [20, 2500], [999, 3000]];

  const packs = useMemo(() => [{ quantity: 1, bundle_price: product.price, free_shipping: !!product.free_delivery, highlight: false }, ...(product.offers || []).map((o: any) => (product.free_delivery ? { ...o, free_shipping: true } : o))]
    .filter((k: any) => k.quantity <= Math.max(1, product.stock)), [product]);
  const [step, setStep] = useState(0);
  const [qty, setQty] = useState(packs.find((k: any) => k.highlight)?.quantity || 1);
  const [qtyText, setQtyText] = useState('');
  const [opt, setOpt] = useState(product.options?.[0] || 'Standard');
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [mode, setMode] = useState<'bko' | 'bus'>(distZone || legacyBko.length ? 'bko' : 'bus');
  const [places, setPlaces] = useState<{ n: string; k: string[] }[]>([]); const [psug, setPsug] = useState<string[]>([]); const [known, setKnown] = useState(false);
  const [quart, setQuart] = useState(''); const [hit, setHit] = useState<Pt | null>(null); const [sug, setSug] = useState<any[]>([]);
  const [legacyId, setLegacyId] = useState(legacyBko[0]?.id || '');
  const [gps, setGps] = useState<[number, number] | null>(null); const [gpsMsg, setGpsMsg] = useState(''); const [gpsSt, setGpsSt] = useState<'idle' | 'wait' | 'ok' | 'no'>('idle'); const [gpsAcc, setGpsAcc] = useState<number | null>(null);
  const [city, setCity] = useState(''); const [town, setTown] = useState<{ name: string; hub: string; region: string } | null>(null); const [csug, setCsug] = useState<any[]>([]);
  const [co, setCo] = useState(0); const [other, setOther] = useState(false); const [otherTxt, setOtherTxt] = useState(''); const [pickCo, setPickCo] = useState('');
  const [slot, setSlot] = useState('indifferent'); const [ready, setReady] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [fails, setFails] = useState(0);
  const [busy, setBusy] = useState(false); const [serverErr, setServerErr] = useState(''); const [down, setDown] = useState(false);
  useEffect(() => { if (down) document.querySelector('.ck-sos')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [down]);
  const [done, setDone] = useState<any>(null); const [upsellState, setUpsellState] = useState<'offer' | 'added' | 'no'>('offer');
  const [source, setSource] = useState<string | null>(null);
  const [bump, setBump] = useState(false); const [exitOff, setExitOff] = useState(0);
  useEffect(() => { try { setExitOff(sessionStorage.getItem('zv-exit') === '1' ? Number(shop.exit_offer) || 0 : 0); } catch {} }, [step, shop.exit_offer]);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const q = new URLSearchParams(location.search);
      const s = q.get('utm_source') || (q.get('fbclid') ? 'facebook' : q.get('ttclid') ? 'tiktok' : null);
      if (s) sessionStorage.setItem('zelvo-src', s.toLowerCase());
      setSource(s || sessionStorage.getItem('zelvo-src'));
    } catch {}
  }, []);

  useEffect(() => { if (places.length && quart && !known && document.activeElement?.id === 'ck-q1') flatQuart(quart); }, [places]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = (e: any) => { const n = Number(e.detail); if (n >= 1 && n <= product.stock) { setQty(n); setQtyText(''); setStep(0); } }; window.addEventListener('zv-qty', f); return () => window.removeEventListener('zv-qty', f); }, [product.stock]);
  // ---------- Calculs ----------
  const offer = (product.offers || []).find((k: any) => k.quantity === qty);
  const itemsPrice = offer ? offer.bundle_price : product.price * qty;
  const hubCompanies = town ? busZones.filter((z) => norm(z.city) === norm(HUBS[town.hub] || '')) : [];
  const otherCity = busZones.find((z) => norm(z.city) === 'autreville' || norm(z.city) === 'autre');
  const busZone = other ? null : hubCompanies[co] || hubCompanies[0] || null;
  // Ville sans compagnie enregistrée : on propose les compagnies de la boutique, ou un autre moyen d'envoi.
  const carriers = Array.from(new Set(busZones.map((z) => String(z.carrier || '').trim()).filter((x) => x && x !== 'Autre compagnie')));
  const via = mode !== 'bus' || busZone ? '' : other ? (otherTxt.trim() || 'autre compagnie, à confirmer par appel') : pickCo || 'compagnie à confirmer par appel';
  const dest: Pt | null = gps ? { name: hit?.name || 'Votre position', lat: gps[0], lng: gps[1] } : hit;
  const dist = mode === 'bko' && distZone && dest ? km(base, dest) : null;
  // Car : la plupart des compagnies ne publient pas leurs tarifs colis. Sans tarif officiel vérifié, aucun montant n'est affiché.
  const zoneFee: number | null = mode === 'bus' ? (busZone && busZone.fee_official && busZone.fee != null ? busZone.fee : null)
    : distZone ? (dist != null ? tier(tiers, dist) : null) : (() => { const z = legacyBko.find((x) => x.id === legacyId); return z ? feeAt(product.client_fees, qty, z.fee) : null; })();
  const free = (!!product.free_delivery || (product.offers || []).some((o: any) => o.free_shipping && (o.quantity === qty || (!offer && o.quantity < qty)))) && (mode === 'bko' || !!shop.free_shipping_bus);
  const fee = free ? 0 : zoneFee || 0;
  const busAfter = mode === 'bus' && !free && zoneFee == null;
  const plusCar = busAfter ? ' + frais d’envoi' : '';
  const total = itemsPrice + fee;
  const shopPhone = mlPhone(shop.whatsapp || '').digits;
  const loyalty = Number(shop.loyalty_percent) || 0;

  if (product.stock <= 0) return <p className="info-line t-bad">Ce produit est épuisé pour le moment.</p>;
  if (!zones.length) return <p className="info-line t-warn">Les zones de livraison ne sont pas encore configurées.</p>;

  // ---------- Saisie guidée ----------
  function onQuart(v: string) {
    setQuart(v); const r = find(Q as any[], v);
    const exact = r.find((x) => x[0] === 100);
    setHit(exact ? { name: exact[1][0], lat: exact[1][1], lng: exact[1][2] } : null);
    setSug(exact && r.length === 1 ? [] : r.slice(0, 6));
  }
  // Prix unique : on propose les vrais quartiers, pour que la course du livreur soit calculée juste.
  const loadPlaces = () => { if (!places.length) import('@/lib/bamako').then((m) => setPlaces(m.PLACES.map((p) => ({ n: p.n, k: [p.n, ...(p.a || [])].map(norm) }))), () => {}); };
  function flatQuart(v: string) { setQuart(v); const q = norm(v); const ex = places.find((p) => p.k.includes(q)); setKnown(!!ex); if (ex) setErrs((e) => ({ ...e, lm: '' }));
    setPsug(q.length < 2 ? [] : places.filter((p) => p.k.some((x) => x.startsWith(q))).concat(places.filter((p) => !p.k.some((x) => x.startsWith(q)) && p.k.some((x) => x.includes(q)))).slice(0, 6).map((p) => p.n).filter((n, _, a) => !(a.length === 1 && norm(n) === q))); }
  function pickQuart(n: string) { const x = Q.find((q) => q[0] === n)!; setQuart(n); setHit({ name: x[0], lat: x[1], lng: x[2] }); setSug([]); setErrs((e) => ({ ...e, lm: '' })); }
  function onCity(v: string) {
    setCity(v); setCo(0); setOther(false); setPickCo(''); const r = find(T as any[], v); const exact = r.find((x) => x[0] === 100);
    setTown(exact ? { name: exact[1][0], hub: exact[1][1], region: exact[1][2] } : null);
    setCsug(exact && r.length === 1 ? [] : r.slice(0, 6));
  }
  function pickCity(n: string) { const x = T.find((t) => t[0] === n)!; setCity(n); setTown({ name: x[0], hub: x[1], region: x[2] }); setCsug([]); setCo(0); setOther(false); setPickCo(''); setErrs((e) => ({ ...e, city: '' })); }
  // Ville détectée automatiquement (connexion du client) : si c'est une autre ville du Mali, on prépare l'envoi.
  useEffect(() => {
    const gc = String(shop.geo_city || '').trim(); if (!gc || done) return;
    const low = gc.toLowerCase(); const home = String(shop.city_label || 'Bamako').toLowerCase();
    if (low === home || low.includes('bamako') || low === 'kati') return;
    const hit = (T as any[]).find((t) => String(t[0]).toLowerCase() === low);
    if (hit && zones.some((z: any) => z.mode === 'bus')) { setMode('bus'); pickCity(hit[0]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tap = (fn: () => void) => ({ onPointerDown: (e: any) => { e.preventDefault(); fn(); }, onClick: (e: any) => { e.preventDefault(); fn(); } });

  function askGps() {
    setGpsSt('wait'); setGpsMsg('');
    if (!navigator.geolocation) { setGpsSt('no'); setGpsMsg('La position n’est pas disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setGps([p.coords.latitude, p.coords.longitude]); setGpsAcc(Math.round(p.coords.accuracy || 0)); setGpsSt('ok'); setGpsMsg('Position partagée : le livreur vient directement chez vous.'); },
      (e) => { setGpsSt('no'); setGpsMsg(e.code === 1 ? 'Vous avez refusé l’accès à la position.' : 'Position introuvable pour le moment (réseau ou GPS).'); },
      { timeout: 12000, enableHighAccuracy: true, maximumAge: 60000 });
  }
  const clearGps = () => { setGps(null); setGpsAcc(null); setGpsSt('idle'); setGpsMsg(''); };

  // ---------- Étapes ----------
  function check2(show = true) {
    const ph = mlPhone(phone); const er: Record<string, string> = {};
    if (name.trim().length < 3) er.name = 'Entrez votre nom et prénom.';
    if (!ph.ok) er.phone = ph.foreign ? 'Seuls les numéros du Mali sont acceptés (+223).' : 'Numéro malien à 8 chiffres (ex. 76 12 34 56).';
    if (mode === 'bko' && quart.trim().length < 2 && !gps) er.lm = 'Indiquez votre quartier.';
    if (mode === 'bus' && city.trim().length < 3) er.city = 'Indiquez votre ville.';
    if (mode === 'bus' && !busZone && !otherCity && !busZones.length) er.city = 'Les envois par car ne sont pas encore ouverts.';
    if (show) { setErrs(er); if (er.phone) setFails((f) => f + 1); }
    return !Object.keys(er).length;
  }

  // Panier commencé : nom + numéro valides → enregistré pour pouvoir relancer si la commande n'est pas envoyée.
  const leadKey = useRef('');
  useEffect(() => {
    const ph = mlPhone(phone); if (!ph.ok || name.trim().length < 2) return;
    const t = setTimeout(() => {
      const k = ph.digits + '|' + name.trim() + '|' + (qty);
      if (k === leadKey.current) return; leadKey.current = k;
      pub('save_lead', { p_slug: SLUG, p_product: product.id, p_name: name.trim(), p_phone: ph.digits, p_qty: qty, p_place: (typeof quart === 'string' && quart.trim()) || (typeof city === 'string' && city.trim()) || null }).then(() => {}, () => {});
    }, 2500);
    return () => clearTimeout(t);
  }, [phone, name]);

  function go(n: number) {
    if (n > step && n === 2 && !check2()) { setStep(1); return; }
    setStep(n); setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }

  async function submit() {
    setServerErr('');
    if (!check2()) return go(1);
    if (!ready) { setErrs((e) => ({ ...e, ready: 'Cochez cette case pour confirmer.' })); return; }
    const ph = mlPhone(phone);
    const zoneId = mode === 'bus' ? (busZone || otherCity || busZones[0])?.id : (distZone?.id || legacyId);
    const where = mode === 'bus' ? (town?.name || city.trim()) + (via ? ' · ' + via : '') : (quart.trim() || 'Position partagée');
    setBusy(true);
    const { data, error } = await pub('place_order', {
      p_slug: SLUG, p_product: product.id, p_quantity: qty, p_option: opt, p_name: name.trim(), p_phone: ph.digits,
      p_zone: zoneId, p_landmark: where, p_optin: true, p_ready: true,
      p_lat: mode === 'bko' && gps ? gps[0] : null, p_lng: mode === 'bko' && gps ? gps[1] : null,
      p_slot: slot, p_source: source,
      p_qlat: mode === 'bko' && hit ? hit.lat : null, p_qlng: mode === 'bko' && hit ? hit.lng : null,
      p_city: mode === 'bus' ? (town?.name || city.trim()) : null,
    });
    setBusy(false);
    if (error) {
      const m = String(error.message);
      if (m.includes('BAD_PHONE')) { setFails((f) => f + 1); setErrs((e) => ({ ...e, phone: 'Numéro non valide.' })); return go(1); }
      if (m.includes('BLOCKED')) return setServerErr('Ce numéro ne peut plus commander en ligne. Contactez-nous sur WhatsApp' + (shopPhone ? ' au +223 ' + fmtPhone(shopPhone) : '') + '.');
      // Base injoignable : le client ne perd pas sa commande, il l'envoie sur WhatsApp en un geste.
      const t = errText(error); if (/^(Connexion impossible|Une erreur est survenue)/.test(t) && waOrder(where)) { setDown(true); return setServerErr(''); }
      return setServerErr(t);
    }
    setDown(false);
    try { fetch('/api/push-order', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: SLUG, number: data.number }) }).catch(() => {}); } catch { /* alerte facultative */ }
    let dataX = data;
    try { if (sessionStorage.getItem('zv-exit') === '1') { const r = await pub('apply_exit_offer', { p_slug: SLUG, p_number: data.number, p_phone: ph.digits }); if (Number(r.data) > 0) { dataX = { ...dataX, total: dataX.total - Number(r.data) }; sessionStorage.removeItem('zv-exit'); } } } catch { /* facultatif */ }
    if (bump && data.upsell) { const r = await pub('add_upsell', { p_slug: SLUG, p_number: data.number, p_phone: ph.digits }); if (!r.error && r.data) { dataX = { ...dataX, total: r.data.total, upsell: null, bumped: data.upsell.name }; setUpsellState('added'); } }
    setDone({ ...dataX, at: Date.now(), phone: ph.digits, items: [qty + ' × ' + product.name + (product.options?.length > 1 ? ' (' + opt + ')' : ''), ...(dataX.bumped ? ['1 × ' + dataX.bumped] : [])] });
    try { const w = window as any; const eid = SLUG + '-' + data.number; w.fbq?.('track', 'Purchase', { value: dataX.total, currency: 'XOF', content_ids: [product.id], content_type: 'product', num_items: qty }, { eventID: eid }); w.ttq?.track?.('CompletePayment', { value: dataX.total, currency: 'XOF', content_id: product.id, content_type: 'product', quantity: qty }, { event_id: eid }); } catch {}
  }

  async function addUpsell() {
    const { data, error } = await pub('add_upsell', { p_slug: SLUG, p_number: done.number, p_phone: done.phone });
    if (error) { setUpsellState('no'); return; }
    setDone({ ...done, total: data.total, items: [...done.items, '1 × ' + done.upsell.name] }); setUpsellState('added');
  }

  // ---------- Succès ----------
  if (done) {
    // Heure de Bamako (GMT) : après l'heure limite (Réglages, 17 h par défaut), l'appel et la livraison se font le lendemain.
    const cut = Number(shop.cutoff_hour) || 17; const pro = prochaineLivraison(new Date(done.at || Date.now()).getTime(), cut); const late = pro.days > 0; const Quand = pro.quand.replace(/^./, (c) => c.toUpperCase());
    return (
      <div className="ck ck-done" role="status" ref={top}>
        <div className="cv-confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ ['--x' as any]: ((i * 37) % 100) + '%', ['--d' as any]: (i % 6) * 0.12 + 's', ['--r' as any]: (i * 47) % 360 + 'deg' }} />)}</div>
        <div className="ty-head">
          <div className="ck-ok" aria-hidden="true">✓</div>
          <h2>Merci{name.trim() ? ' ' + name.trim().split(/\s+/)[0] : ''}, commande reçue !</h2>
          <span className="ck-num">Commande n° {done.number}</span>
          {done.discount > 0 && <p className="ck-loyal">{I.gift} Client fidèle : −{fmt(done.discount)} appliqués</p>}
        </div>
        {done.upsell && upsellState === 'offer' && (
          <div className="offer">
            <strong>Ajoutez {done.upsell.name} dans le même colis</strong>
            <p className="muted">{fmt(done.upsell.price)} au lieu de {fmt(done.upsell.regular_price)}, sans frais de livraison en plus.</p>
            <div className="stack"><button className="btn cta" onClick={addUpsell}>Oui, ajouter</button><button className="btn" onClick={() => setUpsellState('no')}>Non merci</button></div>
          </div>)}
        <div className="ck-recap ty-recap">
          {done.items.map((t: string) => <div className="ln" key={t}><span>{t}</span></div>)}
          <div className="tot"><span>{done.bus_fee_after ? 'Produits, + frais d’envoi' : mode === 'bus' ? 'À payer après la preuve d’envoi' : 'À payer à la livraison'}</span><b>{fmt(done.total)}</b></div>
        </div>
        <ol className="ty-steps" aria-label="La suite">
          <li><i>1</i><span><b>{late ? 'On vous appelle ' + pro.quand + ' matin pour confirmer' : 'On vous appelle aujourd’hui pour confirmer'}</b><em>{shopPhone ? <>Depuis le <b className="mono">{showPhone(shopPhone)}</b>. Pensez à décrocher.</> : 'Pensez à décrocher.'}</em></span></li>
          <li><i>2</i><span><b>{mode === 'bus' ? 'Votre colis part en car' : 'Le livreur vous apporte le colis'}</b><em>{mode === 'bus' ? (late ? 'Il part ' + pro.quand + ', après notre appel. ' : 'Il part aujourd’hui, après notre appel. ') + 'Nous vous envoyons la preuve d’envoi avec le montant exact.' : late ? Quand + ' avant ' + cut + ' h, au lieu indiqué, après notre appel.' : 'Aujourd’hui, au lieu indiqué, juste après notre appel.'}</em></span></li>
          <li><i>3</i><span><b>{mode === 'bus' ? 'Vous payez par Orange Money ou Wave' : 'Vous payez à la réception'}</b><em>{mode === 'bus' ? 'Dès que vous avez reçu la preuve d’envoi, sur nos numéros officiels.' : 'Après avoir vu le colis.'}</em></span></li>
        </ol>
        <p className="ty-hours">{I.clock} Avant {cut} h : appel et livraison le jour même. Après {cut} h : appel et livraison le lendemain, avant {cut} h. Pas de livraison le dimanche.</p>
        {shopPhone && shop.save_contact_on !== false && (!shop.country || shop.country === 'ML') && <SaveContact shop={shop} phone={shopPhone} />}
        <PayNotice p={{ orange: shop.pay_orange, wave: shop.pay_wave, boss: shop.boss_phones }} compact />
        <Link className="btn primary wide" href={B + '/suivi?n=' + done.number}>Suivre ma commande</Link>
      </div>
    );
  }

  function waOrder(where: string) {
    return waLink(shop.whatsapp || shop.phone2 || shop.phone3, 'Bonjour ' + (shop.name || '') + ', je veux commander :\n' + qty + ' × ' + product.name + (product.options?.length > 1 ? ' (' + opt + ')' : '') + '\nTotal : ' + num(total) + ' F' + (busAfter ? ' + frais d’envoi' : '') + '\nNom : ' + name.trim() + '\nTéléphone : ' + (mlPhone(phone).digits || phone) + '\nLivraison : ' + where);
  }
  const help = fails >= 2 ? waLink(shop.whatsapp, 'Bonjour, je veux commander ' + product.name + ' mais mon numéro n’est pas accepté sur le site. Pouvez-vous m’aider ?') : null;
  const saveOf = (k: any) => (product.compare_price ? product.compare_price * k.quantity - k.bundle_price : product.price * k.quantity - k.bundle_price);
  const whereTxt = mode === 'bus' ? (town?.name || city || '—') + ' · ' + (busZone ? busZone.carrier || busZone.label : via) : (dest ? dest.name : quart.trim() || '—');

  return (
    <div className="ck" ref={top}>
      <div className="ck-head"><h2>Votre commande</h2><span>Paiement à la livraison</span>
        {shop.cutoff_hour != null && mode === 'bko' && <DayTimer cutoff={Number(shop.cutoff_hour)} city={shop.city_label || 'Bamako'} />}</div>
      <div className="ck-prog" role="tablist" aria-label="Étapes de la commande">
        {['Offre', 'Livraison', 'Confirmer'].map((l, i) => (
          <span key={l} style={{ display: 'contents' }}>
            {i > 0 && <span className={'ck-lnk' + (i <= step ? ' dn' : '')}><i /></span>}
            <button type="button" role="tab" aria-selected={step === i} className={'ck-dot' + (i < step ? ' dn' : i === step ? ' on' : '')} onClick={() => go(i)}><b>{i + 1}</b>{l}</button>
          </span>))}
      </div>

      {step === 0 && (
        <section className="ck-step">
          <h3>Choisissez votre offre</h3>
          <p className="ck-sub">{I.banknote} Rien à payer maintenant : vous payez à la réception du colis.</p>
          <div className="ck-offers">{packs.map((k: any) => (
            <button type="button" key={k.quantity} className={'ck-of' + (qty === k.quantity ? ' on' : '')} onClick={() => { setQty(k.quantity); setQtyText(''); }}>
              {k.highlight && <span className="ck-rib">Meilleure offre</span>}
              {product.images?.[0] ? <span className="of-pic" aria-hidden="true"><img src={mob(product.images[0])} alt="" loading="lazy" /><i>×{k.quantity}</i></span> : <span className="rd" />}
              <span className="of-tx"><b>{k.quantity} pièce{k.quantity > 1 ? 's' : ''}</b>
                <small className={k.free_shipping ? '' : 'n'}>{k.free_shipping ? <><span className="of-l">{I.gift} Livraison offerte</span>{saveOf(k) > 0 && <span className="of-l">Vous gagnez {num(saveOf(k))} F</span>}</> : (flat ? (feeAt(product.client_fees, k.quantity, flat.fee) ? '+ ' + num(feeAt(product.client_fees, k.quantity, flat.fee)) + ' F de livraison' : (I.gift + ' Livraison offerte à ') + (shop.city_label || 'Bamako')) : '+ livraison selon le lieu')}</small></span>
              <span className="p">{num(k.bundle_price)}{(product.compare_price || k.quantity > 1) && <s>{num((product.compare_price || product.price) * k.quantity)}</s>}</span>
            </button>))}</div>
          {(() => { const fs = packs.filter((k: any) => k.free_shipping).sort((a: any, b: any) => a.quantity - b.quantity)[0]; if (!fs) return null;
            const ok = !!product.free_delivery || (offer ? !!offer.free_shipping : qty >= fs.quantity); const pc = Math.min(100, Math.round((qty / fs.quantity) * 100)); const miss = fs.quantity - qty;
            return <div className={'ck-ship' + (ok ? ' ok' : '')}><span>{ok ? (product.free_delivery ? (I.partyPopper + ' Livraison gratuite à ') + (shop.city_label || 'Bamako') + (shop.free_shipping_bus ? ' et en région' : '') + ' : vous payez seulement le produit' : (I.partyPopper + ' Livraison offerte sur votre commande !')) : 'Encore ' + miss + ' pièce' + (miss > 1 ? 's' : '') + ' et la livraison est offerte'}</span>
              <i aria-hidden="true"><b style={{ width: pc + '%' }} /></i>{!ok && <button type="button" onClick={() => { setQty(fs.quantity); setQtyText(''); }}>Passer à {fs.quantity} pièces</button>}</div>; })()}
          <div className="ck-qty"><div><b>{I.hash} Autre quantité</b><small>Touchez le chiffre pour taper la quantité</small></div>
            <div className="stp"><button type="button" aria-label="Moins" disabled={qty <= 1} onClick={() => { setQty(Math.max(1, qty - 1)); setQtyText(''); }}>−</button>
              <input inputMode="numeric" aria-label="Quantité" value={qtyText !== '' ? qtyText : String(qty)} onChange={(e) => { const t = e.target.value.replace(/\D/g, ''); setQtyText(t); const v = parseInt(t, 10); if (v >= 1) setQty(Math.min(v, product.stock)); }} onBlur={() => setQtyText('')} />
              <button type="button" aria-label="Plus" disabled={qty >= product.stock} onClick={() => { setQty(Math.min(product.stock, qty + 1)); setQtyText(''); }}>+</button></div></div>
          {qty >= product.stock && product.stock < 1000 && <p className="ck-hint">Plus que {product.stock} en stock.</p>}
          {product.options?.length > 1 && (
            <div className="ck-fld"><span className="ck-lbl">{product.option_label || 'Variante'}</span>
              <div className="chips2">{product.options.map((o: string) => <button type="button" key={o} aria-pressed={opt === o} className={'c2' + (opt === o ? ' on' : '')} onClick={() => setOpt(o)}>{o}</button>)}</div></div>)}
        </section>)}

      {step === 1 && (
        <section className="ck-step">
          <h3>Où livrer votre colis ?</h3>
          <p className="ck-sub">{mode === 'bus' ? (I.bus + ' Tapez votre ville et choisissez comment envoyer le colis.') : (I.truck + ' ') + (shop.cutoff_hour != null ? 'À domicile. ' + promesse(shop).phrase.replace(/\.$/, '') : 'À domicile en ' + (shop.delivery_promise || 'moins de 24 h')) + (flat ? '. Même prix partout dans la ville.' : '. Le prix s’affiche selon votre quartier.')}</p>
          <div className="ck-fld"><label className="ck-lbl" htmlFor="ck-name">{I.user} Nom et prénom</label>
            <div className={'ck-box' + (errs.name ? ' bad' : name.trim().length >= 3 ? ' ok' : '')}><span className="ic">{I.user}</span><input id="ck-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Awa Traoré" /></div>
            {errs.name && <p className="err">{errs.name}</p>}</div>
          <div className="ck-fld"><label className="ck-lbl" htmlFor="ck-phone">{I.phone} Téléphone</label>
            <div className={'ck-box' + (errs.phone ? ' bad' : mlPhone(phone).ok ? ' ok' : '')}><span className="ic">🇲🇱</span><span className="pre">+223</span><input id="ck-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="76 00 00 00" /></div>
            {errs.phone && <p className="err">{errs.phone}</p>}
            {help && errs.phone && <div className="help"><span><strong>Un souci avec votre numéro ?</strong> Écrivez-nous sur WhatsApp au <strong>{showPhone(shopPhone || '')}</strong> : nous commandons avec vous.</span><a className="btn sm wa" href={help} target="_blank" rel="noopener">WhatsApp</a></div>}
          </div>
          {(distZone || legacyBko.length > 0) && busZones.length > 0 && (
            <div className="ck-mode" role="tablist"><button type="button" className={mode === 'bko' ? 'on' : ''} onClick={() => setMode('bko')}>{I.mapPin} {shop.city_label || 'Bamako'} et environs<small>Livreur à domicile</small></button>
              <button type="button" className={mode === 'bus' ? 'on' : ''} onClick={() => setMode('bus')}>{I.bus} Autre ville<small>Envoi par car</small></button></div>)}

          {mode === 'bko' && (distZone ? (
            <>
              <div className="ck-fld" style={{ position: 'relative' }}><label className="ck-lbl" htmlFor="ck-q">{I.house} Votre quartier</label>
                <div className={'ck-box' + (errs.lm ? ' bad' : hit ? ' ok' : '')}><span className="ic">{I.mapPin}</span><input id="ck-q" autoComplete="off" value={quart} onChange={(e) => onQuart(e.target.value)} onFocus={() => quart && !hit && onQuart(quart)} onBlur={() => setTimeout(() => setSug([]), 350)} placeholder="Ex. Médina Coura, Kati Coco…" /></div>
                {sug.length > 0 && <div className="ck-sug">{sug.map(([sc, x]: any) => { const d = km(base, { lat: x[1], lng: x[2] }); return <button type="button" key={x[0]} {...tap(() => pickQuart(x[0]))}>{x[0]}{sc < 60 && <em> vouliez-vous dire ?</em>}<small>{Math.round(d)} km · {free ? 'livraison offerte' : num(tier(tiers, d)) + ' F'}</small></button>; })}</div>}
                {errs.lm && <p className="err">{errs.lm}</p>}</div>
              <div className={'ck-loc ' + gpsSt}>
                {gpsSt === 'ok' ? <>
                  <span className="ck-loc-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>
                  <span className="ck-loc-t"><b>Position partagée</b><small>{gpsAcc ? 'Précision ± ' + (gpsAcc > 999 ? Math.round(gpsAcc / 100) / 10 + ' km' : gpsAcc + ' m') + ' · ' : ''}le livreur vient directement chez vous</small></span>
                  <button type="button" className="ck-loc-x" onClick={clearGps}>Retirer</button>
                </> : <button type="button" className="ck-loc-btn" onClick={askGps} disabled={gpsSt === 'wait'}>
                  <span className="ck-loc-ic" aria-hidden="true">{gpsSt === 'wait' ? <i className="ck-spin" /> : <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="8" /></svg>}</span>
                  <span className="ck-loc-t"><b>{gpsSt === 'wait' ? 'Recherche de votre position…' : 'Partager ma position'}</b><small>{gpsSt === 'wait' ? 'Acceptez la demande de votre téléphone' : 'Prix de livraison exact et livreur directement chez vous · facultatif'}</small></span>
                  {gpsSt !== 'wait' && <span className="ck-loc-go" aria-hidden="true">›</span>}
                </button>}
                {gpsSt === 'no' && <p className="ck-loc-help">{gpsMsg} Facultatif : votre quartier suffit.</p>}
              </div>
              {dest ? (
                <div className="ck-route"><div className="rt-top"><div><div className="rt-l">Trajet du livreur</div><div className="rt-d">≈ {dist!.toFixed(1).replace('.', ',')} km{gps ? ' · position exacte' : ''}</div></div>
                  <div className="rt-p"><b>{free ? 'Offerte' : num(zoneFee || 0) + ' F'}</b><small>{free ? (product.free_delivery ? ('payée par la boutique ' + I.gift) : ('grâce à votre pack ' + I.gift)) : 'frais de livraison'}</small></div></div>
                  <svg className="rt-svg" viewBox="0 0 300 58" preserveAspectRatio="none" aria-hidden="true"><path d="M12 44 C 80 6, 150 58, 210 22 S 280 18, 288 14" fill="none" stroke="var(--ok)" strokeWidth="3" /><rect x="5" y="37" width="14" height="14" fill="var(--fg)" /><circle cx="288" cy="14" r="8" fill="var(--ok)" /><circle cx="288" cy="14" r="3" fill="var(--surface)" /></svg>
                  <div className="rt-ends"><span><em>Départ</em><b>{base.name}</b></span><span style={{ textAlign: 'right' }}><em>Arrivée</em><b>{dest.name}</b></span></div></div>
              ) : quart.trim().length >= 3 && !sug.length && <div className="ck-unk"><b>Quartier non reconnu</b> Choisissez-le dans la liste ou partagez votre position. Sinon, le prix de livraison ({num(distZone.fee)} F de base) vous est confirmé par appel.</div>}
            </>
          ) : (
            legacyBko.length === 1 ? (
              // Prix unique pour toute la ville : quartier + repère, et le prix affiché tout de suite.
              <div className="ck-fld"><label className="ck-lbl" htmlFor="ck-q1">{I.house} Votre quartier</label>
                <div style={{ position: 'relative' }}><div className={'ck-box' + (errs.lm ? ' bad' : known || quart.trim().length >= 4 ? ' ok' : '')}><span className="ic">{I.mapPin}</span><input id="ck-q1" autoComplete="off" value={quart} onFocus={() => { loadPlaces(); if (quart && !known) flatQuart(quart); }} onChange={(e) => flatQuart(e.target.value)} onBlur={() => setTimeout(() => setPsug([]), 350)} placeholder="Tapez : Badalabougou, Sébénikoro…" /></div>
                {psug.length > 0 && <div className="ck-sug">{psug.map((n) => <button type="button" key={n} {...tap(() => { setQuart(n); setKnown(true); setPsug([]); setErrs((e) => ({ ...e, lm: '' })); })}>{n}</button>)}</div>}</div>
                {errs.lm && <p className="err">{errs.lm}</p>}
                <div className="ck-flat"><span><b>Livraison à domicile</b><small>Partout à {shop.city_label || 'Bamako'} · le livreur vous appelle avant de venir</small></span><b>{free || !zoneFee ? ('Offerte ' + I.gift) : fmt(zoneFee)}</b></div></div>
            ) : (
            <div className="ck-fld"><label className="ck-lbl" htmlFor="ck-z">{I.house} Commune / quartier</label>
              <div className="ck-box ok"><span className="ic">{I.building}</span><select id="ck-z" value={legacyId} onChange={(e) => setLegacyId(e.target.value)}>{legacyBko.map((z) => <option key={z.id} value={z.id}>{z.label} — {fmt(feeAt(product.client_fees, qty, z.fee))}</option>)}</select></div>
              <div className="ck-box" style={{ marginTop: 8 }}><span className="ic">{I.mapPin}</span><input value={quart} onChange={(e) => setQuart(e.target.value)} placeholder="Votre quartier" /></div></div>)
          ))}

          {mode === 'bus' && (
            <>
              <div className="ck-fld" style={{ position: 'relative' }}><label className="ck-lbl" htmlFor="ck-c">{I.building} Votre ville</label>
                <div className={'ck-box' + (errs.city ? ' bad' : town ? ' ok' : '')}><span className="ic">{I.building}</span><input id="ck-c" autoComplete="off" value={city} onChange={(e) => onCity(e.target.value)} onFocus={() => city && !town && onCity(city)} onBlur={() => setTimeout(() => { if (!town && csug[0] && (csug.length === 1 || csug[0][0] > csug[1][0])) pickCity(csug[0][1][0]); setCsug([]); }, 350)} placeholder="Tapez votre ville : Kéniéba, Douentza…" /></div>
                {csug.length > 0 && <div className="ck-sug">{csug.map(([sc, x]: any) => <button type="button" key={x[0]} {...tap(() => pickCity(x[0]))}>{x[0]}{sc < 60 && <em> vouliez-vous dire ?</em>}<small>Région de {x[2]}</small></button>)}</div>}
                {errs.city && <p className="err">{errs.city}</p>}</div>
              <div className="ck-fld"><span className="ck-lbl">{I.bus} Compagnie ou moyen d’envoi</span>
                {city.trim().length >= 3 && (town || !csug.length) ? <><div className="ck-cos">{hubCompanies.map((z, i) => (
                  <button type="button" key={z.id} className={'ck-co' + (!other && i === co ? ' on' : '')} onClick={() => { setCo(i); setOther(false); }}>
                    <span className="lg" style={{ background: COLORS[i % COLORS.length] }}>{initials(z.carrier || z.label)}</span>
                    <span><b>{z.carrier || z.label}</b><small>{I.package} Colis pour {town.name}{norm(town.name) !== norm(z.city) ? ' (via ' + z.city + ')' : ''}</small></span>
                    <span className="p">{z.fee_official && z.fee != null ? num(z.fee) + ' F' : <em className="ck-after">Montant avec la preuve</em>}<small>{I.timer} {z.delay_days <= 1 ? '24 h' : z.delay_days + ' jours'}</small></span></button>))}
                  {!hubCompanies.length && carriers.map((c, i) => <button type="button" key={c} className={'ck-co' + (!other && pickCo === c ? ' on' : '')} onClick={() => { setPickCo(c); setOther(false); }}><span className="lg" style={{ background: COLORS[i % COLORS.length] }}>{initials(c)}</span><span><b>{c}</b><small>{I.package} À confirmer par appel pour {town?.name || city.trim()}</small></span></button>)}
                  <button type="button" className={'ck-co' + (other ? ' on' : '')} onClick={() => { setOther(true); setPickCo(''); }}><span className="lg" style={{ background: '#3A3A3A' }}>+</span><span><b>Autre compagnie ou moyen d’envoi</b><small>Dites-nous lequel, nous l’organisons</small></span></button></div>
                  {other && <div className="ck-box ck-oth"><span className="ic">{I.bus}</span><input id="ck-oth" autoComplete="off" value={otherTxt} maxLength={60} onChange={(e) => setOtherTxt(e.target.value)} placeholder="Ex. Sotrama, un proche qui voyage…" /></div>}</>
                  : <p className="ck-hint">Tapez votre ville pour voir les compagnies.</p>}
                {busAfter ? <div className="ck-busnote" role="note"><b>{I.package} Frais d’envoi du colis</b><span>Au prix du produit s’ajoutent l’envoi par la compagnie et le déplacement du livreur jusqu’à elle. Nous envoyons le colis, vous recevez la preuve avec le montant exact, puis vous payez par Orange Money ou Wave.</span></div>
                  : <p className="ck-hint">Nous envoyons le colis, vous recevez la preuve d’envoi, puis vous payez par Orange Money ou Wave.</p>}</div>
            </>)}

          <div className="ck-fld"><span className="ck-lbl">{I.clock} Quand pouvons-nous vous appeler ?</span>
            <div className="ck-slots">{SLOTS.map(([k, l]) => <button key={k} type="button" aria-pressed={slot === k} className={'c2' + (slot === k ? ' on' : '')} onClick={() => setSlot(k)}>{l}</button>)}</div></div>
        </section>)}

      {step === 2 && (
        <section className="ck-step">
          <h3>Vérifiez et confirmez</h3>
          <p className="ck-sub">{mode === 'bus' ? 'Dernière étape. Vous payez après avoir reçu la preuve d’envoi.' : 'Dernière étape. Vous ne payez qu’à la réception.'}</p>
          <div className="ck-recap">
            <div className="ln"><span>{qty} × {product.name}{product.options?.length > 1 ? ' (' + opt + ')' : ''}</span><b>{fmt(itemsPrice)}</b></div>
            <div className="ln"><span>Livraison · {whereTxt}</span><b>{free ? ('Offerte ' + I.gift) : zoneFee != null ? fmt(zoneFee) : busAfter ? 'Montant donné avec la preuve' : 'Confirmée par appel'}</b></div>
            <div className="who"><span>{I.user} {name || '—'} · {I.phone} +223 {fmtPhone(mlPhone(phone).digits || '') || '—'}</span>
              <span>{mode === 'bus' ? (I.bus + ' Envoi par compagnie') : (I.mapPin + ' ') + whereTxt + (gps ? ' · position partagée' : '')} · {I.clock} {SLOTS.find((s) => s[0] === slot)?.[1]}</span>
              <button type="button" className="link" onClick={() => go(1)}>{I.pencil} Modifier mes informations</button></div>
            {loyalty > 0 && <div className="ln loy"><span>{I.gift} Déjà client ? −{loyalty} % appliqués automatiquement si votre numéro a déjà commandé</span></div>}
            {product.bump && <label className={'ck-bump' + (bump ? ' on' : '')}><input type="checkbox" checked={bump} onChange={(e) => setBump(e.target.checked)} />
              {product.bump.image && <img src={mob(product.bump.image)} alt="" />}<span><b>Ajouter {product.bump.name}</b><small>{product.bump.regular > product.bump.price && <s>{num(product.bump.regular)} F</s>} {num(product.bump.price)} F seulement avec cette commande · même colis</small></span></label>}
            {exitOff > 0 && <div className="ln loy"><span>{I.gift} Offre de bienvenue</span><b>−{fmt(exitOff)}</b></div>}
            <div className="tot"><span>{busAfter ? 'Produits, + frais d’envoi' : mode === 'bus' ? 'Total à payer après la preuve d’envoi' : 'Total à payer à la livraison'}</span><b>{fmt(total + (bump && product.bump ? product.bump.price : 0) - exitOff)}</b></div>
          </div>
          <div className="ck-warn" role="note"><b>{I.triangleAlert} Commande sérieuse uniquement</b>Répondez à notre appel et préparez le montant. Les faux numéros et refus sans raison sont bloqués.</div>
          <label className={'ck-ready' + (ready ? ' on' : '') + (errs.ready ? ' bad' : '')}><input type="checkbox" checked={ready} onChange={(e) => { setReady(e.target.checked); setErrs((x) => ({ ...x, ready: '' })); }} /><span>{I.circleCheck} J’ai compris. Je suis disponible et je paierai <b>{fmt(total)}{plusCar}</b> {mode === 'bus' ? 'dès que je reçois la preuve d’envoi' : 'à la livraison'}.</span></label>
          {errs.ready && <p className="err">{errs.ready}</p>}
          {serverErr && <p className="err" role="alert">{serverErr}</p>}
          {down && <div className="ck-sos" role="alert"><b>Le site a un petit souci. Votre commande n’est pas perdue.</b><span>Envoyez-la sur WhatsApp : tout est déjà écrit.</span><a className="btn primary wide" href={waOrder(whereTxt) || '#'} target="_blank" rel="noopener">Envoyer ma commande sur WhatsApp</a><small>Ou réessayez dans un instant.</small></div>}
          <p className="legal">En validant, vous acceptez les <Link href={B + '/conditions'}>conditions de vente</Link> et la <Link href={B + '/confidentialite'}>politique de confidentialité</Link>. Offres WhatsApp : répondez STOP pour ne plus les recevoir.</p>
        </section>)}

      <div className="ck-dock">
        <div className="row"><span>{qty} pièce{qty > 1 ? 's' : ''}{free ? ', livraison offerte' : zoneFee != null && step > 0 ? ', livraison ' + num(zoneFee) + ' F' : busAfter && step > 0 ? ', plus frais d’envoi' : ', plus livraison'}</span><b><RollNum value={total} /></b></div>
        <div className="btns">
          {step > 0 && <button type="button" className="back" aria-label="Retour" onClick={() => go(step - 1)}>←</button>}
          {step < 2 ? <button type="button" className="go" onClick={() => go(step + 1)}>{step === 0 ? 'Continuer →' : 'Vérifier ma commande →'}</button>
            : <button type="button" className="go final" disabled={busy} onClick={submit}>{busy ? 'Envoi…' : 'Confirmer ma commande'}</button>}
        </div>
        <p className="ck-safe">{I.banknote} Rien à payer maintenant</p>
      </div>
    </div>
  );
}

// Fiche contact (.vcf) : le client enregistre le numéro de la boutique sous son nom, et reconnaît notre appel.
export function SaveContact({ shop, phone }: { shop: any; phone: string }) {
  const [msg, setMsg] = useState('');
  const label = String(shop.name || 'BKO-STORE');
  const nums = [intlDigits(phone), intlDigits(shop.phone2 || '')].filter((x, i, a) => x && a.indexOf(x) === i);
  function save() {
    const v = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + label, 'N:' + label + ';;;;', 'ORG:' + label, ...nums.map((n) => 'TEL;TYPE=CELL:+' + n), typeof location !== 'undefined' ? 'URL:' + location.origin : '', 'END:VCARD'].filter(Boolean).join('\r\n');
    const url = URL.createObjectURL(new Blob([v], { type: 'text/vcard' }));
    const a = document.createElement('a'); a.href = url; a.download = label.replace(/[^\w-]+/g, '-') + '.vcf'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); setMsg('Ouvrez le fichier pour ajouter le contact.');
  }
  function copy() { navigator.clipboard?.writeText('+' + intlDigits(phone)).then(() => setMsg('Numéro copié'), () => setMsg(showPhone(phone))); }
  return (
    <div className="ty-save">
      <span className="ty-av" aria-hidden="true">{shop.logo_url ? <img src={shop.logo_url} alt="" /> : label.slice(0, 1)}</span>
      <div className="ty-sv">
        <b>Enregistrez notre numéro sous « {label} »</b>
        <span>Vous reconnaîtrez notre appel et recevrez nos nouveautés sur WhatsApp.</span>
        <div className="ty-sb"><button type="button" className="btn primary sm" onClick={save}>Enregistrer le contact</button><button type="button" className="btn sm" onClick={copy}>Copier {showPhone(phone)}</button></div>
        {msg && <small>{msg}</small>}
      </div>
    </div>
  );
}
