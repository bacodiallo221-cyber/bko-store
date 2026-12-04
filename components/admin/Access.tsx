'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { ZelvoLogo, ThemeButton } from '../Brand';

// Écrans avant l'espace vendeur : demande pour vendre, attente, refus, boutique suspendue.
export type Access = { owner: boolean; request: any; suspended: any; places_left: number } | null;

function Frame({ children, title, kicker }: { children: React.ReactNode; title: string; kicker?: string }) {
  return <main className="wrap" style={{ maxWidth: 480 }}>
    <header className="bar"><ZelvoLogo /><ThemeButton /></header>
    <section className="hero">{kicker && <span className="kicker">{kicker}</span>}<h1>{title}</h1></section>
    <div style={{ marginTop: 16 }}>{children}</div>
    <p style={{ textAlign: 'center', marginTop: 18 }}><button type="button" className="btn sm" onClick={() => sb().auth.signOut()}>Se déconnecter</button></p>
  </main>;
}

export function Suspended({ a }: { a: any }) {
  return <Frame title="Boutique suspendue" kicker={a?.name}>
    <div className="panel"><p>Votre boutique et votre espace vendeur sont fermés par le propriétaire de Zelvo.</p>
      {a?.reason && <p className="info-line t-warn">Motif : {a.reason}</p>}
      <p className="muted" style={{ fontSize: 14, marginTop: 10 }}>Vos données sont gardées. Contactez le propriétaire de l’application pour en parler : lui seul peut réactiver votre accès.</p></div>
  </Frame>;
}

export function RequestAccess({ access, email, onDone }: { access: Access; email?: string; onDone: () => void }) {
  const r = access?.request;
  const [f, setF] = useState({ name: r?.full_name || '', phone: '', shop: r?.shop_name || '', msg: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [again, setAgain] = useState(false);
  useEffect(() => { if (r?.status !== 'pending') return; const t = setInterval(onDone, 30000); return () => clearInterval(t); }, [r?.status, onDone]);

  if (r?.status === 'banned') return <Frame title="Accès bloqué"><div className="panel"><p>Le propriétaire de Zelvo a bloqué l’accès de ce compte.</p>{r.note && <p className="info-line t-warn">Motif : {r.note}</p>}</div></Frame>;
  if (r?.status === 'pending') return <Frame title="Demande envoyée" kicker="En attente">
    <div className="panel"><p>Merci {String(r.full_name || '').split(' ')[0]} ! Votre demande pour ouvrir <b>{r.shop_name}</b> est entre les mains du propriétaire.</p>
      <p className="muted" style={{ fontSize: 14 }}>Dès qu’il accepte, cette page vous propose de créer votre boutique. Elle se met à jour toute seule.</p>
      <button type="button" className="btn wide" style={{ marginTop: 12 }} onClick={onDone}>Actualiser</button></div>
  </Frame>;
  if (r?.status === 'refused' && !again) return <Frame title="Demande non retenue">
    <div className="panel"><p>Votre demande n’a pas été acceptée pour le moment.</p>{r.note && <p className="info-line t-warn">Message : {r.note}</p>}
      <button type="button" className="btn wide" style={{ marginTop: 12 }} onClick={() => setAgain(true)}>Refaire une demande</button></div>
  </Frame>;

  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (f.name.trim().length < 2) return setErr('Entrez votre nom et prénom.');
    if (f.phone.replace(/\D/g, '').slice(-8).length !== 8) return setErr('Entrez votre numéro à 8 chiffres.');
    if (f.shop.trim().length < 2) return setErr('Donnez un nom à votre boutique.');
    setBusy(true);
    const { error } = await sb().rpc('request_seller_access', { p_name: f.name, p_phone: f.phone.replace(/\D/g, '').slice(-8), p_shop_name: f.shop, p_message: f.msg || null });
    setBusy(false);
    if (error) setErr(errText(error)); else onDone();
  }
  const full = (access?.places_left ?? 1) <= 0;
  return <Frame title="Vendre avec Zelvo" kicker="Accès sur invitation">
    <form className="panel" onSubmit={send}>
      <p style={{ marginTop: 0 }}>Zelvo est ouvert à un petit cercle de vendeurs. Faites votre demande : le propriétaire l’accepte ou non.</p>
      {full ? <p className="info-line t-warn">Toutes les places sont prises pour l’instant. Vous pouvez quand même demander : vous serez sur la liste.</p>
        : <p className="info-line t-ok">{access?.places_left} place{(access?.places_left || 0) > 1 ? 's' : ''} libre{(access?.places_left || 0) > 1 ? 's' : ''}.</p>}
      <div className="field"><label htmlFor="ra-n">Nom et prénom</label><input id="ra-n" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="field"><label htmlFor="ra-p">Téléphone (WhatsApp)</label><input id="ra-p" inputMode="tel" autoComplete="tel" placeholder="76 45 12 30" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      <div className="field"><label htmlFor="ra-s">Nom de votre boutique</label><input id="ra-s" value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value })} /></div>
      <div className="field"><label htmlFor="ra-m">Ce que vous vendez (facultatif)</label><textarea id="ra-m" rows={3} maxLength={400} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })} placeholder="Ex. pagnes, cosmétiques, électroménager…" /></div>
      <p className="muted" style={{ fontSize: 13 }}>Compte : {email}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn primary wide" disabled={busy} style={{ marginTop: 10 }}>{busy ? 'Envoi…' : 'Envoyer ma demande'}</button>
    </form>
  </Frame>;
}
