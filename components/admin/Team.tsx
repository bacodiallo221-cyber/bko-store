'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { mlPhone, fmtPhone, showPhone, waAny } from '@/lib/phone';
import { country, guide, HOME, curShort } from '@/lib/countries';
import PhoneIntl, { CountrySelect, phoneFor } from '@/components/PhoneIntl';
import { num } from '@/lib/format';
import { Sheet, copy, fullDate } from './ui';
import { periodRange } from '@/lib/period';
import { addWorkdays, accountText, frDate, methodLabel } from '@/lib/payout';
import { contractText } from '@/lib/contract';

export default function Team({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [products, setProducts] = useState<any[]>([]);
  const [place, setPlace] = useState<any>(null); const [terms, setTerms] = useState<any>(null);
  const [invite, setInvite] = useState<false | 'livreur' | 'closeur' | 'agence'>(false); const [msg, setMsg] = useState<any>(null); const [perm, setPerm] = useState<any>(null);
  const load = useCallback(async () => {
    const [m, p] = await Promise.all([
      sb().from('shop_members').select('*, driver_products(product_id)').eq('shop_id', shop.id).eq('role', 'driver').neq('status', 'removed').order('created_at'),
      sb().from('products').select('id,name').eq('shop_id', shop.id).order('name'),
    ]);
    if (m.error) return toast(errText(m.error)); setList(m.data || []); setProducts(p.data || []);
    const ac = (m.data || []).find((x: any) => x.also_closer && x.kind === 'livreur'); setAuto(ac ? ac.id : '');
    const st = await sb().rpc('driver_stats', { p_shop: shop.id }); if (!st.error) setStats(Object.fromEntries((st.data || []).map((x: any) => [x.member_id, x])));
  }, [shop.id, toast]);
  const [stats, setStats] = useState<Record<string, any>>({});
  async function newCode(d: any) {
    const { data: code, error } = await sb().rpc('driver_new_code', { p_member: d.id });
    if (error) return toast(errText(error));
    const cl = d.kind === 'closeur';
    const text = 'Bonjour ' + d.display_name.split(' ')[0] + ', voici ton nouveau code pour l’espace ' + (cl ? 'closeur' : 'livreur') + ' de ' + shop.name + '.\n1. Ouvre ce lien et installe l’app (3 gestes) : ' + location.origin + '/installer?r=' + (cl ? 'closeur' : 'livreur') + '\n2. Ouvre l’app, choisis « ' + (cl ? 'Closeur' : 'Livreur') + ' » dans la liste « Je suis », puis connecte-toi avec ton numéro +223 ' + fmtPhone(d.phone) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.\nL’ancien téléphone est déconnecté.';
    setMsg({ name: d.display_name, phone: d.phone, text }); load();
  }
  useEffect(() => { load(); }, [load]);

  async function remove(d: any) {
    const { error } = await sb().rpc('remove_driver', { p_member: d.id });
    if (error) return toast(errText(error)); toast('Accès de ' + d.display_name + ' retiré'); load();
  }
  const drivers = (list || []).filter((d) => !d.kind || d.kind === 'livreur'); const closers = (list || []).filter((d) => d.kind === 'closeur'); const agencies = (list || []).filter((d) => d.kind === 'agence');
  const [agTerms, setAgTerms] = useState<any>(null); const [agStock, setAgStock] = useState<any>(null);
  const [auto, setAuto] = useState<string>(shop.auto_driver || ''); const [stockOf, setStockOf] = useState<any>(null);
  async function saveAuto(id: string) {
    const { error } = await sb().rpc('shop_set_auto_driver', { p_shop: shop.id, p_member: id || null });
    if (error) return toast(errText(error));
    setAuto(id); toast(id ? 'Les nouvelles commandes iront directement à ' + (drivers.find((d) => d.id === id)?.display_name || 'ce livreur') : 'Commandes confiées à la main (comme avant)');
  }
  // Ajouter ou enlever un rôle : livreur simple, closeur, ou les deux.
  async function setRole(d: any, role: string) {
    const { error } = await sb().rpc('member_set_role', { p_member: d.id, p_role: role });
    if (error) return toast(String(error.message).includes('HAS_DELIVERIES') ? d.display_name + ' a encore des colis en main : attendez qu’ils soient livrés ou rendus.' : errText(error));
    toast(d.display_name + (role === 'both' ? ' est maintenant livreur + closeur' : role === 'closeur' ? ' est maintenant closeur' : ' est maintenant livreur simple') + (d.status === 'active' ? ' (son app change à la prochaine ouverture)' : ''));
    load();
  }
  const roleOf = (d: any) => d.kind === 'closeur' ? 'closeur' : auto === d.id ? 'both' : 'livreur';
  const RoleSel = ({ d }: { d: any }) => <select className="tm-rolesel" value={roleOf(d)} onChange={(e) => setRole(d, e.target.value)} aria-label={'Rôle de ' + d.display_name}>
    <option value="livreur">🛵 Livreur simple</option><option value="closeur">📞 Closeur</option><option value="both">📞🛵 Livreur + closeur</option></select>;
  const [cver, setCver] = useState<number>(shop.contract_version || 1); const [signed, setSigned] = useState<any>(null);
  const Ct = ({ d }: { d: any }) => d.status !== 'active' ? null : d.contract_version === cver
    ? <button type="button" className="linkish tm-ct ok" onClick={() => setSigned(d)}>✍ Contrat accepté le {frDate(d.contract_accepted_at)} · voir</button>
    : <span className="tm-ct no">{d.contract_accepted_at ? '✍ Doit accepter le contrat modifié à sa prochaine ouverture' : '✍ Contrat pas encore accepté (demandé à sa prochaine ouverture)'}</span>;
  const names = (d: any) => d.all_products ? 'Tous les produits' : d.driver_products.map((x: any) => products.find((p) => p.id === x.product_id)?.name).filter(Boolean).join(', ');

  return (
    <>
      <div className="toolbar"><p className="muted" style={{ margin: 0 }}>Chaque livreur se connecte avec son numéro et son code. Il ne voit que les colis que vous lui confiez.</p>
        <button className="btn primary" onClick={() => setInvite('livreur')}>+ Ajouter un livreur ou closeur</button></div>
      {drivers.length > 0 && (
        <div className="panel tm-auto" style={{ marginTop: 12 }}>
          <strong>📞🛵 Livreur-closeur : un seul livreur qui appelle et livre</strong>
          <p className="muted" style={{ margin: '4px 0 8px' }}>Chaque nouvelle commande lui arrive directement dans « À appeler » (avec un son) : il appelle le client, confirme, puis livre. Vous n’avez plus rien à confier à la main. Les commandes de l’étranger restent aux closeurs de chaque pays.</p>
          <p style={{ margin: 0 }}>{auto ? <><span className="pill t-ok">Actif</span> <b>{drivers.find((d) => d.id === auto)?.display_name}</b> reçoit toutes les nouvelles commandes. Pour changer, utilisez le menu « Rôle » sur sa ligne.</> : <>Aucun pour l’instant : choisissez « 📞🛵 Livreur + closeur » dans le menu « Rôle » d’un livreur ci-dessous.</>}</p>
          <details className="tm-rights"><summary>Ce qu’il peut faire, et comment vous gardez le contrôle</summary>
            <div className="tm-rg"><div><b>Il peut</b><ul>
              <li>Voir les nouvelles commandes (son et vibration), appeler ou écrire au client depuis l’app</li>
              <li>Confirmer, programmer un rappel, noter « pas de réponse » ou annuler (motif obligatoire)</li>
              <li>Livrer : itinéraire, « Livré et encaissé », refus, injoignable ; car : dépôt à la gare avec reçu</li>
              <li>Voir sa course et sa commission d’appel sur chaque commande, et ses gains du jour</li></ul></div>
            <div><b>Il ne peut pas</b><ul>
              <li>Baisser un prix ou faire une remise (seulement vous, dans Commandes)</li>
              <li>Voir vos totaux, vos bénéfices, le fichier clients ou les autres livreurs</li>
              <li>Garder le numéro du client après la livraison (il disparaît de son app)</li>
              <li>Modifier un produit, un stock ou un réglage</li></ul></div>
            <div><b>Vous contrôlez</b><ul>
              <li><b>L’argent</b> : chaque colis livré s’ajoute à « argent à remettre » sur sa ligne, jusqu’à ce que vous le receviez</li>
              <li><b>Le stock</b> : bouton « 📦 Stock » : ce que vous lui avez remis, ce qu’il a livré, ce qu’il doit avoir en main, l’écart</li>
              <li><b>Les clients</b> : « Vérifier auprès du client » sur chaque commande livrée ou refusée (message WhatsApp prêt)</li>
              <li><b>Les appels</b> : chaque appel passé depuis l’app est noté ; un refus sans appel noté n’est pas payé</li>
              <li><b>La présence</b> : « en ligne · position il y a X min » pendant son travail</li>
              <li><b>Les annulations</b> : motif obligatoire, visible dans Commandes, et 3 « pas de réponse » maximum</li>
              <li><b>Sa paie</b> : détail par course dans « Paiements des livreurs », corrections possibles</li></ul></div></div>
          </details>
          {shop.closers_on && <p className="info-line t-warn" style={{ marginTop: 8 }}>Le module closeur est activé : tant qu’un closeur est connecté, ce sont les closeurs qui reçoivent les appels.</p>}
        </div>)}
      {!list ? <p className="muted">Chargement…</p> : !drivers.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun livreur pour l’instant.</p> :
        <ul className="rows">{drivers.map((d) => (
          <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connecté' : 'Invitation envoyée'}</span>{auto === d.id && <span className="pill t-info" style={{ marginLeft: 6 }}>Livreur-closeur</span>}
            <span className="muted">{country(d.country).flag} {showPhone(d.phone)} · {[d.district, d.city].filter(Boolean).join(', ') || d.area || '—'} · {names(d)}</span>
            <Seen d={d} />
            <Ct d={d} />
            {stats[d.id] && <Reliab s={stats[d.id]} />}</div>
            <RoleSel d={d} />
            <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
            <button className="btn sm" onClick={() => setStockOf(d)}>📦 Stock</button>
            <button className="btn sm" onClick={() => setPerm(d)}>Produits</button>
            <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
            <RemoveBtn onConfirm={() => remove(d)} />
          </li>))}</ul>}

      <section className="tm-cl">
        <div className="toolbar"><div><h2 style={{ fontSize: 16, margin: 0 }}>🏢 Agences partenaires</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Confiez la livraison, le stockage, ou les deux à une agence. Elle reçoit les colis comme un livreur, garde votre stock et vous rend un relevé.</p></div>
          <button className="btn primary" onClick={() => setInvite('agence')}>+ Ajouter une agence</button></div>
        {agencies.length > 0 && <ul className="rows">{agencies.map((d) => (
          <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> {(d.services || []).map((x: string) => <span key={x} className="pill t-info">{x === 'livraison' ? '🚚 Livraison' : '📦 Stockage'}</span>)}
            <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connectée' : 'Invitation envoyée'}</span>
            <span className="muted">{country(d.country).flag} {showPhone(d.phone)}{d.city ? ' · ' + d.city : ''}{d.fee_delivery != null ? ' · ' + num(d.fee_delivery) + ' F par livraison' : ''}{d.fee_fulfil ? ' · ' + num(d.fee_fulfil) + ' F par préparation' : ''}</span>
            {!(d.services || []).length && <span className="muted" style={{ color: 'var(--warn)' }}>Choisissez ses services dans « Conditions ».</span>}
            <Ct d={d} /></div>
            <button className="btn sm" onClick={() => setAgTerms(d)}>Conditions</button>
            {(d.services || []).includes('stockage') && <button className="btn sm" onClick={() => setAgStock(d)}>Stock et relevé</button>}
            {!(d.services || []).includes('stockage') && <button className="btn sm" onClick={() => setAgStock(d)}>Relevé</button>}
            <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
            <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
            <RemoveBtn onConfirm={() => remove(d)} />
          </li>))}</ul>}
      </section>
      {(shop.closers_on || closers.length > 0) && <section className="tm-cl">
        <div className="toolbar"><div><h2 style={{ fontSize: 16, margin: 0 }}>Closeurs</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>{shop.closers_on ? (closers.some((c) => c.status === 'active') ? 'Les nouvelles commandes vont d’abord aux closeurs. Ils confirment puis choisissent le livreur : les livreurs ne voient une commande qu’une fois envoyée.' : 'Module activé. Dès qu’un closeur se connecte, les nouvelles commandes passent par lui.') : 'Module désactivé dans Réglages : vos closeurs ne reçoivent rien pour l’instant.'}</p></div>
          <button className="btn primary" onClick={() => setInvite('closeur')}>+ Ajouter un closeur</button></div>
        {!closers.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun closeur pour l’instant.</p> :
          <ul className="rows">{closers.map((d) => (
            <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> <span className="pill t-info">Closeur</span> <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connecté' : 'Invitation envoyée'}</span>
              <span className="muted">{country(d.country).flag} {country(d.country).name} · {showPhone(d.phone)}{d.city ? ' · ' + [d.district, d.city].filter(Boolean).join(', ') : d.area ? ' · ' + d.area : ''}{d.rate != null ? ' · ' + num(d.rate) + ' F par commande' : ''}</span>
              <Seen d={d} />
              <Ct d={d} />
              {stats[d.id] && <CloserStat s={stats[d.id]} />}</div>
              <RoleSel d={d} />
              <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
              <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
              <button className="btn sm" onClick={() => setTerms(d)}>Commission</button>
              <RemoveBtn onConfirm={() => remove(d)} />
            </li>))}</ul>}
        <CloserRate shop={shop} toast={toast} />
        {closers.length > 0 && <CloserPayments shop={shop} toast={toast} />}
      </section>}
      {(list || []).length > 0 && <ContractPanel shop={shop} toast={toast} cver={cver} onSaved={(v: number) => { setCver(v); load(); }} />}
      {signed && <SignedContract d={signed} toast={toast} onClose={() => setSigned(null)} />}
      {agTerms && <AgencyTerms d={agTerms} onClose={() => setAgTerms(null)} onSaved={() => { setAgTerms(null); load(); toast('Conditions de l’agence enregistrées'); }} />}
      {agStock && <AgencyStock shop={shop} d={agStock} toast={toast} onClose={() => setAgStock(null)} />}
      {shop.errands_on && drivers.length > 0 && <Errands shop={shop} toast={toast} drivers={drivers.filter((d) => d.status === 'active')} />}
      {drivers.length > 0 && <Payments shop={shop} toast={toast} />}
      {stockOf && <DriverStock shop={shop} d={stockOf} toast={toast} onClose={() => setStockOf(null)} />}
      {invite && <InviteForm shop={shop} kind={invite} onClose={() => setInvite(false)} onDone={(m: any) => { setInvite(false); setMsg(m); load(); }} />}
      {msg && (
        <Sheet title={'Invitation de ' + msg.name.split(' ')[0]} onClose={() => setMsg(null)}>
          <p className="muted">Envoyez-lui ce message sur WhatsApp. Le code est valable 7 jours, une seule fois. La connexion des livreurs doit être activée une fois dans Supabase : Authentication → Sign In / Providers → « Allow anonymous sign-ins ».</p>
          <div className="msg">{msg.text}</div>
          <div className="stack"><a className="btn wa wide" href={waAny(msg.phone, msg.text) || '#'} target="_blank" rel="noopener">Envoyer sur WhatsApp</a>
            <button className="btn wide" onClick={() => copy(msg.text, toast, 'Message copié')}>Copier le message</button></div>
        </Sheet>)}
      {place && <PlaceForm d={place} onClose={() => setPlace(null)} onSaved={() => { setPlace(null); load(); toast('Lieu enregistré'); }} />}
      {terms && <TermsForm d={terms} onClose={() => setTerms(null)} onSaved={() => { setTerms(null); load(); toast('Conditions du closeur enregistrées'); }} />}
      {perm && <PermForm d={perm} products={products} onClose={() => setPerm(null)} onSaved={() => { setPerm(null); load(); toast('Produits mis à jour'); }} />}
    </>
  );
}

// Fiabilité sur 30 jours : livraisons réussies, appels passés, clients confirmés, argent pas encore remis.
function Reliab({ s }: { s: any }) {
  const done = s.delivered + s.refused; const rate = done ? Math.round((s.delivered / done) * 100) : null;
  const conf = s.confirmed + s.cancelled + s.no_answer; const crate = conf ? Math.round((s.confirmed / conf) * 100) : null;
  const score = rate == null && crate == null ? null : Math.round(((rate ?? 70) * 0.6 + (crate ?? 60) * 0.4));
  const t = score == null ? 'mute' : score >= 75 ? 'ok' : score >= 55 ? 'warn' : 'bad';
  const ago = s.last_activity ? Math.round((Date.now() - +new Date(s.last_activity)) / 36e5) : null;
  return (
    <div className="tm-rel">
      <span className={'pill t-' + t}>{score == null ? 'Pas encore d’activité' : 'Fiabilité ' + score + '/100'}</span>
      <span>Livrés <b>{s.delivered}</b>{rate != null && <em> ({rate} %)</em>}</span>
      <span>Refusés <b>{s.refused}</b></span>
      <span>Appels <b>{s.calls}</b></span>
      <span>Confirmés <b>{s.confirmed}</b>{crate != null && <em> ({crate} %)</em>}</span>
      {s.ongoing > 0 && <span>En route <b>{s.ongoing}</b></span>}
      {s.cash_pending > 0 && <span className="cash">À remettre <b>{num(s.cash_pending)} F</b></span>}
      {ago != null && <span>Dernière activité {ago < 1 ? 'il y a moins d’1 h' : ago < 48 ? 'il y a ' + ago + ' h' : 'il y a ' + Math.round(ago / 24) + ' j'}</span>}
    </div>
  );
}

// Closeur sur 30 jours : appels, confirmations, annulations, taux de confirmation.
function CloserStat({ s }: { s: any }) {
  const tot = s.confirmed + s.cancelled + s.no_answer; const rate = tot ? Math.round((s.confirmed / tot) * 100) : null;
  return (
    <div className="tm-rel">
      <span className={'pill t-' + (rate == null ? 'mute' : rate >= 60 ? 'ok' : rate >= 40 ? 'warn' : 'bad')}>{rate == null ? 'Pas encore d’activité' : 'Confirmation ' + rate + ' %'}</span>
      <span>Appels <b>{s.calls}</b></span><span>Confirmés <b>{s.confirmed}</b></span><span>Annulés <b>{s.cancelled}</b></span><span>Sans réponse <b>{s.no_answer}</b></span>
    </div>
  );
}

function RemoveBtn({ onConfirm }: { onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return armed ? <button className="btn sm" style={{ background: 'var(--bad)', color: '#fff' }} onClick={onConfirm} onBlur={() => setArmed(false)}>Confirmer le retrait</button>
    : <button className="btn sm danger" onClick={() => setArmed(true)}>Retirer l’accès</button>;
}

// Stock remis à un livreur : remis, livré depuis, doit avoir en main, compté par vous (écart en rouge).
function DriverStock({ shop, d, toast, onClose }: any) {
  const [rows, setRows] = useState<any[] | null>(null); const [prods, setProds] = useState<any[]>([]); const [give, setGive] = useState<Record<string, string>>({}); const [cnt, setCnt] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [r, p] = await Promise.all([sb().rpc('driver_stock_check', { p_member: d.id }), sb().from('products').select('id,name').eq('shop_id', shop.id).eq('active', true).order('name')]);
    if (r.error) return toast(errText(r.error)); setRows(r.data || []); setProds(p.data || []);
  }, [d.id, shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function saveGive(pid: string) {
    const q = parseInt((give[pid] || '').replace(/\D/g, ''), 10); if (!(q >= 0)) return;
    const { error } = await sb().from('partner_stock').upsert({ member_id: d.id, product_id: pid, shop_id: shop.id, qty: q, counted: null, counted_at: null, updated_at: new Date().toISOString() });
    if (error) return toast(errText(error)); setGive((x) => { const y = { ...x }; delete y[pid]; return y; }); toast('Stock remis enregistré : le compteur repart de maintenant'); load();
  }
  async function saveCount(pid: string) {
    const q = parseInt((cnt[pid] || '').replace(/\D/g, ''), 10); if (!(q >= 0)) return;
    const { error } = await sb().from('partner_stock').update({ counted: q, counted_at: new Date().toISOString() }).eq('member_id', d.id).eq('product_id', pid);
    if (error) return toast(errText(error)); setCnt((x) => { const y = { ...x }; delete y[pid]; return y; }); toast('Comptage enregistré'); load();
  }
  const by = Object.fromEntries((rows || []).map((x: any) => [x.product_id, x]));
  return <Sheet wide title={'📦 Stock de ' + d.display_name} onClose={onClose}>
    <p className="muted" style={{ marginTop: 0 }}>Notez ce que vous lui remettez. L’app compte ce qu’il a livré depuis. Quand vous le voyez, comptez ce qu’il a en main : l’écart s’affiche.</p>
    {!rows ? <p className="muted">Chargement…</p> : <div className="tp-tw"><table className="ag-tb"><thead><tr><th>Produit</th><th>Remis</th><th>Livrés depuis</th><th>En route</th><th>Doit avoir en main</th><th>Compté par vous</th></tr></thead><tbody>
      {prods.map((p) => { const x = by[p.id]; const gap = x && x.counted != null && x.counted !== x.should_have; return <tr key={p.id}><td>{p.name}{x?.given_at && <small className="muted" style={{ display: 'block' }}>remis le {new Date(x.given_at).toLocaleDateString('fr-FR')}</small>}</td>
        <td><input inputMode="numeric" value={give[p.id] ?? String(x?.given ?? '')} placeholder="0" onChange={(e) => setGive({ ...give, [p.id]: e.target.value })} aria-label={'Remis : ' + p.name} />{give[p.id] !== undefined && <button className="btn sm primary" onClick={() => saveGive(p.id)}>OK</button>}</td>
        <td>{x ? x.delivered : '—'}</td><td>{x ? x.on_road : '—'}</td><td><b>{x ? x.should_have : '—'}</b></td>
        <td className={gap ? 'gap' : ''}>{x ? <><input inputMode="numeric" value={cnt[p.id] ?? (x.counted != null ? String(x.counted) : '')} placeholder="—" onChange={(e) => setCnt({ ...cnt, [p.id]: e.target.value })} aria-label={'Compté : ' + p.name} />{cnt[p.id] !== undefined && <button className="btn sm primary" onClick={() => saveCount(p.id)}>OK</button>}
          {x.counted != null && cnt[p.id] === undefined && <small style={{ display: 'block' }}>{gap ? '⚠ écart ' + (x.counted - x.should_have) : '✓ juste'}</small>}</> : '—'}</td></tr>; })}
    </tbody></table></div>}
  </Sheet>;
}

function InviteForm({ shop, kind: kind0 = 'livreur', onClose, onDone }: any) {
  const [kind, setKind] = useState<string>(kind0); // le menu des 3 rôles peut passer de livreur à closeur
  const cl = kind === 'closeur';
  const [both, setBoth] = useState(false); // livreur + closeur
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [area, setArea] = useState(''); const [err, setErr] = useState('');
  const [cc, setCc] = useState(shop.country_code || HOME); const [city, setCity] = useState(''); const [dist, setDist] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault(); const num = phoneFor(cc, phone);
    if (name.trim().length < 2) return setErr('Entrez le nom ' + (cl ? 'du closeur.' : 'du livreur.'));
    if (!num) return setErr('Numéro invalide pour ' + country(cc).name + '. Mettez le numéro qu’il utilise vraiment : il sert à sa connexion.');
    if (cl && (city.trim().length < 2 || dist.trim().length < 2)) return setErr('Pour un closeur, la ville et le quartier sont obligatoires.');
    const { data: code, error } = await sb().rpc('invite_driver', { p_shop: shop.id, p_name: name.trim(), p_phone: num, p_area: area.trim() || null, p_products: null, p_kind: kind });
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Ce numéro est déjà dans votre équipe.' : errText(error));
    const { data: mem } = await sb().from('shop_members').select('id').eq('shop_id', shop.id).eq('phone', num.replace(/^\+/, '')).maybeSingle();
    if (mem) { const r = await sb().rpc('member_place_save', { p_member: mem.id, p_country: cc, p_city: city.trim() || null, p_district: dist.trim() || null }); if (r.error) return setErr(errText(r.error)); }
    if (mem && kind === 'livreur' && both) { const r = await sb().rpc('shop_set_auto_driver', { p_shop: shop.id, p_member: mem.id }); if (r.error) return setErr(errText(r.error)); }
    const ph = { digits: num.replace(/^\+/, '') };
    const text = kind === 'agence'
      ? 'Bonjour, votre agence est ajoutée comme partenaire de ' + shop.name + '.\n1. Installez l’app : ' + location.origin + '/installer?r=agence\n2. Choisissez « Agence », tapez le numéro ' + showPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + ' (valable 7 jours).\nVous y verrez les colis à livrer, le stock confié et votre relevé.'
      : cl
      ? 'Bonjour ' + name.trim().split(' ')[0] + ', tu es ajouté comme closeur de ' + shop.name + '.\n1. Ouvre ce lien et suis les étapes pour installer l’app : ' + location.origin + '/installer?r=closeur\n2. Ouvre l’app depuis son icône.\n3. Dans « Je suis », choisis « Closeur », puis connecte-toi avec ton numéro +223 ' + fmtPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + ' (valable 7 jours).\nTu appelles les nouveaux clients, tu confirmes, puis tu envoies la commande au livreur.'
      : 'Bonjour ' + name.trim().split(' ')[0] + ', tu es ajouté comme ' + (both ? 'livreur-closeur (tu appelles les clients et tu livres)' : 'livreur') + ' de ' + shop.name + '.\n1. Ouvre ce lien et suis les étapes pour installer l’app : ' + location.origin + '/installer?r=livreur\n2. Ouvre l’app depuis son icône.\n3. Dans « Je suis », choisis « Livreur », puis connecte-toi avec ton numéro +223 ' + fmtPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.';
    onDone({ name: name.trim(), phone: ph.digits, text });
  }
  return (
    <Sheet title={kind === 'agence' ? 'Ajouter une agence partenaire' : 'Ajouter un membre : livreur, closeur ou les deux'} onClose={onClose}>
      <form onSubmit={send}>
        {kind0 !== 'agence' && <div className="tm-role" role="radiogroup" aria-label="Rôle">
          <button type="button" role="radio" aria-checked={kind === 'livreur' && !both} className={kind === 'livreur' && !both ? 'on' : ''} onClick={() => { setKind('livreur'); setBoth(false); }}><b>🛵 Livreur simple</b><small>Il livre les colis que vous (ou un closeur) lui confiez.</small></button>
          <button type="button" role="radio" aria-checked={cl} className={cl ? 'on' : ''} onClick={() => { setKind('closeur'); setBoth(false); }}><b>📞 Closeur</b><small>Il appelle les clients et confirme. Payé par commande confirmée ou livrée.</small></button>
          <button type="button" role="radio" aria-checked={kind === 'livreur' && both} className={kind === 'livreur' && both ? 'on' : ''} onClick={() => { setKind('livreur'); setBoth(true); }}><b>📞🛵 Les deux</b><small>Toutes les nouvelles commandes lui arrivent : il appelle, confirme et livre. Payé pour l’appel confirmé + la course.</small></button>
        </div>}
        <div className="field" style={kind0 !== 'agence' ? undefined : { marginTop: 0 }}><label htmlFor="iv-n">Nom et prénom</label><input id="iv-n" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="iv-c">Pays (obligatoire)</label><CountrySelect id="iv-c" value={cc} onChange={setCc} />
          {cc !== (shop.country_code || HOME) && <small className="muted">Commandes, livreurs et numéros de ce pays passent par {cl ? 'ce closeur' : 'le closeur du pays'}. Pensez à ouvrir le pays dans « Pays et marchés ».</small>}</div>
        <div className="field"><label htmlFor="iv-p">Numéro opérationnel (sert à la connexion)</label><PhoneIntl id="iv-p" code={cc} value={phone} onChange={setPhone} /></div>
        <div className="tm-2"><div className="field"><label htmlFor="iv-v">Ville{cl ? '' : ' (facultatif)'}</label><input id="iv-v" value={city} onChange={(e) => setCity(e.target.value)} placeholder={guide(cc)?.capital || 'Ville'} /></div>
          <div className="field"><label htmlFor="iv-q">Quartier{cl ? '' : ' (facultatif)'}</label><input id="iv-q" value={dist} onChange={(e) => setDist(e.target.value)} /></div></div>
        <div className="field"><label htmlFor="iv-a">{cl ? 'Note (facultatif)' : 'Zone'}</label><input id="iv-a" value={area} onChange={(e) => setArea(e.target.value)} placeholder={cl ? 'Ex. Matin, bureau' : 'Ex. Communes V et VI'} /></div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14 }}><button className="btn primary wide">Créer l’invitation</button></div>
      </form>
    </Sheet>
  );
}

function PermForm({ d, products, onClose, onSaved }: any) {
  const [all, setAll] = useState(d.all_products); const [sel, setSel] = useState<string[]>(d.driver_products.map((x: any) => x.product_id)); const [err, setErr] = useState('');
  async function save() {
    if (!all && !sel.length) return setErr('Cochez au moins un produit.');
    const { error } = await sb().rpc('set_driver_products', { p_member: d.id, p_products: all ? null : sel });
    if (error) return setErr(String(error.message).includes('DELIVERY_IN_PROGRESS') ? 'Il a un colis en cours avec un produit retiré. Attendez la livraison.' : errText(error));
    onSaved();
  }
  return (
    <Sheet title={'Produits de ' + d.display_name.split(' ')[0]} onClose={onClose}>
      <p className="muted">Il ne recevra et ne verra que les commandes de ces produits.</p>
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span><strong>Tous les produits</strong></span></label>
      {!all && products.map((p: any) => <label key={p.id} className="check"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} /><span>{p.name}</span></label>)}
      {err && <p className="err">{err}</p>}
      <div style={{ marginTop: 14 }}><button className="btn primary wide" onClick={save}>Enregistrer</button></div>
    </Sheet>
  );
}

// Paiements des livreurs : courses livrées (100 %), refus après appel (50 %), dépôts au car + frais du car avancés.
const PP: [string, string][] = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier']];
function Payments({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPer] = useState('week'); const [rows, setRows] = useState<any[] | null>(null); const [open, setOpen] = useState<any>(null);
  const [a, b] = periodRange(per);
  const [cp, setCp] = useState<Record<string, any>>({});
  const load = useCallback(async () => {
    const [{ data, error }, c] = await Promise.all([sb().rpc('driver_pay', { p_shop: shop.id, p_from: a, p_to: b }), sb().rpc('driver_calls_pay', { p_shop: shop.id, p_from: a, p_to: b })]);
    if (error) return toast(errText(error)); setRows(data || []); setCp(c.error ? {} : Object.fromEntries((c.data || []).map((x: any) => [x.member_id, x])));
  }, [shop.id, a, b, toast]);
  useEffect(() => { load(); }, [load]);
  const tot = (rows || []).reduce((x, r) => x + r.unpaid, 0);
  const hasCalls = Object.keys(cp).length > 0;
  const ap = !!shop.errands_on || (rows || []).some((r) => r.errands > 0);
  return (
    <section className="tp">
      <div className="tp-h"><div><h3>Paiements des livreurs</h3><p className="muted">Livré : tarif livreur de la zone, même quand la livraison est offerte au client · Refus : 50 % si le livreur a appelé le client depuis l’app · Car : la course jusqu’à la gare + les frais du car qu’il a avancés.</p></div>
        <div className="tp-per">{PP.map(([k, l]) => <button key={k} type="button" className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div></div>
      {!rows ? <p className="muted">Chargement…</p> : !rows.length ? <p className="empty">Aucune course terminée sur cette période.</p> : <>
        <div className="tp-tw"><table className="tp-t">
          <thead><tr><th>Livreur</th>{hasCalls && <th className="n">Appels confirmés</th>}<th className="n">Livrés</th><th className="n">Refus payés</th><th className="n">Car</th><th className="n">Frais du car</th><th className="n">Corrections</th>{ap && <th className="n">Appro</th>}<th className="n">Total</th><th className="n">Reste à payer</th><th></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.member_id}>
              <td><b>{r.name}</b>{r.receipts_missing > 0 && <span className="pill t-bad" style={{ marginLeft: 6 }}>{r.receipts_missing} reçu{r.receipts_missing > 1 ? 's' : ''} manquant{r.receipts_missing > 1 ? 's' : ''}</span>}</td>
              {hasCalls && <td className="n">{cp[r.member_id] ? <>{cp[r.member_id].calls}<small>{num(cp[r.member_id].calls_pay)} F</small></> : '—'}</td>}
              <td className="n">{r.delivered}<small>{num(r.delivered_pay - (cp[r.member_id]?.on_delivered || 0))} F</small></td>
              <td className="n">{r.refused_paid}/{r.refused}<small>{num(r.refused_pay - (cp[r.member_id]?.on_refused || 0))} F</small></td>
              <td className="n">{r.bus}<small>{num(r.bus_pay - (cp[r.member_id]?.on_bus || 0))} F</small></td>
              <td className="n">{num(r.bus_fees)} F</td>
              <td className="n">{r.adjust ? (r.adjust > 0 ? '+' : '') + num(r.adjust) + ' F' : '—'}</td>
              {ap && <td className="n">{r.errands ? <>{r.errands}<small>{num(r.errands_pay)} F</small></> : '—'}</td>}
              <td className="n"><b>{num(r.total)} F</b></td>
              <td className="n"><b className={r.unpaid ? 't-warn' : 't-ok'}>{r.unpaid ? num(r.unpaid) + ' F' : 'Payé'}</b></td>
              <td className="n"><button type="button" className="btn sm" onClick={() => setOpen(r)}>Détail</button></td>
            </tr>))}</tbody>
          <tfoot><tr><td colSpan={8 + (hasCalls ? 1 : 0) + (ap ? 1 : 0) - 1}>Reste à payer sur la période</td><td className="n"><b>{num(tot)} F</b></td><td /></tr></tfoot>
        </table></div>
      </>}
      {open && <PayLines r={open} from={a} to={b} toast={toast} onClose={() => setOpen(null)} onChanged={load} />}
    </section>
  );
}
function PayLines({ r, from, to, toast, onClose, onChanged }: any) {
  const [lines, setLines] = useState<any[] | null>(null); const [armed, setArmed] = useState(false);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('driver_pay_lines', { p_member: r.member_id, p_from: from, p_to: to }); if (error) return toast(errText(error)); setLines(data || []); }, [r.member_id, from, to, toast]);
  useEffect(() => { load(); }, [load]);
  async function adjust(l: any, v: string) { const n = Math.round(Number(v.replace(/[^\d-]/g, '')) || 0); if (n === l.adjust) return; const { error } = await sb().from('orders').update({ driver_pay_adjust: n }).eq('id', l.order_id); if (error) return toast(errText(error)); toast('Montant corrigé'); load(); onChanged(); }
  async function paid() { const { data, error } = await sb().rpc('driver_mark_paid', { p_member: r.member_id, p_from: from, p_to: to }); if (error) return toast(errText(error)); toast(num(data) + ' F marqués payés à ' + r.name.split(' ')[0]); onChanged(); onClose(); }
  const K: Record<string, string> = { livree: 'Livré', refusee: 'Refusé', car: 'Remis au car', gare_echec: 'Gare sans succès (+1 000 F)', autre: 'Correction', appro: 'Course d’appro' };
  return (
    <Sheet title={'Courses de ' + r.name} onClose={onClose} wide>
      {!lines ? <p className="muted">Chargement…</p> : <div className="tp-tw"><table className="tp-t">
        <thead><tr><th>Date</th><th>Commande</th><th>Type</th><th className="n">Course</th><th className="n">Gagné</th><th className="n">Correction</th><th className="n">Frais payés</th><th>Reçu</th></tr></thead>
        <tbody>{lines.map((l) => (
          <tr key={l.order_id} className={l.paid ? 'paid' : ''}>
            <td>{fullDate(l.day)}</td><td>{l.number != null ? 'n° ' + l.number + ' · ' : ''}{l.customer_name}</td>
            <td><span className={'pill t-' + (l.kind === 'refusee' ? 'bad' : l.kind === 'car' ? 'info' : l.kind === 'livree' ? 'ok' : 'warn')}>{K[l.kind]}</span>{l.paid && <span className="pill t-mute" style={{ marginLeft: 4 }}>payé</span>}</td>
            <td className="n">{num(l.course)} F</td><td className="n"><b>{num(l.earning)} F</b></td>
            <td className="n">{l.kind === 'appro' ? '—' : <input className="tp-adj" defaultValue={l.adjust || ''} placeholder="0" disabled={l.paid} onBlur={(e) => adjust(l, e.target.value)} aria-label="Correction en F" />}</td>
            <td className="n">{l.kind === 'car' || l.kind === 'appro' ? (l.bus_fee_paid != null ? num(l.bus_fee_paid) + ' F' : <span className="t-bad">à renseigner</span>) : '—'}</td>
            <td>{l.kind === 'car' || l.kind === 'appro' ? (l.bus_receipt_url ? <a href={l.bus_receipt_url} target="_blank" rel="noopener">Voir le reçu</a> : <span className="t-bad">manquant</span>) : '—'}{l.bus_ticket ? <small className="muted"> · ticket {l.bus_ticket}</small> : null}</td>
          </tr>))}</tbody>
      </table></div>}
      <p className="muted" style={{ fontSize: 13 }}>Correction : ajoutez ou retirez un montant sur une course (ex. +500 pour un refus où le livreur a appelé avec son propre téléphone, −1 000 pour un colis abîmé).</p>
      {r.unpaid > 0 && (armed ? <button type="button" className="btn primary wide" onClick={paid}>Confirmer : {num(r.unpaid)} F payés à {r.name.split(' ')[0]}</button>
        : <button type="button" className="btn wide" onClick={() => setArmed(true)}>Marquer comme payé ({num(r.unpaid)} F)</button>)}
    </Sheet>
  );
}

// Courses d'approvisionnement : un livreur va chercher des produits (Grand marché, fournisseur, dépôt…).
function Errands({ shop, toast, drivers }: { shop: any; toast: (m: string) => void; drivers: any[] }) {
  const [rows, setRows] = useState<any[] | null>(null); const [add, setAdd] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().from('driver_errands').select('*, m:shop_members(display_name)').eq('shop_id', shop.id).or('status.eq.a_faire,done_at.gte.' + new Date(Date.now() - 7 * 864e5).toISOString()).order('created_at', { ascending: false });
    if (error) return toast(errText(error)); setRows(data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function cancel(x: any) { const { error } = await sb().from('driver_errands').update({ status: 'annule' }).eq('id', x.id); if (error) return toast(errText(error)); toast('Course annulée'); load(); }
  return (
    <section className="tp">
      <div className="tp-h"><div><h3>Courses d’approvisionnement</h3><p className="muted">Envoyez un livreur chercher des produits (Grand marché, fournisseur, dépôt). Il note ce qu’il a payé et photographie le reçu. Il reçoit sa prime + ce qu’il a payé − l’avance que vous lui avez donnée.</p></div>
        <button type="button" className="btn primary" onClick={() => setAdd(true)}>＋ Nouvelle course</button></div>
      {!rows ? <p className="muted">Chargement…</p> : !rows.filter((x) => x.status !== 'annule').length ? <p className="empty">Aucune course cette semaine.</p> :
        <ul className="rows">{rows.filter((x) => x.status !== 'annule').map((x) => (
          <li key={x.id}><div className="grow"><strong>{x.title}</strong> <span className={'pill t-' + (x.status === 'fait' ? 'ok' : 'warn')}>{x.status === 'fait' ? 'Fait' : 'À faire'}</span>
            <span className="muted">{x.m?.display_name || '—'} · {x.place || 'lieu non précisé'} · avance {num(x.advance)} F · prime {num(x.fee)} F{x.status === 'fait' ? ' · payé au vendeur ' + num(x.spent || 0) + ' F · ' + ((x.fee + (x.spent || 0) - x.advance) >= 0 ? 'à lui payer ' + num(x.fee + (x.spent || 0) - x.advance) + ' F' : 'il doit rendre ' + num(x.advance - x.fee - (x.spent || 0)) + ' F') : ''}</span>
            {x.note && <span className="muted">« {x.note} »</span>}</div>
            {x.receipt_url && <a className="btn sm" href={x.receipt_url} target="_blank" rel="noopener">Reçu</a>}
            {x.status === 'a_faire' && <button type="button" className="btn sm danger" onClick={() => cancel(x)}>Annuler</button>}
          </li>))}</ul>}
      {add && <ErrandForm shop={shop} drivers={drivers} toast={toast} onClose={() => setAdd(false)} onDone={() => { setAdd(false); load(); }} />}
    </section>
  );
}
function ErrandForm({ shop, drivers, toast, onClose, onDone }: any) {
  const [f, setF] = useState<any>({ member_id: drivers[0]?.id || '', title: '', place: '', contact: '', items: '', advance: '', fee: '500' }); const [err, setErr] = useState('');
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  async function save() {
    if (!f.member_id) return setErr('Choisissez un livreur.'); if (f.title.trim().length < 3) return setErr('Dites ce qu’il faut récupérer.');
    const { error } = await sb().from('driver_errands').insert({ shop_id: shop.id, member_id: f.member_id, title: f.title.trim(), place: f.place.trim() || null, contact: f.contact.trim() || null, items: f.items.trim() || null, advance: Number(String(f.advance).replace(/\D/g, '')) || 0, fee: Number(String(f.fee).replace(/\D/g, '')) || 0 });
    if (error) return setErr(errText(error)); toast('Course envoyée au livreur'); onDone();
  }
  return (
    <Sheet title="Nouvelle course d’approvisionnement" onClose={onClose}>
      <div className="field"><label htmlFor="er-m">Livreur</label><select id="er-m" value={f.member_id} onChange={(e) => set('member_id', e.target.value)}>{drivers.map((d: any) => <option key={d.id} value={d.id}>{d.display_name}</option>)}</select></div>
      <div className="field"><label htmlFor="er-t">Quoi récupérer</label><input id="er-t" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex. 10 lampes solaires" /></div>
      <div className="two"><div className="field"><label htmlFor="er-p">Où</label><input id="er-p" value={f.place} onChange={(e) => set('place', e.target.value)} placeholder="Grand marché, boutique Sylla" /></div>
        <div className="field"><label htmlFor="er-c">Contact du vendeur</label><input id="er-c" value={f.contact} onChange={(e) => set('contact', e.target.value)} placeholder="Sylla · 76 00 00 00" /></div></div>
      <div className="field"><label htmlFor="er-i">Détails (facultatif)</label><input id="er-i" value={f.items} onChange={(e) => set('items', e.target.value)} placeholder="Modèle 200 W, vérifier les télécommandes" /></div>
      <div className="two"><div className="field"><label htmlFor="er-a">Avance donnée au livreur (F)</label><input id="er-a" inputMode="numeric" value={f.advance} onChange={(e) => set('advance', e.target.value)} placeholder="0" /></div>
        <div className="field"><label htmlFor="er-f">Prime de la course (F)</label><input id="er-f" inputMode="numeric" value={f.fee} onChange={(e) => set('fee', e.target.value)} /></div></div>
      {err && <p className="err">{err}</p>}
      <button type="button" className="btn primary wide" onClick={save}>Envoyer la course</button>
    </Sheet>
  );
}

// Tarif du closeur : 100 à 1 000 F par commande, payé à la livraison (recommandé) ou dès la confirmation.
function CloserRate({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [rate, setRate] = useState<number>(shop.closer_rate || 300); const [on, setOn] = useState<string>(shop.closer_pay_on || 'livree'); const [dirty, setDirty] = useState(false);
  async function save() {
    const { error } = await sb().from('shops').update({ closer_rate: rate, closer_pay_on: on }).eq('id', shop.id);
    if (error) return toast(errText(error)); shop.closer_rate = rate; shop.closer_pay_on = on; setDirty(false); toast('Tarif des closeurs enregistré');
  }
  return (
    <div className="panel cr-box">
      <div className="cr-h"><b>💰 Tarif du closeur</b><span className="muted">Par commande traitée. Le montant est figé au moment où il confirme : changer le tarif ne modifie pas l’ancien.</span></div>
      <div className="cr-rates">{[100, 200, 300, 500, 750, 1000].map((v) => <button key={v} type="button" className={'btn sm' + (rate === v ? ' primary' : '')} onClick={() => { setRate(v); setDirty(true); }}>{num(v)} F</button>)}
        <label className="cr-own"><span>Autre</span><input type="number" min={100} max={1000} step={50} value={rate} onChange={(e) => { setRate(Math.max(100, Math.min(1000, Number(e.target.value) || 100))); setDirty(true); }} aria-label="Tarif par commande (F)" /><em>F</em></label></div>
      <div className="cr-on">
        <label className={'cr-opt' + (on === 'livree' ? ' on' : '')}><input type="radio" name="cr-on" checked={on === 'livree'} onChange={() => { setOn('livree'); setDirty(true); }} /><span><b>Payé quand la commande est livrée</b><small>Recommandé : il est payé pour les vraies ventes, pas pour les « oui » qui refusent ensuite.</small></span></label>
        <label className={'cr-opt' + (on === 'confirmee' ? ' on' : '')}><input type="radio" name="cr-on" checked={on === 'confirmee'} onChange={() => { setOn('confirmee'); setDirty(true); }} /><span><b>Payé dès qu’il confirme</b><small>Plus motivant, mais vous payez aussi les commandes refusées ensuite.</small></span></label>
      </div>
      {dirty && <button type="button" className="btn primary" onClick={save}>Enregistrer le tarif</button>}
    </div>
  );
}

// Paiements des closeurs : demandes « Se faire payer », paiement de fin de mois (le compteur repart de zéro),
// reçu numéroté envoyé par e-mail, historique consultable.
function CloserPayments({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPer] = useState('month'); const [rows, setRows] = useState<any[] | null>(null); const [pay, setPay] = useState<any>(null); const [hist, setHist] = useState(0);
  const [a, b] = periodRange(per);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('closer_pay', { p_shop: shop.id, p_from: a, p_to: b }); if (error) return toast(errText(error)); setRows(data || []); }, [shop.id, a, b, toast]);
  useEffect(() => { load(); }, [load]);
  const tot = (rows || []).reduce((x, r) => x + r.due, 0);
  const reqs = (rows || []).filter((r) => r.req_id);
  return (
    <section className="tp" style={{ marginTop: 14 }}>
      <div className="tp-h"><div><h3>Paiements des closeurs</h3><p className="muted">Payez à la demande (2 fois par mois au maximum) ou en fin de mois. « J’ai payé » envoie le reçu par e-mail et remet son compteur à zéro.</p></div>
        <div className="tp-per">{PP.map(([k, l]) => <button key={k} type="button" className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div></div>
      {reqs.map((r) => { const lim = addWorkdays(r.req_at, 3); const late = lim < new Date(); return (
        <div key={r.req_id} className={'cp-req' + (late ? ' late' : '')}>
          <span className="ic" aria-hidden="true">📩</span>
          <div><b>{r.name} demande son paiement : {num(r.due)} F</b>
            <span>Demandé le {frDate(r.req_at)} · {accountText(r.req_method, r.req_account, r.req_account_name)} · reçu à {r.req_email}</span>
            <small>{late ? '⚠ Délai dépassé : à payer avant le ' + frDate(lim, true) : 'À payer avant le ' + frDate(lim, true) + ' (2 à 3 jours ouvrables)'}</small></div>
          <button type="button" className="btn primary" onClick={() => setPay(r)}>Payer</button>
        </div>); })}
      {!rows ? <p className="muted">Chargement…</p> : !rows.length ? <p className="empty">Aucun closeur.</p> :
        <div className="tp-tw"><table className="tp-t">
          <thead><tr><th>Closeur</th><th className="n">Confirmées</th><th className="n">Livrées</th><th className="n">Réductions</th><th className="n">Gagné (période)</th><th className="n">À payer maintenant</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.member_id}>
              <td><b>{r.name}</b>{r.req_id && <span className="pill t-warn" style={{ marginLeft: 6 }}>Demande</span>}<small>{r.pay_method ? accountText(r.pay_method, r.pay_account, null) : 'Infos de paiement pas encore remplies'}</small></td>
              <td className="n">{r.confirmed}</td><td className="n">{r.delivered}</td>
              <td className="n">{r.discounts ? '−' + num(r.discounts) + ' F' : '—'}</td>
              <td className="n"><b>{num(r.earned)} F</b><small>total {num(r.lifetime)} F</small></td>
              <td className="n"><b className={r.due ? 't-warn' : 't-ok'}>{r.due ? num(r.due) + ' F' : 'À jour'}</b><small>{r.due ? r.due_orders + ' cmd' : r.last_paid_at ? 'payé le ' + frDate(r.last_paid_at) : ''}</small></td>
              <td className="n">{r.due > 0 && <button type="button" className="btn sm" onClick={() => setPay(r)}>J’ai payé</button>}</td>
            </tr>))}</tbody>
          <tfoot><tr><td colSpan={5}>Total à payer aux closeurs</td><td className="n"><b>{num(tot)} F</b></td><td /></tr></tfoot>
        </table></div>}
      <PayoutHistory shop={shop} toast={toast} key={hist} />
      {pay && <PayoutSheet r={pay} toast={toast} onClose={() => setPay(null)} onDone={() => { setPay(null); load(); setHist((h) => h + 1); }} />}
    </section>
  );
}

async function sendReceipt(id: string) {
  const { data: { session } } = await sb().auth.getSession();
  const r = await fetch('/api/recu', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify({ payout: id }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : { error: 'NETWORK' };
  if (r && r.ok) return { ok: true, msg: 'Reçu envoyé à ' + j.to };
  const M: Record<string, string> = { NO_MAIL_KEY: 'Reçu non envoyé : ajoutez la clé Brevo dans Réglages → E-mails des reçus.', NO_EMAIL: 'Reçu non envoyé : le closeur n’a pas encore donné son e-mail.', SEND_FAILED: 'Brevo a refusé l’envoi : vérifiez la clé et l’expéditeur dans Réglages.' };
  return { ok: false, msg: M[j.error] || 'Reçu non envoyé. Réessayez depuis l’historique.' };
}

function PayoutSheet({ r, toast, onClose, onDone }: any) {
  const [ref, setRef] = useState(''); const [mail, setMail] = useState(true); const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>(null);
  const method = r.req_method || r.pay_method; const email = r.req_email || r.pay_email;
  async function go() {
    setBusy(true);
    const { data, error } = await sb().rpc('closer_payout', { p_member: r.member_id, p_reference: ref.trim() || null });
    if (error) { setBusy(false); return toast(errText(error)); }
    let m = 'Paiement enregistré'; if (mail && data.email) { const s = await sendReceipt(data.id); m = s.msg; }
    setBusy(false); setDone({ ...data, msg: m });
  }
  if (done) return (
    <Sheet title="Paiement enregistré" onClose={onDone}>
      <div className="cp-ok"><b>✅ {num(done.amount)} F payés à {r.name.split(' ')[0]}</b><span>Reçu {done.number} · {done.orders} commande{done.orders > 1 ? 's' : ''}. Son compteur repart de zéro et il est notifié dans son application.</span><small>{done.msg}</small></div>
      <div className="stack"><a className="btn wide" href={'/livreur/recu/' + done.id} target="_blank" rel="noopener">Voir le reçu</a><button type="button" className="btn primary wide" onClick={onDone}>Terminé</button></div>
    </Sheet>);
  return (
    <Sheet title={'Payer ' + r.name} onClose={onClose}>
      <div className="cp-amt"><span>Montant à payer</span><b>{num(r.due)} F</b><small>{r.due_orders} commande{r.due_orders > 1 ? 's' : ''} depuis le dernier paiement</small></div>
      <dl className="sum"><div><dt>Payer par</dt><dd>{method ? accountText(method, r.req_account || r.pay_account, r.req_account_name || r.pay_account_name) : 'Pas encore indiqué : demandez-lui de remplir « Se faire payer »'}</dd></div>
        <div><dt>Reçu envoyé à</dt><dd>{email || '—'}</dd></div></dl>
      <div className="field"><label htmlFor="cp-ref">Référence de la transaction (facultatif)</label><input id="cp-ref" value={ref} maxLength={60} onChange={(e) => setRef(e.target.value)} placeholder="Ex. ID Orange Money PP2611.1230.A12345" /></div>
      {email && <label className="check"><input type="checkbox" checked={mail} onChange={(e) => setMail(e.target.checked)} /><span>Envoyer le reçu par e-mail à {email}</span></label>}
      <p className="muted" style={{ fontSize: 13 }}>Faites d’abord le transfert, puis confirmez ici. Cette action remet son compteur à zéro.</p>
      <button type="button" className="btn primary wide" disabled={busy} onClick={go}>{busy ? 'Enregistrement…' : 'J’ai payé ' + num(r.due) + ' F'}</button>
    </Sheet>
  );
}

// Historique des paiements des closeurs : recherche par nom, n° de reçu, référence ou mois.
function PayoutHistory({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [q, setQ] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await sb().from('closer_payouts').select('*, m:shop_members(display_name)').eq('shop_id', shop.id).order('paid_at', { ascending: false }).limit(300);
    if (error) return toast(errText(error)); setList(data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const f = (list || []).filter((x) => !q.trim() || norm([x.m?.display_name, x.number, x.reference, x.email, frDate(x.paid_at, true), methodLabel(x.method)].join(' ')).includes(norm(q.trim())));
  async function resend(x: any) { setBusy(x.id); const s = await sendReceipt(x.id); setBusy(''); toast(s.msg); if (s.ok) load(); }
  if (list && !list.length) return null;
  return (
    <div className="cp-hist">
      <div className="cp-hh"><h4>Historique des paiements</h4><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher : nom, RC-2026-…, référence, mois" aria-label="Rechercher un paiement" /></div>
      {!list ? <p className="muted">Chargement…</p> : !f.length ? <p className="muted">Aucun paiement trouvé.</p> :
        <ul className="rows">{f.map((x) => (
          <li key={x.id}><div className="grow"><strong>{x.number || 'Paiement'} · {num(x.amount)} F</strong>
            <span className="muted">{x.m?.display_name} · {frDate(x.paid_at)} · {x.orders} cmd · {methodLabel(x.method)}{x.reference ? ' · réf. ' + x.reference : ''}</span>
            <span className={'pill t-' + (x.emailed_at ? 'ok' : 'warn')} style={{ alignSelf: 'flex-start' }}>{x.emailed_at ? 'Reçu envoyé à ' + x.email : x.email ? 'Reçu pas encore envoyé' : 'Pas d’e-mail'}</span></div>
            <a className="btn sm" href={'/livreur/recu/' + x.id} target="_blank" rel="noopener">Reçu</a>
            {x.email && <button type="button" className="btn sm" disabled={busy === x.id} onClick={() => resend(x)}>{x.emailed_at ? 'Renvoyer' : 'Envoyer'}</button>}
          </li>))}</ul>}
    </div>
  );
}

// Dernière position partagée (obligatoire dans l'application de l'équipe, envoyée toutes les 2 minutes).
function Seen({ d }: { d: any }) {
  if (d.status !== 'active') return null;
  if (!d.last_seen_at) return <span className="tm-seen off">📍 Position pas encore partagée</span>;
  const min = Math.round((Date.now() - +new Date(d.last_seen_at)) / 60000);
  const live = min <= 5;
  return <span className={'tm-seen' + (live ? ' on' : '')}>📍 {live ? 'En ligne · position il y a ' + Math.max(min, 1) + ' min' : 'Position vue ' + (min < 60 ? 'il y a ' + min + ' min' : min < 1440 ? 'il y a ' + Math.round(min / 60) + ' h' : 'le ' + new Date(d.last_seen_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}
    {d.last_lat != null && <> · <a href={'https://www.google.com/maps/search/?api=1&query=' + d.last_lat + ',' + d.last_lng} target="_blank" rel="noopener">voir sur la carte</a></>}</span>;
}

// Pays (obligatoire), ville et quartier d'un membre.
function PlaceForm({ d, onClose, onSaved }: any) {
  const [cc, setCc] = useState(d.country || HOME); const [city, setCity] = useState(d.city || ''); const [dist, setDist] = useState(d.district || ''); const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const { error } = await sb().rpc('member_place_save', { p_member: d.id, p_country: cc, p_city: city.trim() || null, p_district: dist.trim() || null });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Lieu de ' + d.display_name.split(' ')[0]} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label htmlFor="pl-c">Pays</label><CountrySelect id="pl-c" value={cc} onChange={setCc} /></div>
      <div className="field"><label htmlFor="pl-v">Ville</label><input id="pl-v" value={city} onChange={(e) => setCity(e.target.value)} placeholder={guide(cc)?.capital || ''} /></div>
      <div className="field"><label htmlFor="pl-q">Quartier</label><input id="pl-q" value={dist} onChange={(e) => setDist(e.target.value)} /></div>
      <p className="muted" style={{ fontSize: 13 }}>Une commande d’un pays ne va qu’aux closeurs et livreurs de ce pays.</p>
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Commission par commande propre à ce closeur, et frais d'emmagasinage de votre stock par fourchette (par mois).
function TermsForm({ d, onClose, onSaved }: any) {
  const cur = country(d.country).cur;
  const [rate, setRate] = useState(d.rate != null ? String(d.rate) : '');
  const [tiers, setTiers] = useState<{ upto: string; fee: string }[]>(() => {
    const t = Array.isArray(d.storage_tiers) && d.storage_tiers.length ? d.storage_tiers : [];
    return t.length ? t.map((x: any) => ({ upto: x.upto == null ? '' : String(x.upto), fee: String(x.fee || '') })) : [];
  });
  const [err, setErr] = useState('');
  const preset = () => setTiers([{ upto: '50', fee: '5000' }, { upto: '200', fee: '10000' }, { upto: '', fee: '20000' }]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const r = rate.trim() === '' ? null : parseInt(rate.replace(/\D/g, ''), 10);
    const t = tiers.filter((x) => x.fee.trim() !== '').map((x) => ({ upto: x.upto.trim() === '' ? null : parseInt(x.upto.replace(/\D/g, ''), 10), fee: parseInt(x.fee.replace(/\D/g, ''), 10) || 0 }));
    const { error } = await sb().rpc('member_terms_save', { p_member: d.id, p_rate: r, p_tiers: t });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Commission de ' + d.display_name.split(' ')[0]} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label htmlFor="tf-r">Commission par commande ({curShort(cur)})</label>
        <input id="tf-r" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Vide = tarif général des closeurs" /></div>
      <div className="field"><label>Emmagasinage de votre stock (par mois, selon les unités gardées)</label>
        {!tiers.length && <p className="muted" style={{ fontSize: 13, margin: '4px 0' }}>Pas de frais d’emmagasinage. <button type="button" className="btn sm" onClick={preset}>Ajouter des fourchettes</button></p>}
        {tiers.map((t, i) => <div key={i} className="tm-tier">
          <span>{i === 0 ? 'De 1' : 'Au-delà de ' + (tiers[i - 1].upto || '…')} à</span>
          <input inputMode="numeric" value={t.upto} placeholder="et plus" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, upto: e.target.value } : x))} /><span>unités :</span>
          <input inputMode="numeric" value={t.fee} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, fee: e.target.value } : x))} /><span>{curShort(cur)} / mois</span>
          <button type="button" className="btn sm" aria-label="Retirer" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button></div>)}
        {tiers.length > 0 && tiers.length < 6 && <button type="button" className="btn sm" onClick={() => setTiers([...tiers, { upto: '', fee: '' }])}>+ Fourchette</button>}
        <p className="muted" style={{ fontSize: 13 }}>Ces frais s’ajoutent à sa paie chaque mois, selon le stock de votre boutique dans son pays. Laissez « et plus » vide sur la dernière ligne.</p></div>
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Agence : services (livraison, stockage ou les deux), frais, emmagasinage, délai de reversement de l'argent encaissé.
function AgencyTerms({ d, onClose, onSaved }: any) {
  const cur = curShort(country(d.country).cur);
  const [sv, setSv] = useState<string[]>(d.services?.length ? d.services : ['livraison']);
  const [fd, setFd] = useState(d.fee_delivery != null ? String(d.fee_delivery) : ''); const [ff, setFf] = useState(d.fee_fulfil != null ? String(d.fee_fulfil) : '');
  const [rd, setRd] = useState(d.remit_days != null ? String(d.remit_days) : '2');
  const [tiers, setTiers] = useState<{ upto: string; fee: string }[]>((d.storage_tiers || []).map((x: any) => ({ upto: x.upto == null ? '' : String(x.upto), fee: String(x.fee || '') })));
  const [err, setErr] = useState('');
  const tog = (x: string) => setSv(sv.includes(x) ? sv.filter((y) => y !== x) : [...sv, x]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!sv.length) return setErr('Choisissez au moins un service.');
    const n = (v: string) => (v.trim() === '' ? null : parseInt(v.replace(/\D/g, ''), 10));
    const t = tiers.filter((x) => x.fee.trim()).map((x) => ({ upto: n(x.upto), fee: n(x.fee) || 0 }));
    const { error } = await sb().rpc('agency_terms_save', { p_member: d.id, p_services: sv, p_fee_delivery: n(fd), p_fee_fulfil: n(ff), p_tiers: t, p_remit: n(rd) });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Conditions · ' + d.display_name} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label>Services confiés</label>
        <div className="ag-sv">{[['livraison', '🚚 Livraison', 'Elle reçoit les colis à livrer et encaisse.'], ['stockage', '📦 Stockage', 'Elle garde votre stock et prépare les colis.']].map(([k, l, h]) =>
          <button type="button" key={k} className={sv.includes(k) ? 'on' : ''} onClick={() => tog(k)}><b>{l}</b><small>{h}</small></button>)}</div></div>
      {sv.includes('livraison') && <div className="tm-2"><div className="field"><label>Prix par colis livré ({cur})</label><input inputMode="numeric" value={fd} onChange={(e) => setFd(e.target.value)} /></div>
        <div className="field"><label>Reversement de l’argent encaissé (jours)</label><input inputMode="numeric" value={rd} onChange={(e) => setRd(e.target.value)} /></div></div>}
      {sv.includes('stockage') && <>
        <div className="field"><label>Prix par commande préparée ({cur})</label><input inputMode="numeric" value={ff} onChange={(e) => setFf(e.target.value)} placeholder="Ex. 300" /></div>
        <div className="field"><label>Emmagasinage par mois (selon les unités gardées)</label>
          {tiers.map((t, i) => <div key={i} className="tm-tier"><span>{i === 0 ? 'De 1' : 'Au-delà de ' + (tiers[i - 1].upto || '…')} à</span>
            <input inputMode="numeric" value={t.upto} placeholder="et plus" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, upto: e.target.value } : x))} /><span>unités :</span>
            <input inputMode="numeric" value={t.fee} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, fee: e.target.value } : x))} /><span>{cur} / mois</span>
            <button type="button" className="btn sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button></div>)}
          <button type="button" className="btn sm" onClick={() => setTiers(tiers.length ? [...tiers, { upto: '', fee: '' }] : [{ upto: '100', fee: '10000' }, { upto: '', fee: '20000' }])}>+ Fourchette</button></div>
      </>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Stock confié à l'agence (la boutique note ce qu'elle a envoyé, l'agence confirme son comptage) + relevé du mois.
function AgencyStock({ shop, d, toast, onClose }: any) {
  const [rows, setRows] = useState<any[] | null>(null); const [st, setSt] = useState<any>(null); const [edit, setEdit] = useState<Record<string, string>>({});
  const stock = (d.services || []).includes('stockage');
  const load = useCallback(async () => {
    const t = new Date().toISOString().slice(0, 10); const m0 = t.slice(0, 8) + '01';
    const [p, s, r] = await Promise.all([sb().from('products').select('id,name').eq('shop_id', shop.id).eq('active', true).order('name'),
      sb().from('partner_stock').select('*').eq('member_id', d.id), sb().rpc('agency_statement', { p_member: d.id, p_from: m0, p_to: t })]);
    const by = Object.fromEntries((s.data || []).map((x: any) => [x.product_id, x]));
    setRows((p.data || []).map((x: any) => ({ ...x, ps: by[x.id] || null }))); if (!r.error) setSt(r.data);
  }, [shop.id, d.id]);
  useEffect(() => { load(); }, [load]);
  async function save(pid: string) {
    const q = parseInt((edit[pid] || '').replace(/\D/g, ''), 10); if (!(q >= 0)) return;
    const { error } = await sb().from('partner_stock').upsert({ member_id: d.id, product_id: pid, shop_id: shop.id, qty: q, updated_at: new Date().toISOString() });
    if (error) return toast(errText(error)); setEdit((x) => { const y = { ...x }; delete y[pid]; return y; }); toast('Stock confié mis à jour'); load();
  }
  return <Sheet wide title={d.display_name} onClose={onClose}>
    {st && <div className="ag-st">
      <div><b>{st.delivered}</b><span>livrés ce mois</span></div><div><b>{st.prepared}</b><span>préparés</span></div>
      <div><b>{num(st.storage)} F</b><span>emmagasinage</span></div><div className="hot"><b>{num(st.total)} F</b><span>à payer à l’agence</span></div>
      <div><b>{num(st.cash_to_remit)} F</b><span>encaissés, à vous reverser{st.remit_days != null ? ' sous ' + st.remit_days + ' j' : ''}</span></div>
    </div>}
    {stock ? (!rows ? <p className="muted">Chargement…</p> : <table className="ag-tb"><thead><tr><th>Produit</th><th>Confié</th><th>Compté par l’agence</th><th></th></tr></thead><tbody>
      {rows.map((x) => { const gap = x.ps?.counted != null && x.ps.counted !== x.ps.qty; return <tr key={x.id}><td>{x.name}</td>
        <td><input inputMode="numeric" value={edit[x.id] ?? String(x.ps?.qty ?? '')} placeholder="0" onChange={(e) => setEdit({ ...edit, [x.id]: e.target.value })} /></td>
        <td className={gap ? 'gap' : ''}>{x.ps?.counted != null ? x.ps.counted + (gap ? ' ⚠ écart ' + (x.ps.counted - x.ps.qty) : ' ✓') : '—'}</td>
        <td>{edit[x.id] !== undefined && <button className="btn sm primary" onClick={() => save(x.id)}>OK</button>}</td></tr>; })}
    </tbody></table>) : <p className="muted">Cette agence fait seulement la livraison : pas de stock confié.</p>}
  </Sheet>;
}


// Contrat d'engagement de l'équipe : texte standard + vos clauses. Chaque membre l'accepte dans son app.
function ContractPanel({ shop, toast, cver, onSaved }: any) {
  const [extra, setExtra] = useState<string>(shop.contract_extra || ''); const [saved, setSaved] = useState<string>(shop.contract_extra || ''); const [busy, setBusy] = useState(false);
  const sample = contractText({ shop: shop.name, address: shop.address, name: 'Prénom Nom', phone: '+223 00 00 00 00', kind: 'livreur', also_closer: true, country: shop.country_code || HOME, closer_rate: shop.closer_rate, extra, version: cver });
  async function save() {
    setBusy(true); const { data, error } = await sb().rpc('shop_contract_save', { p_shop: shop.id, p_extra: extra }); setBusy(false);
    if (error) return toast(errText(error));
    setSaved(extra.trim()); onSaved(data); toast(data !== cver ? 'Contrat enregistré : chaque membre devra l’accepter de nouveau à sa prochaine ouverture' : 'Aucun changement');
  }
  return <details className="panel tm-rights" style={{ marginTop: 16 }}><summary>📝 Contrat d’engagement de l’équipe (version {cver})</summary>
    <p className="muted" style={{ margin: '6px 0 10px' }}>À la première ouverture de l’app, chaque livreur, closeur ou agence lit ce contrat, coche « J’accepte », tape son nom complet et signe. Vous voyez ensuite « ✍ Contrat accepté le … » sur sa ligne, avec le texte exact signé. Si vous modifiez vos clauses, tout le monde doit l’accepter de nouveau. Ce modèle ne remplace pas l’avis d’un juriste : faites-le relire si vous voulez l’utiliser devant un tribunal.</p>
    <div className="field"><label htmlFor="ct-x">Vos clauses en plus (facultatif)</label>
      <textarea id="ct-x" rows={4} maxLength={4000} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Ex. L’argent encaissé est remis chaque soir avant 21 h. Le livreur garde son téléphone chargé et allumé pendant le travail." /></div>
    <button className="btn primary" disabled={busy || extra.trim() === saved.trim()} onClick={save}>{busy ? '…' : 'Enregistrer (nouvelle signature demandée)'}</button>
    <details style={{ marginTop: 12 }}><summary>Voir le contrat tel que le membre le lit (exemple : livreur-closeur)</summary><div className="ct-text" style={{ marginTop: 8 }}>{sample}</div></details>
  </details>;
}

function SignedContract({ d, onClose, toast }: any) {
  const [row, setRow] = useState<any>(undefined);
  useEffect(() => { sb().from('contract_signatures').select('*').eq('member_id', d.id).order('accepted_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => setRow(data || null)); }, [d.id]);
  return <Sheet wide title={'✍ Contrat signé par ' + d.display_name} onClose={onClose}>
    {row === undefined ? <p className="muted">Chargement…</p> : !row ? <p className="muted">Aucune signature trouvée.</p> : <>
      <div className="ct-meta"><span><b>Signé par :</b> {row.signed_name} ({row.role_label})</span><span><b>Le :</b> {fullDate(row.accepted_at)}</span>
        <span><b>Téléphone :</b> {showPhone(row.phone)}</span>{row.lat != null && <span><b>Position :</b> <a href={'https://www.google.com/maps/search/?api=1&query=' + row.lat + ',' + row.lng} target="_blank" rel="noopener">voir sur la carte</a></span>}
        <span><b>Version :</b> {row.version} · <b>Empreinte :</b> <code>{String(row.body_hash).slice(0, 16)}…</code></span></div>
      <div className="ct-text">{row.body}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><button className="btn" onClick={() => copy('Contrat signé par ' + row.signed_name + ' le ' + fullDate(row.accepted_at) + '\n\n' + row.body, toast)}>Copier le texte</button></div>
    </>}
  </Sheet>;
}
'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { mlPhone, fmtPhone, showPhone, waAny } from '@/lib/phone';
import { country, guide, HOME, curShort } from '@/lib/countries';
import PhoneIntl, { CountrySelect, phoneFor } from '@/components/PhoneIntl';
import { num } from '@/lib/format';
import { Sheet, copy, fullDate } from './ui';
import { periodRange } from '@/lib/period';
import { addWorkdays, accountText, frDate, methodLabel } from '@/lib/payout';

export default function Team({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [products, setProducts] = useState<any[]>([]);
  const [place, setPlace] = useState<any>(null); const [terms, setTerms] = useState<any>(null);
  const [invite, setInvite] = useState<false | 'livreur' | 'closeur' | 'agence'>(false); const [msg, setMsg] = useState<any>(null); const [perm, setPerm] = useState<any>(null);
  const load = useCallback(async () => {
    const [m, p] = await Promise.all([
      sb().from('shop_members').select('*, driver_products(product_id)').eq('shop_id', shop.id).eq('role', 'driver').neq('status', 'removed').order('created_at'),
      sb().from('products').select('id,name').eq('shop_id', shop.id).order('name'),
    ]);
    if (m.error) return toast(errText(m.error)); setList(m.data || []); setProducts(p.data || []);
    const st = await sb().rpc('driver_stats', { p_shop: shop.id }); if (!st.error) setStats(Object.fromEntries((st.data || []).map((x: any) => [x.member_id, x])));
  }, [shop.id, toast]);
  const [stats, setStats] = useState<Record<string, any>>({});
  async function newCode(d: any) {
    const { data: code, error } = await sb().rpc('driver_new_code', { p_member: d.id });
    if (error) return toast(errText(error));
    const cl = d.kind === 'closeur';
    const text = 'Bonjour ' + d.display_name.split(' ')[0] + ', voici ton nouveau code pour l’espace ' + (cl ? 'closeur' : 'livreur') + ' de ' + shop.name + '.\n1. Ouvre ce lien et installe l’app (3 gestes) : ' + location.origin + '/installer?r=' + (cl ? 'closeur' : 'livreur') + '\n2. Ouvre l’app, choisis « ' + (cl ? 'Closeur' : 'Livreur') + ' » dans la liste « Je suis », puis connecte-toi avec ton numéro +223 ' + fmtPhone(d.phone) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.\nL’ancien téléphone est déconnecté.';
    setMsg({ name: d.display_name, phone: d.phone, text }); load();
  }
  useEffect(() => { load(); }, [load]);

  async function remove(d: any) {
    const { error } = await sb().rpc('remove_driver', { p_member: d.id });
    if (error) return toast(errText(error)); toast('Accès de ' + d.display_name + ' retiré'); load();
  }
  const drivers = (list || []).filter((d) => !d.kind || d.kind === 'livreur'); const closers = (list || []).filter((d) => d.kind === 'closeur'); const agencies = (list || []).filter((d) => d.kind === 'agence');
  const [agTerms, setAgTerms] = useState<any>(null); const [agStock, setAgStock] = useState<any>(null);
  const names = (d: any) => d.all_products ? 'Tous les produits' : d.driver_products.map((x: any) => products.find((p) => p.id === x.product_id)?.name).filter(Boolean).join(', ');

  return (
    <>
      <div className="toolbar"><p className="muted" style={{ margin: 0 }}>Chaque livreur se connecte avec son numéro et son code. Il ne voit que les colis que vous lui confiez.</p>
        <button className="btn primary" onClick={() => setInvite('livreur')}>+ Ajouter un livreur</button></div>
      {!list ? <p className="muted">Chargement…</p> : !drivers.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun livreur pour l’instant.</p> :
        <ul className="rows">{drivers.map((d) => (
          <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connecté' : 'Invitation envoyée'}</span>
            <span className="muted">{country(d.country).flag} {showPhone(d.phone)} · {[d.district, d.city].filter(Boolean).join(', ') || d.area || '—'} · {names(d)}</span>
            <Seen d={d} />
            {stats[d.id] && <Reliab s={stats[d.id]} />}</div>
            <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
            <button className="btn sm" onClick={() => setPerm(d)}>Produits</button>
            <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
            <RemoveBtn onConfirm={() => remove(d)} />
          </li>))}</ul>}

      <section className="tm-cl">
        <div className="toolbar"><div><h2 style={{ fontSize: 16, margin: 0 }}>🏢 Agences partenaires</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Confiez la livraison, le stockage, ou les deux à une agence. Elle reçoit les colis comme un livreur, garde votre stock et vous rend un relevé.</p></div>
          <button className="btn primary" onClick={() => setInvite('agence')}>+ Ajouter une agence</button></div>
        {agencies.length > 0 && <ul className="rows">{agencies.map((d) => (
          <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> {(d.services || []).map((x: string) => <span key={x} className="pill t-info">{x === 'livraison' ? '🚚 Livraison' : '📦 Stockage'}</span>)}
            <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connectée' : 'Invitation envoyée'}</span>
            <span className="muted">{country(d.country).flag} {showPhone(d.phone)}{d.city ? ' · ' + d.city : ''}{d.fee_delivery != null ? ' · ' + num(d.fee_delivery) + ' F par livraison' : ''}{d.fee_fulfil ? ' · ' + num(d.fee_fulfil) + ' F par préparation' : ''}</span>
            {!(d.services || []).length && <span className="muted" style={{ color: 'var(--warn)' }}>Choisissez ses services dans « Conditions ».</span>}</div>
            <button className="btn sm" onClick={() => setAgTerms(d)}>Conditions</button>
            {(d.services || []).includes('stockage') && <button className="btn sm" onClick={() => setAgStock(d)}>Stock et relevé</button>}
            {!(d.services || []).includes('stockage') && <button className="btn sm" onClick={() => setAgStock(d)}>Relevé</button>}
            <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
            <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
            <RemoveBtn onConfirm={() => remove(d)} />
          </li>))}</ul>}
      </section>
      {(shop.closers_on || closers.length > 0) && <section className="tm-cl">
        <div className="toolbar"><div><h2 style={{ fontSize: 16, margin: 0 }}>Closeurs</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>{shop.closers_on ? (closers.some((c) => c.status === 'active') ? 'Les nouvelles commandes vont d’abord aux closeurs. Ils confirment puis choisissent le livreur : les livreurs ne voient une commande qu’une fois envoyée.' : 'Module activé. Dès qu’un closeur se connecte, les nouvelles commandes passent par lui.') : 'Module désactivé dans Réglages : vos closeurs ne reçoivent rien pour l’instant.'}</p></div>
          <button className="btn primary" onClick={() => setInvite('closeur')}>+ Ajouter un closeur</button></div>
        {!closers.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun closeur pour l’instant.</p> :
          <ul className="rows">{closers.map((d) => (
            <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> <span className="pill t-info">Closeur</span> <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connecté' : 'Invitation envoyée'}</span>
              <span className="muted">{country(d.country).flag} {country(d.country).name} · {showPhone(d.phone)}{d.city ? ' · ' + [d.district, d.city].filter(Boolean).join(', ') : d.area ? ' · ' + d.area : ''}{d.rate != null ? ' · ' + num(d.rate) + ' F par commande' : ''}</span>
              <Seen d={d} />
              {stats[d.id] && <CloserStat s={stats[d.id]} />}</div>
              <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
              <button className="btn sm" onClick={() => setPlace(d)}>📍 Lieu</button>
              <button className="btn sm" onClick={() => setTerms(d)}>Commission</button>
              <RemoveBtn onConfirm={() => remove(d)} />
            </li>))}</ul>}
        <CloserRate shop={shop} toast={toast} />
        {closers.length > 0 && <CloserPayments shop={shop} toast={toast} />}
      </section>}
      {agTerms && <AgencyTerms d={agTerms} onClose={() => setAgTerms(null)} onSaved={() => { setAgTerms(null); load(); toast('Conditions de l’agence enregistrées'); }} />}
      {agStock && <AgencyStock shop={shop} d={agStock} toast={toast} onClose={() => setAgStock(null)} />}
      {shop.errands_on && drivers.length > 0 && <Errands shop={shop} toast={toast} drivers={drivers.filter((d) => d.status === 'active')} />}
      {drivers.length > 0 && <Payments shop={shop} toast={toast} />}
      {invite && <InviteForm shop={shop} kind={invite} onClose={() => setInvite(false)} onDone={(m: any) => { setInvite(false); setMsg(m); load(); }} />}
      {msg && (
        <Sheet title={'Invitation de ' + msg.name.split(' ')[0]} onClose={() => setMsg(null)}>
          <p className="muted">Envoyez-lui ce message sur WhatsApp. Le code est valable 7 jours, une seule fois. La connexion des livreurs doit être activée une fois dans Supabase : Authentication → Sign In / Providers → « Allow anonymous sign-ins ».</p>
          <div className="msg">{msg.text}</div>
          <div className="stack"><a className="btn wa wide" href={waAny(msg.phone, msg.text) || '#'} target="_blank" rel="noopener">Envoyer sur WhatsApp</a>
            <button className="btn wide" onClick={() => copy(msg.text, toast, 'Message copié')}>Copier le message</button></div>
        </Sheet>)}
      {place && <PlaceForm d={place} onClose={() => setPlace(null)} onSaved={() => { setPlace(null); load(); toast('Lieu enregistré'); }} />}
      {terms && <TermsForm d={terms} onClose={() => setTerms(null)} onSaved={() => { setTerms(null); load(); toast('Conditions du closeur enregistrées'); }} />}
      {perm && <PermForm d={perm} products={products} onClose={() => setPerm(null)} onSaved={() => { setPerm(null); load(); toast('Produits mis à jour'); }} />}
    </>
  );
}

// Fiabilité sur 30 jours : livraisons réussies, appels passés, clients confirmés, argent pas encore remis.
function Reliab({ s }: { s: any }) {
  const done = s.delivered + s.refused; const rate = done ? Math.round((s.delivered / done) * 100) : null;
  const conf = s.confirmed + s.cancelled + s.no_answer; const crate = conf ? Math.round((s.confirmed / conf) * 100) : null;
  const score = rate == null && crate == null ? null : Math.round(((rate ?? 70) * 0.6 + (crate ?? 60) * 0.4));
  const t = score == null ? 'mute' : score >= 75 ? 'ok' : score >= 55 ? 'warn' : 'bad';
  const ago = s.last_activity ? Math.round((Date.now() - +new Date(s.last_activity)) / 36e5) : null;
  return (
    <div className="tm-rel">
      <span className={'pill t-' + t}>{score == null ? 'Pas encore d’activité' : 'Fiabilité ' + score + '/100'}</span>
      <span>Livrés <b>{s.delivered}</b>{rate != null && <em> ({rate} %)</em>}</span>
      <span>Refusés <b>{s.refused}</b></span>
      <span>Appels <b>{s.calls}</b></span>
      <span>Confirmés <b>{s.confirmed}</b>{crate != null && <em> ({crate} %)</em>}</span>
      {s.ongoing > 0 && <span>En route <b>{s.ongoing}</b></span>}
      {s.cash_pending > 0 && <span className="cash">À remettre <b>{num(s.cash_pending)} F</b></span>}
      {ago != null && <span>Dernière activité {ago < 1 ? 'il y a moins d’1 h' : ago < 48 ? 'il y a ' + ago + ' h' : 'il y a ' + Math.round(ago / 24) + ' j'}</span>}
    </div>
  );
}

// Closeur sur 30 jours : appels, confirmations, annulations, taux de confirmation.
function CloserStat({ s }: { s: any }) {
  const tot = s.confirmed + s.cancelled + s.no_answer; const rate = tot ? Math.round((s.confirmed / tot) * 100) : null;
  return (
    <div className="tm-rel">
      <span className={'pill t-' + (rate == null ? 'mute' : rate >= 60 ? 'ok' : rate >= 40 ? 'warn' : 'bad')}>{rate == null ? 'Pas encore d’activité' : 'Confirmation ' + rate + ' %'}</span>
      <span>Appels <b>{s.calls}</b></span><span>Confirmés <b>{s.confirmed}</b></span><span>Annulés <b>{s.cancelled}</b></span><span>Sans réponse <b>{s.no_answer}</b></span>
    </div>
  );
}

function RemoveBtn({ onConfirm }: { onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return armed ? <button className="btn sm" style={{ background: 'var(--bad)', color: '#fff' }} onClick={onConfirm} onBlur={() => setArmed(false)}>Confirmer le retrait</button>
    : <button className="btn sm danger" onClick={() => setArmed(true)}>Retirer l’accès</button>;
}

function InviteForm({ shop, kind = 'livreur', onClose, onDone }: any) {
  const cl = kind === 'closeur';
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [area, setArea] = useState(''); const [err, setErr] = useState('');
  const [cc, setCc] = useState(shop.country_code || HOME); const [city, setCity] = useState(''); const [dist, setDist] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault(); const num = phoneFor(cc, phone);
    if (name.trim().length < 2) return setErr('Entrez le nom ' + (cl ? 'du closeur.' : 'du livreur.'));
    if (!num) return setErr('Numéro invalide pour ' + country(cc).name + '. Mettez le numéro qu’il utilise vraiment : il sert à sa connexion.');
    if (cl && (city.trim().length < 2 || dist.trim().length < 2)) return setErr('Pour un closeur, la ville et le quartier sont obligatoires.');
    const { data: code, error } = await sb().rpc('invite_driver', { p_shop: shop.id, p_name: name.trim(), p_phone: num, p_area: area.trim() || null, p_products: null, p_kind: kind });
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Ce numéro est déjà dans votre équipe.' : errText(error));
    const { data: mem } = await sb().from('shop_members').select('id').eq('shop_id', shop.id).eq('phone', num.replace(/^\+/, '')).maybeSingle();
    if (mem) { const r = await sb().rpc('member_place_save', { p_member: mem.id, p_country: cc, p_city: city.trim() || null, p_district: dist.trim() || null }); if (r.error) return setErr(errText(r.error)); }
    const ph = { digits: num.replace(/^\+/, '') };
    const text = kind === 'agence'
      ? 'Bonjour, votre agence est ajoutée comme partenaire de ' + shop.name + '.\n1. Installez l’app : ' + location.origin + '/installer?r=agence\n2. Choisissez « Agence », tapez le numéro ' + showPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + ' (valable 7 jours).\nVous y verrez les colis à livrer, le stock confié et votre relevé.'
      : cl
      ? 'Bonjour ' + name.trim().split(' ')[0] + ', tu es ajouté comme closeur de ' + shop.name + '.\n1. Ouvre ce lien et suis les étapes pour installer l’app : ' + location.origin + '/installer?r=closeur\n2. Ouvre l’app depuis son icône.\n3. Dans « Je suis », choisis « Closeur », puis connecte-toi avec ton numéro +223 ' + fmtPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + ' (valable 7 jours).\nTu appelles les nouveaux clients, tu confirmes, puis tu envoies la commande au livreur.'
      : 'Bonjour ' + name.trim().split(' ')[0] + ', tu es ajouté comme livreur de ' + shop.name + '.\n1. Ouvre ce lien et suis les étapes pour installer l’app : ' + location.origin + '/installer?r=livreur\n2. Ouvre l’app depuis son icône.\n3. Dans « Je suis », choisis « Livreur », puis connecte-toi avec ton numéro +223 ' + fmtPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.';
    onDone({ name: name.trim(), phone: ph.digits, text });
  }
  return (
    <Sheet title={kind === 'agence' ? 'Ajouter une agence partenaire' : cl ? 'Ajouter un closeur' : 'Ajouter un livreur'} onClose={onClose}>
      <form onSubmit={send}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="iv-n">Nom et prénom</label><input id="iv-n" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="iv-c">Pays (obligatoire)</label><CountrySelect id="iv-c" value={cc} onChange={setCc} />
          {cc !== (shop.country_code || HOME) && <small className="muted">Commandes, livreurs et numéros de ce pays passent par {cl ? 'ce closeur' : 'le closeur du pays'}. Pensez à ouvrir le pays dans « Pays et marchés ».</small>}</div>
        <div className="field"><label htmlFor="iv-p">Numéro opérationnel (sert à la connexion)</label><PhoneIntl id="iv-p" code={cc} value={phone} onChange={setPhone} /></div>
        <div className="tm-2"><div className="field"><label htmlFor="iv-v">Ville{cl ? '' : ' (facultatif)'}</label><input id="iv-v" value={city} onChange={(e) => setCity(e.target.value)} placeholder={guide(cc)?.capital || 'Ville'} /></div>
          <div className="field"><label htmlFor="iv-q">Quartier{cl ? '' : ' (facultatif)'}</label><input id="iv-q" value={dist} onChange={(e) => setDist(e.target.value)} /></div></div>
        <div className="field"><label htmlFor="iv-a">{cl ? 'Note (facultatif)' : 'Zone'}</label><input id="iv-a" value={area} onChange={(e) => setArea(e.target.value)} placeholder={cl ? 'Ex. Matin, bureau' : 'Ex. Communes V et VI'} /></div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14 }}><button className="btn primary wide">Créer l’invitation</button></div>
      </form>
    </Sheet>
  );
}

function PermForm({ d, products, onClose, onSaved }: any) {
  const [all, setAll] = useState(d.all_products); const [sel, setSel] = useState<string[]>(d.driver_products.map((x: any) => x.product_id)); const [err, setErr] = useState('');
  async function save() {
    if (!all && !sel.length) return setErr('Cochez au moins un produit.');
    const { error } = await sb().rpc('set_driver_products', { p_member: d.id, p_products: all ? null : sel });
    if (error) return setErr(String(error.message).includes('DELIVERY_IN_PROGRESS') ? 'Il a un colis en cours avec un produit retiré. Attendez la livraison.' : errText(error));
    onSaved();
  }
  return (
    <Sheet title={'Produits de ' + d.display_name.split(' ')[0]} onClose={onClose}>
      <p className="muted">Il ne recevra et ne verra que les commandes de ces produits.</p>
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span><strong>Tous les produits</strong></span></label>
      {!all && products.map((p: any) => <label key={p.id} className="check"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} /><span>{p.name}</span></label>)}
      {err && <p className="err">{err}</p>}
      <div style={{ marginTop: 14 }}><button className="btn primary wide" onClick={save}>Enregistrer</button></div>
    </Sheet>
  );
}

// Paiements des livreurs : courses livrées (100 %), refus après appel (50 %), dépôts au car + frais du car avancés.
const PP: [string, string][] = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier']];
function Payments({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPer] = useState('week'); const [rows, setRows] = useState<any[] | null>(null); const [open, setOpen] = useState<any>(null);
  const [a, b] = periodRange(per);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('driver_pay', { p_shop: shop.id, p_from: a, p_to: b }); if (error) return toast(errText(error)); setRows(data || []); }, [shop.id, a, b, toast]);
  useEffect(() => { load(); }, [load]);
  const tot = (rows || []).reduce((x, r) => x + r.unpaid, 0);
  const ap = !!shop.errands_on || (rows || []).some((r) => r.errands > 0);
  return (
    <section className="tp">
      <div className="tp-h"><div><h3>Paiements des livreurs</h3><p className="muted">Livré : tarif livreur de la zone, même quand la livraison est offerte au client · Refus : 50 % si le livreur a appelé le client depuis l’app · Car : la course jusqu’à la gare + les frais du car qu’il a avancés.</p></div>
        <div className="tp-per">{PP.map(([k, l]) => <button key={k} type="button" className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div></div>
      {!rows ? <p className="muted">Chargement…</p> : !rows.length ? <p className="empty">Aucune course terminée sur cette période.</p> : <>
        <div className="tp-tw"><table className="tp-t">
          <thead><tr><th>Livreur</th><th className="n">Livrés</th><th className="n">Refus payés</th><th className="n">Car</th><th className="n">Frais du car</th><th className="n">Corrections</th>{ap && <th className="n">Appro</th>}<th className="n">Total</th><th className="n">Reste à payer</th><th></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.member_id}>
              <td><b>{r.name}</b>{r.receipts_missing > 0 && <span className="pill t-bad" style={{ marginLeft: 6 }}>{r.receipts_missing} reçu{r.receipts_missing > 1 ? 's' : ''} manquant{r.receipts_missing > 1 ? 's' : ''}</span>}</td>
              <td className="n">{r.delivered}<small>{num(r.delivered_pay)} F</small></td>
              <td className="n">{r.refused_paid}/{r.refused}<small>{num(r.refused_pay)} F</small></td>
              <td className="n">{r.bus}<small>{num(r.bus_pay)} F</small></td>
              <td className="n">{num(r.bus_fees)} F</td>
              <td className="n">{r.adjust ? (r.adjust > 0 ? '+' : '') + num(r.adjust) + ' F' : '—'}</td>
              {ap && <td className="n">{r.errands ? <>{r.errands}<small>{num(r.errands_pay)} F</small></> : '—'}</td>}
              <td className="n"><b>{num(r.total)} F</b></td>
              <td className="n"><b className={r.unpaid ? 't-warn' : 't-ok'}>{r.unpaid ? num(r.unpaid) + ' F' : 'Payé'}</b></td>
              <td className="n"><button type="button" className="btn sm" onClick={() => setOpen(r)}>Détail</button></td>
            </tr>))}</tbody>
          <tfoot><tr><td colSpan={8}>Reste à payer sur la période</td><td className="n"><b>{num(tot)} F</b></td><td /></tr></tfoot>
        </table></div>
      </>}
      {open && <PayLines r={open} from={a} to={b} toast={toast} onClose={() => setOpen(null)} onChanged={load} />}
    </section>
  );
}
function PayLines({ r, from, to, toast, onClose, onChanged }: any) {
  const [lines, setLines] = useState<any[] | null>(null); const [armed, setArmed] = useState(false);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('driver_pay_lines', { p_member: r.member_id, p_from: from, p_to: to }); if (error) return toast(errText(error)); setLines(data || []); }, [r.member_id, from, to, toast]);
  useEffect(() => { load(); }, [load]);
  async function adjust(l: any, v: string) { const n = Math.round(Number(v.replace(/[^\d-]/g, '')) || 0); if (n === l.adjust) return; const { error } = await sb().from('orders').update({ driver_pay_adjust: n }).eq('id', l.order_id); if (error) return toast(errText(error)); toast('Montant corrigé'); load(); onChanged(); }
  async function paid() { const { data, error } = await sb().rpc('driver_mark_paid', { p_member: r.member_id, p_from: from, p_to: to }); if (error) return toast(errText(error)); toast(num(data) + ' F marqués payés à ' + r.name.split(' ')[0]); onChanged(); onClose(); }
  const K: Record<string, string> = { livree: 'Livré', refusee: 'Refusé', car: 'Remis au car', gare_echec: 'Gare sans succès (+1 000 F)', autre: 'Correction', appro: 'Course d’appro' };
  return (
    <Sheet title={'Courses de ' + r.name} onClose={onClose} wide>
      {!lines ? <p className="muted">Chargement…</p> : <div className="tp-tw"><table className="tp-t">
        <thead><tr><th>Date</th><th>Commande</th><th>Type</th><th className="n">Course</th><th className="n">Gagné</th><th className="n">Correction</th><th className="n">Frais payés</th><th>Reçu</th></tr></thead>
        <tbody>{lines.map((l) => (
          <tr key={l.order_id} className={l.paid ? 'paid' : ''}>
            <td>{fullDate(l.day)}</td><td>{l.number != null ? 'n° ' + l.number + ' · ' : ''}{l.customer_name}</td>
            <td><span className={'pill t-' + (l.kind === 'refusee' ? 'bad' : l.kind === 'car' ? 'info' : l.kind === 'livree' ? 'ok' : 'warn')}>{K[l.kind]}</span>{l.paid && <span className="pill t-mute" style={{ marginLeft: 4 }}>payé</span>}</td>
            <td className="n">{num(l.course)} F</td><td className="n"><b>{num(l.earning)} F</b></td>
            <td className="n">{l.kind === 'appro' ? '—' : <input className="tp-adj" defaultValue={l.adjust || ''} placeholder="0" disabled={l.paid} onBlur={(e) => adjust(l, e.target.value)} aria-label="Correction en F" />}</td>
            <td className="n">{l.kind === 'car' || l.kind === 'appro' ? (l.bus_fee_paid != null ? num(l.bus_fee_paid) + ' F' : <span className="t-bad">à renseigner</span>) : '—'}</td>
            <td>{l.kind === 'car' || l.kind === 'appro' ? (l.bus_receipt_url ? <a href={l.bus_receipt_url} target="_blank" rel="noopener">Voir le reçu</a> : <span className="t-bad">manquant</span>) : '—'}{l.bus_ticket ? <small className="muted"> · ticket {l.bus_ticket}</small> : null}</td>
          </tr>))}</tbody>
      </table></div>}
      <p className="muted" style={{ fontSize: 13 }}>Correction : ajoutez ou retirez un montant sur une course (ex. +500 pour un refus où le livreur a appelé avec son propre téléphone, −1 000 pour un colis abîmé).</p>
      {r.unpaid > 0 && (armed ? <button type="button" className="btn primary wide" onClick={paid}>Confirmer : {num(r.unpaid)} F payés à {r.name.split(' ')[0]}</button>
        : <button type="button" className="btn wide" onClick={() => setArmed(true)}>Marquer comme payé ({num(r.unpaid)} F)</button>)}
    </Sheet>
  );
}

// Courses d'approvisionnement : un livreur va chercher des produits (Grand marché, fournisseur, dépôt…).
function Errands({ shop, toast, drivers }: { shop: any; toast: (m: string) => void; drivers: any[] }) {
  const [rows, setRows] = useState<any[] | null>(null); const [add, setAdd] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().from('driver_errands').select('*, m:shop_members(display_name)').eq('shop_id', shop.id).or('status.eq.a_faire,done_at.gte.' + new Date(Date.now() - 7 * 864e5).toISOString()).order('created_at', { ascending: false });
    if (error) return toast(errText(error)); setRows(data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function cancel(x: any) { const { error } = await sb().from('driver_errands').update({ status: 'annule' }).eq('id', x.id); if (error) return toast(errText(error)); toast('Course annulée'); load(); }
  return (
    <section className="tp">
      <div className="tp-h"><div><h3>Courses d’approvisionnement</h3><p className="muted">Envoyez un livreur chercher des produits (Grand marché, fournisseur, dépôt). Il note ce qu’il a payé et photographie le reçu. Il reçoit sa prime + ce qu’il a payé − l’avance que vous lui avez donnée.</p></div>
        <button type="button" className="btn primary" onClick={() => setAdd(true)}>＋ Nouvelle course</button></div>
      {!rows ? <p className="muted">Chargement…</p> : !rows.filter((x) => x.status !== 'annule').length ? <p className="empty">Aucune course cette semaine.</p> :
        <ul className="rows">{rows.filter((x) => x.status !== 'annule').map((x) => (
          <li key={x.id}><div className="grow"><strong>{x.title}</strong> <span className={'pill t-' + (x.status === 'fait' ? 'ok' : 'warn')}>{x.status === 'fait' ? 'Fait' : 'À faire'}</span>
            <span className="muted">{x.m?.display_name || '—'} · {x.place || 'lieu non précisé'} · avance {num(x.advance)} F · prime {num(x.fee)} F{x.status === 'fait' ? ' · payé au vendeur ' + num(x.spent || 0) + ' F · ' + ((x.fee + (x.spent || 0) - x.advance) >= 0 ? 'à lui payer ' + num(x.fee + (x.spent || 0) - x.advance) + ' F' : 'il doit rendre ' + num(x.advance - x.fee - (x.spent || 0)) + ' F') : ''}</span>
            {x.note && <span className="muted">« {x.note} »</span>}</div>
            {x.receipt_url && <a className="btn sm" href={x.receipt_url} target="_blank" rel="noopener">Reçu</a>}
            {x.status === 'a_faire' && <button type="button" className="btn sm danger" onClick={() => cancel(x)}>Annuler</button>}
          </li>))}</ul>}
      {add && <ErrandForm shop={shop} drivers={drivers} toast={toast} onClose={() => setAdd(false)} onDone={() => { setAdd(false); load(); }} />}
    </section>
  );
}
function ErrandForm({ shop, drivers, toast, onClose, onDone }: any) {
  const [f, setF] = useState<any>({ member_id: drivers[0]?.id || '', title: '', place: '', contact: '', items: '', advance: '', fee: '500' }); const [err, setErr] = useState('');
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  async function save() {
    if (!f.member_id) return setErr('Choisissez un livreur.'); if (f.title.trim().length < 3) return setErr('Dites ce qu’il faut récupérer.');
    const { error } = await sb().from('driver_errands').insert({ shop_id: shop.id, member_id: f.member_id, title: f.title.trim(), place: f.place.trim() || null, contact: f.contact.trim() || null, items: f.items.trim() || null, advance: Number(String(f.advance).replace(/\D/g, '')) || 0, fee: Number(String(f.fee).replace(/\D/g, '')) || 0 });
    if (error) return setErr(errText(error)); toast('Course envoyée au livreur'); onDone();
  }
  return (
    <Sheet title="Nouvelle course d’approvisionnement" onClose={onClose}>
      <div className="field"><label htmlFor="er-m">Livreur</label><select id="er-m" value={f.member_id} onChange={(e) => set('member_id', e.target.value)}>{drivers.map((d: any) => <option key={d.id} value={d.id}>{d.display_name}</option>)}</select></div>
      <div className="field"><label htmlFor="er-t">Quoi récupérer</label><input id="er-t" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex. 10 lampes solaires" /></div>
      <div className="two"><div className="field"><label htmlFor="er-p">Où</label><input id="er-p" value={f.place} onChange={(e) => set('place', e.target.value)} placeholder="Grand marché, boutique Sylla" /></div>
        <div className="field"><label htmlFor="er-c">Contact du vendeur</label><input id="er-c" value={f.contact} onChange={(e) => set('contact', e.target.value)} placeholder="Sylla · 76 00 00 00" /></div></div>
      <div className="field"><label htmlFor="er-i">Détails (facultatif)</label><input id="er-i" value={f.items} onChange={(e) => set('items', e.target.value)} placeholder="Modèle 200 W, vérifier les télécommandes" /></div>
      <div className="two"><div className="field"><label htmlFor="er-a">Avance donnée au livreur (F)</label><input id="er-a" inputMode="numeric" value={f.advance} onChange={(e) => set('advance', e.target.value)} placeholder="0" /></div>
        <div className="field"><label htmlFor="er-f">Prime de la course (F)</label><input id="er-f" inputMode="numeric" value={f.fee} onChange={(e) => set('fee', e.target.value)} /></div></div>
      {err && <p className="err">{err}</p>}
      <button type="button" className="btn primary wide" onClick={save}>Envoyer la course</button>
    </Sheet>
  );
}

// Tarif du closeur : 100 à 1 000 F par commande, payé à la livraison (recommandé) ou dès la confirmation.
function CloserRate({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [rate, setRate] = useState<number>(shop.closer_rate || 300); const [on, setOn] = useState<string>(shop.closer_pay_on || 'livree'); const [dirty, setDirty] = useState(false);
  async function save() {
    const { error } = await sb().from('shops').update({ closer_rate: rate, closer_pay_on: on }).eq('id', shop.id);
    if (error) return toast(errText(error)); shop.closer_rate = rate; shop.closer_pay_on = on; setDirty(false); toast('Tarif des closeurs enregistré');
  }
  return (
    <div className="panel cr-box">
      <div className="cr-h"><b>💰 Tarif du closeur</b><span className="muted">Par commande traitée. Le montant est figé au moment où il confirme : changer le tarif ne modifie pas l’ancien.</span></div>
      <div className="cr-rates">{[100, 200, 300, 500, 750, 1000].map((v) => <button key={v} type="button" className={'btn sm' + (rate === v ? ' primary' : '')} onClick={() => { setRate(v); setDirty(true); }}>{num(v)} F</button>)}
        <label className="cr-own"><span>Autre</span><input type="number" min={100} max={1000} step={50} value={rate} onChange={(e) => { setRate(Math.max(100, Math.min(1000, Number(e.target.value) || 100))); setDirty(true); }} aria-label="Tarif par commande (F)" /><em>F</em></label></div>
      <div className="cr-on">
        <label className={'cr-opt' + (on === 'livree' ? ' on' : '')}><input type="radio" name="cr-on" checked={on === 'livree'} onChange={() => { setOn('livree'); setDirty(true); }} /><span><b>Payé quand la commande est livrée</b><small>Recommandé : il est payé pour les vraies ventes, pas pour les « oui » qui refusent ensuite.</small></span></label>
        <label className={'cr-opt' + (on === 'confirmee' ? ' on' : '')}><input type="radio" name="cr-on" checked={on === 'confirmee'} onChange={() => { setOn('confirmee'); setDirty(true); }} /><span><b>Payé dès qu’il confirme</b><small>Plus motivant, mais vous payez aussi les commandes refusées ensuite.</small></span></label>
      </div>
      {dirty && <button type="button" className="btn primary" onClick={save}>Enregistrer le tarif</button>}
    </div>
  );
}

// Paiements des closeurs : demandes « Se faire payer », paiement de fin de mois (le compteur repart de zéro),
// reçu numéroté envoyé par e-mail, historique consultable.
function CloserPayments({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPer] = useState('month'); const [rows, setRows] = useState<any[] | null>(null); const [pay, setPay] = useState<any>(null); const [hist, setHist] = useState(0);
  const [a, b] = periodRange(per);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('closer_pay', { p_shop: shop.id, p_from: a, p_to: b }); if (error) return toast(errText(error)); setRows(data || []); }, [shop.id, a, b, toast]);
  useEffect(() => { load(); }, [load]);
  const tot = (rows || []).reduce((x, r) => x + r.due, 0);
  const reqs = (rows || []).filter((r) => r.req_id);
  return (
    <section className="tp" style={{ marginTop: 14 }}>
      <div className="tp-h"><div><h3>Paiements des closeurs</h3><p className="muted">Payez à la demande (2 fois par mois au maximum) ou en fin de mois. « J’ai payé » envoie le reçu par e-mail et remet son compteur à zéro.</p></div>
        <div className="tp-per">{PP.map(([k, l]) => <button key={k} type="button" className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div></div>
      {reqs.map((r) => { const lim = addWorkdays(r.req_at, 3); const late = lim < new Date(); return (
        <div key={r.req_id} className={'cp-req' + (late ? ' late' : '')}>
          <span className="ic" aria-hidden="true">📩</span>
          <div><b>{r.name} demande son paiement : {num(r.due)} F</b>
            <span>Demandé le {frDate(r.req_at)} · {accountText(r.req_method, r.req_account, r.req_account_name)} · reçu à {r.req_email}</span>
            <small>{late ? '⚠ Délai dépassé : à payer avant le ' + frDate(lim, true) : 'À payer avant le ' + frDate(lim, true) + ' (2 à 3 jours ouvrables)'}</small></div>
          <button type="button" className="btn primary" onClick={() => setPay(r)}>Payer</button>
        </div>); })}
      {!rows ? <p className="muted">Chargement…</p> : !rows.length ? <p className="empty">Aucun closeur.</p> :
        <div className="tp-tw"><table className="tp-t">
          <thead><tr><th>Closeur</th><th className="n">Confirmées</th><th className="n">Livrées</th><th className="n">Réductions</th><th className="n">Gagné (période)</th><th className="n">À payer maintenant</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.member_id}>
              <td><b>{r.name}</b>{r.req_id && <span className="pill t-warn" style={{ marginLeft: 6 }}>Demande</span>}<small>{r.pay_method ? accountText(r.pay_method, r.pay_account, null) : 'Infos de paiement pas encore remplies'}</small></td>
              <td className="n">{r.confirmed}</td><td className="n">{r.delivered}</td>
              <td className="n">{r.discounts ? '−' + num(r.discounts) + ' F' : '—'}</td>
              <td className="n"><b>{num(r.earned)} F</b><small>total {num(r.lifetime)} F</small></td>
              <td className="n"><b className={r.due ? 't-warn' : 't-ok'}>{r.due ? num(r.due) + ' F' : 'À jour'}</b><small>{r.due ? r.due_orders + ' cmd' : r.last_paid_at ? 'payé le ' + frDate(r.last_paid_at) : ''}</small></td>
              <td className="n">{r.due > 0 && <button type="button" className="btn sm" onClick={() => setPay(r)}>J’ai payé</button>}</td>
            </tr>))}</tbody>
          <tfoot><tr><td colSpan={5}>Total à payer aux closeurs</td><td className="n"><b>{num(tot)} F</b></td><td /></tr></tfoot>
        </table></div>}
      <PayoutHistory shop={shop} toast={toast} key={hist} />
      {pay && <PayoutSheet r={pay} toast={toast} onClose={() => setPay(null)} onDone={() => { setPay(null); load(); setHist((h) => h + 1); }} />}
    </section>
  );
}

async function sendReceipt(id: string) {
  const { data: { session } } = await sb().auth.getSession();
  const r = await fetch('/api/recu', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify({ payout: id }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : { error: 'NETWORK' };
  if (r && r.ok) return { ok: true, msg: 'Reçu envoyé à ' + j.to };
  const M: Record<string, string> = { NO_MAIL_KEY: 'Reçu non envoyé : ajoutez la clé Brevo dans Réglages → E-mails des reçus.', NO_EMAIL: 'Reçu non envoyé : le closeur n’a pas encore donné son e-mail.', SEND_FAILED: 'Brevo a refusé l’envoi : vérifiez la clé et l’expéditeur dans Réglages.' };
  return { ok: false, msg: M[j.error] || 'Reçu non envoyé. Réessayez depuis l’historique.' };
}

function PayoutSheet({ r, toast, onClose, onDone }: any) {
  const [ref, setRef] = useState(''); const [mail, setMail] = useState(true); const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>(null);
  const method = r.req_method || r.pay_method; const email = r.req_email || r.pay_email;
  async function go() {
    setBusy(true);
    const { data, error } = await sb().rpc('closer_payout', { p_member: r.member_id, p_reference: ref.trim() || null });
    if (error) { setBusy(false); return toast(errText(error)); }
    let m = 'Paiement enregistré'; if (mail && data.email) { const s = await sendReceipt(data.id); m = s.msg; }
    setBusy(false); setDone({ ...data, msg: m });
  }
  if (done) return (
    <Sheet title="Paiement enregistré" onClose={onDone}>
      <div className="cp-ok"><b>✅ {num(done.amount)} F payés à {r.name.split(' ')[0]}</b><span>Reçu {done.number} · {done.orders} commande{done.orders > 1 ? 's' : ''}. Son compteur repart de zéro et il est notifié dans son application.</span><small>{done.msg}</small></div>
      <div className="stack"><a className="btn wide" href={'/livreur/recu/' + done.id} target="_blank" rel="noopener">Voir le reçu</a><button type="button" className="btn primary wide" onClick={onDone}>Terminé</button></div>
    </Sheet>);
  return (
    <Sheet title={'Payer ' + r.name} onClose={onClose}>
      <div className="cp-amt"><span>Montant à payer</span><b>{num(r.due)} F</b><small>{r.due_orders} commande{r.due_orders > 1 ? 's' : ''} depuis le dernier paiement</small></div>
      <dl className="sum"><div><dt>Payer par</dt><dd>{method ? accountText(method, r.req_account || r.pay_account, r.req_account_name || r.pay_account_name) : 'Pas encore indiqué : demandez-lui de remplir « Se faire payer »'}</dd></div>
        <div><dt>Reçu envoyé à</dt><dd>{email || '—'}</dd></div></dl>
      <div className="field"><label htmlFor="cp-ref">Référence de la transaction (facultatif)</label><input id="cp-ref" value={ref} maxLength={60} onChange={(e) => setRef(e.target.value)} placeholder="Ex. ID Orange Money PP2611.1230.A12345" /></div>
      {email && <label className="check"><input type="checkbox" checked={mail} onChange={(e) => setMail(e.target.checked)} /><span>Envoyer le reçu par e-mail à {email}</span></label>}
      <p className="muted" style={{ fontSize: 13 }}>Faites d’abord le transfert, puis confirmez ici. Cette action remet son compteur à zéro.</p>
      <button type="button" className="btn primary wide" disabled={busy} onClick={go}>{busy ? 'Enregistrement…' : 'J’ai payé ' + num(r.due) + ' F'}</button>
    </Sheet>
  );
}

// Historique des paiements des closeurs : recherche par nom, n° de reçu, référence ou mois.
function PayoutHistory({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [q, setQ] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await sb().from('closer_payouts').select('*, m:shop_members(display_name)').eq('shop_id', shop.id).order('paid_at', { ascending: false }).limit(300);
    if (error) return toast(errText(error)); setList(data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const f = (list || []).filter((x) => !q.trim() || norm([x.m?.display_name, x.number, x.reference, x.email, frDate(x.paid_at, true), methodLabel(x.method)].join(' ')).includes(norm(q.trim())));
  async function resend(x: any) { setBusy(x.id); const s = await sendReceipt(x.id); setBusy(''); toast(s.msg); if (s.ok) load(); }
  if (list && !list.length) return null;
  return (
    <div className="cp-hist">
      <div className="cp-hh"><h4>Historique des paiements</h4><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher : nom, RC-2026-…, référence, mois" aria-label="Rechercher un paiement" /></div>
      {!list ? <p className="muted">Chargement…</p> : !f.length ? <p className="muted">Aucun paiement trouvé.</p> :
        <ul className="rows">{f.map((x) => (
          <li key={x.id}><div className="grow"><strong>{x.number || 'Paiement'} · {num(x.amount)} F</strong>
            <span className="muted">{x.m?.display_name} · {frDate(x.paid_at)} · {x.orders} cmd · {methodLabel(x.method)}{x.reference ? ' · réf. ' + x.reference : ''}</span>
            <span className={'pill t-' + (x.emailed_at ? 'ok' : 'warn')} style={{ alignSelf: 'flex-start' }}>{x.emailed_at ? 'Reçu envoyé à ' + x.email : x.email ? 'Reçu pas encore envoyé' : 'Pas d’e-mail'}</span></div>
            <a className="btn sm" href={'/livreur/recu/' + x.id} target="_blank" rel="noopener">Reçu</a>
            {x.email && <button type="button" className="btn sm" disabled={busy === x.id} onClick={() => resend(x)}>{x.emailed_at ? 'Renvoyer' : 'Envoyer'}</button>}
          </li>))}</ul>}
    </div>
  );
}

// Dernière position partagée (obligatoire dans l'application de l'équipe, envoyée toutes les 2 minutes).
function Seen({ d }: { d: any }) {
  if (d.status !== 'active') return null;
  if (!d.last_seen_at) return <span className="tm-seen off">📍 Position pas encore partagée</span>;
  const min = Math.round((Date.now() - +new Date(d.last_seen_at)) / 60000);
  const live = min <= 5;
  return <span className={'tm-seen' + (live ? ' on' : '')}>📍 {live ? 'En ligne · position il y a ' + Math.max(min, 1) + ' min' : 'Position vue ' + (min < 60 ? 'il y a ' + min + ' min' : min < 1440 ? 'il y a ' + Math.round(min / 60) + ' h' : 'le ' + new Date(d.last_seen_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}
    {d.last_lat != null && <> · <a href={'https://www.google.com/maps/search/?api=1&query=' + d.last_lat + ',' + d.last_lng} target="_blank" rel="noopener">voir sur la carte</a></>}</span>;
}

// Pays (obligatoire), ville et quartier d'un membre.
function PlaceForm({ d, onClose, onSaved }: any) {
  const [cc, setCc] = useState(d.country || HOME); const [city, setCity] = useState(d.city || ''); const [dist, setDist] = useState(d.district || ''); const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const { error } = await sb().rpc('member_place_save', { p_member: d.id, p_country: cc, p_city: city.trim() || null, p_district: dist.trim() || null });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Lieu de ' + d.display_name.split(' ')[0]} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label htmlFor="pl-c">Pays</label><CountrySelect id="pl-c" value={cc} onChange={setCc} /></div>
      <div className="field"><label htmlFor="pl-v">Ville</label><input id="pl-v" value={city} onChange={(e) => setCity(e.target.value)} placeholder={guide(cc)?.capital || ''} /></div>
      <div className="field"><label htmlFor="pl-q">Quartier</label><input id="pl-q" value={dist} onChange={(e) => setDist(e.target.value)} /></div>
      <p className="muted" style={{ fontSize: 13 }}>Une commande d’un pays ne va qu’aux closeurs et livreurs de ce pays.</p>
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Commission par commande propre à ce closeur, et frais d'emmagasinage de votre stock par fourchette (par mois).
function TermsForm({ d, onClose, onSaved }: any) {
  const cur = country(d.country).cur;
  const [rate, setRate] = useState(d.rate != null ? String(d.rate) : '');
  const [tiers, setTiers] = useState<{ upto: string; fee: string }[]>(() => {
    const t = Array.isArray(d.storage_tiers) && d.storage_tiers.length ? d.storage_tiers : [];
    return t.length ? t.map((x: any) => ({ upto: x.upto == null ? '' : String(x.upto), fee: String(x.fee || '') })) : [];
  });
  const [err, setErr] = useState('');
  const preset = () => setTiers([{ upto: '50', fee: '5000' }, { upto: '200', fee: '10000' }, { upto: '', fee: '20000' }]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const r = rate.trim() === '' ? null : parseInt(rate.replace(/\D/g, ''), 10);
    const t = tiers.filter((x) => x.fee.trim() !== '').map((x) => ({ upto: x.upto.trim() === '' ? null : parseInt(x.upto.replace(/\D/g, ''), 10), fee: parseInt(x.fee.replace(/\D/g, ''), 10) || 0 }));
    const { error } = await sb().rpc('member_terms_save', { p_member: d.id, p_rate: r, p_tiers: t });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Commission de ' + d.display_name.split(' ')[0]} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label htmlFor="tf-r">Commission par commande ({curShort(cur)})</label>
        <input id="tf-r" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Vide = tarif général des closeurs" /></div>
      <div className="field"><label>Emmagasinage de votre stock (par mois, selon les unités gardées)</label>
        {!tiers.length && <p className="muted" style={{ fontSize: 13, margin: '4px 0' }}>Pas de frais d’emmagasinage. <button type="button" className="btn sm" onClick={preset}>Ajouter des fourchettes</button></p>}
        {tiers.map((t, i) => <div key={i} className="tm-tier">
          <span>{i === 0 ? 'De 1' : 'Au-delà de ' + (tiers[i - 1].upto || '…')} à</span>
          <input inputMode="numeric" value={t.upto} placeholder="et plus" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, upto: e.target.value } : x))} /><span>unités :</span>
          <input inputMode="numeric" value={t.fee} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, fee: e.target.value } : x))} /><span>{curShort(cur)} / mois</span>
          <button type="button" className="btn sm" aria-label="Retirer" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button></div>)}
        {tiers.length > 0 && tiers.length < 6 && <button type="button" className="btn sm" onClick={() => setTiers([...tiers, { upto: '', fee: '' }])}>+ Fourchette</button>}
        <p className="muted" style={{ fontSize: 13 }}>Ces frais s’ajoutent à sa paie chaque mois, selon le stock de votre boutique dans son pays. Laissez « et plus » vide sur la dernière ligne.</p></div>
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Agence : services (livraison, stockage ou les deux), frais, emmagasinage, délai de reversement de l'argent encaissé.
function AgencyTerms({ d, onClose, onSaved }: any) {
  const cur = curShort(country(d.country).cur);
  const [sv, setSv] = useState<string[]>(d.services?.length ? d.services : ['livraison']);
  const [fd, setFd] = useState(d.fee_delivery != null ? String(d.fee_delivery) : ''); const [ff, setFf] = useState(d.fee_fulfil != null ? String(d.fee_fulfil) : '');
  const [rd, setRd] = useState(d.remit_days != null ? String(d.remit_days) : '2');
  const [tiers, setTiers] = useState<{ upto: string; fee: string }[]>((d.storage_tiers || []).map((x: any) => ({ upto: x.upto == null ? '' : String(x.upto), fee: String(x.fee || '') })));
  const [err, setErr] = useState('');
  const tog = (x: string) => setSv(sv.includes(x) ? sv.filter((y) => y !== x) : [...sv, x]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!sv.length) return setErr('Choisissez au moins un service.');
    const n = (v: string) => (v.trim() === '' ? null : parseInt(v.replace(/\D/g, ''), 10));
    const t = tiers.filter((x) => x.fee.trim()).map((x) => ({ upto: n(x.upto), fee: n(x.fee) || 0 }));
    const { error } = await sb().rpc('agency_terms_save', { p_member: d.id, p_services: sv, p_fee_delivery: n(fd), p_fee_fulfil: n(ff), p_tiers: t, p_remit: n(rd) });
    if (error) setErr(errText(error)); else onSaved();
  }
  return <Sheet title={'Conditions · ' + d.display_name} onClose={onClose}>
    <form onSubmit={save}>
      <div className="field" style={{ marginTop: 0 }}><label>Services confiés</label>
        <div className="ag-sv">{[['livraison', '🚚 Livraison', 'Elle reçoit les colis à livrer et encaisse.'], ['stockage', '📦 Stockage', 'Elle garde votre stock et prépare les colis.']].map(([k, l, h]) =>
          <button type="button" key={k} className={sv.includes(k) ? 'on' : ''} onClick={() => tog(k)}><b>{l}</b><small>{h}</small></button>)}</div></div>
      {sv.includes('livraison') && <div className="tm-2"><div className="field"><label>Prix par colis livré ({cur})</label><input inputMode="numeric" value={fd} onChange={(e) => setFd(e.target.value)} /></div>
        <div className="field"><label>Reversement de l’argent encaissé (jours)</label><input inputMode="numeric" value={rd} onChange={(e) => setRd(e.target.value)} /></div></div>}
      {sv.includes('stockage') && <>
        <div className="field"><label>Prix par commande préparée ({cur})</label><input inputMode="numeric" value={ff} onChange={(e) => setFf(e.target.value)} placeholder="Ex. 300" /></div>
        <div className="field"><label>Emmagasinage par mois (selon les unités gardées)</label>
          {tiers.map((t, i) => <div key={i} className="tm-tier"><span>{i === 0 ? 'De 1' : 'Au-delà de ' + (tiers[i - 1].upto || '…')} à</span>
            <input inputMode="numeric" value={t.upto} placeholder="et plus" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, upto: e.target.value } : x))} /><span>unités :</span>
            <input inputMode="numeric" value={t.fee} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, fee: e.target.value } : x))} /><span>{cur} / mois</span>
            <button type="button" className="btn sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button></div>)}
          <button type="button" className="btn sm" onClick={() => setTiers(tiers.length ? [...tiers, { upto: '', fee: '' }] : [{ upto: '100', fee: '10000' }, { upto: '', fee: '20000' }])}>+ Fourchette</button></div>
      </>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary wide" style={{ marginTop: 10 }}>Enregistrer</button>
    </form>
  </Sheet>;
}

// Stock confié à l'agence (la boutique note ce qu'elle a envoyé, l'agence confirme son comptage) + relevé du mois.
function AgencyStock({ shop, d, toast, onClose }: any) {
  const [rows, setRows] = useState<any[] | null>(null); const [st, setSt] = useState<any>(null); const [edit, setEdit] = useState<Record<string, string>>({});
  const stock = (d.services || []).includes('stockage');
  const load = useCallback(async () => {
    const t = new Date().toISOString().slice(0, 10); const m0 = t.slice(0, 8) + '01';
    const [p, s, r] = await Promise.all([sb().from('products').select('id,name').eq('shop_id', shop.id).eq('active', true).order('name'),
      sb().from('partner_stock').select('*').eq('member_id', d.id), sb().rpc('agency_statement', { p_member: d.id, p_from: m0, p_to: t })]);
    const by = Object.fromEntries((s.data || []).map((x: any) => [x.product_id, x]));
    setRows((p.data || []).map((x: any) => ({ ...x, ps: by[x.id] || null }))); if (!r.error) setSt(r.data);
  }, [shop.id, d.id]);
  useEffect(() => { load(); }, [load]);
  async function save(pid: string) {
    const q = parseInt((edit[pid] || '').replace(/\D/g, ''), 10); if (!(q >= 0)) return;
    const { error } = await sb().from('partner_stock').upsert({ member_id: d.id, product_id: pid, shop_id: shop.id, qty: q, updated_at: new Date().toISOString() });
    if (error) return toast(errText(error)); setEdit((x) => { const y = { ...x }; delete y[pid]; return y; }); toast('Stock confié mis à jour'); load();
  }
  return <Sheet wide title={d.display_name} onClose={onClose}>
    {st && <div className="ag-st">
      <div><b>{st.delivered}</b><span>livrés ce mois</span></div><div><b>{st.prepared}</b><span>préparés</span></div>
      <div><b>{num(st.storage)} F</b><span>emmagasinage</span></div><div className="hot"><b>{num(st.total)} F</b><span>à payer à l’agence</span></div>
      <div><b>{num(st.cash_to_remit)} F</b><span>encaissés, à vous reverser{st.remit_days != null ? ' sous ' + st.remit_days + ' j' : ''}</span></div>
    </div>}
    {stock ? (!rows ? <p className="muted">Chargement…</p> : <table className="ag-tb"><thead><tr><th>Produit</th><th>Confié</th><th>Compté par l’agence</th><th></th></tr></thead><tbody>
      {rows.map((x) => { const gap = x.ps?.counted != null && x.ps.counted !== x.ps.qty; return <tr key={x.id}><td>{x.name}</td>
        <td><input inputMode="numeric" value={edit[x.id] ?? String(x.ps?.qty ?? '')} placeholder="0" onChange={(e) => setEdit({ ...edit, [x.id]: e.target.value })} /></td>
        <td className={gap ? 'gap' : ''}>{x.ps?.counted != null ? x.ps.counted + (gap ? ' ⚠ écart ' + (x.ps.counted - x.ps.qty) : ' ✓') : '—'}</td>
        <td>{edit[x.id] !== undefined && <button className="btn sm primary" onClick={() => save(x.id)}>OK</button>}</td></tr>; })}
    </tbody></table>) : <p className="muted">Cette agence fait seulement la livraison : pas de stock confié.</p>}
  </Sheet>;
}
