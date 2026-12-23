'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb, shopBase } from '@/lib/supabase';
import { errText, num } from '@/lib/format';
import { waLink, fmtPhone, telHref } from '@/lib/phone';

// Section propriétaire : demandes des vendeurs, 10 places, toutes les boutiques et équipes, bannir / réactiver.
const ago = (d?: string | null) => {
  if (!d) return 'jamais';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 2) return 'à l’instant'; if (m < 60) return 'il y a ' + m + ' min';
  const h = Math.round(m / 60); if (h < 24) return 'il y a ' + h + ' h';
  const j = Math.round(h / 24); return j < 60 ? 'il y a ' + j + ' j' : new Date(d).toLocaleDateString('fr-FR');
};
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Bouton avec confirmation dans la page (motif facultatif).
function Confirm({ label, ask, danger, withReason, onGo }: { label: string; ask: string; danger?: boolean; withReason?: boolean; onGo: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [why, setWhy] = useState(''); const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className={'btn sm' + (danger ? ' ow-bad' : ' primary')} onClick={() => setOpen(true)}>{label}</button>;
  return <div className="ow-confirm">
    <span>{ask}</span>
    {withReason && <input placeholder="Motif (facultatif, visible par la personne)" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} />}
    <div className="ow-row"><button type="button" className={'btn sm' + (danger ? ' ow-bad' : ' primary')} disabled={busy} onClick={async () => { setBusy(true); await onGo(why); setBusy(false); setOpen(false); }}>{busy ? '…' : 'Oui, ' + label.toLowerCase()}</button>
      <button type="button" className="btn sm" onClick={() => setOpen(false)}>Annuler</button></div>
  </div>;
}

export default function Owner({ toast, onCount }: { toast: (m: string) => void; onCount?: (n: number) => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const [q, setQ] = useState(''); const [tab, setTab] = useState<'req' | 'shops' | 'staff'>('req'); const [max, setMax] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc('platform_overview');
    if (error) return setErr(errText(error));
    setD(data); setMax(String(data.max)); onCount?.(data.requests.filter((r: any) => r.status === 'pending').length);
  }, [onCount]);
  useEffect(() => { load(); }, [load]);
  async function run(fn: string, args: any, ok: string) {
    const { error } = await sb().rpc(fn, args);
    if (error) toast(errText(error)); else { toast(ok); load(); }
  }
  const staff = useMemo(() => {
    const t = q.trim().toLowerCase(); const digits = t.replace(/\D/g, '');
    return (d?.staff || []).filter((m: any) => !t || String(m.name).toLowerCase().includes(t) || String(m.shop).toLowerCase().includes(t) || (digits.length >= 2 && String(m.phone).includes(digits)));
  }, [d, q]);
  if (err) return <p className="err">{err}</p>;
  if (!d) return <p className="muted">Chargement…</p>;

  const pending = d.requests.filter((r: any) => r.status === 'pending');
  const others = d.requests.filter((r: any) => r.status !== 'pending');
  const shops = d.shops; const susp = shops.filter((s: any) => s.suspended_at).length;
  const live = (m: any) => m.seen_at && Date.now() - new Date(m.seen_at).getTime() < 10 * 60000;

  return <div className="ow">
    <div className="ow-kpis">
      <div><b>{d.used}<small> / {d.max}</small></b><span>places vendeurs</span></div>
      <div><b>{shops.length}</b><span>boutiques{susp ? ' · ' + susp + ' suspendue' + (susp > 1 ? 's' : '') : ''}</span></div>
      <div><b>{d.staff.filter((m: any) => !m.banned_at).length}</b><span>livreurs et closeurs</span></div>
      <div className={pending.length ? 'hot' : ''}><b>{pending.length}</b><span>demande{pending.length > 1 ? 's' : ''} en attente</span></div>
    </div>

    <PlatformHealth toast={toast} />

    <div className="ow-tabs" role="tablist">
      {([['req', 'Demandes' + (pending.length ? ' (' + pending.length + ')' : '')], ['shops', 'Boutiques'], ['staff', 'Équipes']] as const).map(([k, l]) =>
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k as any)}>{l}</button>)}
    </div>

    {tab === 'req' && <>
      {!pending.length && <p className="muted">Aucune demande en attente. Les personnes de votre cercle se connectent sur <b>{typeof location !== 'undefined' ? location.host : ''}/connexion</b> puis remplissent la demande.</p>}
      {pending.map((r: any) => <article key={r.user_id} className="ow-card">
        <div className="ow-h"><b>{r.full_name}</b><span className="ow-pill warn">En attente</span></div>
        <p className="ow-l">🏪 {r.shop_name}</p>
        <p className="ow-l">✉️ {r.email || '—'}{r.phone && <> · 📞 <a href={telHref(r.phone)}>{fmtPhone(r.phone)}</a> · <a href={waLink(r.phone, 'Bonjour ' + r.full_name.split(' ')[0] + ', c’est au sujet de votre demande sur Zelvo.')} target="_blank" rel="noopener">WhatsApp</a></>}</p>
        {r.message && <p className="ow-msg">« {r.message} »</p>}
        <p className="ow-s">Demandé {ago(r.created_at)}</p>
        <div className="ow-row">
          <Confirm label="Accepter" ask={'Donner une place à ' + r.full_name + ' ? (' + (d.max - d.used) + ' libre' + (d.max - d.used > 1 ? 's' : '') + ')'} onGo={() => run('platform_decide', { p_user: r.user_id, p_accept: true, p_note: null }, r.full_name + ' peut créer sa boutique')} />
          <Confirm label="Refuser" danger withReason ask="Refuser cette demande ?" onGo={(why) => run('platform_decide', { p_user: r.user_id, p_accept: false, p_note: why || null }, 'Demande refusée')} />
        </div>
      </article>)}
      <div className="ow-max">
        <label htmlFor="ow-max">Nombre de places pour les vendeurs</label>
        <div className="ow-row"><input id="ow-max" type="number" min={0} max={500} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} style={{ width: 90 }} />
          <button type="button" className="btn sm" onClick={() => run('platform_set_max', { p_max: Math.max(0, Math.min(500, Number(max) || 0)) }, 'Nombre de places enregistré')}>Enregistrer</button></div>
      </div>
      {others.length > 0 && <><h3 className="ow-sub">Déjà traitées</h3>
        {others.map((r: any) => <article key={r.user_id} className="ow-card slim">
          <div className="ow-h"><b>{r.full_name}</b><span className={'ow-pill ' + (r.status === 'accepted' ? 'ok' : 'bad')}>{r.status === 'accepted' ? (r.shop_id ? 'Boutique ouverte' : 'Acceptée') : r.status === 'banned' ? 'Bannie' : 'Refusée'}</span></div>
          <p className="ow-l">{r.shop_name} · {r.email}{r.phone ? ' · ' + fmtPhone(r.phone) : ''} · dernière connexion {ago(r.last_sign_in)}</p>
          {r.note && <p className="ow-s">Motif : {r.note}</p>}
          <div className="ow-row">
            {r.status === 'accepted' && <Confirm label="Bannir" danger withReason ask={'Bannir ' + r.full_name + ' ? Sa boutique et son espace seront fermés, sa place libérée.'} onGo={(why) => run('platform_ban_seller', { p_user: r.user_id, p_reason: why || null }, r.full_name + ' est banni(e)')} />}
            {r.status === 'banned' && <Confirm label="Réactiver" ask={'Réactiver ' + r.full_name + ' ? Cela reprend une place.'} onGo={() => run('platform_unban_seller', { p_user: r.user_id }, r.full_name + ' est réactivé(e)')} />}
            {r.status === 'refused' && <Confirm label="Accepter" ask={'Accepter finalement ' + r.full_name + ' ?'} onGo={() => run('platform_decide', { p_user: r.user_id, p_accept: true, p_note: null }, r.full_name + ' peut créer sa boutique')} />}
          </div>
        </article>)}</>}
    </>}

    {tab === 'shops' && shops.map((s: any) => <article key={s.id} className={'ow-card' + (s.suspended_at ? ' off' : '')}>
      <div className="ow-h"><b>{s.name}</b>{s.mine ? <span className="ow-pill">Vous</span> : <span className={'ow-pill ' + (s.suspended_at ? 'bad' : 'ok')}>{s.suspended_at ? 'Suspendue' : 'Active'}</span>}</div>
      <p className="ow-l">🔗 <a href={(shopBase(s.slug) || '/')} target="_blank" rel="noopener">{(typeof location !== 'undefined' ? location.host : '') + (shopBase(s.slug) || '/')}</a></p>
      <p className="ow-l">✉️ {s.owner_email || '—'}{s.whatsapp ? ' · 📞 ' + fmtPhone(String(s.whatsapp).replace(/\D/g, '').slice(-8)) : ''} · connecté {ago(s.owner_last_sign_in)}</p>
      <div className="ow-stats">
        <span><b>{num(s.orders_30)}</b>commandes 30 j</span><span><b>{num(s.delivered_30)}</b>livrées 30 j</span>
        <span><b>{num(s.sales_30)} F</b>ventes 30 j</span><span><b>{num(s.products)}</b>produits</span><span><b>{num(s.staff)}</b>équipe</span>
      </div>
      <p className="ow-s">Créée le {day(s.created_at)} · dernière commande {ago(s.last_order)}{s.suspended_at ? ' · suspendue ' + ago(s.suspended_at) + (s.suspended_reason ? ' : ' + s.suspended_reason : '') : ''}</p>
      {!s.mine && <div className="ow-row">{s.suspended_at
        ? <Confirm label="Réactiver" ask={'Rouvrir ' + s.name + ' ? Cela reprend une place.'} onGo={() => run('platform_unban_seller', { p_user: s.owner_id }, s.name + ' est rouverte')} />
        : <Confirm label="Bannir" danger withReason ask={'Bannir ' + s.name + ' ? Vitrine fermée, espace vendeur bloqué, place libérée. Vous pourrez réactiver.'} onGo={(why) => run('platform_ban_seller', { p_user: s.owner_id, p_reason: why || null }, s.name + ' est suspendue')} />}</div>}
    </article>)}

    {tab === 'staff' && <>
      <input className="ow-search" type="search" placeholder="Chercher un nom, un numéro, une boutique…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!staff.length && <p className="muted">Personne à afficher.</p>}
      {staff.map((m: any) => <article key={m.id} className={'ow-card slim' + (m.banned_at ? ' off' : '')}>
        <div className="ow-h"><b>{m.kind === 'closeur' ? '📞' : '🛵'} {m.name}</b>
          <span className={'ow-pill ' + (m.banned_at ? 'bad' : live(m) ? 'ok' : '')}>{m.banned_at ? 'Banni' : m.status === 'invited' ? 'Invité' : live(m) ? 'En ligne' : 'Vu ' + ago(m.seen_at)}</span></div>
        <p className="ow-l">{m.kind === 'closeur' ? 'Closeur' : 'Livreur'} · {m.shop} · <a href={telHref(m.phone)}>{fmtPhone(m.phone)}</a>{m.lat && m.lng && !m.banned_at ? <> · <a href={'https://www.google.com/maps?q=' + m.lat + ',' + m.lng} target="_blank" rel="noopener">position</a></> : null}</p>
        {m.banned_at && <p className="ow-s">Banni {ago(m.banned_at)}{m.banned_reason ? ' : ' + m.banned_reason : ''}</p>}
        <div className="ow-row">{m.banned_at
          ? <Confirm label="Lever le bannissement" ask={'Autoriser à nouveau le ' + fmtPhone(m.phone) + ' ? La boutique devra lui redonner un code.'} onGo={() => run('platform_unban_phone', { p_phone: m.phone }, 'Bannissement levé')} />
          : <Confirm label="Bannir" danger withReason ask={'Bannir ' + m.name + ' ? Il est déconnecté tout de suite et son numéro ne pourra plus être ajouté dans aucune boutique.'} onGo={(why) => run('platform_ban_member', { p_member: m.id, p_reason: why || null }, m.name + ' est banni')} />}</div>
      </article>)}
      {d.bans.filter((b: any) => !d.staff.some((m: any) => m.phone === b.phone)).map((b: any) => <article key={b.id} className="ow-card slim off">
        <div className="ow-h"><b>{fmtPhone(b.phone)}</b><span className="ow-pill bad">Numéro bloqué</span></div>
        {b.reason && <p className="ow-s">{b.reason}</p>}
        <div className="ow-row"><Confirm label="Débloquer" ask="Débloquer ce numéro ?" onGo={() => run('platform_unban_phone', { p_phone: b.phone }, 'Numéro débloqué')} /></div>
      </article>)}
    </>}
  </div>;
}


// Santé de la plateforme : signal anti-pause Supabase + clé des notifications (même app fermée).
function PlatformHealth({ toast }: { toast: (m: string) => void }) {
  const [ka, setKa] = useState<any>(undefined); const [pub, setPub] = useState<string | null | undefined>(undefined); const [priv, setPriv] = useState(''); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  useEffect(() => {
    fetch('/api/keepalive', { cache: 'no-store' }).then((r) => r.json()).then(setKa, () => setKa(null));
    sb().rpc('vapid_public').then(({ data }) => setPub(data || null));
  }, []);
  async function gen() {
    if (pub && !sure) { setSure(true); return; }
    setBusy(true); setSure(false);
    try {
      const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const j: any = await crypto.subtle.exportKey('jwk', k.privateKey);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
      const p = btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const { error } = await sb().rpc('vapid_set', { p_public: p });
      if (error) throw error;
      setPub(p); setPriv(j.d);
    } catch (e) { toast(errText(e)); }
    setBusy(false);
  }
  const okKa = ka && ka.ok; const ageH = okKa && ka.at ? Math.round((Date.now() - new Date(ka.at).getTime()) / 36e5) : null;
  return <div className="ow-card ow-health">
    <div className="ow-h"><b>Santé de la plateforme</b></div>
    <p className="ow-l">{ka === undefined ? '… vérification du signal d’activité' : okKa ? '✓ Signal d’activité Supabase OK (la base ne se met pas en pause). Vercel l’envoie chaque jour.' : '⚠ Signal d’activité injoignable : vérifiez que vercel.json et app/api/keepalive/route.ts sont sur GitHub.'}{ageH != null && ageH > 30 ? ' Dernier passage automatique il y a ' + ageH + ' h.' : ''}</p>
    <p className="ow-l">{pub === undefined ? '…' : pub ? '✓ Notifications même app fermée : clé créée.' : '🔔 Notifications même app fermée : pas encore activées.'}</p>
    {priv ? <div className="ow-key">
      <p className="ow-l"><b>Dernière étape (2 min), à faire une seule fois :</b></p>
      <ol className="ow-l" style={{ paddingLeft: 18, margin: '4px 0' }}>
        <li>Copiez la clé privée ci-dessous (ne l’envoyez à personne, ni en capture).</li>
        <li>Vercel → votre projet → <b>Settings → Environment Variables</b> → Name : <code>VAPID_PRIVATE_KEY</code> → Value : collez → <b>Save</b>.</li>
        <li><b>Deployments</b> → ⋯ sur la ligne du haut → <b>Redeploy</b>.</li>
        <li>Sur chaque téléphone (vous, le livreur) : touchez « Activer les alertes ».</li>
      </ol>
      <code className="ow-secret">{priv}</code>
      <div className="ow-row"><button className="btn sm primary" onClick={async () => { try { await navigator.clipboard.writeText(priv); toast('Clé privée copiée'); } catch { toast('Sélectionnez la clé et copiez-la'); } }}>Copier la clé privée</button>
        <button className="btn sm" onClick={() => setPriv('')}>J’ai fini, masquer</button></div>
      <p className="ow-s">Cette clé n’est montrée qu’une fois et n’est enregistrée nulle part ailleurs que dans Vercel.</p>
    </div> : <div className="ow-row"><button className="btn sm" disabled={busy} onClick={gen}>{busy ? '…' : pub ? (sure ? 'Confirmer : tous les téléphones devront réactiver les alertes' : 'Recréer la clé') : 'Activer les notifications (créer la clé)'}</button></div>}
  </div>;
}
'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb, shopBase } from '@/lib/supabase';
import { errText, num } from '@/lib/format';
import { waLink, fmtPhone, telHref } from '@/lib/phone';

// Section propriétaire : demandes des vendeurs, 10 places, toutes les boutiques et équipes, bannir / réactiver.
const ago = (d?: string | null) => {
  if (!d) return 'jamais';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 2) return 'à l’instant'; if (m < 60) return 'il y a ' + m + ' min';
  const h = Math.round(m / 60); if (h < 24) return 'il y a ' + h + ' h';
  const j = Math.round(h / 24); return j < 60 ? 'il y a ' + j + ' j' : new Date(d).toLocaleDateString('fr-FR');
};
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Bouton avec confirmation dans la page (motif facultatif).
function Confirm({ label, ask, danger, withReason, onGo }: { label: string; ask: string; danger?: boolean; withReason?: boolean; onGo: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [why, setWhy] = useState(''); const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className={'btn sm' + (danger ? ' ow-bad' : ' primary')} onClick={() => setOpen(true)}>{label}</button>;
  return <div className="ow-confirm">
    <span>{ask}</span>
    {withReason && <input placeholder="Motif (facultatif, visible par la personne)" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} />}
    <div className="ow-row"><button type="button" className={'btn sm' + (danger ? ' ow-bad' : ' primary')} disabled={busy} onClick={async () => { setBusy(true); await onGo(why); setBusy(false); setOpen(false); }}>{busy ? '…' : 'Oui, ' + label.toLowerCase()}</button>
      <button type="button" className="btn sm" onClick={() => setOpen(false)}>Annuler</button></div>
  </div>;
}

export default function Owner({ toast, onCount }: { toast: (m: string) => void; onCount?: (n: number) => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const [q, setQ] = useState(''); const [tab, setTab] = useState<'req' | 'shops' | 'staff'>('req'); const [max, setMax] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc('platform_overview');
    if (error) return setErr(errText(error));
    setD(data); setMax(String(data.max)); onCount?.(data.requests.filter((r: any) => r.status === 'pending').length);
  }, [onCount]);
  useEffect(() => { load(); }, [load]);
  async function run(fn: string, args: any, ok: string) {
    const { error } = await sb().rpc(fn, args);
    if (error) toast(errText(error)); else { toast(ok); load(); }
  }
  const staff = useMemo(() => {
    const t = q.trim().toLowerCase(); const digits = t.replace(/\D/g, '');
    return (d?.staff || []).filter((m: any) => !t || String(m.name).toLowerCase().includes(t) || String(m.shop).toLowerCase().includes(t) || (digits.length >= 2 && String(m.phone).includes(digits)));
  }, [d, q]);
  if (err) return <p className="err">{err}</p>;
  if (!d) return <p className="muted">Chargement…</p>;

  const pending = d.requests.filter((r: any) => r.status === 'pending');
  const others = d.requests.filter((r: any) => r.status !== 'pending');
  const shops = d.shops; const susp = shops.filter((s: any) => s.suspended_at).length;
  const live = (m: any) => m.seen_at && Date.now() - new Date(m.seen_at).getTime() < 10 * 60000;

  return <div className="ow">
    <div className="ow-kpis">
      <div><b>{d.used}<small> / {d.max}</small></b><span>places vendeurs</span></div>
      <div><b>{shops.length}</b><span>boutiques{susp ? ' · ' + susp + ' suspendue' + (susp > 1 ? 's' : '') : ''}</span></div>
      <div><b>{d.staff.filter((m: any) => !m.banned_at).length}</b><span>livreurs et closeurs</span></div>
      <div className={pending.length ? 'hot' : ''}><b>{pending.length}</b><span>demande{pending.length > 1 ? 's' : ''} en attente</span></div>
    </div>

    <div className="ow-tabs" role="tablist">
      {([['req', 'Demandes' + (pending.length ? ' (' + pending.length + ')' : '')], ['shops', 'Boutiques'], ['staff', 'Équipes']] as const).map(([k, l]) =>
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k as any)}>{l}</button>)}
    </div>

    {tab === 'req' && <>
      {!pending.length && <p className="muted">Aucune demande en attente. Les personnes de votre cercle se connectent sur <b>{typeof location !== 'undefined' ? location.host : ''}/connexion</b> puis remplissent la demande.</p>}
      {pending.map((r: any) => <article key={r.user_id} className="ow-card">
        <div className="ow-h"><b>{r.full_name}</b><span className="ow-pill warn">En attente</span></div>
        <p className="ow-l">🏪 {r.shop_name}</p>
        <p className="ow-l">✉️ {r.email || '—'}{r.phone && <> · 📞 <a href={telHref(r.phone)}>{fmtPhone(r.phone)}</a> · <a href={waLink(r.phone, 'Bonjour ' + r.full_name.split(' ')[0] + ', c’est au sujet de votre demande sur Zelvo.')} target="_blank" rel="noopener">WhatsApp</a></>}</p>
        {r.message && <p className="ow-msg">« {r.message} »</p>}
        <p className="ow-s">Demandé {ago(r.created_at)}</p>
        <div className="ow-row">
          <Confirm label="Accepter" ask={'Donner une place à ' + r.full_name + ' ? (' + (d.max - d.used) + ' libre' + (d.max - d.used > 1 ? 's' : '') + ')'} onGo={() => run('platform_decide', { p_user: r.user_id, p_accept: true, p_note: null }, r.full_name + ' peut créer sa boutique')} />
          <Confirm label="Refuser" danger withReason ask="Refuser cette demande ?" onGo={(why) => run('platform_decide', { p_user: r.user_id, p_accept: false, p_note: why || null }, 'Demande refusée')} />
        </div>
      </article>)}
      <div className="ow-max">
        <label htmlFor="ow-max">Nombre de places pour les vendeurs</label>
        <div className="ow-row"><input id="ow-max" type="number" min={0} max={500} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} style={{ width: 90 }} />
          <button type="button" className="btn sm" onClick={() => run('platform_set_max', { p_max: Math.max(0, Math.min(500, Number(max) || 0)) }, 'Nombre de places enregistré')}>Enregistrer</button></div>
      </div>
      {others.length > 0 && <><h3 className="ow-sub">Déjà traitées</h3>
        {others.map((r: any) => <article key={r.user_id} className="ow-card slim">
          <div className="ow-h"><b>{r.full_name}</b><span className={'ow-pill ' + (r.status === 'accepted' ? 'ok' : 'bad')}>{r.status === 'accepted' ? (r.shop_id ? 'Boutique ouverte' : 'Acceptée') : r.status === 'banned' ? 'Bannie' : 'Refusée'}</span></div>
          <p className="ow-l">{r.shop_name} · {r.email}{r.phone ? ' · ' + fmtPhone(r.phone) : ''} · dernière connexion {ago(r.last_sign_in)}</p>
          {r.note && <p className="ow-s">Motif : {r.note}</p>}
          <div className="ow-row">
            {r.status === 'accepted' && <Confirm label="Bannir" danger withReason ask={'Bannir ' + r.full_name + ' ? Sa boutique et son espace seront fermés, sa place libérée.'} onGo={(why) => run('platform_ban_seller', { p_user: r.user_id, p_reason: why || null }, r.full_name + ' est banni(e)')} />}
            {r.status === 'banned' && <Confirm label="Réactiver" ask={'Réactiver ' + r.full_name + ' ? Cela reprend une place.'} onGo={() => run('platform_unban_seller', { p_user: r.user_id }, r.full_name + ' est réactivé(e)')} />}
            {r.status === 'refused' && <Confirm label="Accepter" ask={'Accepter finalement ' + r.full_name + ' ?'} onGo={() => run('platform_decide', { p_user: r.user_id, p_accept: true, p_note: null }, r.full_name + ' peut créer sa boutique')} />}
          </div>
        </article>)}</>}
    </>}

    {tab === 'shops' && shops.map((s: any) => <article key={s.id} className={'ow-card' + (s.suspended_at ? ' off' : '')}>
      <div className="ow-h"><b>{s.name}</b>{s.mine ? <span className="ow-pill">Vous</span> : <span className={'ow-pill ' + (s.suspended_at ? 'bad' : 'ok')}>{s.suspended_at ? 'Suspendue' : 'Active'}</span>}</div>
      <p className="ow-l">🔗 <a href={(shopBase(s.slug) || '/')} target="_blank" rel="noopener">{(typeof location !== 'undefined' ? location.host : '') + (shopBase(s.slug) || '/')}</a></p>
      <p className="ow-l">✉️ {s.owner_email || '—'}{s.whatsapp ? ' · 📞 ' + fmtPhone(String(s.whatsapp).replace(/\D/g, '').slice(-8)) : ''} · connecté {ago(s.owner_last_sign_in)}</p>
      <div className="ow-stats">
        <span><b>{num(s.orders_30)}</b>commandes 30 j</span><span><b>{num(s.delivered_30)}</b>livrées 30 j</span>
        <span><b>{num(s.sales_30)} F</b>ventes 30 j</span><span><b>{num(s.products)}</b>produits</span><span><b>{num(s.staff)}</b>équipe</span>
      </div>
      <p className="ow-s">Créée le {day(s.created_at)} · dernière commande {ago(s.last_order)}{s.suspended_at ? ' · suspendue ' + ago(s.suspended_at) + (s.suspended_reason ? ' : ' + s.suspended_reason : '') : ''}</p>
      {!s.mine && <div className="ow-row">{s.suspended_at
        ? <Confirm label="Réactiver" ask={'Rouvrir ' + s.name + ' ? Cela reprend une place.'} onGo={() => run('platform_unban_seller', { p_user: s.owner_id }, s.name + ' est rouverte')} />
        : <Confirm label="Bannir" danger withReason ask={'Bannir ' + s.name + ' ? Vitrine fermée, espace vendeur bloqué, place libérée. Vous pourrez réactiver.'} onGo={(why) => run('platform_ban_seller', { p_user: s.owner_id, p_reason: why || null }, s.name + ' est suspendue')} />}</div>}
    </article>)}

    {tab === 'staff' && <>
      <input className="ow-search" type="search" placeholder="Chercher un nom, un numéro, une boutique…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!staff.length && <p className="muted">Personne à afficher.</p>}
      {staff.map((m: any) => <article key={m.id} className={'ow-card slim' + (m.banned_at ? ' off' : '')}>
        <div className="ow-h"><b>{m.kind === 'closeur' ? '📞' : '🛵'} {m.name}</b>
          <span className={'ow-pill ' + (m.banned_at ? 'bad' : live(m) ? 'ok' : '')}>{m.banned_at ? 'Banni' : m.status === 'invited' ? 'Invité' : live(m) ? 'En ligne' : 'Vu ' + ago(m.seen_at)}</span></div>
        <p className="ow-l">{m.kind === 'closeur' ? 'Closeur' : 'Livreur'} · {m.shop} · <a href={telHref(m.phone)}>{fmtPhone(m.phone)}</a>{m.lat && m.lng && !m.banned_at ? <> · <a href={'https://www.google.com/maps?q=' + m.lat + ',' + m.lng} target="_blank" rel="noopener">position</a></> : null}</p>
        {m.banned_at && <p className="ow-s">Banni {ago(m.banned_at)}{m.banned_reason ? ' : ' + m.banned_reason : ''}</p>}
        <div className="ow-row">{m.banned_at
          ? <Confirm label="Lever le bannissement" ask={'Autoriser à nouveau le ' + fmtPhone(m.phone) + ' ? La boutique devra lui redonner un code.'} onGo={() => run('platform_unban_phone', { p_phone: m.phone }, 'Bannissement levé')} />
          : <Confirm label="Bannir" danger withReason ask={'Bannir ' + m.name + ' ? Il est déconnecté tout de suite et son numéro ne pourra plus être ajouté dans aucune boutique.'} onGo={(why) => run('platform_ban_member', { p_member: m.id, p_reason: why || null }, m.name + ' est banni')} />}</div>
      </article>)}
      {d.bans.filter((b: any) => !d.staff.some((m: any) => m.phone === b.phone)).map((b: any) => <article key={b.id} className="ow-card slim off">
        <div className="ow-h"><b>{fmtPhone(b.phone)}</b><span className="ow-pill bad">Numéro bloqué</span></div>
        {b.reason && <p className="ow-s">{b.reason}</p>}
        <div className="ow-row"><Confirm label="Débloquer" ask="Débloquer ce numéro ?" onGo={() => run('platform_unban_phone', { p_phone: b.phone }, 'Numéro débloqué')} /></div>
      </article>)}
    </>}
  </div>;
}
