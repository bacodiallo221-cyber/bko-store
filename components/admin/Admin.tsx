'use client';
import { I } from '@/lib/icons';
import Boundary from './Boundary';
import { useCallback, useEffect, useState } from 'react';
import lazy from 'next/dynamic';
import Link from 'next/link';
import InstallBar from '@/components/InstallBar';
import { RequestAccess, Suspended, type Access } from './Access';
import { sb, SHOP_SLUG, shopBase, authProviders } from '@/lib/supabase';
import { errText, num } from '@/lib/format';
import Orders from './Orders';
import Cockpit from './Cockpit';
import Backup from './Backup';
import { playSound, getPref } from '@/lib/sounds';
import OrderAlarm, { orderAlarm } from '@/components/OrderAlarm';
import { ZelvoLogo, ThemeButton } from '../Brand';

// Chaque page du menu se télécharge quand on en a besoin ; les plus utilisées sont préparées en silence.
const Wait = () => <p className="muted" style={{ marginTop: 24 }}>Chargement…</p>;
const PAGES: Record<string, () => Promise<any>> = { Owner: () => import('./Owner'), Markets: () => import('./Markets'), Products: () => import('./Products'), Zones: () => import('./Zones'), Team: () => import('./Team'), Settings: () => import('./Settings'), Invoices: () => import('./Invoices'), Clients: () => import('./Clients'), ClientFile: () => import('./ClientFile'), Studio: () => import('./Studio'), Veille: () => import('./Veille'), Finance: () => import('./Finance'), Ads: () => import('./Ads'), Dashboard: () => import('./Dashboard'), Cap: () => import('./Cap') };
const Owner: any = lazy(() => import('./Owner'), { loading: Wait, ssr: false });
const Markets: any = lazy(() => import('./Markets'), { loading: Wait, ssr: false });
const Products: any = lazy(() => import('./Products'), { loading: Wait, ssr: false });
const Zones: any = lazy(() => import('./Zones'), { loading: Wait, ssr: false });
const Team: any = lazy(() => import('./Team'), { loading: Wait, ssr: false });
const Settings: any = lazy(() => import('./Settings'), { loading: Wait, ssr: false });
const Invoices: any = lazy(() => import('./Invoices'), { loading: Wait, ssr: false });
const Clients: any = lazy(() => import('./Clients'), { loading: Wait, ssr: false });
const ClientFile: any = lazy(() => import('./ClientFile'), { loading: Wait, ssr: false });
const Studio: any = lazy(() => import('./Studio'), { loading: Wait, ssr: false });
const Veille: any = lazy(() => import('./Veille'), { loading: Wait, ssr: false });
const Finance: any = lazy(() => import('./Finance'), { loading: Wait, ssr: false });
const Ads: any = lazy(() => import('./Ads'), { loading: Wait, ssr: false });
const DashboardView: any = lazy(() => import('./Dashboard'), { loading: Wait, ssr: false });
const Cap: any = lazy(() => import('./Cap'), { loading: Wait, ssr: false });

export default function Admin() {
  const [session, setSession] = useState<any>(undefined);
  useEffect(() => {
    sb().auth.getSession().then(({ data }: any) => setSession(data.session));
    const { data } = sb().auth.onAuthStateChange((_e: any, s: any) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <main className="wrap"><p className="muted" style={{ marginTop: 40 }}>Chargement…</p></main>;
  if (session?.user?.is_anonymous) return <TeamGate />;
  if (!session) return <Login />;
  return <Dashboard session={session} />;
}

// Icône « Zelvo » ouverte par un livreur ou un closeur déjà connecté : on l'amène directement dans son espace.
export function TeamGate({ after }: { after?: string }) {
  const [no, setNo] = useState(false);
  useEffect(() => { let stop = false; const boss = new URLSearchParams(location.search).get('vendeur') === '1'; if (boss) { setNo(true); return; }
    const go = async (n: number): Promise<void> => { const { data, error } = await sb().rpc('driver_me'); if (stop) return; if (data) return location.replace('/equipe'); if (error && n < 3) { await new Promise((r) => setTimeout(r, 1500)); return go(n + 1); } if (error) return location.replace('/equipe'); setNo(true); };
    go(0); return () => { stop = true; }; }, []);
  return no ? <Login after={after} /> : <main className="wrap"><p className="muted" style={{ marginTop: 40 }}>Ouverture de votre espace…</p></main>;
}

// Connexion en une étape : choix du rôle, puis e-mail + mot de passe (vendeur) ou numéro + code (équipe).
// Le code par e-mail reste là pour la première fois et en cas d'oubli du mot de passe.
export function Login({ after }: { after?: string }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [show, setShow] = useState(false);
  const [mode, setMode] = useState<'pw' | 'code'>('pw');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [sent, setSent] = useState(false); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { try { const e = localStorage.getItem('zs-email'); if (e) setEmail(e); } catch {} }, []);
  const [hasGoogle, setHasGoogle] = useState(false);
  useEffect(() => { authProviders().then((x) => setHasGoogle(!!x.google)); }, []);
  const redirect = () => location.origin + '/auth/callback' + (after ? '?next=' + encodeURIComponent(after) : '');
  const done = (em: string) => { try { localStorage.setItem('zs-email', em); } catch {} if (after) location.replace(after); };
  const team = (k: string) => { location.href = '/equipe?r=' + k; };
  async function google() {
    setErr('');
    const { error } = await sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } });
    if (error) setErr(String(error.message).includes('provider') ? 'La connexion Google n’est pas encore activée. Utilisez le mot de passe ou le code.' : errText(error));
  }
  async function login(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { setErr('Entrez une adresse e-mail valide.'); return; }
    if (pw.length < 6) { setErr('Entrez votre mot de passe (ou « Recevoir un code » si vous n’en avez pas).'); return; }
    setBusy(true);
    const { error } = await sb().auth.signInWithPassword({ email: em, password: pw });
    setBusy(false);
    if (error) setErr(/invalid/i.test(String(error.message)) ? 'E-mail ou mot de passe incorrect. Pas encore de mot de passe ? Touchez « Recevoir un code ».' : errText(error));
    else done(em);
  }
  // Un seul e-mail : il contient un code ET un lien. Le code marche aussi dans l'app installée sur iPhone.
  async function mail(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { setErr('Entrez une adresse e-mail valide.'); return; }
    setBusy(true);
    const { error } = await sb().auth.signInWithOtp({ email: em, options: { emailRedirectTo: redirect() } });
    setBusy(false);
    if (error) setErr(String(error.message).includes('rate') ? 'Trop de demandes. Attendez une minute puis réessayez.' : errText(error));
    else { setEmail(em); setSent(true); setCode(''); setMsg('E-mail envoyé à ' + em + '. Recopiez le code reçu ci-dessous.'); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    const t = code.replace(/\D/g, '');
    if (t.length < 6) { setErr('Le code fait 6 chiffres (parfois 8). Regardez l’e-mail.'); return; }
    setBusy(true);
    const { error } = await sb().auth.verifyOtp({ email, token: t, type: 'email' });
    setBusy(false);
    if (error) setErr(/expired|invalid/i.test(String(error.message)) ? 'Code incorrect ou expiré. Demandez un nouveau code.' : errText(error));
    else done(email);
  }
  return (
    <main className="wrap" style={{ maxWidth: 440 }}>
      <header className="bar"><ZelvoLogo /><ThemeButton /></header>
      <section className="hero"><span className="kicker">Connexion</span><h1>Bon retour.</h1><p>Choisissez qui vous êtes, puis connectez-vous.</p></section>
      <div className="in-seg cx-roles" role="radiogroup" aria-label="Je suis">
        <button type="button" role="radio" aria-checked="true" className="on"><span>{I.store}</span>Vendeur</button>
        <button type="button" role="radio" aria-checked="false" onClick={() => team('livreur')}><span>{I.bike}</span>Livreur</button>
        <button type="button" role="radio" aria-checked="false" onClick={() => team('closeur')}><span>{I.phone}</span>Closeur</button>
        <button type="button" role="radio" aria-checked="false" onClick={() => team('agence')}><span>{I.building2}</span>Agence</button>
      </div>
      <div className="panel" style={{ marginTop: 12 }}>
        {mode === 'pw' ? <>
          <form onSubmit={login}>
            <div className="field" style={{ marginTop: 0 }}><label htmlFor="em">E-mail</label>
              <input id="em" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.com" /></div>
            <div className="field"><label htmlFor="pw">Mot de passe</label>
              <div className="cx-pw"><input id="pw" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="••••••••" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Cacher' : 'Afficher'}>{show ? 'Cacher' : 'Afficher'}</button></div></div>
            <div style={{ marginTop: 12 }}><button className="btn primary wide" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button></div>
          </form>
          <div className="cx-alt">
            <button type="button" className="btn wide" onClick={() => { setMode('code'); setErr(''); setMsg(''); }}>Pas de mot de passe ou oublié ? Recevoir un code</button>
            {hasGoogle && <button type="button" className="btn wide" onClick={google}>Continuer avec Google</button>}
          </div>
        </> : !sent ? <form onSubmit={mail}>
            <div className="field" style={{ marginTop: 0 }}><label htmlFor="em">Votre e-mail</label>
              <input id="em" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.com" /></div>
            <div style={{ marginTop: 10 }}><button className="btn primary wide" disabled={busy}>{busy ? 'Envoi…' : 'Recevoir mon code'}</button></div>
            <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Une fois connecté, créez votre mot de passe : la prochaine fois, connexion en une étape.</p>
            <button type="button" className="btn sm" onClick={() => setMode('pw')}>← Retour au mot de passe</button>
          </form> : <form onSubmit={verify}>
          <div className="field" style={{ marginTop: 0 }}><label htmlFor="otp">Code reçu par e-mail</label>
            <input id="otp" className="otp-in" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" autoFocus /></div>
          <div style={{ marginTop: 10 }}><button className="btn primary wide" disabled={busy}>{busy ? 'Vérification…' : 'Me connecter'}</button></div>
          <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Pas reçu ? Regardez dans « Spam » ou « Promotions ». Vous pouvez aussi toucher le lien de l’e-mail, sur ce même appareil.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn sm" disabled={busy} onClick={(e) => mail(e as any)}>Renvoyer un code</button>
            <button type="button" className="btn sm" onClick={() => { setSent(false); setMsg(''); setErr(''); }}>Changer d’e-mail</button>
          </div>
        </form>}
        {msg && <p className="info-line t-ok">{msg}</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </div>
      <p className="muted" style={{ textAlign: 'center', marginTop: 14, fontSize: 13.5 }}>Vous voulez vendre vos produits avec Zelvo ? Connectez-vous avec le code par e-mail, puis faites votre demande.</p>
      <InstallBar app="Zelvo" storeKey="zs-install-login" />
    </main>
  );
}

// Mot de passe : après une connexion par code, on propose d'en créer un pour se connecter en une étape.
export function PasswordBox({ session, toast, compact }: { session: any; toast: (m: string) => void; compact?: boolean }) {
  const has = !!session?.user?.user_metadata?.pw;
  const [open, setOpen] = useState(false); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [hide, setHide] = useState(() => { try { return compact && localStorage.getItem('zs-pw-later') === '1'; } catch { return false; } });
  if (compact && (has || hide)) return null;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (pw.length < 8) return setErr('8 caractères minimum.');
    if (pw !== pw2) return setErr('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: pw, data: { pw: true } });
    setBusy(false);
    if (error) return setErr(/same|different/i.test(String(error.message)) ? 'Choisissez un mot de passe différent de l’ancien.' : errText(error));
    setOpen(false); setPw(''); setPw2(''); toast('Mot de passe enregistré : connexion en une étape la prochaine fois');
  }
  return <div className={compact ? 'ib' : 'panel'} style={compact ? undefined : { marginBottom: 16 }}>
    <b>{I.lock} {has ? 'Mot de passe' : 'Connexion en une étape'}</b>
    <span className="muted" style={{ fontSize: 14 }}>{has ? 'Votre compte a un mot de passe. Vous pouvez le changer ici.' : 'Créez un mot de passe : la prochaine fois, e-mail + mot de passe et c’est tout, sans attendre de code.'}</span>
    {!open ? <div className="ib-row" style={{ marginTop: 6 }}><button type="button" className="btn sm primary" onClick={() => setOpen(true)}>{has ? 'Changer le mot de passe' : 'Créer mon mot de passe'}</button>
      {compact && <button type="button" className="btn sm" onClick={() => { try { localStorage.setItem('zs-pw-later', '1'); } catch {} setHide(true); }}>Plus tard</button>}</div>
    : <form onSubmit={save} style={{ display: 'grid', gap: 8, marginTop: 6, maxWidth: 360 }}>
      <input type="email" autoComplete="username" value={session?.user?.email || ''} readOnly hidden />
      <input type="password" autoComplete="new-password" placeholder="Nouveau mot de passe (8 caractères min.)" value={pw} onChange={(e) => setPw(e.target.value)} />
      <input type="password" autoComplete="new-password" placeholder="Retapez-le" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="ib-row"><button className="btn sm primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button><button type="button" className="btn sm" onClick={() => setOpen(false)}>Annuler</button></div>
    </form>}
  </div>;
}

const ICONS: Record<string, string> = {
  cap: '<circle cx="12" cy="12" r="9"/><path d="M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z"/>',
  markets: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  owner: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  finance: '<path d="M4 19h16"/><path d="M7 15l3-4 3 2 4-6"/><circle cx="17" cy="7" r="1.5"/>',
  home: '<path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/>', orders: '<path d="M4 4h2l2 12h11l2-8H7"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>',
  products: '<path d="M3 7 12 3l9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>', clients: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M17 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-6"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', invoices: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/>',
  zones: '<path d="M2 6h12v10H2zM14 10h4l4 3v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>', team: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  shop: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', veille: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/>', studio: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>', file: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18"/>', more: '<path d="M4 6h16M4 12h16M4 18h16"/>', out: '<path d="M9 21H4V3h5M16 17l5-5-5-5M21 12H9"/>',
};
const Ico = ({ k }: { k: string }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[k] }} />;
const NAV: [string | null, [string, string][]][] = [
  [null, [['home', 'Accueil'], ['cap', 'Mon cap'], ['orders', 'Commandes'], ['file', 'Fichier clients'], ['products', 'Produits'], ['clients', 'Clients et relances']]],
  ['Ventes', [['finance', 'Bénéfices et dépenses'], ['veille', 'Veille produits'], ['studio', 'Studio IA'], ['stats', 'Pub Meta et TikTok'], ['invoices', 'Factures et proformas']]],
  ['Logistique', [['zones', 'Zones et gares'], ['markets', 'Pays et marchés'], ['team', 'Équipe et livreurs']]],
  ['Boutique', [['settings', 'Réglages']]],
];
const TITLES: Record<string, string> = { ...Object.fromEntries(NAV.flatMap(([, l]) => l)), owner: 'Propriétaire · toute l’application' };
const NAV_OWNER: typeof NAV = [...NAV, ['Plateforme', [['owner', 'Propriétaire']]]];

function Dashboard({ session }: { session: any }) {
  const [shop, setShop] = useState<any>(undefined);
  const [tab, setTabRaw] = useState('home');
  const [sheet, setSheet] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [pulse, setPulse] = useState(0); const [toCall, setToCall] = useState(0);
  const [reqs, setReqs] = useState<any[]>([]); const [reqSeen, setReqSeen] = useState('');
  const toast = useCallback((m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(''), 2800); }, []);
  const setTab = useCallback((t: string) => { setTabRaw(t); setSheet(false); try { history.replaceState(null, '', '#' + t); } catch {} window.scrollTo({ top: 0 }); }, []);
  useEffect(() => { const h = location.hash.slice(1); if (h && (TITLES[h] || h === 'home')) setTabRaw(h); }, []);

  const [weak, setWeak] = useState(false); const [slow, setSlow] = useState(false); const [access, setAccess] = useState<Access>(null); const [ownerN, setOwnerN] = useState(0);
  // Dernière fiche de la boutique gardée sur ce téléphone : l'écran s'ouvre tout de suite, puis se met à jour.
  const keep = () => { try { const x = JSON.parse(localStorage.getItem('zs-shop') || 'null'); return x?.uid === session?.user?.id ? x.shop : null; } catch { return null; } };
  const drop = () => { try { localStorage.removeItem('zs-shop'); } catch {} };
  useEffect(() => { const k = keep(); if (k) setShop((v: any) => v || k); const t = setTimeout(() => { for (const n of ['Products', 'Clients', 'Team']) PAGES[n]().catch(() => {}); }, 5000); return () => clearTimeout(t); }, []); // eslint-disable-line
  const loadShop = useCallback(async () => {
    // Tout part en même temps (au lieu de trois attentes à la suite).
    const known = keep()?.id; const uid = session?.user?.id;
    const [{ data: acc, error: e1 }, { data: mem, error: e2 }, first] = await Promise.all([sb().rpc('my_access'), sb().rpc('my_memberships'), known ? sb().from('shops').select('*').eq('id', known).maybeSingle() : Promise.resolve({ data: null })]) as any[];
    // Réseau coupé : ce n'est pas une boutique absente. On garde l'écran ouvert ou on le dit, puis on réessaie tout seul.
    if (e2 || (e1 && !mem?.length)) { setWeak(true); return; }
    setAccess(acc || null);
    if (acc?.suspended) { setWeak(false); drop(); setShop(null); return; }
    const admin = (mem || []).find((m: any) => m.role === 'owner' || m.role === 'manager');
    if (!admin) { setWeak(false); drop(); setShop(null); return; }
    const data = first?.data?.id === admin.shop_id ? first.data : (await sb().from('shops').select('*').eq('id', admin.shop_id).single()).data;
    if (!data) { setWeak(true); return; }
    setWeak(false); setShop(data); if (data && uid) try { localStorage.setItem('zs-shop', JSON.stringify({ uid, shop: Object.fromEntries(Object.entries(data).filter(([k]) => !/token|secret|key/i.test(k))) })); } catch {}
  }, [session?.user?.id]);
  useEffect(() => { loadShop(); }, [loadShop]);
  useEffect(() => { if (!weak) return; const go = () => { loadShop(); }; const t = setInterval(go, 6000); window.addEventListener('online', go); return () => { clearInterval(t); window.removeEventListener('online', go); }; }, [weak, loadShop]);
  useEffect(() => { if (shop !== undefined) return; const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t); }, [shop]);
  useEffect(() => { if (!access?.owner) return; sb().rpc('platform_overview').then(({ data }: any) => setOwnerN((data?.requests || []).filter((r: any) => r.status === 'pending').length)); }, [access?.owner]);

  // Nombre de commandes à appeler (pastille rouge du menu)
  useEffect(() => {
    if (!shop) return;
    sb().from('orders').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id).in('status', ['a_appeler', 'pas_reponse', 'a_rappeler'])
      .then(({ count }: any) => setToCall(count || 0));
  }, [shop, pulse]);
  // Pubs en ligne : quand l'espace closeur est actif, synchronisation discrète Meta et TikTok (2 derniers jours)
  // dès l'ouverture de l'espace vendeur, puis toutes les 2 heures, pour que les closeurs sachent quels produits sont en pub.
  useEffect(() => {
    if (!shop?.closers_on) return;
    const run = async () => {
      const { data: i } = await sb().from('shop_integrations').select('meta_token,tiktok_token,last_sync_at,tiktok_last_sync_at').eq('shop_id', shop.id).maybeSingle();
      if (!i) return; const old = (t?: string | null) => !t || Date.now() - +new Date(t) > 2 * 3600e3;
      const { data: { session: s } } = await sb().auth.getSession(); const d = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
      const call = (u: string) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s?.access_token || '') }, body: JSON.stringify({ shop: shop.id, from: d(1), to: d(0) }) }).catch(() => null);
      if (i.meta_token && old(i.last_sync_at)) await call('/api/meta-sync');
      if (i.tiktok_token && old(i.tiktok_last_sync_at)) await call('/api/tiktok-sync');
    };
    run(); const t = setInterval(run, 2 * 3600e3); return () => clearInterval(t);
  }, [shop]);
  // Demandes de paiement des closeurs : pastille sur « Équipe », bandeau, son et notification du navigateur.
  useEffect(() => {
    if (!shop) return;
    let first = true; let known = new Set<string>();
    const load = async () => {
      const { data } = await sb().from('closer_payout_requests').select('id, amount, created_at, m:shop_members(display_name)').eq('shop_id', shop.id).eq('status', 'en_attente').order('created_at', { ascending: false });
      const list = data || []; const fresh = list.filter((r: any) => !known.has(r.id));
      if (!first && fresh.length) {
        if (getPref('sndOn', true)) playSound(getPref('snd', 'tching'), 1);
        try { if (Notification.permission === 'granted') new Notification('Demande de paiement', { body: (fresh[0].m?.display_name || 'Un closeur') + ' demande ' + fresh[0].amount + ' F' }); } catch {}
      }
      known = new Set(list.map((r: any) => r.id)); first = false; setReqs(list);
    };
    load(); const t = setInterval(load, 60000);
    const ch = sb().channel('reqs-' + shop.id).on('postgres_changes', { event: '*', schema: 'public', table: 'closer_payout_requests', filter: 'shop_id=eq.' + shop.id }, () => load()).subscribe();
    return () => { clearInterval(t); sb().removeChannel(ch); };
  }, [shop, pulse]);
  // Temps réel pour tout l'espace vendeur : « Tching ! » à chaque nouvelle commande, quel que soit l'onglet ouvert.
  useEffect(() => {
    if (!shop) return;
    const ch = sb().channel('admin-' + shop.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: 'shop_id=eq.' + shop.id }, (p: any) => {
        orderAlarm({ n: p.new.number, title: 'Nouvelle commande n° ' + p.new.number, body: p.new.customer_name });
        setTimeout(() => setPulse((x) => x + 1), 600);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'shop_id=eq.' + shop.id }, () => setPulse((x) => x + 1))
      .subscribe();
    return () => { sb().removeChannel(ch); };
  }, [shop]);

  if (shop === undefined && (weak || slow)) return <main className="wrap" style={{ maxWidth: 440 }}><div className="panel" style={{ marginTop: 40 }} role="status"><h1 style={{ fontSize: 22, marginTop: 0 }}>Connexion internet faible</h1><p className="muted">Vous êtes toujours connecté. Votre boutique s’ouvrira toute seule dès que le réseau revient.</p><button type="button" className="btn primary wide" onClick={() => loadShop()}>Réessayer</button></div></main>;
  if (shop === undefined) return <main className="wrap"><p className="muted" style={{ marginTop: 40 }}>Chargement…</p></main>;
  if (shop === null) {
    if (access?.suspended) return <Suspended a={access.suspended} />;
    if (access?.owner || access?.request?.status === 'accepted') return <CreateShop onDone={loadShop} email={session.user?.email} suggested={access?.request?.shop_name} />;
    return <RequestAccess access={access} email={session.user?.email} onDone={loadShop} />;
  }
  const nav = access?.owner ? NAV_OWNER : NAV;

  const badge = (k: string) => (k === 'orders' && toCall > 0 ? <span className="zs-k r">{toCall}</span> : k === 'owner' && ownerN > 0 ? <span className="zs-k r" title="Demandes de vendeurs">{ownerN}</span> : k === 'team' && reqs.length > 0 ? <span className="zs-k r" title="Demandes de paiement">{reqs.length}</span> : null);
  const item = ([k, l]: [string, string]) => <button key={k} type="button" className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}><Ico k={k} />{l}{badge(k)}</button>;
  return (
    <div className="zs">
      <aside className="zs-side" aria-label="Menu">
        <div className="zs-ws">{shop.logo_url ? <img src={shop.logo_url} alt="" /> : <i>{(shop.name || 'Z').slice(0, 2).toUpperCase()}</i>}<div><b>{shop.name}</b><small>Zelvo · espace vendeur</small></div></div>
        <nav>{nav.map(([g, items]) => <div key={g || 'main'}>{g && <div className="zs-sec">{g}</div>}{items.map(item)}</div>)}</nav>
        <div className="zs-foot">
          <Link href={shopBase(shop.slug) || '/'} target="_blank" className="zs-shop"><Ico k="shop" />Voir la boutique</Link>
          <div className="zs-row"><ThemeButton /><button type="button" className="btn sm" onClick={() => { drop(); sb().auth.signOut(); }}>Quitter</button><span className="zs-z"><ZelvoLogo size={20} /></span></div>
        </div>
      </aside>
      <main className="zs-main">
        <header className="zs-top"><ZelvoLogo size={24} /><div className="zs-sp" /><Link href={shopBase(shop.slug) || '/'} target="_blank" className="btn sm">Boutique ↗</Link><ThemeButton /></header>
        <InstallBar app="Zelvo" storeKey="zs-install" />
        {tab === 'home' && <PasswordBox session={session} toast={toast} compact />}
        {reqs.length > 0 && tab !== 'team' && reqSeen !== reqs[0].id && <div className="zs-req"><button type="button" onClick={() => setTab('team')}>{I.wallet} {reqs[0].m?.display_name || 'Un closeur'} demande son paiement : {num(reqs[0].amount)} F{reqs.length > 1 ? ' (+' + (reqs.length - 1) + ' autre' + (reqs.length > 2 ? 's' : '') + ')' : ''} <b>Payer →</b></button><button type="button" className="x" aria-label="Masquer" onClick={() => setReqSeen(reqs[0].id)}>✕</button></div>}
        {tab !== 'home' && <h1 className="zs-title">{TITLES[tab]}</h1>}
        <Boundary key={tab} name={tab}>
        {tab === 'home' && <Backup shop={shop} toast={toast} compact />}
        {tab === 'home' && <Cockpit shop={shop} toast={toast} onGo={setTab} pulse={pulse} />}
        {tab === 'cap' && <Cap shop={shop} toast={toast} onGo={setTab} onSaved={loadShop} />}
        {tab === 'orders' && <Orders shop={shop} toast={toast} />}
        {tab === 'file' && <ClientFile shop={shop} toast={toast} />}
        {tab === 'veille' && <Veille shop={shop} toast={toast} onGo={setTab} />}
        {tab === 'finance' && <Finance shop={shop} toast={toast} />}
        {tab === 'studio' && <Studio shop={shop} toast={toast} />}
        {tab === 'stats' && <><Ads shop={shop} toast={toast} onStudio={() => setTab('studio')} /><h2 className="ad-h" style={{ marginTop: 30 }}>Détails par produit</h2><DashboardView shop={shop} toast={toast} /></>}
        {tab === 'clients' && <Clients shop={shop} toast={toast} onSaved={loadShop} />}
        {tab === 'invoices' && <Invoices shop={shop} toast={toast} />}
        {tab === 'products' && <Products shop={shop} toast={toast} />}
        {tab === 'zones' && <Zones shop={shop} toast={toast} onSaved={loadShop} />}
        {tab === 'markets' && <Markets shop={shop} toast={toast} onSaved={loadShop} onGo={setTab} />}
        {tab === 'team' && <Team shop={shop} toast={toast} />}
        {tab === 'settings' && <><PasswordBox session={session} toast={toast} /><Settings shop={shop} toast={toast} onSaved={loadShop} /></>}
        {tab === 'owner' && access?.owner && <Owner toast={toast} onCount={setOwnerN} />}
        </Boundary>
      </main>
      <nav className="zs-tab" aria-label="Menu rapide">
        {([['home', 'Accueil'], ['orders', 'Commandes'], ['products', 'Produits'], ['clients', 'Clients']] as [string, string][]).map(([k, l]) => (
          <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ico k={k} />{l}{k === 'orders' && toCall > 0 && <span className="zs-k r">{toCall}</span>}</button>))}
        <button type="button" className={sheet || !['home', 'orders', 'products', 'clients'].includes(tab) ? 'on' : ''} onClick={() => setSheet(!sheet)}><Ico k="more" />Plus</button>
      </nav>
      {sheet && <div className="zs-sheet" onClick={(e) => { if (e.target === e.currentTarget) setSheet(false); }}><div className="in" role="dialog" aria-label="Toutes les rubriques">
        <b>Toutes les rubriques</b>
        <div className="gr">{nav.flatMap(([, l]) => l).filter(([k]) => !['home', 'orders', 'products', 'clients'].includes(k)).map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ico k={k} />{l}</button>)}
          <Link href={shopBase(shop.slug) || '/'} target="_blank"><Ico k="shop" />Voir la boutique</Link><button type="button" onClick={() => sb().auth.signOut()}><Ico k="out" />Quitter</button></div></div></div>}
      <OrderAlarm onOpen={() => setTab('orders')} onNew={() => setTimeout(() => setPulse((x) => x + 1), 800)} />
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

function CreateShop({ onDone, email, suggested }: { onDone: () => void; email?: string; suggested?: string }) {
  const mk = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const [name, setName] = useState(suggested || 'BKO-STORE'); const [slug, setSlug] = useState(suggested ? mk(suggested) : SHOP_SLUG); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) { setErr('Identifiant : lettres minuscules, chiffres et tirets (3 à 40 caractères).'); return; }
    setBusy(true); const { error } = await sb().rpc('create_shop', { p_name: name, p_slug: slug }); setBusy(false);
    if (error) setErr(errText(error)); else onDone();
  }
  return (
    <main className="wrap" style={{ maxWidth: 480 }}>
      <header className="bar"><ZelvoLogo /><ThemeButton /></header>
      <section className="hero">{suggested && <span className="kicker">Demande acceptée</span>}<h1>Créer votre boutique</h1><p>Connecté avec {email}. Cette étape ne se fait qu’une fois.</p></section>
      <form className="panel" style={{ marginTop: 16 }} onSubmit={create}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="sn">Nom de la boutique</label><input id="sn" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ss">Identifiant (dans l’adresse du site)</label><input id="ss" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          <small className="muted" style={{ display: 'block', marginTop: 6, overflowWrap: 'anywhere' }}>Adresse de votre boutique : {typeof location !== 'undefined' ? location.host : ''}{shopBase(slug) || '/'}</small></div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 12 }}><button className="btn primary wide" disabled={busy}>{busy ? 'Création…' : 'Créer la boutique'}</button></div>
      </form>
    </main>
  );
}
