'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { useShop } from '@/lib/shopctx';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { showPhone, waAny } from '@/lib/phone';
import { country, guide, money } from '@/lib/countries';
import { km, tier } from '@/lib/places';

// Commande depuis un autre pays d'Afrique : prix et monnaie du pays, numéro au format du pays,
// livraison gratuite ou au kilomètre en ville, transfert vers les régions (détails donnés à l'appel).
const SLOTS: [string, string][] = [['matin', '🌅 Matin'], ['apres_midi', '☀️ Midi'], ['soir', '🌙 Soir'], ['indifferent', '👍 Libre']];

export default function IntlOrderForm({ product, store }: { product: any; store: any }) {
  const { slug: SLUG, base: B } = useShop();
  const mk = store.market; const c = country(mk.country); const g = store.guide || guide(mk.country); const shop = store.shop;
  const companies: string[] = (mk.companies?.length ? mk.companies : g?.transport || []).filter((x: string) => !/à confirmer|vérifier/i.test(x)).slice(0, 6);
  const payWays: string[] = Array.from(new Set([...(mk.pay_numbers || []).map((p: any) => p.op).filter(Boolean), ...(g?.money || [])])).slice(0, 4) as string[];
  const cur = mk.currency || c.cur;
  const zIn = store.zones.find((z: any) => z.mode !== 'bus'); const zOut = store.zones.find((z: any) => z.mode === 'bus');
  const kmOn = product.delivery === 'km' && mk.km_on && mk.base_lat != null;
  const tiers: [number, number][] = Array.isArray(mk.km_tiers) ? mk.km_tiers : [];
  const [step, setStep] = useState(0);
  const [qty, setQty] = useState(1); const [opt, setOpt] = useState(product.options?.[0] || 'Standard');
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  // Ville détectée automatiquement : en dehors de la ville principale, on prépare l'envoi vers sa ville.
  const gc = String(shop.geo_city || '').trim(); const away = !!gc && gc.toLowerCase() !== String(mk.city).toLowerCase();
  const [where, setWhere] = useState<'in' | 'out'>(zIn && !(away && zOut) ? 'in' : 'out');
  const [town, setTown] = useState(away ? gc : ''); const [spot, setSpot] = useState('');
  const [gps, setGps] = useState<[number, number] | null>(null); const [gpsSt, setGpsSt] = useState<'idle' | 'wait' | 'ok' | 'no'>('idle');
  const [slot, setSlot] = useState('indifferent'); const [ready, setReady] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [serverErr, setServerErr] = useState('');
  const [done, setDone] = useState<any>(null);
  const top = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => { try { const q = new URLSearchParams(location.search); const s = q.get('utm_source') || (q.get('fbclid') ? 'facebook' : q.get('ttclid') ? 'tiktok' : null); setSource(s || sessionStorage.getItem('zelvo-src')); } catch {} }, []);

  const parsed = useMemo(() => { const p = parsePhoneNumberFromString(phone, c.code as CountryCode); return p && p.isValid() ? p : null; }, [phone, c.code]);
  const dist = where === 'in' && kmOn && gps ? km({ lat: Number(mk.base_lat), lng: Number(mk.base_lng) }, { lat: gps[0], lng: gps[1] }) : null;
  const fee = where === 'in' && kmOn ? (dist != null && tiers.length ? tier(tiers, dist) : null) : 0;
  const items = product.price * qty; const total = items + (fee || 0);
  const others = (g?.cities || []).filter((x) => x !== mk.city);
  const callNum = mk.call_phone || mk.wa_phone || null;

  function check(s: number) {
    const e: Record<string, string> = {};
    if (s >= 1) {
      if (name.trim().length < 3) e.name = 'Entrez votre nom et prénom.';
      if (!parsed) e.phone = 'Numéro invalide pour ' + c.name + ' (+' + c.dial + ').';
      if (where === 'out' && town.trim().length < 2) e.town = 'Indiquez votre ville.';
      if (spot.trim().length < 6) e.spot = where === 'in' ? 'Donnez votre quartier et un repère (6 caractères min.).' : 'Donnez votre quartier et un repère dans votre ville.';
    }
    if (s >= 2 && !ready) e.ready = 'Cochez la case pour confirmer.';
    setErrs(e); return !Object.keys(e).length;
  }
  function go(s: number) { if (s > step && !check(step === 0 ? 0 : step)) return; setStep(s); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function askGps() {
    if (!navigator.geolocation) { setGpsSt('no'); return; }
    setGpsSt('wait');
    navigator.geolocation.getCurrentPosition((p) => { setGps([p.coords.latitude, p.coords.longitude]); setGpsSt('ok'); }, () => setGpsSt('no'), { enableHighAccuracy: true, timeout: 15000 });
  }
  async function submit() {
    if (!check(2)) return; setBusy(true); setServerErr('');
    const z = where === 'in' ? zIn : zOut;
    const { data, error } = await sb().rpc('place_order', {
      p_slug: SLUG, p_product: product.id, p_quantity: qty, p_option: opt, p_name: name.trim(), p_phone: parsed!.number, p_zone: z.id,
      p_landmark: spot.trim(), p_optin: true, p_ready: true, p_lat: gps?.[0] ?? null, p_lng: gps?.[1] ?? null, p_slot: slot, p_source: source,
      p_qlat: null, p_qlng: null, p_city: where === 'in' ? mk.city : town.trim(), p_country: mk.country,
    });
    setBusy(false);
    if (error) { const m = String(error.message); return setServerErr(m.includes('BLOCKED') ? 'Ce numéro ne peut plus commander en ligne. Contactez-nous.' : m.includes('OUT_OF_STOCK') ? 'Stock épuisé pour cette quantité.' : errText(error)); }
    try { fetch('/api/push-order', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: SLUG, number: data.number }) }).catch(() => {}); } catch { /* alerte facultative */ }
    setDone({ ...data, at: Date.now() });
    try { (window as any).fbq?.('track', 'Purchase', { value: data.total, currency: cur }); (window as any).ttq?.track?.('CompletePayment', { value: data.total, currency: cur }); } catch {}
  }

  if (done) {
    const late = new Date(done.at).getHours() >= 18;
    const pays: any[] = Array.isArray(mk.pay_numbers) ? mk.pay_numbers : [];
    return (
      <div className="ck ck-done" role="status" ref={top}>
        <div className="ty-head"><div className="ck-ok" aria-hidden="true">✓</div>
          <h2>Merci {name.trim().split(/\s+/)[0]}, commande reçue !</h2><span className="ck-num">Commande n° {done.number}</span></div>
        <div className="ck-recap ty-recap">
          <div className="ln"><span>{qty} × {product.name}{product.options?.length > 1 ? ' (' + opt + ')' : ''}</span></div>
          <div className="tot"><span>{done.delivery_mode === 'transfert' ? 'Produits · + frais de transfert (donnés à l’appel)' : 'À payer à la livraison'}</span><b>{money(done.total, cur)}</b></div>
        </div>
        <ol className="ty-steps" aria-label="La suite">
          <li><i>1</i><span><b>{late ? 'On vous appelle demain matin pour confirmer' : 'On vous appelle aujourd’hui pour confirmer'}</b><em>{callNum ? <>Depuis le <b className="mono">{showPhone(callNum)}</b>. Pensez à décrocher.</> : 'Pensez à décrocher.'}</em></span></li>
          <li><i>2</i><span><b>{done.delivery_mode === 'transfert' ? 'Votre colis part vers ' + (town || 'votre ville') : 'Le livreur vous apporte le colis'}</b>
            <em>{done.delivery_mode === 'transfert' ? 'La compagnie et le montant du transfert vous sont donnés lors de l’appel.' : done.delivery_mode === 'km_appel' ? 'Le prix de la livraison vous est donné lors de l’appel.' : done.shipping > 0 ? 'Livraison : ' + money(done.shipping, cur) + '.' : 'Livraison gratuite.'}</em></span></li>
          <li><i>3</i><span><b>Vous payez à la réception</b><em>Après avoir vu le colis.</em></span></li>
        </ol>
        <div className="ty-pay">
          <b>💳 Paiement par dépôt (Mobile Money)</b>
          <span>Vous préférez payer avant ? Contactez d’abord {callNum ? <b className="mono">{showPhone(callNum)}</b> : 'notre conseiller'} : il vous indique le numéro de dépôt.</span>
          {pays.length > 0 && <ul>{pays.map((p, i) => <li key={i}>{p.op || 'Mobile Money'} : <b className="mono">{showPhone(p.number)}</b>{p.name ? ' (' + p.name + ')' : ''}</li>)}</ul>}
          <small>N’envoyez jamais d’argent à un autre numéro que ceux-ci.</small>
        </div>
        <Link className="btn primary wide" href={B + '/suivi?n=' + done.number}>Suivre ma commande</Link>
      </div>
    );
  }

  const wa = waAny(mk.wa_phone || callNum, 'Bonjour, je veux commander ' + product.name + '.');
  return (
    <div className="ck" ref={top}>
      <div className="ck-prog" role="tablist" aria-label="Étapes de la commande">
        {['Quantité', 'Livraison', 'Confirmer'].map((l, i) => (
          <span key={l} style={{ display: 'contents' }}>
            {i > 0 && <span className={'ck-lnk' + (i <= step ? ' dn' : '')}><i /></span>}
            <button type="button" role="tab" aria-selected={step === i} className={'ck-dot' + (i < step ? ' dn' : i === step ? ' on' : '')} onClick={() => go(i)}><b>{i + 1}</b>{l}</button>
          </span>))}
      </div>

      {step === 0 && <section className="ck-step">
        <h3>Combien en voulez-vous ?</h3>
        <p className="ck-sub">{c.flag} Livraison en {c.name}. 💵 Rien à payer maintenant : vous payez à la réception.</p>
        <div className="ck-qty"><div><b>🔢 Quantité</b><small>{money(product.price, cur)} la pièce</small></div>
          <div className="stp"><button type="button" aria-label="Moins" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <input inputMode="numeric" aria-label="Quantité" value={String(qty)} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, ''), 10); if (v >= 1) setQty(Math.min(v, Math.max(1, product.stock))); }} />
            <button type="button" aria-label="Plus" disabled={qty >= product.stock} onClick={() => setQty(Math.min(product.stock, qty + 1))}>+</button></div></div>
        {product.options?.length > 1 && <div className="ck-fld"><span className="ck-lbl">{product.option_label || 'Variante'}</span>
          <div className="chips2">{product.options.map((o: string) => <button type="button" key={o} aria-pressed={opt === o} className={'c2' + (opt === o ? ' on' : '')} onClick={() => setOpt(o)}>{o}</button>)}</div></div>}
      </section>}

      {step === 1 && <section className="ck-step">
        <h3>Où livrer votre colis ?</h3>
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-name">👤 Nom et prénom</label>
          <div className={'ck-box' + (errs.name ? ' bad' : name.trim().length >= 3 ? ' ok' : '')}><span className="ic">👤</span><input id="ik-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre nom complet" /></div>
          {errs.name && <p className="err">{errs.name}</p>}</div>
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-phone">📞 Téléphone ({c.name})</label>
          <div className={'ck-box' + (errs.phone ? ' bad' : parsed ? ' ok' : '')}><span className="ic">{c.flag}</span><span className="pre">+{c.dial}</span>
            <input id="ik-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={c.min === c.max ? c.min + ' chiffres' : c.min + ' à ' + c.max + ' chiffres'} /></div>
          {errs.phone && <p className="err">{errs.phone}</p>}
          {errs.phone && wa && <div className="help"><span><strong>Un souci avec votre numéro ?</strong> Écrivez-nous sur WhatsApp : nous commandons avec vous.</span><a className="btn sm wa" href={wa} target="_blank" rel="noopener">WhatsApp</a></div>}</div>
        {zIn && zOut && <div className="ck-mode" role="tablist">
          <button type="button" className={where === 'in' ? 'on' : ''} onClick={() => setWhere('in')}>📍 {mk.city} et environs<small>Livreur à domicile</small></button>
          <button type="button" className={where === 'out' ? 'on' : ''} onClick={() => setWhere('out')}>🚌 Autre ville<small>Envoi du colis</small></button></div>}
        {where === 'out' && <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-town">🏙️ Votre ville</label>
          <div className={'ck-box' + (errs.town ? ' bad' : town.trim().length >= 2 ? ' ok' : '')}><span className="ic">🏙️</span><input id="ik-town" list="ik-towns" value={town} onChange={(e) => setTown(e.target.value)} placeholder={others[0] ? 'Ex. ' + others[0] : 'Votre ville'} /></div>
          <datalist id="ik-towns">{others.map((x) => <option key={x} value={x} />)}</datalist>
          {errs.town && <p className="err">{errs.town}</p>}</div>}
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-spot">🏘️ Quartier et repère</label>
          <div className={'ck-box' + (errs.spot ? ' bad' : spot.trim().length >= 6 ? ' ok' : '')}><span className="ic">📍</span><input id="ik-spot" value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Ex. Liberté 6, près de la pharmacie" /></div>
          {errs.spot && <p className="err">{errs.spot}</p>}</div>
        {where === 'in' && (kmOn ? <div className={'ck-loc ' + gpsSt}>
            {gpsSt === 'ok' ? <span className="ck-loc-t"><b>Position partagée · ≈ {dist!.toFixed(1).replace('.', ',')} km</b><small>Livraison : {money(fee || 0, cur)}</small></span>
              : <button type="button" className="ck-loc-btn" onClick={askGps} disabled={gpsSt === 'wait'}><span className="ck-loc-t"><b>{gpsSt === 'wait' ? 'Recherche de votre position…' : 'Partager ma position'}</b><small>Prix de livraison exact selon la distance ({tiers.length ? money(tiers[0][1], cur) + ' à ' + money(tiers[tiers.length - 1][1], cur) : 'au kilomètre'})</small></span></button>}
            {gpsSt === 'no' && <p className="ck-loc-help">Position refusée : pas grave, le prix de la livraison vous sera donné lors de l’appel.</p>}
          </div> : <div className="ck-busnote" role="note"><b>🎁 Livraison gratuite</b><span>Le livreur vous apporte le colis à {mk.city}, sans frais de livraison.</span></div>)}
        {where === 'out' && <div className="ck-busnote" role="note"><b>📦 Transfert du colis</b><span>La compagnie et le montant du transfert vous seront communiqués lors de l’appel avec la boutique.</span>
          {companies.length > 0 && <div className="ik-chips" aria-label="Compagnies possibles"><small>Compagnies possibles :</small>{companies.map((x) => <i key={x}>🚌 {x.replace(/\s*\(.*\)$/, '')}</i>)}</div>}</div>}
        <div className="ik-pay"><b>💵 Paiement</b><span>Espèces à la réception{payWays.length ? ', ou ' + payWays.join(', ') + ' après l’appel' : ''}.</span></div>
        <div className="ck-fld"><span className="ck-lbl">🕐 Quand pouvons-nous vous appeler ?</span>
          <div className="ck-slots">{SLOTS.map(([k, l]) => <button key={k} type="button" aria-pressed={slot === k} className={'c2' + (slot === k ? ' on' : '')} onClick={() => setSlot(k)}>{l}</button>)}</div></div>
      </section>}

      {step === 2 && <section className="ck-step">
        <h3>Vérifiez et confirmez</h3>
        <div className="ck-recap">
          <div className="ln"><span>{qty} × {product.name}{product.options?.length > 1 ? ' (' + opt + ')' : ''}</span><b>{money(items, cur)}</b></div>
          <div className="ln"><span>Livraison · {where === 'in' ? mk.city : town}</span><b>{where === 'out' ? 'Transfert : donné à l’appel' : kmOn ? (fee != null ? money(fee, cur) : 'Donnée à l’appel') : 'Gratuite 🎁'}</b></div>
          <div className="who"><span>👤 {name} · 📞 {parsed ? parsed.formatInternational() : '—'}</span><span>📍 {spot}</span>
            <button type="button" className="link" onClick={() => go(1)}>✏️ Modifier</button></div>
          <div className="tot"><span>{where === 'out' ? 'Total produits, + transfert à payer à l’arrivée' : 'Total à payer à la livraison'}</span><b>{money(total, cur)}</b></div>
        </div>
        <div className="ck-warn" role="note"><b>⚠️ Commande sérieuse uniquement</b>Répondez à notre appel et ayez le montant prêt.</div>
        <label className={'ck-ready' + (ready ? ' on' : '') + (errs.ready ? ' bad' : '')}><input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} /><span>✅ J’ai compris. Je suis disponible pour recevoir mon colis et payer à la réception.</span></label>
        {errs.ready && <p className="err">{errs.ready}</p>}
        {serverErr && <p className="err" role="alert">{serverErr}</p>}
        <p className="legal">En validant, vous acceptez les <Link href={B + '/conditions'}>conditions de vente</Link> et la <Link href={B + '/confidentialite'}>politique de confidentialité</Link>.</p>
      </section>}

      <div className="ck-dock">
        <div className="row"><span>{qty} pièce{qty > 1 ? 's' : ''} · {where === 'out' ? '+ transfert' : kmOn ? (fee != null ? 'livraison ' + money(fee, cur) : '+ livraison') : 'livraison gratuite'}</span><b>{money(total, cur)}</b></div>
        <div className="btns">
          {step > 0 && <button type="button" className="back" aria-label="Retour" onClick={() => go(step - 1)}>←</button>}
          {step < 2 ? <button type="button" className="go" onClick={() => go(step + 1)}>{step === 0 ? 'Continuer →' : 'Vérifier ma commande →'}</button>
            : <button type="button" className="go final" disabled={busy} onClick={submit}>{busy ? 'Envoi…' : 'Confirmer ma commande'}</button>}
        </div>
      </div>
    </div>
  );
}
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { useShop } from '@/lib/shopctx';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { showPhone, waAny } from '@/lib/phone';
import { country, guide, money } from '@/lib/countries';
import { km, tier } from '@/lib/places';

// Commande depuis un autre pays d'Afrique : prix et monnaie du pays, numéro au format du pays,
// livraison gratuite ou au kilomètre en ville, transfert vers les régions (détails donnés à l'appel).
const SLOTS: [string, string][] = [['matin', '🌅 Matin'], ['apres_midi', '☀️ Midi'], ['soir', '🌙 Soir'], ['indifferent', '👍 Libre']];

export default function IntlOrderForm({ product, store }: { product: any; store: any }) {
  const { slug: SLUG, base: B } = useShop();
  const mk = store.market; const c = country(mk.country); const g = store.guide || guide(mk.country); const shop = store.shop;
  const companies: string[] = (mk.companies?.length ? mk.companies : g?.transport || []).filter((x: string) => !/à confirmer|vérifier/i.test(x)).slice(0, 6);
  const payWays: string[] = Array.from(new Set([...(mk.pay_numbers || []).map((p: any) => p.op).filter(Boolean), ...(g?.money || [])])).slice(0, 4) as string[];
  const cur = mk.currency || c.cur;
  const zIn = store.zones.find((z: any) => z.mode !== 'bus'); const zOut = store.zones.find((z: any) => z.mode === 'bus');
  const kmOn = product.delivery === 'km' && mk.km_on && mk.base_lat != null;
  const tiers: [number, number][] = Array.isArray(mk.km_tiers) ? mk.km_tiers : [];
  const [step, setStep] = useState(0);
  const [qty, setQty] = useState(1); const [opt, setOpt] = useState(product.options?.[0] || 'Standard');
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  // Ville détectée automatiquement : en dehors de la ville principale, on prépare l'envoi vers sa ville.
  const gc = String(shop.geo_city || '').trim(); const away = !!gc && gc.toLowerCase() !== String(mk.city).toLowerCase();
  const [where, setWhere] = useState<'in' | 'out'>(zIn && !(away && zOut) ? 'in' : 'out');
  const [town, setTown] = useState(away ? gc : ''); const [spot, setSpot] = useState('');
  const [gps, setGps] = useState<[number, number] | null>(null); const [gpsSt, setGpsSt] = useState<'idle' | 'wait' | 'ok' | 'no'>('idle');
  const [slot, setSlot] = useState('indifferent'); const [ready, setReady] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [serverErr, setServerErr] = useState('');
  const [done, setDone] = useState<any>(null);
  const top = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => { try { const q = new URLSearchParams(location.search); const s = q.get('utm_source') || (q.get('fbclid') ? 'facebook' : q.get('ttclid') ? 'tiktok' : null); setSource(s || sessionStorage.getItem('zelvo-src')); } catch {} }, []);

  const parsed = useMemo(() => { const p = parsePhoneNumberFromString(phone, c.code as CountryCode); return p && p.isValid() ? p : null; }, [phone, c.code]);
  const dist = where === 'in' && kmOn && gps ? km({ lat: Number(mk.base_lat), lng: Number(mk.base_lng) }, { lat: gps[0], lng: gps[1] }) : null;
  const fee = where === 'in' && kmOn ? (dist != null && tiers.length ? tier(tiers, dist) : null) : 0;
  const items = product.price * qty; const total = items + (fee || 0);
  const others = (g?.cities || []).filter((x) => x !== mk.city);
  const callNum = mk.call_phone || mk.wa_phone || null;

  function check(s: number) {
    const e: Record<string, string> = {};
    if (s >= 1) {
      if (name.trim().length < 3) e.name = 'Entrez votre nom et prénom.';
      if (!parsed) e.phone = 'Numéro invalide pour ' + c.name + ' (+' + c.dial + ').';
      if (where === 'out' && town.trim().length < 2) e.town = 'Indiquez votre ville.';
      if (spot.trim().length < 6) e.spot = where === 'in' ? 'Donnez votre quartier et un repère (6 caractères min.).' : 'Donnez votre quartier et un repère dans votre ville.';
    }
    if (s >= 2 && !ready) e.ready = 'Cochez la case pour confirmer.';
    setErrs(e); return !Object.keys(e).length;
  }
  function go(s: number) { if (s > step && !check(step === 0 ? 0 : step)) return; setStep(s); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function askGps() {
    if (!navigator.geolocation) { setGpsSt('no'); return; }
    setGpsSt('wait');
    navigator.geolocation.getCurrentPosition((p) => { setGps([p.coords.latitude, p.coords.longitude]); setGpsSt('ok'); }, () => setGpsSt('no'), { enableHighAccuracy: true, timeout: 15000 });
  }
  async function submit() {
    if (!check(2)) return; setBusy(true); setServerErr('');
    const z = where === 'in' ? zIn : zOut;
    const { data, error } = await sb().rpc('place_order', {
      p_slug: SLUG, p_product: product.id, p_quantity: qty, p_option: opt, p_name: name.trim(), p_phone: parsed!.number, p_zone: z.id,
      p_landmark: spot.trim(), p_optin: true, p_ready: true, p_lat: gps?.[0] ?? null, p_lng: gps?.[1] ?? null, p_slot: slot, p_source: source,
      p_qlat: null, p_qlng: null, p_city: where === 'in' ? mk.city : town.trim(), p_country: mk.country,
    });
    setBusy(false);
    if (error) { const m = String(error.message); return setServerErr(m.includes('BLOCKED') ? 'Ce numéro ne peut plus commander en ligne. Contactez-nous.' : m.includes('OUT_OF_STOCK') ? 'Stock épuisé pour cette quantité.' : errText(error)); }
    setDone({ ...data, at: Date.now() });
    try { (window as any).fbq?.('track', 'Purchase', { value: data.total, currency: cur }); (window as any).ttq?.track?.('CompletePayment', { value: data.total, currency: cur }); } catch {}
  }

  if (done) {
    const late = new Date(done.at).getHours() >= 18;
    const pays: any[] = Array.isArray(mk.pay_numbers) ? mk.pay_numbers : [];
    return (
      <div className="ck ck-done" role="status" ref={top}>
        <div className="ty-head"><div className="ck-ok" aria-hidden="true">✓</div>
          <h2>Merci {name.trim().split(/\s+/)[0]}, commande reçue !</h2><span className="ck-num">Commande n° {done.number}</span></div>
        <div className="ck-recap ty-recap">
          <div className="ln"><span>{qty} × {product.name}{product.options?.length > 1 ? ' (' + opt + ')' : ''}</span></div>
          <div className="tot"><span>{done.delivery_mode === 'transfert' ? 'Produits · + frais de transfert (donnés à l’appel)' : 'À payer à la livraison'}</span><b>{money(done.total, cur)}</b></div>
        </div>
        <ol className="ty-steps" aria-label="La suite">
          <li><i>1</i><span><b>{late ? 'On vous appelle demain matin pour confirmer' : 'On vous appelle aujourd’hui pour confirmer'}</b><em>{callNum ? <>Depuis le <b className="mono">{showPhone(callNum)}</b>. Pensez à décrocher.</> : 'Pensez à décrocher.'}</em></span></li>
          <li><i>2</i><span><b>{done.delivery_mode === 'transfert' ? 'Votre colis part vers ' + (town || 'votre ville') : 'Le livreur vous apporte le colis'}</b>
            <em>{done.delivery_mode === 'transfert' ? 'La compagnie et le montant du transfert vous sont donnés lors de l’appel.' : done.delivery_mode === 'km_appel' ? 'Le prix de la livraison vous est donné lors de l’appel.' : done.shipping > 0 ? 'Livraison : ' + money(done.shipping, cur) + '.' : 'Livraison gratuite.'}</em></span></li>
          <li><i>3</i><span><b>Vous payez à la réception</b><em>Après avoir vu le colis.</em></span></li>
        </ol>
        <div className="ty-pay">
          <b>💳 Paiement par dépôt (Mobile Money)</b>
          <span>Vous préférez payer avant ? Contactez d’abord {callNum ? <b className="mono">{showPhone(callNum)}</b> : 'notre conseiller'} : il vous indique le numéro de dépôt.</span>
          {pays.length > 0 && <ul>{pays.map((p, i) => <li key={i}>{p.op || 'Mobile Money'} : <b className="mono">{showPhone(p.number)}</b>{p.name ? ' (' + p.name + ')' : ''}</li>)}</ul>}
          <small>N’envoyez jamais d’argent à un autre numéro que ceux-ci.</small>
        </div>
        <Link className="btn primary wide" href={B + '/suivi?n=' + done.number}>Suivre ma commande</Link>
      </div>
    );
  }

  const wa = waAny(mk.wa_phone || callNum, 'Bonjour, je veux commander ' + product.name + '.');
  return (
    <div className="ck" ref={top}>
      <div className="ck-prog" role="tablist" aria-label="Étapes de la commande">
        {['Quantité', 'Livraison', 'Confirmer'].map((l, i) => (
          <span key={l} style={{ display: 'contents' }}>
            {i > 0 && <span className={'ck-lnk' + (i <= step ? ' dn' : '')}><i /></span>}
            <button type="button" role="tab" aria-selected={step === i} className={'ck-dot' + (i < step ? ' dn' : i === step ? ' on' : '')} onClick={() => go(i)}><b>{i + 1}</b>{l}</button>
          </span>))}
      </div>

      {step === 0 && <section className="ck-step">
        <h3>Combien en voulez-vous ?</h3>
        <p className="ck-sub">{c.flag} Livraison en {c.name}. 💵 Rien à payer maintenant : vous payez à la réception.</p>
        <div className="ck-qty"><div><b>🔢 Quantité</b><small>{money(product.price, cur)} la pièce</small></div>
          <div className="stp"><button type="button" aria-label="Moins" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <input inputMode="numeric" aria-label="Quantité" value={String(qty)} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, ''), 10); if (v >= 1) setQty(Math.min(v, Math.max(1, product.stock))); }} />
            <button type="button" aria-label="Plus" disabled={qty >= product.stock} onClick={() => setQty(Math.min(product.stock, qty + 1))}>+</button></div></div>
        {product.options?.length > 1 && <div className="ck-fld"><span className="ck-lbl">{product.option_label || 'Variante'}</span>
          <div className="chips2">{product.options.map((o: string) => <button type="button" key={o} aria-pressed={opt === o} className={'c2' + (opt === o ? ' on' : '')} onClick={() => setOpt(o)}>{o}</button>)}</div></div>}
      </section>}

      {step === 1 && <section className="ck-step">
        <h3>Où livrer votre colis ?</h3>
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-name">👤 Nom et prénom</label>
          <div className={'ck-box' + (errs.name ? ' bad' : name.trim().length >= 3 ? ' ok' : '')}><span className="ic">👤</span><input id="ik-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre nom complet" /></div>
          {errs.name && <p className="err">{errs.name}</p>}</div>
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-phone">📞 Téléphone ({c.name})</label>
          <div className={'ck-box' + (errs.phone ? ' bad' : parsed ? ' ok' : '')}><span className="ic">{c.flag}</span><span className="pre">+{c.dial}</span>
            <input id="ik-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={c.min === c.max ? c.min + ' chiffres' : c.min + ' à ' + c.max + ' chiffres'} /></div>
          {errs.phone && <p className="err">{errs.phone}</p>}
          {errs.phone && wa && <div className="help"><span><strong>Un souci avec votre numéro ?</strong> Écrivez-nous sur WhatsApp : nous commandons avec vous.</span><a className="btn sm wa" href={wa} target="_blank" rel="noopener">WhatsApp</a></div>}</div>
        {zIn && zOut && <div className="ck-mode" role="tablist">
          <button type="button" className={where === 'in' ? 'on' : ''} onClick={() => setWhere('in')}>📍 {mk.city} et environs<small>Livreur à domicile</small></button>
          <button type="button" className={where === 'out' ? 'on' : ''} onClick={() => setWhere('out')}>🚌 Autre ville<small>Envoi du colis</small></button></div>}
        {where === 'out' && <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-town">🏙️ Votre ville</label>
          <div className={'ck-box' + (errs.town ? ' bad' : town.trim().length >= 2 ? ' ok' : '')}><span className="ic">🏙️</span><input id="ik-town" list="ik-towns" value={town} onChange={(e) => setTown(e.target.value)} placeholder={others[0] ? 'Ex. ' + others[0] : 'Votre ville'} /></div>
          <datalist id="ik-towns">{others.map((x) => <option key={x} value={x} />)}</datalist>
          {errs.town && <p className="err">{errs.town}</p>}</div>}
        <div className="ck-fld"><label className="ck-lbl" htmlFor="ik-spot">🏘️ Quartier et repère</label>
          <div className={'ck-box' + (errs.spot ? ' bad' : spot.trim().length >= 6 ? ' ok' : '')}><span className="ic">📍</span><input id="ik-spot" value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Ex. Liberté 6, près de la pharmacie" /></div>
          {errs.spot && <p className="err">{errs.spot}</p>}</div>
        {where === 'in' && (kmOn ? <div className={'ck-loc ' + gpsSt}>
            {gpsSt === 'ok' ? <span className="ck-loc-t"><b>Position partagée · ≈ {dist!.toFixed(1).replace('.', ',')} km</b><small>Livraison : {money(fee || 0, cur)}</small></span>
              : <button type="button" className="ck-loc-btn" onClick={askGps} disabled={gpsSt === 'wait'}><span className="ck-loc-t"><b>{gpsSt === 'wait' ? 'Recherche de votre position…' : 'Partager ma position'}</b><small>Prix de livraison exact selon la distance ({tiers.length ? money(tiers[0][1], cur) + ' à ' + money(tiers[tiers.length - 1][1], cur) : 'au kilomètre'})</small></span></button>}
            {gpsSt === 'no' && <p className="ck-loc-help">Position refusée : pas grave, le prix de la livraison vous sera donné lors de l’appel.</p>}
          </div> : <div className="ck-busnote" role="note"><b>🎁 Livraison gratuite</b><span>Le livreur vous apporte le colis à {mk.city}, sans frais de livraison.</span></div>)}
        {where === 'out' && <div className="ck-busnote" role="note"><b>📦 Transfert du colis</b><span>La compagnie et le montant du transfert vous seront communiqués lors de l’appel avec la boutique.</span>
          {companies.length > 0 && <div className="ik-chips" aria-label="Compagnies possibles"><small>Compagnies possibles :</small>{companies.map((x) => <i key={x}>🚌 {x.replace(/\s*\(.*\)$/, '')}</i>)}</div>}</div>}
        <div className="ik-pay"><b>💵 Paiement</b><span>Espèces à la réception{payWays.length ? ', ou ' + payWays.join(', ') + ' après l’appel' : ''}.</span></div>
        <div className="ck-fld"><span className="ck-lbl">🕐 Quand pouvons-nous vous appeler ?</span>
          <div className="ck-slots">{SLOTS.map(([k, l]) => <button key={k} type="button" aria-pressed={slot === k} className={'c2' + (slot === k ? ' on' : '')} onClick={() => setSlot(k)}>{l}</button>)}</div></div>
      </section>}

      {step === 2 && <section className="ck-step">
        <h3>Vérifiez et confirmez</h3>
        <div className="ck-recap">
          <div className="ln"><span>{qty} × {product.name}{product.options?.length > 1 ? ' (' + opt + ')' : ''}</span><b>{money(items, cur)}</b></div>
          <div className="ln"><span>Livraison · {where === 'in' ? mk.city : town}</span><b>{where === 'out' ? 'Transfert : donné à l’appel' : kmOn ? (fee != null ? money(fee, cur) : 'Donnée à l’appel') : 'Gratuite 🎁'}</b></div>
          <div className="who"><span>👤 {name} · 📞 {parsed ? parsed.formatInternational() : '—'}</span><span>📍 {spot}</span>
            <button type="button" className="link" onClick={() => go(1)}>✏️ Modifier</button></div>
          <div className="tot"><span>{where === 'out' ? 'Total produits, + transfert à payer à l’arrivée' : 'Total à payer à la livraison'}</span><b>{money(total, cur)}</b></div>
        </div>
        <div className="ck-warn" role="note"><b>⚠️ Commande sérieuse uniquement</b>Répondez à notre appel et ayez le montant prêt.</div>
        <label className={'ck-ready' + (ready ? ' on' : '') + (errs.ready ? ' bad' : '')}><input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} /><span>✅ J’ai compris. Je suis disponible pour recevoir mon colis et payer à la réception.</span></label>
        {errs.ready && <p className="err">{errs.ready}</p>}
        {serverErr && <p className="err" role="alert">{serverErr}</p>}
        <p className="legal">En validant, vous acceptez les <Link href={B + '/conditions'}>conditions de vente</Link> et la <Link href={B + '/confidentialite'}>politique de confidentialité</Link>.</p>
      </section>}

      <div className="ck-dock">
        <div className="row"><span>{qty} pièce{qty > 1 ? 's' : ''} · {where === 'out' ? '+ transfert' : kmOn ? (fee != null ? 'livraison ' + money(fee, cur) : '+ livraison') : 'livraison gratuite'}</span><b>{money(total, cur)}</b></div>
        <div className="btns">
          {step > 0 && <button type="button" className="back" aria-label="Retour" onClick={() => go(step - 1)}>←</button>}
          {step < 2 ? <button type="button" className="go" onClick={() => go(step + 1)}>{step === 0 ? 'Continuer →' : 'Vérifier ma commande →'}</button>
            : <button type="button" className="go final" disabled={busy} onClick={submit}>{busy ? 'Envoi…' : 'Confirmer ma commande'}</button>}
        </div>
      </div>
    </div>
  );
}
