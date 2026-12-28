'use client';
import { areaCourse } from '@/lib/fees';
import { I } from '@/lib/icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EditOrder from '@/components/EditOrder';
import TelegramSound from '@/components/TelegramSound';
import OrderAlarm, { TestAlert, orderAlarm } from '@/components/OrderAlarm';
import { contractText } from '@/lib/contract';
import { pushState, enablePush, refreshPush, pushHelp, type PushState } from '@/lib/push';
import InstallBar from '@/components/InstallBar';
import { country, guide, curShort, mergeGuide } from '@/lib/countries';
import { sb } from '@/lib/supabase';
import { num } from '@/lib/format';
import { fmtPhone, waLink, smsLink, telHref, waAny, showPhone } from '@/lib/phone';
import { uploadFile } from './admin/ui';
import { METHODS, methodLabel, accountText, addWorkdays, frDate } from '@/lib/payout';

// Application du livreur : connexion par numéro + code, clients à appeler, colis à livrer, envois par car.
// Le livreur ne voit que ce que la boutique lui confie. Le numéro d'un client disparaît quand la course est terminée.

type Me = { id: string; shop_id: string; name: string; phone: string; area: string | null; shop: string; slug: string; logo: string | null; accent: string | null; shop_phone: string | null; pay_orange?: string[]; pay_wave?: string[]; boss_phones?: string[]; kind?: 'livreur' | 'closeur' | 'agence'; services?: string[]; closers_on?: boolean; country?: string; home?: boolean; cash_mode?: boolean; position_required?: boolean; receipts?: boolean; guide?: any; currency?: string; city?: string | null; district?: string | null; also_closer?: boolean; closer_rate?: number; address?: string | null; contract_version?: number; contract_extra?: string | null; contract_ok?: boolean; contract_at?: string | null };
type Call = { order_id: string; number: number; customer_name: string; customer_phone: string; city: string; zone_label: string; landmark: string; items: { name: string; option: string; quantity: number }[] | null; amount: number; status: string; call_attempts: number; scheduled_for: string | null; by_bus: boolean; created_at: string };
type Del = { order_id: string; number: number; customer_name: string; customer_phone: string | null; city: string; zone_label: string; landmark: string; items: { name: string; option: string; quantity: number }[] | null; amount_due: number; status: string; is_new: boolean; unreachable_count: number; created_at: string; by_bus: boolean; depot_company: string | null; depot_label: string | null; depot_lat: number | null; depot_lng: number | null; at_depot: boolean; handed: boolean; earning: number; course: number; bus_fee_paid: number | null; has_receipt: boolean; closed_at: string | null; bus_fee_after?: boolean; order_amount?: number; scheduled_for?: string | null; bus_place?: string | null };

const ERR: Record<string, string> = {
  POS_DENIED: 'Autorisez la position pour vous connecter.', POS_FAILED: 'Position introuvable : activez la localisation (GPS) du téléphone, puis réessayez.', POSITION_REQUIRED: 'Partagez votre position pour continuer.',
  INVITE_INVALID: 'Numéro ou code incorrect, ou code expiré. Seuls les membres ajoutés par la boutique peuvent se connecter.',
  WRONG_KIND: 'Ce numéro n’est pas enregistré avec ce rôle. Touchez l’autre rôle (Livreur ou Closeur) en haut.',
  PHONE_BANNED: 'Ce numéro a été bloqué par le propriétaire de l’application. Contactez la boutique.',
  NOT_CLOSER: 'L’espace closeur n’est pas activé par la boutique.', PROFILE_REQUIRED: 'Remplissez d’abord vos infos de paiement.', ALREADY_PENDING: 'Une demande est déjà en attente.', MONTH_LIMIT: 'Déjà 2 demandes ce mois-ci : la boutique vous paiera en fin de mois.', NOTHING_TO_PAY: 'Rien à recevoir pour le moment.', BAD_EMAIL: 'Adresse e-mail invalide.', BAD_ACCOUNT: 'Numéro ou compte invalide.', NAME_REQUIRED: 'Indiquez le nom du titulaire du compte.', BAD_METHOD: 'Choisissez un moyen de paiement.', BAD_DISCOUNT: 'Réduction par paliers de 500 F.', DISCOUNT_TOO_HIGH: 'Réduction trop forte pour cette commande. Demandez au responsable.', NOT_YOUR_ORDER: 'Cette commande n’est plus dans votre liste. Actualisez.',
  DRIVER_NOT_ACTIVE: 'Ce livreur n’est pas encore connecté à l’application.', DRIVER_NOT_ALLOWED: 'Ce livreur n’est pas autorisé pour ces produits.',
  NOT_YOUR_CALL: 'Ce client n’est plus dans votre liste. Actualisez.', NOT_YOUR_DELIVERY: 'Ce colis n’est plus dans votre liste. Actualisez.',
  COMPANY_REQUIRED: 'Choisissez la compagnie ou le moyen d’envoi.', PLACE_REQUIRED: 'Indiquez le quartier où vous avez déposé le colis.', NOT_EDITABLE: 'Cette commande ne peut plus être modifiée.',
  TICKET_REQUIRED: 'Entrez le numéro du ticket du car.', FEE_REQUIRED: 'Entrez le montant payé à la compagnie.', REASON_REQUIRED: 'Choisissez ce qui s’est passé.', ALREADY_TODAY: 'Déjà noté aujourd’hui pour ce colis.', BAD_DATE: 'Choisissez une date et une heure.', BUS_ORDER: 'Pour un envoi par car, la boutique confirme le retrait à l’arrivée.',
};
const msg = (e: any) => { const t = String(e?.message || e || ''); const k = Object.keys(ERR).find((x) => t.includes(x)); if (k) return ERR[k]; if (/anonymous/i.test(t)) return 'La connexion des livreurs n’est pas encore activée par la boutique.'; if (/fetch|network/i.test(t)) return 'Pas de connexion internet. Réessayez.'; return 'Une erreur est survenue. Réessayez.'; };
const items = (l: Call['items']) => (l || []).map((i) => (i.quantity > 1 ? i.quantity + ' × ' : '') + i.name + (i.option && i.option !== 'Standard' ? ' (' + i.option + ')' : '')).join(', ');
const hm = (t: string) => new Date(t).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const first = (n: string) => (n || '').trim().split(/\s+/)[0];
const maps = (q: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

// Fiche du membre gardée sur son téléphone (jamais les commandes ni les clients) : l'app s'ouvre sans attendre le réseau.
const remembered = (uid?: string): Me | null => { try { const x = JSON.parse(localStorage.getItem('lv-me') || 'null'); return x && x.uid === uid && x.me?.contract_ok !== false ? x.me : null; } catch { return null; } };
const forget = () => { try { localStorage.removeItem('lv-me'); localStorage.removeItem('lv-pos'); } catch {} };
let early: { at: number; p: Promise<any[]> } | null = null;

export default function DriverApp() {
  const [state, setState] = useState<'load' | 'login' | 'owner' | 'app' | 'slow'>('load');
  const [me, setMe] = useState<Me | null>(null);
  const boot = useCallback(async () => {
    const { data: { session } } = await sb().auth.getSession();
    if (!session) { forget(); return setState('login'); }
    // Écran immédiat avec sa dernière fiche (sans données de clients), et les listes partent en même temps que la vérification.
    const mem = remembered(session.user?.id); if (mem) { setMe((v) => v || mem); setState((v) => (v === 'load' ? 'app' : v)); }
    if (mem?.kind !== 'closeur') early = { at: Date.now(), p: Promise.all([sb().rpc('driver_calls'), sb().rpc('driver_deliveries'), sb().rpc('driver_delegations'), sb().rpc('driver_errands_list')]) };
    // Réseau lent à l'ouverture : on réessaie, on ne redemande jamais le code pour ça.
    // Rien après 8 secondes : on le dit, pendant que l'app continue d'essayer toute seule.
    const late = setTimeout(() => setState((v) => (v === 'load' ? 'slow' : v)), 8000);
    let data: any = null, error: any = null;
    for (let i = 0; i < 4; i++) { const r = await sb().rpc('driver_me'); data = r.data; error = r.error; if (data || !error) break; await new Promise((ok) => setTimeout(ok, 1200 * (i + 1))); }
    clearTimeout(late);
    if (data) { setMe(data); setState('app'); try { localStorage.setItem('lv-me', JSON.stringify({ uid: session.user?.id, me: data })); } catch {} return; }
    if (error) { if (!mem) setState('slow'); return; }
    forget();
    setState(session.user?.is_anonymous ? 'login' : 'owner');
  }, []);
  useEffect(() => { boot(); }, [boot]);
  // Réseau revenu : l'app se rouvre toute seule.
  useEffect(() => { if (state !== 'slow') return; const go = () => { boot(); }; const t = setInterval(go, 10000); window.addEventListener('online', go); return () => { clearInterval(t); window.removeEventListener('online', go); }; }, [state, boot]);
  if (state === 'load') return <div className="lv lv-center" role="status" aria-label="Ouverture en cours"><i className="lv-spin" /></div>;
  if (state === 'slow') return <div className="lv lv-center"><div className="lv-card lv-narrow"><h1>Connexion internet faible</h1><p className="lv-mute">Vous êtes toujours connecté. L’application réessaie toute seule.</p><button type="button" className="lv-btn ink" onClick={() => { setState('load'); boot(); }}>Réessayer</button></div></div>;
  if (state === 'owner') return <div className="lv lv-center"><div className="lv-card lv-narrow"><h1>Espace livreur</h1><p className="lv-mute">Ce téléphone est connecté comme vendeur. Ouvrez cette page sur le téléphone du livreur.</p><a className="lv-btn ink" href="/admin">Aller à l’espace vendeur</a><button type="button" className="lv-btn ghost" onClick={async () => { await sb().auth.signOut(); setState('login'); }}>Se déconnecter et entrer comme livreur</button></div></div>;
  if (state === 'login') return <Login onDone={boot} />;
  const out = async () => { forget(); await sb().auth.signOut(); setMe(null); setState('login'); };
  // Contrat d'engagement : à accepter avant tout (première ouverture, ou après une modification par la boutique).
  if (me!.contract_ok === false) return <ContractGate me={me!} onDone={boot} onOut={out} />;
  const app = me!.kind === 'closeur' ? <CloserHome me={me!} onOut={out} /> : <Home me={me!} onOut={out} />;
  // Position obligatoire seulement au Mali (pays de la boutique).
  const body = <>{app}<OrderAlarm onOpen={() => window.dispatchEvent(new Event('zelvo-refresh'))} onNew={() => window.dispatchEvent(new Event('zelvo-refresh'))} /></>;
  return me!.position_required === false ? body : <LocGate onOut={out}>{body}</LocGate>;
}

// Alertes « Nouvelle commande » même quand l'app est fermée ou le téléphone verrouillé.
function PushBar() {
  const [st, setSt] = useState<PushState | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { refreshPush().then(() => pushState()).then(setSt); }, []);
  if (st === 'on') return <div className="lv-test"><TestAlert className="lv-btn ghost" /><TelegramSound cls="lv-btn ghost" /></div>;
  if (!st || st === 'no-key') return null;
  return <div className="lv-card lv-push">
    <b>{I.bell} Recevoir les commandes même app fermée</b>
    <span className="lv-mute">Sans ça, vous n’entendez la sonnerie que si l’app est ouverte à l’écran.</span>
    {(st === 'off') && <button type="button" className="lv-btn ink" disabled={busy} onClick={async () => { setBusy(true); setErr(''); try { const r = await enablePush(); setSt(r); if (r !== 'on') setErr(pushHelp(r)); } catch (e) { setErr('Activation impossible. Réessayez.'); } setBusy(false); }}>{busy ? '…' : 'Activer les alertes'}</button>}
    {(st !== 'off' || err) && <p className="lv-mute sm">{err || pushHelp(st)}</p>}
  <TelegramSound cls="lv-btn ghost" /></div>;
}

function ContractGate({ me, onDone, onOut }: { me: Me; onDone: () => void; onOut: () => void }) {
  const body = contractText({ shop: me.shop, address: me.address, name: me.name, phone: showPhone(me.phone), kind: me.kind, also_closer: me.also_closer, country: me.country, closer_rate: me.closer_rate, extra: me.contract_extra, version: me.contract_version });
  const [read, setRead] = useState(false); const [ok, setOk] = useState(false); const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function accept() {
    setErr('');
    if (!ok) return setErr('Cochez « J’ai lu et j’accepte ».');
    if (name.trim().length < 2) return setErr('Tapez votre nom complet pour signer.');
    setBusy(true);
    const pos: any = await getPos().catch(() => null);
    const { error } = await sb().rpc('member_accept_contract', { p_version: me.contract_version, p_name: name.trim(), p_body: body, p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null });
    setBusy(false);
    if (error) { if (String(error.message).includes('CONTRACT_CHANGED')) { onDone(); return; } return setErr(msg(error)); }
    onDone();
  }
  return <div className="lv lv-center"><div className="lv-card lv-narrow lv-contract">
    <span className="lv-mute sm">{me.shop} · {me.contract_at ? 'Le contrat a été modifié par la boutique' : 'Avant de commencer'}</span>
    <h1>Votre engagement</h1>
    <p className="lv-mute">2 minutes de lecture : votre travail, votre paie et les règles.</p>
    <div className="lv-ctext" tabIndex={0} onScroll={(e) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight >= t.scrollHeight - 24) setRead(true); }}>{body}</div>
    {!read && <p className="lv-mute sm">↓ Faites défiler jusqu’en bas pour continuer.</p>}
    <label className="lv-cok"><input type="checkbox" checked={ok} disabled={!read} onChange={(e) => setOk(e.target.checked)} /> J’ai lu, compris et j’accepte cet engagement.</label>
    <label className="lv-mute sm" htmlFor="ct-n">Votre nom complet (vaut signature)</label>
    <input id="ct-n" className="lv-in" value={name} onChange={(e) => setName(e.target.value)} placeholder={me.name} autoComplete="name" disabled={!read} />
    {err && <p className="lv-err">{err}</p>}
    <button type="button" className="lv-btn ink" disabled={busy || !read} onClick={accept}>{busy ? '…' : 'J’accepte et je m’engage'}</button>
    <button type="button" className="lv-btn ghost" onClick={onOut}>Je refuse (se déconnecter)</button>
  </div></div>;
}

function Login({ onDone }: { onDone: () => void }) {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [kind, setKind] = useState<'livreur' | 'closeur' | 'agence'>(() => { try { const r = new URLSearchParams(location.search).get('r'); if (r === 'livreur' || r === 'closeur' || r === 'agence') return r; const k = localStorage.getItem('lv-kind'); return k === 'closeur' || k === 'agence' ? k : 'livreur'; } catch { return 'livreur'; } });
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const raw = phone.trim().replace(/[\s.()\/-]/g, ''); const digits = raw.replace(/\D/g, '');
    const foreign = /^(\+|00)/.test(raw) && !/^(\+|00)223/.test(raw);
    const p = foreign ? '+' + digits.replace(/^00/, '') : digits.slice(-8); const c = code.replace(/\D/g, '');
    if (!foreign && p.length !== 8) return setErr('Entrez votre numéro à 8 chiffres (hors du Mali : avec l’indicatif, ex. +221…).');
    if (c.length !== 6) return setErr('Entrez le code à 6 chiffres reçu sur WhatsApp.');
    setBusy(true);
    try {
      // Position obligatoire pour se connecter.
      // Hors du Mali, la position est facultative.
      const pos: any = await getPos().catch((e) => { if (foreign) return null; throw new Error(e === 'denied' ? 'POS_DENIED' : 'POS_FAILED'); });
      const { data: { session } } = await sb().auth.getSession();
      if (!session) { const { error } = await sb().auth.signInAnonymously(); if (error) throw error; }
      const { error } = await sb().rpc('accept_invite', { p_shop_slug: null, p_phone: p, p_code: c, p_kind: kind, p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null });
      try { localStorage.setItem('lv-kind', kind); } catch { /* facultatif */ }
      if (error) throw error;
      onDone();
    } catch (e) { setErr(msg(e)); setBusy(false); }
  }
  return (
    <div className="lv lv-center">
      <form className="lv-card lv-narrow lv-login" onSubmit={go}>
        <span className="lv-badge">Espace équipe</span>
        <h1>Connexion</h1>
        <p className="lv-mute">Votre rôle, votre numéro et le code à 6 chiffres de la boutique. Une seule fois.</p>
        <div className="lv-roles" role="radiogroup" aria-label="Je suis">
          <a role="radio" aria-checked="false" href="/connexion?vendeur=1"><span>{I.store}</span>Vendeur</a>
          {(['livreur', 'closeur', 'agence'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setErr(''); }}><span>{k === 'livreur' ? I.bike : k === 'closeur' ? I.phone : I.building2}</span>{k === 'livreur' ? 'Livreur' : k === 'closeur' ? 'Closeur' : 'Agence'}</button>)}
        </div>
        <label className="lv-f"><span>Votre numéro</span><div className="lv-ph"><em>+223</em><input id="lv-phone" inputMode="tel" autoComplete="tel" placeholder="76 45 12 30" value={phone} onChange={(e) => setPhone(e.target.value)} /></div></label>
        <label className="lv-f"><span>Code</span><input id="lv-code" className="lv-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000 000" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {err && <p className="lv-err" role="alert">{err}</p>}
        <button type="submit" className="lv-btn acc big" disabled={busy}>{busy ? <i className="lv-spin" /> : 'Se connecter'}</button>
        <p className="lv-mute sm">{I.mapPin} La connexion demande votre position : acceptez quand le téléphone la demande.</p>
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
  const seen = useRef<Set<string> | null>(null);
  const [cp, setCp] = useState<Record<string, { call_pay: number; counted: boolean }>>({});
  const [net, setNet] = useState(false); const [paye, setPaye] = useState<Paye | null>(null); const [mine, setMine] = useState<any[]>([]); const paid = !(me.cash_mode || me.kind === 'agence') && me.home !== false;
  const [px, setPx] = useState<{ base: number; areas: any[] } | null>(null);
  useEffect(() => { if (paid) sb().rpc('driver_prices').then(({ data }: any) => setPx(data || null), () => {}); }, [paid]);
  const load = useCallback(async () => {
    sb().rpc('driver_my_stock').then(({ data }: any) => setMine(data || []));
    const go = early && Date.now() - early.at < 8000 ? early.p : Promise.all([sb().rpc('driver_calls'), sb().rpc('driver_deliveries'), sb().rpc('driver_delegations'), sb().rpc('driver_errands_list')]); early = null;
    const pay = sb().rpc('driver_gains', { p_from: day(0), p_to: day(0) }); const [a, b, g, e] = await go;
    pay.then(({ data }: any) => data && setPaye(data), () => {});
    if (!e.error) setErrs(e.data || []);
    if (!a.error) {
      // Nouvelle commande à appeler : son + vibration (le livreur-closeur doit rappeler vite).
      const ids = (a.data || []).map((x: any) => x.order_id);
      if (seen.current && ids.some((id: string) => !seen.current!.has(id))) { const x = (a.data || []).find((y: any) => !seen.current!.has(y.order_id)); orderAlarm({ n: x?.number, title: 'Nouvelle commande à appeler', body: x ? 'n° ' + x.number + ' · ' + first(x.customer_name) : '' }); }
      seen.current = new Set(ids);
      setCalls(a.data || []);
    }
    if (!b.error) {
      setDels(b.data || []);
      // Livreur-closeur : sa commission d'appel sur chaque commande qu'il a confirmée.
      const ids = (b.data || []).map((x: any) => x.order_id);
      if (ids.length) { const r = await sb().rpc('driver_call_pay', { p_orders: ids }); if (!r.error) setCp(Object.fromEntries((r.data || []).map((x: any) => [x.order_id, x]))); }
    }
    if (!g.error) setDg(Object.fromEntries((g.data || []).map((x: any) => [x.order_id, x])));
    setNet(!!(a.error && b.error)); if (a.error || b.error) say(msg(b.error || a.error));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); const f = () => document.visibilityState === 'visible' && load(); const g = () => load(); document.addEventListener('visibilitychange', f); window.addEventListener('zelvo-refresh', g); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); window.removeEventListener('zelvo-refresh', g); }; }, [load]);
  useEffect(() => { if (me.accent) document.documentElement.style.setProperty('--lv-acc', me.accent); }, [me.accent]);

  const open = (d: Del) => (d.status === 'en_route' || d.status === 'confirmee') && !d.handed;
  const active = (dels || []).filter(open);
  const done = (dels || []).filter((d) => !open(d));
  const will = active.reduce((a, d) => a + (d.course || 0) + (cp[d.order_id]?.call_pay || 0), 0);
  const toGive = paye ? paye.cash : done.filter((d) => d.status === 'livree' && !d.by_bus).reduce((a, d) => a + d.amount_due, 0);
  const isToday = (t: string | null) => !!t && new Date(t).toDateString() === new Date().toDateString();
  const todayDone = done.filter((d) => isToday(d.closed_at));
  const errDone = errs.filter((x) => x.status === 'fait' && isToday(x.done_at));
  const auj = (paye?.days || [])[0]; const gains = auj ? auj.livraison + auj.commission + auj.autre : todayDone.reduce((a, d) => a + (d.earning || 0), 0) + errDone.reduce((a, x) => a + x.fee, 0);
  const missing = (dels || []).filter((d) => d.by_bus && d.handed && (d.bus_fee_paid == null || !d.has_receipt));
  const dueCalls = (calls || []).filter((c) => !c.scheduled_for || new Date(c.scheduled_for) <= new Date(Date.now() + 30 * 60000));
  useEffect(() => { if (calls && dels && tab === 'appeler' && !calls.length && (active.length || me.closers_on)) setTab('livrer'); }, [calls, dels]); // eslint-disable-line

  async function call(o: { order_id: string }, kind: 'appel' | 'whatsapp') { await sb().rpc('driver_log', { p_order: o.order_id, p_kind: kind }); }
  async function result(o: Call, r: string, extra: any = {}) {
    const { data, error } = await sb().rpc('driver_call', { p_order: o.order_id, p_result: r, p_when: extra.when || null, p_reason: extra.reason || null, p_note: extra.note || null });
    if (error) return say(msg(error));
    setSheet(null);
    say(r === 'confirme' ? 'Confirmé : le colis est dans « À livrer »' : r === 'pas_reponse' ? (data === 'annulee' ? '3e essai sans réponse : commande annulée' : 'Noté : pas de réponse') : r === 'annule' ? 'Commande annulée' : r === 'programme' ? 'Programmé : le colis est dans « À livrer », avec sa date' : 'Noté');
    await load(); if (r === 'confirme' || r === 'programme') { setTab('livrer'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }
  async function start(o: Del) { const { error } = await sb().rpc('driver_start', { p_order: o.order_id }); if (error) return say(msg(error)); say('C’est parti'); load(); }
  async function report(o: Del, r: string, ticket?: string, fee?: number, receipt?: string | null) {
    const { error } = await sb().rpc('driver_report', { p_order: o.order_id, p_result: r, p_ticket: ticket || null, p_fee: fee ?? null, p_receipt: receipt || null });
    if (error) { say(msg(error)); return false; }
    setSheet(null); say(r === 'livree' ? 'Livré : ' + num(o.amount_due) + ' F à remettre · vous gagnez ' + num(o.course) + ' F' : r === 'refusee' ? 'Refus noté' : r === 'remis' ? 'Colis remis au car' : 'Noté'); load(); return true;
  }

  // Remise et annulation, au même endroit sur chaque colis pas encore remis.
  const Duo = ({ d }: { d: Del }) => <div className="lv-acts"><button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'remise', o: { ...d, amount_due: d.by_bus ? d.order_amount ?? d.amount_due : d.amount_due } })}>{I.tag} Remise</button><button type="button" className="lv-btn ghost lv-no2" onClick={() => setSheet({ k: 'cancel2', o: d })}>✕ Annuler</button></div>;
  return (
    <div className="lv">
      <header className="lv-top">
        {me.logo ? <img src={me.logo} alt="" className="lv-logo" /> : <span className="lv-logo lv-ini">{me.shop.slice(0, 1)}</span>}
        <div className="lv-who"><b>{me.shop}</b><span>{me.kind === 'agence' ? me.name + ' · agence' : first(me.name) + ' · livreur'}</span></div>
        <button type="button" className="lv-ib" onClick={() => setMenu(!menu)} aria-label="Menu" aria-expanded={menu}>☰</button>
        {menu && <div className="lv-menu"><button type="button" onClick={() => { setMenu(false); load(); }}>Actualiser</button>{me.shop_phone && <a href={telHref(me.shop_phone)}>Appeler la boutique</a>}<button type="button" onClick={onOut}>Se déconnecter</button></div>}
      </header>

      {me.kind === 'agence' && <AgencyPanel me={me} say={say} />}
      <section className="lv-sum">
        {!(me.closers_on && calls && !calls.length) && <button type="button" className={tab === 'appeler' ? 'on' : ''} onClick={() => setTab('appeler')}><b>{calls ? dueCalls.length : '–'}</b><span>À appeler</span>{calls && calls.length > dueCalls.length && <small>+{calls.length - dueCalls.length} plus tard</small>}</button>}
        <button type="button" className={tab === 'livrer' ? 'on' : ''} onClick={() => setTab('livrer')}><b>{dels ? active.length + errs.filter((x) => x.status === 'a_faire').length : '–'}</b><span>À livrer</span>{errs.some((x) => x.status === 'a_faire') && <small>dont {errs.filter((x) => x.status === 'a_faire').length} course{errs.filter((x) => x.status === 'a_faire').length > 1 ? 's' : ''} d’appro</small>}</button>
        <button type="button" className={tab === 'fini' ? 'on' : ''} onClick={() => setTab('fini')}>{me.cash_mode || me.kind === 'agence' ? <><b>{done.filter((d) => d.status === 'livree').length}</b><span>Livrés (24 h)</span></> : <><b>{num(gains)}<small> F</small></b><span>Gagné aujourd’hui</span></>}{toGive > 0 && <small>{num(toGive)} F à remettre</small>}</button>
      </section>

      {me.receipts !== false && missing.length > 0 && <button type="button" className="lv-alert" onClick={() => setSheet({ k: 'receipt', o: missing[0] })}><b>{I.triangleAlert} Reçu du car à ajouter ({missing.length})</b><span>Colis n° {missing.map((m) => m.number).join(', ')} : ajoutez le montant et une photo pour être remboursé. Pas de reçu ? C’est prévu.</span></button>}

      {net && calls === null && <div className="lv-card" style={{ textAlign: 'center', marginBottom: 12 }}><h1 style={{ fontSize: 20 }}>Connexion internet faible</h1><p className="lv-mute">Vous êtes toujours connecté. Vérifiez le réseau, puis réessayez.</p><button type="button" className="lv-btn ink" onClick={() => load()}>Réessayer</button></div>}
      {tab === 'appeler' && (calls === null ? (net ? null : <Skel />) : !calls.length ? <Empty t="Aucun client à appeler" s="Quand la boutique vous confie des appels, ils arrivent ici." /> :
        <div className="lv-list">{calls.map((c) => {
          const later = c.scheduled_for && new Date(c.scheduled_for) > new Date(Date.now() + 30 * 60000);
          const wa = waLink(c.customer_phone, `Bonjour ${first(c.customer_name)}, c’est ${first(me.name)} de ${me.shop}. Je vous contacte pour votre commande n° ${c.number} (${items(c.items)}) de ${num(c.amount)} F${c.by_bus ? ', plus les frais d’envoi. Nous envoyons d’abord le colis et la preuve, puis vous payez par Orange Money ou Wave. Vous confirmez ?' : ', à payer à la livraison. Êtes-vous disponible pour la recevoir ?'}`);
          return (
            <article key={c.order_id} className={'lv-item' + (later ? ' later' : '')}>
              <div className="lv-ih"><span className="lv-no">#{c.number}</span>{c.status === 'pas_reponse' && <span className="lv-pill warn">{c.call_attempts} essai{c.call_attempts > 1 ? 's' : ''} sans réponse</span>}{c.status === 'a_rappeler' && c.scheduled_for && <span className="lv-pill vio">Rappeler {hm(c.scheduled_for)}</span>}{c.by_bus && <span className="lv-pill info">Envoi par car</span>}<b className="lv-amt">{num(c.amount)} F</b></div>
              <h3>{c.customer_name}</h3>
              <p className="lv-place">{c.zone_label === 'Prix unique' ? c.landmark : (c.city === 'Bamako' ? c.zone_label : c.city) + ' · ' + c.landmark}</p>
              <p className="lv-prod">{items(c.items)}</p>
              {px && !c.by_bus && (() => { const k = areaCourse(px.areas, c.landmark); return <p className="lv-earn">Votre course si c’est livré : <b>{num(k ? k.p : px.base)} F</b>{k ? ' · ' + k.n : px.areas.length ? ' · quartier à préciser avec le client' : ''}</p>; })()}
              <div className="lv-acts"><a className="lv-btn acc" href={telHref(c.customer_phone)} onClick={() => call(c, 'appel')}>{I.phone} Appeler</a>{wa && <a className="lv-btn wa" href={wa} target="_blank" rel="noopener" onClick={() => call(c, 'whatsapp')}>WhatsApp</a>}</div>
              <div className="lv-res call">
                <button type="button" className="ok" onClick={() => result(c, 'confirme')}>✓ Le client confirme</button>
                <button type="button" onClick={() => setSheet({ k: 'edit', o: c })}>{I.pencil} Modifier</button>
                <button type="button" onClick={() => result(c, 'pas_reponse')}>{I.phoneOff} Pas de réponse</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'rappeler' } })}>{I.alarmClock} Rappeler</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'programme' } })}>{I.calendar} Programmer</button>
                <button type="button" className="bad" onClick={() => setSheet({ k: 'cancel', o: c })}>✕ Annuler</button>
              </div>
              <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'remise', o: c })}>{I.tag} Faire une remise</button>
            </article>);
        })}</div>)}

      {tab === 'livrer' && mine.length > 0 && <div className="lv-mine"><b>{I.package} Chez vous</b>{mine.map((x) => <span key={x.product_id} className={x.left_qty <= 2 ? 'low' : ''}>{x.name} : <b>{x.left_qty}</b></span>)}</div>}
      {tab === 'livrer' && errs.filter((x) => x.status === 'a_faire').length > 0 && <div className="lv-list" style={{ marginBottom: 10 }}>{errs.filter((x) => x.status === 'a_faire').map((x) => (
        <article key={x.id} className="lv-item lv-errand">
          <div className="lv-ih"><span className="lv-pill vio">{I.shoppingCart} Course au marché</span><b className="lv-amt">+{num(x.fee)} F</b></div>
          <h3>{x.title}</h3>
          {x.place && <p className="lv-place">{x.place}</p>}
          {x.product_name && <p className="lv-prod"><b>{x.qty} pièces</b>{x.unit_price ? ' · prix prévu ' + num(x.unit_price) + ' F pièce' : ''} · {x.keep === 'livreur' ? 'vous les gardez avec vous' : 'à rapporter à la boutique'}</p>}
          {x.items && <p className="lv-prod">{x.items}</p>}
          {x.advance > 0 && <p className="lv-earn">Avance reçue de la boutique : <b>{num(x.advance)} F</b></p>}
          <div className="lv-acts">{x.place && <a className="lv-btn ghost" href={maps(x.place + ', Bamako, Mali')} target="_blank" rel="noopener">{I.navigation} Itinéraire</a>}{x.contact && /\d{8}/.test(x.contact.replace(/\D/g, '')) && <a className="lv-btn ghost" href={telHref(x.contact.replace(/\D/g, '').slice(-8))}>{I.phone} Appeler le vendeur</a>}</div>
          <button type="button" className="lv-btn acc big" onClick={() => setSheet({ k: 'errand', o: x })}>✓ Produits récupérés</button>
        </article>))}</div>}
      {tab === 'livrer' && (dels === null ? <Skel /> : !active.length ? (errs.some((x) => x.status === 'a_faire') ? null : <Empty t="Aucun colis à livrer" s="Les colis confirmés et ceux que la boutique vous confie arrivent ici." />) :
        <div className="lv-list">{paid && <div className="lv-will"><span>À gagner si tout est livré<small>{active.length} colis · la boutique vous paie, même si la livraison est offerte au client</small></span><b>{num(will)} F</b></div>}{active.map((d) => (
          <article key={d.order_id} className={'lv-item' + (d.is_new ? ' new' : '')}>
            <div className="lv-ih"><span className="lv-no">#{d.number}</span>{d.is_new && <span className="lv-pill acc">Nouveau</span>}{d.status === 'confirmee' && <span className="lv-pill vio">{d.scheduled_for ? 'Prévu ' + hm(d.scheduled_for) : 'Confirmé'}</span>}{d.unreachable_count > 0 && <span className="lv-pill warn">Injoignable × {d.unreachable_count}</span>}{d.by_bus ? <span className="lv-pill info">À déposer à la gare</span> : <b className="lv-amt">{num(d.amount_due)} F</b>}</div>
            <h3>{d.customer_name}</h3>
            <p className="lv-place">{d.zone_label === 'Prix unique' ? d.landmark : (d.city === 'Bamako' ? d.zone_label : d.city) + ' · ' + d.landmark}</p>
            <p className="lv-prod">{items(d.items)}</p>
            {!(me.cash_mode || me.kind === 'agence') && <p className="lv-earn">Votre course : <b>{num(d.course)} F</b>{d.by_bus ? ' + frais du car remboursés' : ' · si refus après votre appel : ' + num(Math.floor(d.course / 2)) + ' F'}{cp[d.order_id] ? <> · appel confirmé : <b>+{num(cp[d.order_id].call_pay)} F</b></> : null}</p>}
            {d.status === 'confirmee' ? <>
              <button type="button" className="lv-btn acc big" onClick={() => start(d)}>{d.by_bus ? 'Partir déposer le colis' : 'Partir livrer'}</button>
              <div className="lv-acts">{d.customer_phone && <a className="lv-btn ghost" href={telHref(d.customer_phone)} onClick={() => call(d, 'appel')}>{I.phone} Appeler</a>}<button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'edit', o: d })}>{I.pencil} Modifier la commande</button></div>
              <Duo d={d} />
            </> : d.by_bus ? <>
              <div className="lv-bus"><b>{d.depot_company === 'Autre compagnie' ? (d.landmark || '').split(' · ')[1] || 'Compagnie à choisir avec le client' : d.depot_company}</b><span>{d.depot_company === 'Autre compagnie' ? d.landmark : d.depot_label}</span>{d.depot_lat && d.depot_lng ? <a className="lv-btn ghost" href={maps(d.depot_lat + ',' + d.depot_lng)} target="_blank" rel="noopener">{I.navigation} Aller à la gare</a> : null}</div>
              <button type="button" className="lv-btn acc big" onClick={() => setSheet({ k: 'ticket', o: d })}>Colis déposé pour l’envoi</button>
              {d.customer_phone && <div className="lv-acts"><a className="lv-btn ghost" href={telHref(d.customer_phone)} onClick={() => call(d, 'appel')}>{I.phone} Appeler le client</a></div>}
              <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'busfail', o: d })}>Envoi impossible aujourd’hui</button>
              <Duo d={d} />
              <a className="lv-inv" href={'/livreur/facture/' + d.order_id}>{I.receiptText} Facture</a>
            </> : <>
              <div className="lv-acts">{d.customer_phone && <a className="lv-btn acc" href={telHref(d.customer_phone)} onClick={() => call(d, 'appel')}>{I.phone} Appeler</a>}{d.customer_phone && <a className="lv-btn wa" href={waLink(d.customer_phone, `Bonjour ${first(d.customer_name)}, c’est ${first(me.name)}, livreur de ${me.shop}. Je suis en route avec votre commande n° ${d.number}. ${num(d.amount_due)} F à payer à la livraison. Vous êtes bien à ${d.landmark} ?`) || '#'} target="_blank" rel="noopener" onClick={() => call(d, 'whatsapp')}>WhatsApp</a>}<a className="lv-btn ghost" href={maps(d.landmark + ', ' + d.zone_label + ', ' + d.city + ', Mali')} target="_blank" rel="noopener">{I.navigation} Itinéraire</a>{d.customer_phone && <a className="lv-btn ghost" href={smsLink(d.customer_phone, `Bonjour ${first(d.customer_name)}, c’est ${first(me.name)}, livreur de ${me.shop}. Je suis en route avec votre commande n° ${d.number}. ${num(d.amount_due)} F à payer à la livraison.`) || '#'} onClick={() => call(d, 'whatsapp')}>{I.messageCircle} SMS</a>}</div>
              {dg[d.order_id] ? <div className="lv-dg"><span>{dg[d.order_id].status === 'acceptee' ? <>{I.user} Déléguée à <b>{dg[d.order_id].delegate_name}</b>{dg[d.order_id].km ? ' · à ' + String(dg[d.order_id].km).replace('.', ',') + ' km du client' : ''}</> : <>{I.link} Lien de délégation envoyé · en attente</>}</span>
                <button type="button" onClick={() => setSheet({ k: 'delegate', o: d })}>Gérer</button></div>
                : <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'delegate', o: d })}>{I.users} Déléguer cette livraison</button>}
              <div className="lv-res">
                <button type="button" className="ok big" onClick={() => setSheet({ k: 'paid', o: d })}>✓ Livré et encaissé</button>
                <button type="button" onClick={() => report(d, 'injoignable')}>Injoignable</button>
                <button type="button" className="bad" onClick={() => setSheet({ k: 'refuse', o: d })}>Refusé</button>
              </div>
              <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'edit', o: d })}>{I.mapPin} Le client change de quartier</button>
              <Duo d={d} />
              <div className="lv-foot"><a className="lv-inv" href={'/livreur/facture/' + d.order_id}>{I.receiptText} Facture</a></div>
            </>}
          </article>))}</div>)}

      {px && px.areas.length > 0 && <button type="button" className="lv-btn ghost" style={{ marginTop: 12 }} onClick={() => setSheet({ k: 'prix', o: null })}>{I.mapPin} Mes prix par quartier</button>}
      {tab === 'fini' && (dels === null ? <Skel /> : <>
        {paid && <Gains me={me} tick={paye} />}
        {errDone.length > 0 && <div className="lv-list" style={{ marginBottom: 10 }}>{errDone.map((x) => <article key={x.id} className="lv-item small"><div className="lv-ih"><span className="lv-pill vio">{I.shoppingCart} Appro</span><b className="lv-amt">+{num(x.fee)} F</b></div><h3>{x.title}</h3><p className="lv-earn">Payé au vendeur : <b>{num(x.spent || 0)} F</b> · avance {num(x.advance)} F · {x.fee + (x.spent || 0) - x.advance >= 0 ? 'la boutique vous doit ' + num(x.fee + (x.spent || 0) - x.advance) + ' F' : 'à rendre : ' + num(x.advance - x.fee - (x.spent || 0)) + ' F'}</p></article>)}</div>}
        <div className="lv-cash"><span>Argent à remettre {me.home === false ? 'au closeur' : 'à la boutique'}</span><b>{num(toGive)} F</b><small>{paye ? (paye.cash_n ? paye.cash_n + ' colis livré' + (paye.cash_n > 1 ? 's' : '') + ', argent pas encore remis' : 'Tout est remis') : ''}</small></div>
        {done.length > 0 && <h2 className="lv-h2">Colis terminés, dernières 24 h</h2>}
        {!done.length ? <Empty t="Rien de terminé pour l’instant" s="Vos livraisons des dernières 24 heures s’affichent ici." /> :
          <div className="lv-list">{done.map((d) => (
            <article key={d.order_id} className="lv-item small">
              <div className="lv-ih"><span className="lv-no">#{d.number}</span><span className={'lv-pill ' + (d.status === 'livree' ? 'ok' : d.handed ? 'info' : 'bad')}>{d.status === 'livree' ? 'Livré' : d.handed ? 'Remis au car' : 'Refusé'}</span>{d.status === 'livree' && !d.by_bus && <b className="lv-amt">{num(d.amount_due)} F</b>}</div>
              <h3>{d.customer_name}</h3><p className="lv-place">{d.city === 'Bamako' ? d.zone_label : d.city}</p>
              {!(me.cash_mode || me.kind === 'agence') && <p className="lv-earn">Gagné : <b>{num(d.earning)} F</b>{d.status === 'refusee' && d.earning === 0 ? ' (refus sans appel noté dans l’app)' : d.status === 'refusee' ? ' (50 % : refus)' : ''}{d.by_bus ? ' · frais du car : ' + (d.bus_fee_paid != null ? num(d.bus_fee_paid) + ' F' : 'à renseigner') : ''}</p>}
              {me.receipts !== false && d.by_bus && (d.bus_fee_paid == null || !d.has_receipt) && <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'receipt', o: d })}>Ajouter le reçu du car</button>}
              {d.status !== 'refusee' && <a className="lv-inv" href={'/livreur/facture/' + d.order_id}>{I.receiptText} Facture</a>}
            </article>))}</div>}
      </>)}

      <p className="lv-legal">Vos appels aux clients sont notés pour la boutique.</p>
      <InstallBar app="l’app Équipe" storeKey="lv-install" />
      <PushBar />

      {sheet?.k === 'prix' && px && <AreaSheet px={px} onClose={() => setSheet(null)} />}
      {sheet?.k === 'edit' && <Sheet title={'Modifier · n° ' + sheet.o.number} onClose={() => setSheet(null)}><EditOrder id={sheet.o.order_id} big="lv-btn acc big" onDone={(m) => { setSheet(null); say(m); load(); }} /></Sheet>}
      {sheet?.k === 'when' && <WhenSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(when) => result(sheet.o, sheet.o.mode, { when })} />}
      {sheet?.k === 'cancel' && <CancelSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(reason, note) => result(sheet.o, 'annule', { reason, note })} />}
      {sheet?.k === 'cancel2' && <CancelSheet o={sheet.o} hint={sheet.o.by_bus ? 'À utiliser avant d’envoyer le colis. Il revient dans le stock : gardez-le ou rapportez-le à la boutique.' : 'À utiliser si le client change d’avis avant votre arrivée. S’il refuse devant vous, touchez plutôt « Refusé » : vous gardez la moitié de la course.'} onClose={() => setSheet(null)} onOk={async (reason, note) => { const { error } = await sb().rpc('driver_cancel', { p_order: sheet.o.order_id, p_reason: reason, p_note: note || null }); if (error) return say(msg(error)); setSheet(null); say('Commande annulée. La boutique le voit.'); load(); }} />}
      {sheet?.k === 'paid' && <Confirm title={'Livré à ' + first(sheet.o.customer_name)} text={'Vous avez encaissé ' + num(sheet.o.amount_due) + ' F ? Cet argent sera à remettre à la boutique.'} ok="Oui, livré et encaissé" onClose={() => setSheet(null)} onOk={() => report(sheet.o, 'livree')} />}
      {sheet?.k === 'refuse' && <Confirm title="Refusé à la porte" text={'Le client ' + first(sheet.o.customer_name) + ' refuse le colis. Rapportez-le à la boutique.'} ok="Confirmer le refus" danger onClose={() => setSheet(null)} onOk={() => report(sheet.o, 'refusee')} />}
      {sheet?.k === 'ticket' && <TicketSheet o={sheet.o} me={me} px={px} onClose={() => setSheet(null)} onOk={async (t, fee, url, who, co, place) => { const o = sheet.o; if (who) { const { error } = await sb().rpc('driver_no_receipt', { p_order: o.order_id, p_contact: who }); if (error) return say(msg(error)); } const r = await sb().rpc('driver_bus_sent', { p_order: o.order_id, p_company: co, p_place: place, p_ticket: t, p_fee: fee, p_receipt: url }); if (r.error) return say(msg(r.error)); say('Envoi noté : votre course est de ' + num((r.data as any).course) + ' F'); await load(); setSheet(o.customer_phone ? { k: 'tell', o: { ...o, depot_company: co, ticket: who ? '' : t, who, fee, url, course: (r.data as any).course, pay: (r.data as any).total } } : null); }} />}
      {sheet?.k === 'errand' && <ErrandSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onOk={async (spent, url, note, qty) => { const { error } = await sb().rpc('driver_errand_done', { p_id: sheet.o.id, p_spent: spent, p_receipt: url, p_note: note, ...(qty != null ? { p_qty: qty } : {}) }); if (error) return say(msg(error)); setSheet(null); say('Course enregistrée : +' + num(sheet.o.fee) + ' F'); load(); }} />}
      {sheet?.k === 'delegate' && <DelegateSheet o={sheet.o} me={me} cur={dg[sheet.o.order_id]} onClose={() => setSheet(null)} onChanged={load} say={say} />}
      {sheet?.k === 'remise' && <DiscountSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onRefresh={async () => { await load(); setSheet(null); say('Montant actualisé'); }} onDone={async (t, v) => { await load(); setSheet(null); say(v ? 'Réduction de ' + num(v) + ' F : encaissez ' + num(t) + ' F' : 'Réduction retirée'); }} />}
      {sheet?.k === 'tell' && <TellSheet o={sheet.o} me={me} onClose={() => setSheet(null)} />}
      {sheet?.k === 'busfail' && <BusFailSheet o={sheet.o} onClose={() => setSheet(null)} onOk={async (r) => { const { error } = await sb().rpc('driver_bus_failed', { p_order: sheet.o.order_id, p_reason: r }); if (error) return say(msg(error)); setSheet(null); say('Noté : 1 000 F de dédommagement. Le colis reste chez vous pour demain.'); load(); }} />}
      {sheet?.k === 'receipt' && <ReceiptSheet o={sheet.o} me={me} onClose={() => setSheet(null)} onOk={async (fee, url, who) => { if (who) { const r = await sb().rpc('driver_no_receipt', { p_order: sheet.o.order_id, p_contact: who }); if (r.error) return say(msg(r.error)); } const { error } = await sb().rpc('driver_receipt', { p_order: sheet.o.order_id, p_fee: fee, p_receipt: url }); if (error) return say(msg(error)); setSheet(null); say('Reçu enregistré'); load(); }} />}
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
function CancelSheet({ o, hint, onClose, onOk }: { o: any; hint?: string; onClose: () => void; onOk: (r: string, n: string) => void }) {
  const R: [string, string][] = [['trop_cher', 'Trop cher'], ['change_avis', 'A changé d’avis'], ['pas_dispo', 'Pas disponible'], ['faux_numero', 'Faux numéro'], ['doublon', 'Commande en double'], ['autre', 'Autre']];
  const [r, setR] = useState(''); const [n, setN] = useState('');
  return <Sheet title={'Annuler la commande #' + o.number} onClose={onClose}>
    {hint && <p className="lv-msg lv-rule" style={{ marginTop: 0 }}>{hint}</p>}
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
function ReceiptFields({ me, fee, setFee, url, setUrl, label = 'Montant payé (F)', photo = 'Photo du reçu' }: { me: Me; fee: string; setFee: (v: string) => void; url: string; setUrl: (v: string) => void; label?: string; photo?: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function pick(f?: File) { if (!f) return; setBusy(true); setErr(''); try { setUrl(await uploadFile(sb(), me.shop_id, await shrink(f), 'recus')); } catch { setErr('Photo non envoyée. Vérifiez la connexion et réessayez.'); } setBusy(false); }
  return <>
    <label className="lv-f"><span>{label}</span><input id="lv-fee" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, ''))} placeholder="Ex. 3 500" /></label>
    <label className={'lv-photo' + (url ? ' ok' : '')}>{busy ? <i className="lv-spin" /> : url ? <img src={url} alt={photo} /> : <span>{I.camera} {photo}</span>}<input type="file" accept="image/*" capture="environment" onChange={(e) => pick(e.target.files?.[0])} /></label>
    {err && <p className="lv-err">{err}</p>}
  </>;
}
// La gare donne-t-elle un reçu ? Sinon : le contact de l'agent et la photo du colis où le prix est écrit servent de preuve.
function GareProof({ none, setNone, who, setWho }: { none: boolean; setNone: (v: boolean) => void; who: string; setWho: (v: string) => void }) {
  return <><div className="lv-seg" role="group" aria-label="Preuve de paiement"><button type="button" className={none ? '' : 'on'} onClick={() => setNone(false)}>{I.receiptText} Avec reçu</button><button type="button" className={none ? 'on' : ''} onClick={() => setNone(true)}>Sans reçu</button></div>
    {none && <><ol className="lv-how"><li>Écrivez sur le colis : prix payé, date, nom de l’agent.</li><li>Prenez-le en photo.</li><li>Notez le numéro de l’agent.</li></ol>
      <label className="lv-f"><span>Téléphone de l’agent</span><input id="lv-agent" inputMode="tel" value={who} onChange={(e) => setWho(e.target.value)} placeholder="76 00 00 00" /></label></>}</>;
}
const okTel = (v: string) => v.replace(/\D/g, '').length >= 8;
function TicketSheet({ o, me, px, onClose, onOk }: { o: Del; me: Me; px: { base: number; areas: any[] } | null; onClose: () => void; onOk: (t: string, fee: number, url: string | null, who: string | null, co: string, place: string) => void }) {
  const [t, setT] = useState(''); const [fee, setFee] = useState(''); const [url, setUrl] = useState(''); const [none, setNone] = useState(false); const [who, setWho] = useState('');
  const [co, setCo] = useState(o.depot_company && o.depot_company !== 'Autre compagnie' ? o.depot_company : (o.landmark || '').split(' · ')[1] || ''); const [place, setPlace] = useState(''); const [pl, setPl] = useState<string[]>([]);
  useEffect(() => { import('@/lib/bamako').then((m) => setPl(m.PLACES.map((x) => x.n)), () => {}); }, []);
  const k = px && place.trim().length > 1 ? areaCourse(px.areas, place) : null; const course = px && place.trim().length > 1 ? (k ? k.p : px.base) : null;
  return <Sheet title={'Colis déposé · n° ' + o.number} onClose={onClose}>
    <label className="lv-f"><span>Compagnie ou moyen d’envoi</span><input id="lv-co" value={co} maxLength={60} onChange={(e) => setCo(e.target.value)} placeholder="Ex. Diarra Transport, Sotrama, un voyageur" /></label>
    <label className="lv-f"><span>Quartier où vous avez déposé le colis</span><input id="lv-pl" list="lv-pll" autoComplete="off" value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} placeholder="Ex. Sogoniko" /><datalist id="lv-pll">{pl.map((x) => <option key={x} value={x} />)}</datalist></label>
    {course != null && <p className="lv-earn">Votre course : <b>{num(course)} F</b>{k ? ' · ' + k.n : ' · prix de base'}</p>}
    <GareProof none={none} setNone={setNone} who={who} setWho={setWho} />
    {!none && <label className="lv-f"><span>N° du ticket</span><input id="lv-ticket" value={t} onChange={(e) => setT(e.target.value)} placeholder="Ex. 004512" /></label>}
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} label="Frais d’envoi payés à la compagnie (F)" photo={none ? 'Photo du colis avec le prix écrit' : 'Photo du reçu'} />
    {o.bus_fee_after && course != null && fee !== '' && <p className="lv-msg">Le client paiera : produits {num(o.order_amount || 0)} F + envoi {num(Number(fee))} F + déplacement {num(course)} F = <b>{num((o.order_amount || 0) + Number(fee) + course)} F</b></p>}
    <button type="button" className="lv-btn acc big" disabled={fee === '' || co.trim().length < 2 || place.trim().length < 2 || (none ? !okTel(who) || !url : t.trim().length < 2)} onClick={() => onOk(none ? 'sans ticket' : t.trim(), Number(fee), url || null, none ? who : null, co.trim(), place.trim())}>Confirmer l’envoi</button>
  </Sheet>;
}
function ReceiptSheet({ o, me, onClose, onOk }: { o: Del; me: Me; onClose: () => void; onOk: (fee: number, url: string | null, who: string | null) => void }) {
  const [fee, setFee] = useState(o.bus_fee_paid != null ? String(o.bus_fee_paid) : ''); const [url, setUrl] = useState(''); const [none, setNone] = useState(false); const [who, setWho] = useState('');
  return <Sheet title={'Frais du car · n° ' + o.number} onClose={onClose}>
    <GareProof none={none} setNone={setNone} who={who} setWho={setWho} />
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} photo={none ? 'Photo du colis avec le prix écrit' : 'Photo du reçu'} />
    <button type="button" className="lv-btn acc big" disabled={fee === '' || (none && !okTel(who)) || (!url && o.has_receipt === false)} onClick={() => onOk(Number(fee), url || null, none ? who : null)}>Enregistrer</button>
  </Sheet>;
}
function ErrandSheet({ o, me, onClose, onOk }: { o: any; me: Me; onClose: () => void; onOk: (spent: number, url: string | null, note: string, qty: number | null) => void }) {
  const [qty, setQty] = useState(o.qty ? String(o.qty) : ''); const [fee, setFee] = useState(''); const [url, setUrl] = useState(''); const [note, setNote] = useState('');
  const net = (Number(fee) || 0) + o.fee - o.advance;
  return <Sheet title={'Récupéré · ' + o.title} onClose={onClose}>
    <p className="lv-mute">Notez le montant payé et prenez une photo.</p>
    {o.product_name && <label className="lv-f"><span>Pièces vraiment récupérées</span><input id="lv-eq" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></label>}
    <ReceiptFields me={me} fee={fee} setFee={setFee} url={url} setUrl={setUrl} label="Montant payé au vendeur (F)" photo="Photo du reçu ou des produits" />
    <label className="lv-f"><span>Remarque (facultatif)</span><input id="lv-en" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Ex. le prix a monté, 9 lampes au lieu de 10" /></label>
    {fee !== '' && <p className={'lv-msg'}>{net >= 0 ? 'La boutique vous doit ' + num(net) + ' F (prime ' + num(o.fee) + ' F + ' + num(Number(fee)) + ' F payés − ' + num(o.advance) + ' F d’avance).' : 'Vous devez rendre ' + num(-net) + ' F à la boutique (avance non dépensée, après votre prime).'}</p>}
    <button type="button" className="lv-btn acc big" disabled={fee === '' || (!!o.product_name && qty === '')} onClick={() => onOk(Number(fee), url || null, note.trim(), o.product_name ? Number(qty) : null)}>Enregistrer</button>
  </Sheet>;
}
function DelegateSheet({ o, me, cur, onClose, onChanged, say }: { o: Del; me: Me; cur: any; onClose: () => void; onChanged: () => void; say: (m: string) => void }) {
  const [link, setLink] = useState(''); const [busy, setBusy] = useState(false);
  async function create() { setBusy(true); const { data, error } = await sb().rpc('driver_delegate', { p_order: o.order_id }); setBusy(false); if (error) return say(msg(error)); setLink(location.origin + '/course/' + data); onChanged(); }
  async function cancel() { const { error } = await sb().rpc('driver_delegate_cancel', { p_order: o.order_id }); if (error) return say(msg(error)); say('Délégation annulée : la livraison revient à vous'); onChanged(); onClose(); }
  const text = 'Salut, peux-tu faire cette livraison pour moi (' + me.shop + ', colis n° ' + o.number + ', ' + (o.city === 'Bamako' ? o.zone_label : o.city) + ') ? Ouvre ce lien, mets ton nom et ta position, puis suis les étapes : ' + link;
  return <Sheet title={'Déléguer le colis n° ' + o.number} onClose={onClose}>
    <ul className="lv-rules"><li>Vous restez responsable du colis et de l’argent.</li><li>Il donne son nom et sa position. Le client est prévenu.</li><li>Le lien marche 24 h, pour cette livraison seulement.</li></ul>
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
  const pays = [(me.pay_orange || [])[0] ? 'Orange Money ' + fmtPhone(me.pay_orange![0]) : '', (me.pay_wave || [])[0] ? 'Wave ' + fmtPhone(me.pay_wave![0]) : ''].filter(Boolean).join(' ou ');
  const due = o.pay ?? (o.order_amount || 0);
  const text = `Bonjour ${first(o.customer_name)}, ici ${first(me.name)}, livreur de ${me.shop}. Votre colis n° ${o.number} est parti avec ${o.depot_company || 'le car'}${o.ticket ? ', ticket n° ' + o.ticket : ''}.${o.url ? (o.who ? ' Photo du colis : ' : ' Photo du reçu : ') + o.url : ''} ${o.bus_fee_after ? `Total à payer maintenant : ${num(due)} F (envoi ${num(o.fee)} F et déplacement du livreur ${num(o.course)} F compris)` : `Total à payer maintenant : ${num(due)} F`}${pays ? ', par ' + pays : ''}. Envoyez-nous la preuve de votre paiement. Suivi : ${base}/suivi (n° ${o.number} + votre numéro). À l’arrivée, récupérez le colis ${o.who ? 'à votre nom (agent au départ : ' + o.who + ')' : 'avec ce numéro de ticket'}.`;
  const full = text;
  const wa = waLink(o.customer_phone, full); const sms = smsLink(o.customer_phone, full);
  return <Sheet title="Prévenir le client" onClose={onClose}>
    <p className="lv-mute">Le client reçoit le prix payé et la preuve.</p>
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

// Demande de réduction. Livreur-closeur : les montants autorisés par la boutique sur ce produit. Sinon : phrases prêtes, puis appel au responsable.
// Gains du livreur : chaque jour séparé, livraisons et commissions jamais mélangées.
type Jour = { day: string; livraison: number; colis: number; commission: number; appels: number; autre: number; rembourser: number; paye: boolean; list: { n: number | null; name: string; place: string; liv: number; com: number; autre: number; car: number; st: string; paye: boolean }[] };
type Paye = { days: Jour[]; cash: number; cash_n: number; unpaid: number };
const day = (back: number) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const dayName = (d: string) => (d === day(0) ? 'Aujourd’hui' : d === day(1) ? 'Hier' : new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
function Gains({ me, tick }: { me: Me; tick: any }) {
  const [per, setPer] = useState<'auj' | 'hier' | '7j' | 'mois'>('auj'); const [d, setD] = useState<Paye | null>(tick); const [open, setOpen] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { let on = true; const r = { auj: [day(0), day(0)], hier: [day(1), day(1)], '7j': [day(6), day(0)], mois: [day(0).slice(0, 8) + '01', day(0)] }[per];
    sb().rpc('driver_gains', { p_from: r[0], p_to: r[1] }).then(({ data, error }: any) => { if (!on) return; if (error) return setErr(msg(error)); setErr(''); setD(data); }); return () => { on = false; }; }, [per, tick]);
  const days = d?.days || []; const sum = (k: 'livraison' | 'commission' | 'autre' | 'rembourser' | 'colis' | 'appels') => days.reduce((a, x) => a + x[k], 0); const tot = sum('livraison') + sum('commission') + sum('autre');
  return <section className="gn">
    <div className="gn-p" role="radiogroup" aria-label="Période">{([['auj', 'Aujourd’hui'], ['hier', 'Hier'], ['7j', '7 jours'], ['mois', 'Ce mois']] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={per === k} className={per === k ? 'on' : ''} onClick={() => { setPer(k); setD(null); setOpen(''); }}>{l}</button>)}</div>
    {err ? <p className="lv-err" role="alert">{err}</p> : !d ? <Skel /> : <>
      <div className="gn-t"><span>Total gagné</span><b>{num(tot)} F</b></div>
      <div className="gn-2"><div><span>{I.bike} Livraisons</span><b>{num(sum('livraison'))} F</b><small>{sum('colis')} colis</small></div>{(me.also_closer || sum('commission') > 0) && <div><span>{I.phone} Commissions</span><b>{num(sum('commission'))} F</b><small>{sum('appels')} commande{sum('appels') > 1 ? 's' : ''} confirmée{sum('appels') > 1 ? 's' : ''}</small></div>}</div>
      {sum('autre') !== 0 && <p className="gn-l"><span>Autres (gare fermée, courses au marché)</span><b>{num(sum('autre'))} F</b></p>}
      {sum('rembourser') !== 0 && <p className="gn-l"><span>À vous rembourser (frais avancés)</span><b>{num(sum('rembourser'))} F</b></p>}
      {d.unpaid > 0 && <p className="gn-l"><span>Reste à vous payer, tous les jours compris</span><b>{num(d.unpaid)} F</b></p>}
      {days.filter((x) => x.list.length).map((x) => { const one = per === 'auj' || per === 'hier'; const o = one || open === x.day; return <div key={x.day} className="gn-d">
        {!one && <button type="button" aria-expanded={o} onClick={() => setOpen(o ? '' : x.day)}><span><b>{dayName(x.day)}</b><small>Livraisons {num(x.livraison)}{'\u00a0'}F · commissions {num(x.commission)}{'\u00a0'}F{x.paye ? ' · payé' : ''}</small></span><b>{num(x.livraison + x.commission + x.autre)} F</b></button>}
        {o && <ul>{x.list.map((r, i) => <li key={i}><span><b>{r.n ? 'n° ' + r.n + ' · ' : ''}{r.name}</b><small>{[r.place, r.st, r.paye ? 'payé' : ''].filter(Boolean).join(' · ')}</small></span><span>{r.liv > 0 && <i>Livraison {num(r.liv)} F</i>}{r.com > 0 && <i>Commission {num(r.com)} F</i>}{r.autre !== 0 && <i>Autre {num(r.autre)} F</i>}{r.car !== 0 && <i>À rembourser {num(r.car)} F</i>}{!r.liv && !r.com && !r.autre && !r.car && <i>0 F</i>}</span></li>)}</ul>}
      </div>; })}
      {!days.some((x) => x.list.length) && <p className="lv-mute" style={{ textAlign: 'center' }}>Aucun gain sur cette période.</p>}
    </>}
  </section>;
}
function DiscountSheet({ o, me, onClose, onRefresh, onDone }: { o: any; me: Me; onClose: () => void; onRefresh: () => void; onDone: (total: number, v: number) => void }) {
  const boss = (me.boss_phones || [])[0] || me.shop_phone || ''; const r = useRoom(o.order_id); const can = !!r && (r.max > 0 || r.now > 0); const due = o.amount_due ?? o.amount;
  return <Sheet title={'Remise · n° ' + o.number} onClose={onClose}>
    {!r ? <p className="lv-mute">Calcul…</p> : <>
    <p className="lv-mute" style={{ margin: '0 0 6px' }}>D’abord, dites-lui calmement :</p>
    <ul className="lv-say">
      <li>« Le prix est le même pour tous nos clients, c’est le prix affiché sur le site. »</li>
      <li>« Regardez et essayez le produit d’abord. S’il ne vous plaît pas, vous ne payez rien. »</li>
      {!can && <li>« En recommandant chez {me.shop}, vous avez la remise client fidèle sur vos prochaines commandes. »</li>}
    </ul>
    {can ? <><p style={{ margin: '14px 0 6px', fontWeight: 700 }}>Il insiste ? Vous pouvez baisser</p><DiscountPick id={o.order_id} r={r} onDone={onDone} /></>
      : <p className="lv-msg lv-rule"><b>La boutique n’a pas encore autorisé de remise sur ce produit.</b> Le montant à remettre reste {num(due)} F : une remise non validée sort de votre poche.</p>}
    <p className="lv-mute" style={{ margin: '10px 0 6px' }}>{can ? 'Il veut plus ? Seul le responsable peut décider.' : 'Il insiste ? Appelez le responsable : lui seul accorde une remise.'}</p>
    {boss && <a className={'lv-btn big ' + (can ? 'ghost' : 'acc')} href={telHref(boss)}>{I.phone} Appeler le responsable</a>}
    <button type="button" className="lv-btn ghost" onClick={onRefresh}>Actualiser le montant</button></>}
  </Sheet>;
}

// =====================================================================
//  ESPACE CLOSEUR : appeler les nouveaux clients, confirmer, puis choisir le livreur.
//  Le livreur ne voit la commande qu'une fois envoyée par le closeur.
// =====================================================================
type CO = Call & { depot_company: string | null; call_slot: string | null; bus_fee_after: boolean; is_repeat: boolean; closer_discount: number; items_total: number };
type Sent = { order_id: string; number: number; customer_name: string; city: string; zone_label: string; items: Call['items']; amount: number; status: string; driver_name: string | null; sent_at: string; by_bus: boolean; handed: boolean };
const SLOT: Record<string, string> = { matin: 'Préfère le matin', apres_midi: 'Préfère midi', soir: 'Préfère le soir' };

function CloserHome({ me, onOut }: { me: Me; onOut: () => void }) {
  const [list, setList] = useState<CO[] | null>(null); const [sent, setSent] = useState<Sent[] | null>(null); const [day, setDay] = useState<any>(null); const [pay, setPay] = useState<any>(null);
  const [tab, setTab] = useState<'appeler' | 'envoyer' | 'suivi'>('appeler'); const [toast, setToast] = useState(''); const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<{ k: string; o: any } | null>(null);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2600); };
  const load = useCallback(async () => {
    const t = new Date().toISOString().slice(0, 10); const m0 = t.slice(0, 8) + '01';
    const [a, b, c, d] = await Promise.all([sb().rpc('closer_orders'), sb().rpc('closer_sent'), sb().rpc('closer_today'), sb().rpc('closer_my_pay', { p_from: m0, p_to: t })]);
    if (!a.error) setList(a.data || []); else say(msg(a.error));
    if (!b.error) setSent(b.data || []); if (!c.error) setDay(c.data); if (!d.error) setPay(d.data);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); const f = () => document.visibilityState === 'visible' && load(); const g = () => load(); document.addEventListener('visibilitychange', f); window.addEventListener('zelvo-refresh', g); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); window.removeEventListener('zelvo-refresh', g); }; }, [load]);
  useEffect(() => { if (me.accent) document.documentElement.style.setProperty('--lv-acc', me.accent); }, [me.accent]);

  const calls = (list || []).filter((o) => o.status !== 'confirmee');
  const ready = (list || []).filter((o) => o.status === 'confirmee');
  const due = calls.filter((c) => !c.scheduled_for || new Date(c.scheduled_for) <= new Date(Date.now() + 30 * 60000));
  useEffect(() => { if (list && tab === 'appeler' && !calls.length && ready.length) setTab('envoyer'); }, [list]); // eslint-disable-line

  async function log(o: CO, kind: 'appel' | 'whatsapp') { await sb().rpc('closer_log', { p_order: o.order_id, p_kind: kind }); }
  async function result(o: CO, r: string, extra: any = {}) {
    const { data, error } = await sb().rpc('closer_call', { p_order: o.order_id, p_result: r, p_when: extra.when || null, p_reason: extra.reason || null, p_note: extra.note || null });
    if (error) return say(msg(error));
    setSheet(null);
    say(r === 'confirme' || r === 'programme' ? 'Confirmé : choisissez le livreur dans « À envoyer »' : r === 'pas_reponse' ? (data === 'annulee' ? '3e essai sans réponse : commande annulée' : 'Noté : pas de réponse') : r === 'annule' ? 'Commande annulée' : 'Noté');
    load();
  }

  if (!me.closers_on) return (
    <div className="lv lv-center"><div className="lv-card lv-narrow"><span className="lv-badge">Espace closeur</span><h1>Pas encore activé</h1>
      <p className="lv-mute">Espace closeur pas encore activé par la boutique.</p>
      <button type="button" className="lv-btn ghost" onClick={() => location.reload()}>Actualiser</button><button type="button" className="lv-btn ghost" onClick={onOut}>Se déconnecter</button></div></div>);

  return (
    <div className="lv">
      <header className="lv-top">
        {me.logo ? <img src={me.logo} alt="" className="lv-logo" /> : <span className="lv-logo lv-ini">{me.shop.slice(0, 1)}</span>}
        <div className="lv-who"><b>{me.shop}</b><span>{first(me.name)} · closeur</span></div>
        <button type="button" className="cl-pay" onClick={() => setSheet({ k: 'pay', o: null })} aria-label="Mes gains par période"><span aria-hidden="true">{I.wallet}</span><b>{pay ? num(pay.due) : '–'} F</b></button>
        <button type="button" className="lv-ib" onClick={() => setMenu(!menu)} aria-label="Menu" aria-expanded={menu}>☰</button>
        {menu && <div className="lv-menu"><button type="button" onClick={() => { setMenu(false); load(); }}>Actualiser</button>{me.shop_phone && <a href={telHref(me.shop_phone)}>Appeler la boutique</a>}<button type="button" onClick={onOut}>Se déconnecter</button></div>}
      </header>

      <section className="lv-sum">
        <button type="button" className={tab === 'appeler' ? 'on' : ''} onClick={() => setTab('appeler')}><b>{list ? due.length : '–'}</b><span>À appeler</span>{calls.length > due.length && <small>+{calls.length - due.length} plus tard</small>}</button>
        <button type="button" className={tab === 'envoyer' ? 'on' : ''} onClick={() => setTab('envoyer')}><b>{list ? ready.length : '–'}</b><span>À envoyer</span>{ready.length > 0 && <small>confirmées</small>}</button>
        <button type="button" className={tab === 'suivi' ? 'on' : ''} onClick={() => setTab('suivi')}><b>{day ? day.sent : '–'}</b><span>Envoyées aujourd’hui</span>{day && day.delivered > 0 && <small>{day.delivered} livrée{day.delivered > 1 ? 's' : ''}</small>}</button>
      </section>
      {pay && pay.payouts.filter((x: any) => !x.seen).slice(0, 1).map((x: any) => (
        <div key={x.id} className="cl-paid" role="status"><b>{I.circleCheck} Paiement reçu : {num(x.amount)} F</b><span>{x.number} · {frDate(x.paid_at)} · {methodLabel(x.method)}{x.emailed ? ' · reçu envoyé par e-mail' : ''}. Votre compteur repart de zéro.</span>
          <div><a className="lv-btn ghost" href={'/livreur/recu/' + x.id}>Voir le reçu</a><button type="button" className="lv-btn acc" onClick={async () => { await sb().rpc('closer_payouts_seen'); load(); }}>OK</button></div></div>))}
      {pay && pay.pending && <button type="button" className="cl-pendbar" onClick={() => setSheet({ k: 'pay', o: null })}>{I.hourglass} Paiement demandé : {num(pay.pending.amount)} F · au plus tard le {frDate(addWorkdays(pay.pending.created_at, 3))}</button>}
      {me.home === false && <button type="button" className="cl-catbtn cc-btn" onClick={() => setSheet({ k: 'pays', o: null })}><span aria-hidden="true">{country(me.country).flag}</span><b>Mon pays : réglages et livreurs</b><small>Kilométrage, numéros, dépôts, ajouter mes livreurs</small><i aria-hidden="true">›</i></button>}
      <button type="button" className="cl-catbtn" onClick={() => setSheet({ k: 'cat', o: null })}><span aria-hidden="true">{I.package}</span><b>Produits et livreurs</b><small>En pub, arguments, vidéos, livreurs actifs</small><i aria-hidden="true">›</i></button>
      {day && <p className="cl-day"><span>{I.phone} {day.calls} appel{day.calls > 1 ? 's' : ''}</span><span>✓ {day.confirmed} confirmée{day.confirmed > 1 ? 's' : ''}</span><span>✕ {day.cancelled} annulée{day.cancelled > 1 ? 's' : ''}</span></p>}

      {tab === 'appeler' && (list === null ? <Skel /> : !calls.length ? <Empty t="Aucun client à appeler" s="Les nouvelles commandes du site arrivent ici en premier." /> :
        <div className="lv-list">{calls.map((c) => {
          const later = c.scheduled_for && new Date(c.scheduled_for) > new Date(Date.now() + 30 * 60000);
          const wa = waLink(c.customer_phone, `Bonjour ${first(c.customer_name)}, c’est ${first(me.name)} de ${me.shop}. Je vous contacte pour votre commande n° ${c.number} (${items(c.items)}) de ${num(c.amount)} F${c.bus_fee_after ? ', plus les frais d’envoi. Nous envoyons d’abord le colis et la preuve, puis vous payez par Orange Money ou Wave. Vous confirmez ?' : ', à payer à la livraison. Êtes-vous disponible pour la recevoir ?'}`);
          return (
            <article key={c.order_id} className={'lv-item' + (later ? ' later' : '')}>
              <div className="lv-ih"><span className="lv-no">#{c.number}</span>
                {c.is_repeat && <span className="lv-pill acc">Client fidèle</span>}
                {c.status === 'pas_reponse' && <span className="lv-pill warn">{c.call_attempts} essai{c.call_attempts > 1 ? 's' : ''} sans réponse</span>}
                {c.status === 'a_rappeler' && c.scheduled_for && <span className="lv-pill vio">Rappeler {hm(c.scheduled_for)}</span>}
                {c.by_bus && <span className="lv-pill info">Car{c.depot_company ? ' · ' + c.depot_company : ''}</span>}
                <b className="lv-amt">{num(c.amount)} F{c.bus_fee_after ? ' + car' : ''}</b></div>
              <h3>{c.customer_name}</h3>
              {c.closer_discount > 0 && <p className="cl-disc">{I.tag} Réduction accordée : −{num(c.closer_discount)} F</p>}
              <p className="lv-place">{c.city === 'Bamako' ? c.zone_label : c.city} · {c.landmark}</p>
              <p className="lv-prod">{items(c.items)}</p>
              {c.call_slot && SLOT[c.call_slot] && <p className="lv-earn">{I.clock} {SLOT[c.call_slot]} · commandé {hm(c.created_at)}</p>}
              <div className="lv-acts"><a className="lv-btn acc" href={telHref(c.customer_phone)} onClick={() => log(c, 'appel')}>{I.phone} Appeler</a>{wa && <a className="lv-btn wa" href={wa} target="_blank" rel="noopener" onClick={() => log(c, 'whatsapp')}>WhatsApp</a>}<button type="button" className="lv-btn ghost cl-tag" onClick={() => setSheet({ k: 'disc', o: c })} aria-label="Réduction">{I.tag}</button><a className="lv-btn ghost" href={smsLink(c.customer_phone, `Bonjour ${first(c.customer_name)}, ${me.shop} : nous essayons de vous joindre pour votre commande n° ${c.number}. Rappelez-nous ou répondez à ce message.`) || '#'} onClick={() => log(c, 'whatsapp')}>{I.messageCircle} SMS</a></div>
              <div className="lv-res call">
                <button type="button" className="ok" onClick={() => result(c, 'confirme')}>✓ Le client confirme</button>
                <button type="button" onClick={() => setSheet({ k: 'edit', o: c })}>{I.pencil} Modifier</button>
                <button type="button" onClick={() => result(c, 'pas_reponse')}>{I.phoneOff} Pas de réponse</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'rappeler' } })}>{I.alarmClock} Rappeler</button>
                <button type="button" onClick={() => setSheet({ k: 'when', o: { ...c, mode: 'programme' } })}>{I.calendar} Programmer</button>
                <button type="button" className="bad" onClick={() => setSheet({ k: 'cancel', o: c })}>✕ Annuler</button>
              </div>
            </article>);
        })}</div>)}

      {tab === 'envoyer' && (list === null ? <Skel /> : !ready.length ? <Empty t="Rien à envoyer" s="Les commandes que vous confirmez arrivent ici. Choisissez alors le livreur." /> :
        <div className="lv-list">{ready.map((c) => (
          <article key={c.order_id} className="lv-item">
            <div className="lv-ih"><span className="lv-no">#{c.number}</span><span className="lv-pill acc">Confirmée</span>
              {c.scheduled_for && <span className="lv-pill vio">Prévue {hm(c.scheduled_for)}</span>}
              {c.by_bus && <span className="lv-pill info">Car{c.depot_company ? ' · ' + c.depot_company : ''}</span>}
              <b className="lv-amt">{num(c.amount)} F{c.bus_fee_after ? ' + car' : ''}</b></div>
            <h3>{c.customer_name}</h3>
            {c.closer_discount > 0 && <p className="cl-disc">{I.tag} Réduction accordée : −{num(c.closer_discount)} F</p>}
            <p className="lv-place">{c.city === 'Bamako' ? c.zone_label : c.city} · {c.landmark}</p>
            <p className="lv-prod">{items(c.items)}</p>
            {c.by_bus && <p className="lv-earn">Le livreur dépose le colis à la gare{c.depot_company ? ' ' + c.depot_company : ''}. {c.bus_fee_after ? 'Les frais du car et le déplacement du livreur s’ajoutent au total après l’envoi.' : ''}</p>}
            <button type="button" className="lv-btn acc big" onClick={() => setSheet({ k: 'ship', o: c })}>{I.bike} Envoyer à un livreur</button>
            <div className="lv-acts"><a className="lv-btn ghost" href={telHref(c.customer_phone)} onClick={() => log(c, 'appel')}>{I.phone} Rappeler le client</a><button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'edit', o: c })}>{I.pencil} Modifier</button><button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'disc', o: c })}>{I.tag} Réduction</button><a className="lv-btn ghost" href={'/livreur/facture/' + c.order_id}>{I.receiptText} Facture</a></div>
          </article>))}</div>)}

      {tab === 'suivi' && (sent === null ? <Skel /> : !sent.length ? <Empty t="Aucun envoi ces 3 derniers jours" s="Les commandes que vous envoyez aux livreurs s’affichent ici avec leur résultat." /> :
        <div className="lv-list">{sent.map((d) => {
          const st = d.status === 'livree' ? ['ok', 'Livrée'] : d.status === 'refusee' ? ['bad', 'Refusée'] : d.status === 'annulee' ? ['bad', 'Annulée'] : d.by_bus && d.handed ? ['info', 'Remise au car'] : ['vio', 'En route'];
          return (
            <article key={d.order_id} className="lv-item lv-done">
              <div className="lv-ih"><span className="lv-no">#{d.number}</span><span className={'lv-pill ' + st[0]}>{st[1]}</span><b className="lv-amt">{num(d.amount)} F</b></div>
              <h3>{d.customer_name}</h3>
              <p className="lv-place">{d.city === 'Bamako' ? d.zone_label : d.city} · {items(d.items)}</p>
              <p className="lv-earn">{I.bike} {d.driver_name || '—'} · envoyée {hm(d.sent_at)}</p>
              {d.status === 'en_route' && !d.handed && <button type="button" className="lv-btn ghost" onClick={() => setSheet({ k: 'edit', o: d })}>{I.mapPin} Le client change de quartier</button>}
              {!['refusee', 'annulee'].includes(d.status) && <a className="lv-inv" href={'/livreur/facture/' + d.order_id}>{I.receiptText} Facture</a>}
            </article>);
        })}</div>)}

      <InstallBar app="l’app Équipe" storeKey="lv-install" />
      <PushBar />
      {sheet?.k === 'edit' && <Sheet title={'Modifier · n° ' + sheet.o.number} onClose={() => setSheet(null)}><EditOrder id={sheet.o.order_id} big="lv-btn acc big" onDone={(m) => { setSheet(null); say(m); load(); }} /></Sheet>}
      {sheet?.k === 'when' && <WhenSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(iso) => result(sheet.o, sheet.o.mode, { when: iso })} />}
      {sheet?.k === 'cancel' && <CancelSheet o={sheet.o} onClose={() => setSheet(null)} onOk={(r, n) => result(sheet.o, 'annule', { reason: r, note: n })} />}
      {sheet?.k === 'disc' && <CloserDiscount o={sheet.o} boss={(me.boss_phones || [])[0] || me.shop_phone || ''} onClose={() => setSheet(null)} onDone={(t, v) => { setSheet(null); say(v ? 'Réduction de ' + num(v) + ' F : nouveau total ' + num(t) + ' F' : 'Réduction retirée'); load(); }} />}
      {sheet?.k === 'cat' && <CloserCatalog onClose={() => setSheet(null)} />}
      {sheet?.k === 'pays' && <CloserCountry me={me} say={say} onClose={() => setSheet(null)} />}
      {sheet?.k === 'pay' && <CloserPay onClose={() => setSheet(null)} onChanged={load} start={sheet.o?.start} />}
      {sheet?.k === 'ship' && <ShipToDriver o={sheet.o} onClose={() => setSheet(null)} onDone={(name) => { setSheet(null); say('Envoyée à ' + first(name) + ' : il la voit maintenant'); load(); }} />}
      {toast && <div className="lv-toast" role="status">{toast}</div>}
    </div>
  );
}

function ShipToDriver({ o, onClose, onDone }: { o: CO; onClose: () => void; onDone: (name: string) => void }) {
  const [drv, setDrv] = useState<any[] | null>(null); const [pick, setPick] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const { data, error } = await sb().rpc('closer_drivers', { p_order: o.order_id });
    if (error) return setErr(msg(error));
    setDrv(data || []); const f = (data || []).find((d: any) => d.can_carry); if (f) setPick(f.member_id);
  })(); }, [o.order_id]);
  async function go() {
    const d = (drv || []).find((x) => x.member_id === pick); if (!d) return;
    setBusy(true); const { error } = await sb().rpc('closer_ship', { p_order: o.order_id, p_driver: pick });
    if (error) { setBusy(false); return setErr(msg(error)); }
    onDone(d.name);
  }
  return <Sheet title={'Envoyer la commande #' + o.number} onClose={onClose}>
    <p className="lv-mute" style={{ marginTop: 0 }}>{o.customer_name} · {o.city === 'Bamako' ? o.zone_label : o.city} · {num(o.amount)} F</p>
    {drv === null && !err ? <Skel /> : drv && !drv.length ? <p className="lv-msg">Aucun livreur connecté. Demandez à la boutique d’ajouter un livreur.</p> :
      <div className="cl-drv">{(drv || []).map((d) => (
        <label key={d.member_id} className={'cl-d' + (pick === d.member_id ? ' on' : '') + (d.can_carry ? '' : ' off')}>
          <input type="radio" name="cl-d" disabled={!d.can_carry} checked={pick === d.member_id} onChange={() => setPick(d.member_id)} />
          <span className="cl-av" aria-hidden="true">{first(d.name).slice(0, 1)}</span>
          <span className="cl-tx"><b>{d.name}</b><small>{!d.can_carry ? 'Pas autorisé pour ces produits' : [d.area, d.ongoing ? d.ongoing + ' colis en cours' : 'Libre'].filter(Boolean).join(' · ')}</small></span>
          {d.phone && <a className="cl-call" href={telHref(d.phone)} onClick={(e) => e.stopPropagation()} aria-label={'Appeler ' + d.name}>{I.phone}</a>}
        </label>))}</div>}
    {err && <p className="lv-err" role="alert">{err}</p>}
    <button type="button" className="lv-btn acc big" disabled={!pick || busy} onClick={go}>{busy ? <i className="lv-spin" /> : 'Envoyer au livreur'}</button>
    <p className="lv-mute sm">Le livreur ne voit la commande qu’à partir de maintenant.</p>
  </Sheet>;
}

// Réduction que la boutique autorise sur ce produit : seuls ces montants s'affichent. Le livreur voit directement le nouveau total.
type Room = { max: number; now: number; total: number };
function useRoom(id: string) {
  const [r, setR] = useState<Room | null>(null);
  useEffect(() => { let on = true; sb().rpc('discount_room', { p_order: id }).then(({ data }: any) => { if (on) setR(data?.total != null ? data : { max: 0, now: 0, total: 0 }); }); return () => { on = false; }; }, [id]);
  return r;
}
function DiscountPick({ id, r, car, onDone }: { id: string; r: Room; car?: boolean; onDone: (total: number, v: number) => void }) {
  const [v, setV] = useState(r.now); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const base = r.total + r.now, top = Math.max(r.max, r.now); const steps = Array.from({ length: Math.floor(top / 500) + 1 }, (_, i) => i * 500);
  async function go() {
    setBusy(true); const { data, error } = await sb().rpc('closer_discount', { p_order: id, p_amount: v });
    if (error) { setBusy(false); return setErr(msg(error)); }
    onDone(data, v);
  }
  return <>
    <p className="lv-mute" style={{ marginTop: 0 }}>Limite sur cette commande : <b>{num(r.max)} F</b>. Commencez petit. La boutique voit chaque réduction, à votre nom.</p>
    <div className="cl-dv">{steps.map((x) => <button key={x} type="button" className={v === x ? 'on' : ''} aria-pressed={v === x} onClick={() => { setV(x); setErr(''); }}>{x ? '−' + num(x) + ' F' : 'Aucune'}</button>)}</div>
    <div className="cl-dt"><span>Total à payer par le client</span><b>{num(base - v)} F{car ? ' + car' : ''}</b>{v > 0 && <s>{num(base)} F</s>}</div>
    {err && <p className="lv-err" role="alert">{err}</p>}
    <button type="button" className="lv-btn acc big" disabled={busy || v === r.now} onClick={go}>{busy ? <i className="lv-spin" /> : v ? 'Appliquer −' + num(v) + ' F' : r.now ? 'Retirer la réduction' : 'Choisissez un montant'}</button>
  </>;
}
function CloserDiscount({ o, boss, onClose, onDone }: { o: CO; boss: string; onClose: () => void; onDone: (total: number, v: number) => void }) {
  const r = useRoom(o.order_id);
  return <Sheet title={'Réduction · commande #' + o.number} onClose={onClose}>
    {!r ? <p className="lv-mute">Calcul…</p> : r.max || r.now ? <DiscountPick id={o.order_id} r={r} car={o.bus_fee_after} onDone={onDone} />
      : <><p className="lv-msg lv-rule">Pas de réduction autorisée sur cette commande. Si le client insiste, demandez au responsable.</p>{boss && <a className="lv-btn acc big" href={telHref(boss)}>{I.phone} Appeler le responsable</a>}</>}
  </Sheet>;
}

// Gains du closeur : « Se faire payer » (2 demandes par mois), infos de paiement, total gagné, historique et reçus.
const CPER: [string, string][] = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['week', 'Semaine'], ['month', 'Ce mois'], ['lastmonth', 'Mois dernier']];
function CloserPay({ onClose, onChanged, start }: { onClose: () => void; onChanged: () => void; start?: string }) {
  const [per, setPer] = useState('month'); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [mode, setMode] = useState<string>(start || 'view'); const [tick, setTick] = useState(0);
  useEffect(() => { (async () => {
    const now = new Date(); const iso = (x: Date) => x.toISOString().slice(0, 10); const t = iso(now); const ago = (n: number) => iso(new Date(Date.now() - n * 864e5));
    const r: Record<string, [string, string]> = { today: [t, t], yesterday: [ago(1), ago(1)], week: [ago((now.getUTCDay() + 6) % 7), t], month: [t.slice(0, 8) + '01', t],
      lastmonth: [iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))), iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)))] };
    const { data, error } = await sb().rpc('closer_my_pay', { p_from: r[per][0], p_to: r[per][1] }); if (error) return setErr(msg(error)); setD(data);
  })(); }, [per, tick]);
  const reload = () => { setTick((x) => x + 1); onChanged(); };
  const ST: Record<string, string> = { livree: 'Livrée', en_route: 'En route', confirmee: 'Confirmée', refusee: 'Refusée', annulee: 'Annulée' };
  if (err) return <Sheet title="Mes gains" onClose={onClose}><p className="lv-err">{err}</p></Sheet>;
  if (!d) return <Sheet title="Mes gains" onClose={onClose}><Skel /></Sheet>;
  if (mode === 'profile') return <PayProfile d={d} onBack={() => setMode('view')} onSaved={() => { reload(); setMode(d.due > 0 && !d.pending ? 'ask' : 'view'); }} />;
  if (mode === 'ask') return <PayAsk d={d} onBack={() => setMode('view')} onEdit={() => setMode('profile')} onSent={() => { reload(); setMode('view'); }} />;
  const left = Math.max(0, 2 - (d.requests_this_month || 0));
  return <Sheet title="Mes gains" onClose={onClose}>
    <div className="cl-gain"><span>À recevoir</span><b>{num(d.due)} F</b><small>{d.due_orders} commande{d.due_orders > 1 ? 's' : ''} depuis {d.payouts.length ? 'votre dernier paiement (' + frDate(d.payouts[0].paid_at) + ')' : 'le début'} · repart de zéro à chaque paiement</small></div>
    {d.pending ? <div className="cl-pend"><b>{I.hourglass} Demande envoyée le {frDate(d.pending.created_at)} : {num(d.pending.amount)} F</b>
        <span>Paiement par {methodLabel(d.pending.method)} sous 2 à 3 jours ouvrables, au plus tard le {frDate(addWorkdays(d.pending.created_at, 3), true)}. Vous recevrez une notification ici et votre reçu par e-mail.</span>
        <button type="button" className="lv-btn ghost" onClick={async () => { const { error } = await sb().rpc('closer_request_cancel', { p_id: d.pending.id }); if (error) return setErr(msg(error)); reload(); }}>Annuler la demande</button></div>
      : d.due > 0 && left > 0 ? <button type="button" className="lv-btn acc big" onClick={() => setMode(d.profile.email && d.profile.method ? 'ask' : 'profile')}>{I.handCoins} Se faire payer {num(d.due)} F</button>
      : d.due > 0 ? <p className="lv-msg">Vous avez déjà fait 2 demandes ce mois-ci. La boutique vous paiera en fin de mois.</p> : null}
    <p className="lv-mute sm">{left > 0 && !d.pending ? 'Vous pouvez demander à être payé 2 fois par mois (encore ' + left + ' ce mois-ci). ' : ''}Sinon, la boutique vous paie en fin de mois. {num(d.rate)} F par commande {d.pay_on === 'livree' ? 'livrée' : 'confirmée'}.</p>
    <button type="button" className="cl-prof" onClick={() => setMode('profile')}><span>{I.creditCard} Mes infos de paiement</span><small>{d.profile.method ? accountText(d.profile.method, d.profile.account, d.profile.account_name) + ' · ' + d.profile.email : 'À remplir : e-mail pour le reçu et moyen de paiement'}</small></button>
    <div className="cl-life"><div><span>Total gagné sur la plateforme</span><b>{num(d.lifetime)} F</b><small>{d.lifetime_orders} commande{d.lifetime_orders > 1 ? 's' : ''}</small></div><div><span>Sur la période</span><b>{num(d.amount)} F</b><small>{d.count} commande{d.count > 1 ? 's' : ''}</small></div></div>
    <div className="cl-per" role="tablist" aria-label="Période" style={{ marginTop: 10 }}>{CPER.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={per === k} className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{I.calendar} {l}</button>)}</div>
    {d.payouts.length > 0 && <><h4 className="cl-h4">Historique des paiements</h4><ul className="cl-lines">{d.payouts.map((p: any) => <li key={p.id}><span>{p.number || 'Paiement'} · {frDate(p.paid_at)}<small>{p.orders} commande{p.orders > 1 ? 's' : ''} · {methodLabel(p.method)}{p.reference ? ' · réf. ' + p.reference : ''}</small></span><b>{num(p.amount)} F</b><a className="cl-rc" href={'/livreur/recu/' + p.id}>Reçu</a></li>)}</ul></>}
    {d.lines.length > 0 && <><h4 className="cl-h4">Détail de la période</h4><ul className="cl-lines">{d.lines.map((l: any) => <li key={l.number}><span>#{l.number} · {l.customer}<small>{ST[l.status] || l.status} · {new Date(l.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</small></span><b>{num(l.amount)} F</b><em className={l.paid ? 'ok' : ''}>{l.paid ? 'Payé' : 'À recevoir'}</em></li>)}</ul></>}
  </Sheet>;
}

function PayProfile({ d, onBack, onSaved }: { d: any; onBack: () => void; onSaved: () => void }) {
  const p = d.profile; const [email, setEmail] = useState(p.email || ''); const [m, setM] = useState(p.method || 'orange'); const [acc, setAcc] = useState(p.account || ''); const [name, setName] = useState(p.account_name || ''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const mobile = ['orange', 'wave', 'moov'].includes(m);
  async function save() {
    setErr(''); setBusy(true);
    const { error } = await sb().rpc('closer_profile_save', { p_email: email, p_method: m, p_account: m === 'especes' ? null : acc, p_name: name });
    setBusy(false); if (error) return setErr(msg(error)); onSaved();
  }
  return <Sheet title="Mes infos de paiement" onClose={onBack}>
    <label className="lv-f"><span>E-mail (pour recevoir vos reçus)</span><input id="pp-mail" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@gmail.com" /></label>
    <span className="lv-lbl">Comment voulez-vous être payé ?</span>
    <div className="cl-meth">{METHODS.map(([k, ic, l]) => <button key={k} type="button" className={m === k ? 'on' : ''} onClick={() => setM(k)}><span aria-hidden="true">{ic}</span>{l}</button>)}</div>
    {m !== 'especes' && <label className="lv-f"><span>{mobile ? 'Numéro ' + methodLabel(m) : 'Banque et numéro de compte (RIB)'}</span>{mobile ? <div className="lv-ph"><em>+223</em><input id="pp-acc" inputMode="tel" value={acc} onChange={(e) => setAcc(e.target.value)} placeholder="70 11 22 33" /></div> : <input id="pp-acc" value={acc} onChange={(e) => setAcc(e.target.value)} placeholder="Ex. BDM ML0XX 01001 …" />}</label>}
    {m !== 'especes' && <label className="lv-f"><span>Nom du titulaire du compte</span><input id="pp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom et nom" /></label>}
    {err && <p className="lv-err" role="alert">{err}</p>}
    <button type="button" className="lv-btn acc big" disabled={busy} onClick={save}>{busy ? <i className="lv-spin" /> : 'Enregistrer'}</button>
  </Sheet>;
}

function PayAsk({ d, onBack, onEdit, onSent }: { d: any; onBack: () => void; onEdit: () => void; onSent: () => void }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState<any>(null);
  async function send() {
    setBusy(true); const { data, error } = await sb().rpc('closer_request_payout', { p_note: note.trim() || null }); setBusy(false);
    if (error) return setErr(msg(error)); setOk(data);
  }
  if (ok) return <Sheet title="Demande envoyée" onClose={onSent}>
    <div className="cl-gain"><span>Demande de paiement envoyée</span><b>{num(ok.amount)} F</b><small>La boutique est prévenue. Paiement sous 2 à 3 jours ouvrables, au plus tard le {frDate(addWorkdays(ok.created_at, 3), true)}.</small></div>
    <p className="lv-mute">Dès que la boutique confirme le paiement, vous êtes notifié ici et votre reçu arrive à {d.profile.email}.</p>
    <button type="button" className="lv-btn acc big" onClick={onSent}>OK</button>
  </Sheet>;
  return <Sheet title="Se faire payer" onClose={onBack}>
    <div className="cl-gain"><span>Montant demandé</span><b>{num(d.due)} F</b><small>{d.due_orders} commande{d.due_orders > 1 ? 's' : ''} depuis votre dernier paiement</small></div>
    <dl className="cl-dl"><div><dt>Payé par</dt><dd>{accountText(d.profile.method, d.profile.account, d.profile.account_name)}</dd></div><div><dt>Reçu envoyé à</dt><dd>{d.profile.email}</dd></div><div><dt>Délai</dt><dd>2 à 3 jours ouvrables</dd></div></dl>
    <button type="button" className="lv-link" onClick={onEdit}>Modifier mes infos de paiement</button>
    <label className="lv-f"><span>Message pour la boutique (facultatif)</span><input id="pa-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. merci de payer avant vendredi" /></label>
    {err && <p className="lv-err" role="alert">{err}</p>}
    <button type="button" className="lv-btn acc big" disabled={busy} onClick={send}>{busy ? <i className="lv-spin" /> : 'Envoyer la demande'}</button>
    <p className="lv-mute sm">2 demandes par mois au maximum. Vous pouvez annuler tant qu’elle n’est pas payée.</p>
  </Sheet>;
}

// Produits et livreurs pour le closeur : produits en pub en ce moment (Meta et TikTok, d'après la dernière
// synchronisation de la boutique), explication, phrases à dire, vidéos, et livreurs actifs.
function CloserCatalog({ onClose }: { onClose: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'prod' | 'drv'>('prod'); const [open, setOpen] = useState(''); const [q, setQ] = useState(''); const [copied, setCopied] = useState('');
  useEffect(() => { (async () => { const { data, error } = await sb().rpc('closer_catalog'); if (error) return setErr(msg(error)); setD(data); })(); }, []);
  const ago = (t?: string | null) => { if (!t) return ''; const h = Math.round((Date.now() - +new Date(t)) / 36e5); return h < 1 ? 'il y a moins d’1 h' : h < 48 ? 'il y a ' + h + ' h' : 'il y a ' + Math.round(h / 24) + ' j'; };
  const prods = (d?.products || []).filter((p: any) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const onAir = (d?.products || []).filter((p: any) => p.on_air).length;
  async function cp(id: string, t: string) { try { await navigator.clipboard.writeText(t); setCopied(id); setTimeout(() => setCopied(''), 1800); } catch { /* copie impossible */ } }
  const vname = (u: string) => /tiktok/i.test(u) ? (I.music + ' TikTok') : /youtu/i.test(u) ? '▶️ YouTube' : /facebook|fb\.watch/i.test(u) ? (I.thumbsUp + ' Facebook') : /instagram/i.test(u) ? (I.image + ' Instagram') : (I.clapperboard + ' Vidéo');
  return <div className="lv-veil" onClick={onClose}><div className="lv-sheet cl-cat" role="dialog" aria-modal="true" aria-label="Produits et livreurs" onClick={(e) => e.stopPropagation()}>
    <div className="lv-sh"><b>Produits et livreurs</b><button type="button" className="lv-ib" onClick={onClose} aria-label="Fermer">✕</button></div>
    <div className="cl-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'prod'} className={tab === 'prod' ? 'on' : ''} onClick={() => setTab('prod')}>{I.package} Produits{d ? ' · ' + d.products.length : ''}</button><button type="button" role="tab" aria-selected={tab === 'drv'} className={tab === 'drv' ? 'on' : ''} onClick={() => setTab('drv')}>{I.bike} Livreurs actifs{d ? ' · ' + d.drivers.length : ''}</button></div>
    {err ? <p className="lv-err">{err}</p> : !d ? <Skel /> : tab === 'prod' ? <>
      <p className="cl-sync">{onAir ? (I.circleDot + ' ') + onAir + ' produit' + (onAir > 1 ? 's' : '') + ' en pub en ce moment' : (I.circle + ' Aucune pub active détectée')}{d.synced_at ? ' · vérifié ' + ago(d.synced_at) + ' sur Facebook/Instagram et TikTok' : ' · pubs pas encore synchronisées par la boutique'}</p>
      {d.products.length > 5 && <input className="cl-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un produit" aria-label="Chercher un produit" />}
      <div className="cl-plist">{prods.map((p: any) => { const m = p.ads?.meta, t = p.ads?.tiktok; const isOpen = open === p.id; return (
        <article key={p.id} className={'cl-prod' + (isOpen ? ' open' : '')}>
          <button type="button" className="cl-ph" onClick={() => setOpen(isOpen ? '' : p.id)} aria-expanded={isOpen}>
            {p.image ? <img src={p.image} alt="" /> : <span className="cl-noimg">{I.package}</span>}
            <span className="cl-pt"><b>{p.name}</b><small>{num(p.price)} F{p.compare_price ? ' au lieu de ' + num(p.compare_price) + ' F' : ''} · stock {p.stock}</small>
              <span className="cl-ads">{m?.active > 0 && <em className="on">{I.thumbsUp} En pub Facebook/Instagram</em>}{t?.active > 0 && <em className="on">{I.music} En pub TikTok</em>}{!(m?.active > 0) && !(t?.active > 0) && <em>Pas de pub en ce moment</em>}</span></span>
            <i aria-hidden="true">{isOpen ? '−' : '+'}</i>
          </button>
          {isOpen && <div className="cl-pb">
            {p.offers?.length > 0 && <p className="cl-off">{I.gift} {p.offers.map((o: any) => o.quantity + ' pièces : ' + num(o.price) + ' F' + (o.free_shipping ? ' livraison offerte' : '')).join(' · ')}</p>}
            {p.options?.length > 1 && <p className="cl-off">{p.option_label} : {p.options.join(', ')}</p>}
            <h4>Explication du produit</h4><p className="cl-txt">{p.brief || p.description || 'La boutique n’a pas encore rempli l’explication.'}</p>
            <h4>Ce que vous pouvez dire au client</h4>{p.pitch ? <><p className="cl-txt">{p.pitch}</p><button type="button" className="lv-btn ghost" onClick={() => cp(p.id, p.pitch)}>{copied === p.id ? '✓ Copié' : 'Copier les phrases'}</button></> : <p className="cl-txt lv-mute">Pas encore rempli par la boutique.</p>}
            {p.videos?.length > 0 && <><h4>Vidéos</h4><div className="cl-vids">{p.videos.map((v: string, i: number) => <a key={i} className="lv-btn ghost" href={v} target="_blank" rel="noopener">{vname(v)} {i + 1}</a>)}</div></>}
            <a className="lv-link" href={'/produit/' + p.id} target="_blank" rel="noopener">Voir la page du produit ↗</a>
            {(m || t) && <p className="lv-mute sm">{[m ? 'Facebook/Instagram : ' + m.active + ' pub' + (m.active > 1 ? 's' : '') + ' active' + (m.active > 1 ? 's' : '') + ' sur ' + m.ads : '', t ? 'TikTok : ' + t.active + ' sur ' + t.ads : ''].filter(Boolean).join(' · ')}{p.spend_2d ? ' · ' + num(p.spend_2d) + ' F de pub ces 2 derniers jours' : ''}</p>}
          </div>}
        </article>); })}</div>
    </> : <div className="cl-drvs">{!d.drivers.length ? <Empty t="Aucun livreur connecté" s="La boutique ajoute les livreurs dans son espace." /> : d.drivers.map((x: any) => (
      <div key={x.name} className="cl-drow"><span className="cl-av">{first(x.name).slice(0, 1)}</span>
        <span className="cl-tx"><b>{x.name}</b><small>{[x.area, x.ongoing ? x.ongoing + ' colis en cours' : 'Libre', x.today ? x.today + ' livré' + (x.today > 1 ? 's' : '') + ' aujourd’hui' : ''].filter(Boolean).join(' · ')}</small>
          <small>{x.all_products ? 'Tous les produits' : 'Produits : ' + (x.products || []).join(', ')}</small></span>
        {x.phone && <a className="cl-call" href={telHref(x.phone)} aria-label={'Appeler ' + x.name}>{I.phone}</a>}</div>))}</div>}
  </div></div>;
}

// Position du téléphone (GPS) : obligatoire pour l'équipe.
function getPos(): Promise<GeolocationPosition> {
  return new Promise((ok, ko) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return ko('unsupported');
    navigator.geolocation.getCurrentPosition(ok, (e) => ko(e.code === 1 ? 'denied' : 'failed'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  });
}

// Bloque l'application tant que la position n'est pas partagée, puis l'envoie toutes les 2 minutes (application ouverte).
function LocGate({ children, onOut }: { children: React.ReactNode; onOut: () => void }) {
  const [st, setSt] = useState<'wait' | 'ok' | 'denied' | 'failed'>(() => { try { return Date.now() - Number(localStorage.getItem('lv-pos') || 0) < 12 * 3600e3 ? 'ok' : 'wait'; } catch { return 'wait'; } });
  // Position déjà partagée dans les 12 dernières heures : l'app s'ouvre, la nouvelle position arrive pendant ce temps.
  const ios = useMemo(() => typeof navigator !== 'undefined' && /iphone|ipad/i.test(navigator.userAgent), []);
  const send = useCallback(async () => {
    try {
      const p = await getPos();
      setSt('ok'); try { localStorage.setItem('lv-pos', String(Date.now())); } catch {}
      sb().rpc('staff_presence', { p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_acc: Math.round(p.coords.accuracy || 0) }).then(() => {}, () => {});
    } catch (e) { try { localStorage.removeItem('lv-pos'); } catch {} setSt(e === 'denied' ? 'denied' : 'failed'); }
  }, []);
  useEffect(() => {
    send(); const t = setInterval(send, 120000);
    const f = () => document.visibilityState === 'visible' && send(); document.addEventListener('visibilitychange', f);
    let perm: any; try { (navigator as any).permissions?.query({ name: 'geolocation' }).then((x: any) => { perm = x; x.onchange = () => send(); }); } catch { /* facultatif */ }
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); if (perm) perm.onchange = null; };
  }, [send]);
  if (st === 'ok') return <>{children}</>;
  return (
    <div className="lv lv-center"><div className="lv-card lv-narrow lv-loc">
      <span className="lv-loc-ic" aria-hidden="true">{I.mapPin}</span>
      <h1>{st === 'wait' ? 'Recherche de votre position…' : 'Partagez votre position'}</h1>
      {st === 'wait' ? <p className="lv-mute">Acceptez quand le téléphone demande l’accès à votre position.</p> : <>
        <p className="lv-mute">La position est obligatoire pendant le travail.</p>
        {st === 'denied' ? <ol className="lv-steps">{ios ? <><li>Ouvrez <b>Réglages</b> → <b>Confidentialité</b> → <b>Service de localisation</b> : activé.</li><li>Puis <b>Réglages</b> → <b>Safari</b> (ou l’application) → <b>Position</b> → <b>Demander</b> ou <b>Autoriser</b>.</li><li>Revenez ici et touchez « Réessayer ».</li></>
          : <><li>Touchez le <b>cadenas</b> (ou ⓘ) à gauche de l’adresse, puis <b>Autorisations</b>.</li><li>Mettez <b>Position</b> sur <b>Autoriser</b>.</li><li>Revenez ici et touchez « Réessayer ».</li></>}</ol>
          : <p className="lv-msg">Activez la localisation (GPS) du téléphone dans le menu rapide, puis réessayez.</p>}
        <button type="button" className="lv-btn acc big" onClick={() => { setSt('wait'); send(); }}>Réessayer</button>
        <button type="button" className="lv-btn ghost" onClick={onOut}>Se déconnecter</button>
      </>}
    </div></div>
  );
}

// Closeur à l'étranger : réglages de son pays (kilométrage, numéros, dépôts, compagnies) et ses livreurs.
function CloserCountry({ me, say, onClose }: { me: Me; say: (m: string) => void; onClose: () => void }) {
  const [d, setD] = useState<any>(null); const [f, setF] = useState<any>(null); const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState<any>(null); const [code, setCode] = useState<any>(null);
  const c = country(me.country); const [g, setG] = useState(() => mergeGuide(me.country || 'ML', null));
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc('closer_market'); if (error) return say(msg(error));
    setD(data); setG(mergeGuide(me.country || 'ML', data?.guide)); const m = data?.market;
    if (m) setF({ km_on: m.km_on, tiers: (m.km_tiers || []).map((t: any) => [String(t[0]), String(t[1])]), city: m.city, base_lat: m.base_lat, base_lng: m.base_lng, base_label: m.base_label || '',
      call: m.call_phone ? showPhone(m.call_phone) : '', wa: m.wa_phone ? showPhone(m.wa_phone) : '',
      pays: (m.pay_numbers || []).map((p: any) => ({ op: p.op || '', number: p.number ? showPhone(p.number) : '', name: p.name || '' })), companies: (m.companies || []).join('\n') });
  }, [say]);
  useEffect(() => { load(); }, [load]);
  const intl = (v: string) => { const x = v.replace(/[^\d+]/g, ''); return x ? (x.startsWith('+') ? x : '+' + c.dial + x.replace(/^0+(?=\d{8})/, '')) : ''; };
  async function here() {
    try { const p = await getPos(); setF({ ...f, base_lat: p.coords.latitude, base_lng: p.coords.longitude, base_label: f.base_label || 'Mon point de départ' }); say('Point de départ enregistré : pensez à « Enregistrer »'); }
    catch { say('Position refusée : autorisez la position pour ce site.'); }
  }
  async function save() {
    setBusy(true);
    const tiers = f.tiers.map((t: string[]) => [parseFloat(t[0].replace(',', '.')), parseInt(t[1].replace(/\D/g, ''), 10)]).filter((t: number[]) => t[0] > 0 && t[1] >= 0);
    const { error } = await sb().rpc('closer_market_save', { p: {
      km_on: f.km_on, km_tiers: tiers, city: f.city, base_lat: f.base_lat, base_lng: f.base_lng, base_label: f.base_label,
      call_phone: f.call.trim() ? intl(f.call) : null, wa_phone: f.wa.trim() ? intl(f.wa) : null,
      pay_numbers: f.pays.filter((p: any) => p.number.trim()).map((p: any) => ({ op: p.op || 'Mobile Money', number: intl(p.number).replace(/^\+/, ''), name: p.name || null })),
      companies: f.companies.split('\n').map((x: string) => x.trim()).filter(Boolean) } });
    setBusy(false);
    if (error) return say(msg(error)); say('Réglages de votre pays enregistrés'); load();
  }
  async function newCode(x: any) {
    const { data, error } = await sb().rpc('closer_driver_code', { p_member: x.id }); if (error) return say(msg(error));
    setCode({ name: x.name, phone: x.phone, code: data });
  }
  async function remove(x: any) { const { error } = await sb().rpc('closer_remove_driver', { p_member: x.id }); if (error) return say(msg(error)); say(x.name + ' retiré'); load(); }
  const text = (k: any) => 'Bonjour ' + first(k.name) + ', tu es livreur de ' + me.shop + ' (' + c.name + ').\n1. Installe l’app : ' + location.origin + '/installer?r=livreur\n2. Choisis « Livreur », tape ton numéro ' + showPhone(k.phone) + ' et le code ' + String(k.code).replace(/(\d{3})(\d{3})/, '$1 $2') + ' (valable 7 jours).';

  return <Sheet title={c.flag + ' Mon pays : ' + c.name} onClose={onClose}>
    {!d || !f ? (d && !d.market ? <p className="lv-mute">La boutique n’a pas encore ouvert {c.name}. Demandez-lui de l’ouvrir dans « Pays et marchés ».</p> : <Skel />) : <>
      <h3 className="cc-h">{I.truck} Livraison en ville ({f.city})</h3>
      <label className="cc-sw"><input type="checkbox" checked={f.km_on} onChange={(e) => setF({ ...f, km_on: e.target.checked })} /><span><b>Kilométrage {f.km_on ? 'activé' : 'désactivé'}</b>
        <small>{f.km_on ? 'Le client paie la livraison selon la distance depuis votre point de départ.' : 'Le client ne paie pas la livraison. Vous payez vos livreurs en espèces.'}</small></span></label>
      {f.km_on && <>
        <div className="cc-tiers">{f.tiers.map((t: string[], i: number) => <span key={i}>≤ <input inputMode="decimal" value={t[0]} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x: string[], j: number) => j === i ? [e.target.value, x[1]] : x) })} /> km : <input inputMode="numeric" value={t[1]} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x: string[], j: number) => j === i ? [x[0], e.target.value] : x) })} /> {curShort(me.currency || c.cur)}</span>)}</div>
        <button type="button" className="lv-btn ghost" onClick={here}>{I.mapPin} {f.base_lat ? 'Point de départ enregistré · changer avec ma position' : 'Utiliser ma position comme point de départ'}</button>
      </>}
      <label className="lv-f"><span>Ville principale</span><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
      <h3 className="cc-h">{I.phone} Numéros montrés aux clients</h3>
      <label className="lv-f"><span>Appel (vide = votre numéro)</span><input inputMode="tel" value={f.call} placeholder={'+' + c.dial + ' …'} onChange={(e) => setF({ ...f, call: e.target.value })} /></label>
      <label className="lv-f"><span>WhatsApp</span><input inputMode="tel" value={f.wa} placeholder={'+' + c.dial + ' …'} onChange={(e) => setF({ ...f, wa: e.target.value })} /></label>
      <h3 className="cc-h">{I.creditCard} Numéros de dépôt (Mobile Money)</h3>
      {f.pays.map((p: any, i: number) => <div key={i} className="cc-pay">
        <select value={p.op} onChange={(e) => setF({ ...f, pays: f.pays.map((x: any, j: number) => j === i ? { ...x, op: e.target.value } : x) })}><option value="">Moyen</option>{(g?.money || ['Mobile Money']).map((o) => <option key={o}>{o}</option>)}</select>
        <input inputMode="tel" value={p.number} placeholder="Numéro" onChange={(e) => setF({ ...f, pays: f.pays.map((x: any, j: number) => j === i ? { ...x, number: e.target.value } : x) })} />
        <button type="button" className="lv-ib" onClick={() => setF({ ...f, pays: f.pays.filter((_: any, j: number) => j !== i) })}>×</button></div>)}
      {f.pays.length < 6 && <button type="button" className="lv-btn ghost" onClick={() => setF({ ...f, pays: [...f.pays, { op: g?.money?.[0] || '', number: '', name: '' }] })}>+ Numéro de dépôt</button>}
      <h3 className="cc-h">{I.package} Compagnies pour les régions</h3>
      <textarea className="cc-ta" rows={3} value={f.companies} placeholder={(g?.transport || []).join('\n')} onChange={(e) => setF({ ...f, companies: e.target.value })} />
      <p className="lv-mute sm">Le client ne voit pas de prix : donnez-le-lui au téléphone.</p>
      <button type="button" className="lv-btn acc big" disabled={busy} onClick={save}>{busy ? <i className="lv-spin" /> : 'Enregistrer'}</button>

      <h3 className="cc-h">{I.bike} Mes livreurs ({d.drivers.length})</h3>
      {d.drivers.map((x: any) => <div key={x.id} className="cc-drv">
        <div><b>{x.name}</b><span>{showPhone(x.phone)} · {[x.district, x.city].filter(Boolean).join(', ')}</span>
          <small>{x.status === 'active' ? 'Connecté' : 'Code envoyé, pas encore connecté'} · {x.ongoing} en cours · {x.delivered} livrée{x.delivered > 1 ? 's' : ''}</small></div>
        <div className="cc-acts"><button type="button" onClick={() => setAdd({ ...x })}>Modifier</button><button type="button" onClick={() => newCode(x)}>Code</button><button type="button" onClick={() => remove(x)}>Retirer</button></div>
      </div>)}
      <button type="button" className="lv-btn acc" onClick={() => setAdd({ name: '', phone: '', city: f.city, district: '' })}>+ Ajouter un livreur</button>
      {g && <details className="cc-guide"><summary>{I.thumbsUp} Guide {c.name}</summary><p><b>Mobile Money :</b> {g.money.join(', ')}</p><p><b>Villes :</b> {g.cities.join(', ')}</p><p><b>Colis :</b> {g.transport.join(' · ')}</p><p><b>Astuce :</b> {g.ads[0]}</p></details>}
    </>}
    {add && <DriverEdit c={c} x={add} onClose={() => setAdd(null)} onDone={(r: any) => { setAdd(null); load(); if (r?.code) setCode(r); else say('Livreur mis à jour'); }} />}
    {code && <Sheet title={'Code de ' + first(code.name)} onClose={() => setCode(null)}>
      <p className="lv-msg">Code <b className="mono">{String(code.code).replace(/(\d{3})(\d{3})/, '$1 $2')}</b> · valable 7 jours, une seule fois.</p>
      {waAny(code.phone, text(code)) && <a className="lv-btn wa big" href={waAny(code.phone, text(code))!} target="_blank" rel="noopener">Envoyer sur WhatsApp</a>}
      <button type="button" className="lv-btn ghost" onClick={() => { navigator.clipboard?.writeText(text(code)).then(() => say('Message copié'), () => {}); }}>Copier le message</button>
    </Sheet>}
  </Sheet>;
}

function DriverEdit({ c, x, onClose, onDone }: any) {
  const [f, setF] = useState({ name: x.name || '', phone: x.phone ? showPhone(x.phone) : '', city: x.city || '', district: x.district || '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    setErr('');
    const digits = f.phone.replace(/[^\d+]/g, ''); const ph = digits.startsWith('+') ? digits : '+' + c.dial + digits;
    if (f.name.trim().length < 2) return setErr('Entrez le nom.');
    if (f.city.trim().length < 2 || f.district.trim().length < 2) return setErr('La ville et le quartier sont obligatoires.');
    setBusy(true);
    const r = x.id ? await sb().rpc('closer_update_driver', { p_member: x.id, p_name: f.name, p_phone: ph, p_city: f.city, p_district: f.district })
      : await sb().rpc('closer_add_driver', { p_name: f.name, p_phone: ph, p_city: f.city, p_district: f.district });
    setBusy(false);
    if (r.error) return setErr(msg(r.error));
    onDone(x.id ? null : { name: f.name, phone: ph.replace(/^\+/, ''), code: r.data });
  }
  return <Sheet title={x.id ? 'Modifier le livreur' : 'Ajouter un livreur'} onClose={onClose}>
    <label className="lv-f"><span>Nom et prénom</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
    <label className="lv-f"><span>Numéro opérationnel (sert à sa connexion)</span><div className="lv-ph"><em>{c.flag} +{c.dial}</em><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div></label>
    <label className="lv-f"><span>Ville</span><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
    <label className="lv-f"><span>Quartier</span><input value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })} /></label>
    <p className="lv-mute sm">Pays : {c.flag} {c.name}.{x.id && x.phone ? ' Si vous changez le numéro, il devra se reconnecter avec un nouveau code.' : ''}</p>
    {err && <p className="lv-err">{err}</p>}
    <button type="button" className="lv-btn acc big" disabled={busy} onClick={save}>{busy ? <i className="lv-spin" /> : x.id ? 'Enregistrer' : 'Créer et obtenir son code'}</button>
  </Sheet>;
}

// Agence partenaire : services, relevé du mois, stock confié (avec son comptage).
function AgencyPanel({ me, say }: { me: Me; say: (m: string) => void }) {
  const [d, setD] = useState<any>(null); const [open, setOpen] = useState(false); const [cnt, setCnt] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const t = new Date().toISOString().slice(0, 10); const m0 = t.slice(0, 8) + '01';
    const { data, error } = await sb().rpc('agency_me', { p_from: m0, p_to: t }); if (error) return say(msg(error)); setD(data);
  }, [say]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const st = d.statement; const cur = curShort(me.currency || 'XOF');
  async function count(pid: string) {
    const v = parseInt((cnt[pid] || '').replace(/\D/g, ''), 10); if (!(v >= 0)) return;
    const { error } = await sb().rpc('agency_count', { p_product: pid, p_counted: v }); if (error) return say(msg(error));
    setCnt((x) => { const y = { ...x }; delete y[pid]; return y; }); say('Comptage envoyé à la boutique'); load();
  }
  return <section className="ag-panel">
    <div className="ag-tags">{(d.services || []).map((x: string) => <span key={x}>{x === 'livraison' ? (I.truck + ' Livraison') : (I.package + ' Stockage')}</span>)}</div>
    <div className="ag-kp">
      <div><b>{st.delivered}</b><small>livrés ce mois</small></div>
      {(d.services || []).includes('stockage') && <div><b>{st.prepared}</b><small>préparés</small></div>}
      <div className="hot"><b>{num(st.total)} {cur}</b><small>votre relevé du mois</small></div>
      {st.cash_to_remit > 0 && <div><b>{num(st.cash_to_remit)} {cur}</b><small>encaissés à reverser{st.remit_days != null ? ' sous ' + st.remit_days + ' j' : ''}</small></div>}
    </div>
    {(d.services || []).includes('stockage') && <>
      <button type="button" className="lv-btn ghost" onClick={() => setOpen(!open)}>{I.package} Stock confié ({d.stock.reduce((a: number, x: any) => a + x.qty, 0)} unités) {open ? '▲' : '▼'}</button>
      {open && <div className="ag-stock">{!d.stock.length ? <p className="lv-mute sm">Aucun stock confié pour l’instant.</p> : d.stock.map((x: any) => <div key={x.product_id} className="ag-it">
        <span><b>{x.name}</b><small>Confié : {x.qty}{x.counted != null ? ' · votre comptage : ' + x.counted : ''}</small></span>
        <input inputMode="numeric" placeholder="Compté" value={cnt[x.product_id] ?? ''} onChange={(e) => setCnt({ ...cnt, [x.product_id]: e.target.value })} />
        <button type="button" disabled={cnt[x.product_id] === undefined} onClick={() => count(x.product_id)}>OK</button></div>)}</div>}
    </>}
  </section>;
}

// Ce que le livreur touche dans chaque quartier.
function AreaSheet({ px, onClose }: { px: { base: number; areas: any[] }; onClose: () => void }) {
  const [q, setQ] = useState(''); const k = q.trim().toLowerCase();
  const l = [...px.areas].sort((a, b) => a.p - b.p || String(a.n).localeCompare(b.n)).filter((a) => !k || [a.n, ...(a.a || [])].some((x: string) => String(x).toLowerCase().includes(k)));
  return <Sheet title="Mes prix par quartier" onClose={onClose}>
    <p className="lv-mute sm">Payé à chaque colis livré, même si la livraison est gratuite pour le client. Refus après votre appel : la moitié.</p>
    <input className="lv-in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un quartier" aria-label="Chercher un quartier" />
    <div className="lv-area">{l.map((a) => <div key={a.n}><span>{a.n}</span><b>{num(a.p)} F</b></div>)}{!l.length && <p className="lv-mute">Quartier absent : {num(px.base)} F (prix de base).</p>}</div>
  </Sheet>;
}
