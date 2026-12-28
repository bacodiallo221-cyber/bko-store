'use client';
// Leviers de conversion HONNÊTES pour la page de vente : uniquement des informations vraies.
import { prochaineLivraison } from '@/lib/livraison';
import { I } from '@/lib/icons';
import { useEffect, useRef, useState } from 'react';
import { pub } from '@/lib/env';
import { fmt } from '@/lib/format';

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return 'il y a ' + Math.max(1, m) + ' min';
  const h = Math.round(m / 60); return h < 24 ? 'il y a ' + h + ' h' : 'hier';
};

// Vraies commandes : « 12 commandes cette semaine » et « dernière commande il y a 2 h · Bamako ». Rien si trop peu.
export function SocialProof({ productId }: { productId: string }) {
  const [s, setS] = useState<any>(null);
  useEffect(() => { pub('product_social', { p_product: productId }).then(({ data }) => setS(data || null), () => {}); }, [productId]);
  if (!s) return null;
  const week = Number(s.week) || 0; const recent = s.last_at && Date.now() - new Date(s.last_at).getTime() < 48 * 3600e3;
  if (week < 3 && !recent) return null;
  return <div className="cv-social" role="status">
    {week >= 3 && <span><i className="cv-fire" aria-hidden="true">{I.flame}</i><b>{week} commandes</b> cette semaine</span>}
    {recent && <span><i className="cv-dot" aria-hidden="true" />Dernière commande {ago(s.last_at)}{s.last_city ? ' · ' + s.last_city : ''}</span>}
  </div>;
}

// Date de livraison estimée + heure limite réelle du livreur (réglée par le vendeur). Rien d'inventé.
export function DeliveryEta({ promise, city, cutoff }: { promise?: string | null; city?: string | null; cutoff?: number | null }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  if (!now) return null;
  const p = String(promise || 'moins de 24 h');
  let days = /48/.test(p) ? 2 : /72|3 ?j/.test(p) ? 3 : /24|demain|1 ?j/.test(p) ? 1 : /même jour|aujourd/.test(p) ? 0 : null;
  if (days == null) return null;
  let left = 0;
  // Avec une heure limite : commandé avant = livré le jour même, commandé après = le lendemain (règle du vendeur).
  if (cutoff != null && days === 1) days = 0;
  if (cutoff != null) { const c = new Date(now); c.setHours(cutoff, 0, 0, 0); if (now >= c) days += 1; else left = Math.floor((c.getTime() - now.getTime()) / 1000); }
  const d = new Date(now); d.setDate(d.getDate() + days);
  const full = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const when = days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : full;
  const hh = String(Math.floor(left / 3600)).padStart(2, '0'), mm = String(Math.floor((left % 3600) / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
  return <div className={'cv-eta' + (left ? ' cut' : '')}>
    {left > 0 && left < 12 * 3600 ? <><span aria-hidden="true">{I.alarmClock}</span> Commandez dans <b className="cv-t">{hh}:{mm}:{ss}</b> pour être livré <b>{when}</b>{city ? ' à ' + city : ''}</>
      : <><span aria-hidden="true">{I.truck}</span> Commandez maintenant, livré <b>{days <= 1 ? when + ' (' + full + ')' : full}</b>{city ? ' à ' + city : ''}</>}
  </div>;
}

// Heure de Bamako = GMT. Avant l'heure limite : livré aujourd'hui. Après : livré demain, ou lundi si demain est un dimanche. Tout repart seul chaque jour.
function useJour(cutoff: number) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (now === null) return null;
  const { days, date, quand } = prochaineLivraison(now, cutoff); const c = new Date(date); c.setUTCHours(cutoff, 0, 0, 0);
  return { today: days === 0, date, quand, s: Math.max(0, Math.floor((c.getTime() - now) / 1000)) };
}
// « Livré dès aujourd'hui » ou « Livré dès demain », juste à toute heure. Avant le chargement : une phrase toujours vraie.
export function LivreQuand({ cutoff }: { cutoff: number }) {
  const j = useJour(cutoff);
  return <>{!j ? 'Livré le jour même' : j.today ? 'Livré dès aujourd’hui' : 'Livré dès ' + j.quand + ' avant ' + cutoff + ' h'}</>;
}
// Bandeau court : la promesse et les chiffres qui basculent. La place est laissée aux offres.
export function DayTimer({ cutoff, city }: { cutoff: number; city: string }) {
  const j = useJour(cutoff);
  if (!j) return <div className="dt" aria-hidden="true" />;
  const z = (n: number) => String(n).padStart(2, '0'); const { today, s } = j;
  // Après l'heure limite, plus de compte à rebours : le client voit la date où il est livré.
  if (!today) { const d = j.date; const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('fr-FR', { ...o, timeZone: 'UTC' });
    return <div className="dt nuit">
      <p className="dt-t">Livré dès {j.quand}<br />avant {cutoff} h</p>
      <p className="dt-d"><small>{f({ weekday: 'long' })}</small><b>{f({ day: 'numeric' })}</b><small>{f({ month: 'long' })}</small></p>
      <p className="dt-s"><span aria-hidden="true">{I.truck}</span><span>Commandez maintenant, livraison à {city}</span></p>
    </div>; }
  return <div className={'dt' + (s < 3600 ? ' hot' : '')}>
    <p className="dt-t">Livré dès<br />aujourd’hui</p>
    <div className="dt-n" role="timer" aria-live="off" aria-label={'Il vous reste ' + Math.floor(s / 3600) + ' heures et ' + Math.floor((s % 3600) / 60) + ' minutes pour être livré aujourd’hui'}>
      <em aria-hidden="true">Il vous reste</em>
      {([[Math.floor(s / 3600), 'heures'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 'sec']] as [number, string][]).map(([n, l]) => <span key={l} aria-hidden="true"><i>{z(n).split('').map((d, k) => <b key={k + d}>{d}</b>)}</i><small>{l}</small></span>)}</div>
    <p className="dt-s"><span aria-hidden="true">{I.truck}</span><span>Commandez avant <b>{cutoff} h</b>, livraison à {city}</span></p>
    <i className="dt-b" aria-hidden="true"><i style={{ transform: 'scaleX(' + Math.min(1, s / 86400).toFixed(4) + ')' }} /></i>
  </div>;
}

// Le client a commencé à remplir le formulaire puis s'apprête à partir : un rappel, une seule fois.
export function ExitNudge({ price, offer }: { price: string; offer?: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let started = false, shown = false;
    try { shown = sessionStorage.getItem('zv-nudge') === '1'; } catch {}
    const f = document.getElementById('commander');
    const onInput = () => { started = true; };
    f?.addEventListener('input', onInput);
    const fire = () => { if (shown || !started || document.querySelector('.ck-done')) return; shown = true; try { sessionStorage.setItem('zv-nudge', '1'); } catch {} setOpen(true); };
    const onLeave = (e: MouseEvent) => { if (e.clientY <= 4) fire(); };
    const onHide = () => { if (document.visibilityState === 'hidden') { /* au retour sur la page */ const back = () => { if (document.visibilityState === 'visible') { fire(); document.removeEventListener('visibilitychange', back); } }; document.addEventListener('visibilitychange', back); } };
    document.addEventListener('mouseleave', onLeave); document.addEventListener('visibilitychange', onHide);
    return () => { f?.removeEventListener('input', onInput); document.removeEventListener('mouseleave', onLeave); document.removeEventListener('visibilitychange', onHide); };
  }, []);
  if (!open) return null;
  return <div className="cv-nudge" role="dialog" aria-modal="true" aria-label="Votre commande n’est pas terminée" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
    <div className="cv-nudge-box">
      {offer ? <><div className="cv-gift" aria-hidden="true">{I.gift}</div><b>Attendez ! −{offer.toLocaleString('fr-FR')} F pour vous</b>
        <p>Finissez votre commande maintenant : on retire <b>{offer.toLocaleString('fr-FR')} F</b> de votre total. Vous payez toujours à la livraison, après avoir vu votre colis.</p>
        <a href="#commander" className="lp-cta-big" onClick={() => { try { sessionStorage.setItem('zv-exit', '1'); } catch {} setOpen(false); }}>Profiter de l’offre</a></>
      : <><b>Votre commande n’est pas terminée</b>
        <p>Il ne reste qu’une étape. Vous payez <b>{price}</b> seulement à la livraison, après avoir vu votre colis : aucun risque.</p>
        <a href="#commander" className="lp-cta-big" onClick={() => setOpen(false)}>Terminer ma commande</a></>}
      <button type="button" className="cv-later" onClick={() => setOpen(false)}>Plus tard</button>
    </div>
  </div>;
}


// Petites notifications des VRAIES dernières commandes (prénom, ville, il y a combien). Rien si pas de commande récente.
export function LiveToasts({ slug }: { slug: string }) {
  const [list, setList] = useState<any[]>([]); const [i, setI] = useState(-1);
  useEffect(() => { pub('recent_orders', { p_slug: slug }).then(({ data }) => setList(Array.isArray(data) ? data.filter((x: any) => x.first_name) : []), () => {}); }, [slug]);
  useEffect(() => {
    if (!list.length) return;
    let k = 0; const show = () => { setI(k % list.length); k++; setTimeout(() => setI(-1), 5500); };
    const first = setTimeout(show, 7000); const t = setInterval(show, 19000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [list]);
  if (i < 0 || !list[i]) return null;
  const x = list[i];
  return <div className="cv-toast" role="status" aria-live="polite" key={i}>
    <span className="cv-toast-ic" aria-hidden="true">{I.shoppingBag}</span>
    <div><b>{x.first_name}{x.city ? ' à ' + x.city : ''} a commandé</b><span>{x.product ? x.product + ' · ' : ''}{ago(x.at)}</span></div>
  </div>;
}

// Visiteurs réels sur ce produit en ce moment (présence en direct). S'affiche à partir de 3.
export function Viewers({ productId }: { productId: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    // Compteur en direct : chargé après la page, pour ne jamais la ralentir.
    let stop = () => {}; let off = false;
    const w = setTimeout(async () => {
      const { sb } = await import('@/lib/supabase'); if (off) return; const me = Math.random().toString(36).slice(2);
      const ch = sb().channel('pv:' + productId, { config: { presence: { key: me } } });
      ch.on('presence', { event: 'sync' }, () => setN(Object.keys(ch.presenceState()).length))
        .subscribe((st: string) => { if (st === 'SUBSCRIBED') ch.track({ at: Date.now() }); });
      stop = () => sb().removeChannel(ch);
    }, 6000);
    return () => { off = true; clearTimeout(w); stop(); };
  }, [productId]);
  if (n < 3) return null;
  return <span className="cv-live"><i className="cv-dot" aria-hidden="true" /><b>{n}</b> personnes regardent ce produit</span>;
}

// Prix qui « défile » jusqu'à sa valeur à l'affichage.
export function AnimatedPrice({ value, cur, from }: { value: number; cur?: string; from?: number | null }) {
  const a = from && from > value ? from : value;
  const [v, setV] = useState(value);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(); let r = 0;
    const f = (t: number) => { const k = Math.min(1, (t - t0) / 900); setV(k < 1 ? Math.round((a + (value - a) * (1 - Math.pow(1 - k, 3))) / 100) * 100 : value); if (k < 1) r = requestAnimationFrame(f); };
    r = requestAnimationFrame(f); return () => cancelAnimationFrame(r);
  }, [value, a]);
  return <>{fmt(v, cur)}</>;
}

// Avant / après à faire glisser (2 vraies photos du vendeur).
export function BeforeAfter({ before, after, caption }: { before: string; after: string; caption?: string }) {
  const [p, setP] = useState(50); const [drag, setDrag] = useState(false);
  const mv = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setP(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))); };
  return <figure className="cv-ba-w">
    <div className="cv-ba" onPointerDown={(e) => { setDrag(true); e.currentTarget.setPointerCapture(e.pointerId); mv(e); }} onPointerMove={(e) => drag && mv(e)} onPointerUp={() => setDrag(false)}
      role="slider" aria-label="Comparer avant et après" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)} tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') setP((x) => Math.max(0, x - 5)); if (e.key === 'ArrowRight') setP((x) => Math.min(100, x + 5)); }}>
      <img src={before} alt="Avant" draggable={false} /><img src={after} alt="Après" draggable={false} style={{ clipPath: 'inset(0 0 0 ' + p + '%)' }} />
      <span className="cv-ba-l">Avant</span><span className="cv-ba-r">Après</span><i style={{ left: p + '%' }} aria-hidden="true" />
    </div>{caption && <figcaption>{caption}</figcaption>}
  </figure>;
}

// Bouton WhatsApp flottant, discret : apparaît après 20 s, se cache pendant que le client remplit le formulaire.
export function WaFloat({ phone, product }: { phone: string; product: string }) {
  const [on, setOn] = useState(false); const [bub, setBub] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOn(true), 20000); const b = setTimeout(() => setBub(true), 23000); const c = setTimeout(() => setBub(false), 31000);
    const f = document.getElementById('commander'); const inF = () => setBusy(true); const outF = () => setBusy(false);
    f?.addEventListener('focusin', inF); f?.addEventListener('focusout', outF);
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(c); f?.removeEventListener('focusin', inF); f?.removeEventListener('focusout', outF); };
  }, []);
  const d = String(phone || '').replace(/\D/g, ''); if (!d || !on || busy) return null;
  const href = 'https://wa.me/' + (d.length === 8 ? '223' + d : d) + '?text=' + encodeURIComponent('Bonjour, j’ai une question sur « ' + product + ' ».');
  return <>{bub && <a className="cv-wa-b" href={href} target="_blank" rel="noopener">Une question sur ce produit ?</a>}
    <a className="cv-wa" href={href} target="_blank" rel="noopener" aria-label="Poser une question sur WhatsApp"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.5 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8s.7-2 .9-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg></a></>;
}

// Barre de commande fixe en bas (mobile) : photo, nom, prix, bouton. Apparaît quand le formulaire n'est plus visible.
export function StickyBar({ image, name, price }: { image?: string | null; name: string; price: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const f = document.getElementById('commander'); if (!f) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting), { threshold: 0 });
    io.observe(f); return () => io.disconnect();
  }, []);
  if (!show) return null;
  return <div className="cv-bar">{image && <img src={image} alt="" />}<div><b>{name}</b><span>{price} à la livraison</span></div><a href="#commander">Commander</a></div>;
}

// Grandes tuiles d'offres : la quantité touchée est choisie dans le bloc de commande.
export function OfferTiles({ tiles }: { tiles: { q: number; price: string; note: string; hot: boolean }[] }) {
  return <div className="ot">{tiles.map((t) => <button type="button" key={t.q} className={t.hot ? 'hot' : ''} onClick={() => { window.dispatchEvent(new CustomEvent('zv-qty', { detail: t.q })); document.getElementById('commander')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }}>
    <span className="ot-q">{t.q}</span><span className="ot-t"><b>{t.price}</b><small>{t.note}</small></span>{t.hot && <em>Meilleure offre</em>}</button>)}</div>;
}
// Montant qui roule vers sa nouvelle valeur quand le client change d'offre.
export function RollNum({ value }: { value: number }) {
  const [v, setV] = useState(value); const at = useRef(value);
  useEffect(() => {
    const a = at.current; if (a === value || matchMedia('(prefers-reduced-motion: reduce)').matches) { at.current = value; setV(value); return; }
    const t0 = performance.now(); let r = 0; const f = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 380)); const x = k < 1 ? Math.round((a + (value - a) * (1 - Math.pow(1 - k, 3))) / 100) * 100 : value; at.current = x; setV(x); if (k < 1) r = requestAnimationFrame(f); };
    r = requestAnimationFrame(f); return () => cancelAnimationFrame(r);
  }, [value]);
  return <>{fmt(v)}</>;
}
