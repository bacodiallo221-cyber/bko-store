'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { mlPhone, fmtPhone } from '@/lib/phone';
import { num } from '@/lib/format';
import { Sheet, copy, fullDate } from './ui';
import { periodRange } from '@/lib/period';

export default function Team({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [products, setProducts] = useState<any[]>([]);
  const [invite, setInvite] = useState(false); const [msg, setMsg] = useState<any>(null); const [perm, setPerm] = useState<any>(null);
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
    const text = 'Bonjour ' + d.display_name.split(' ')[0] + ', voici ton nouveau code pour l’application livreur de ' + shop.name + '.\n1. Ouvre : ' + location.origin + '/livreur\n2. Connecte-toi avec ton numéro +223 ' + fmtPhone(d.phone) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.\nL’ancien téléphone est déconnecté.';
    setMsg({ name: d.display_name, phone: d.phone, text }); load();
  }
  useEffect(() => { load(); }, [load]);

  async function remove(d: any) {
    const { error } = await sb().rpc('remove_driver', { p_member: d.id });
    if (error) return toast(errText(error)); toast('Accès de ' + d.display_name + ' retiré'); load();
  }
  const names = (d: any) => d.all_products ? 'Tous les produits' : d.driver_products.map((x: any) => products.find((p) => p.id === x.product_id)?.name).filter(Boolean).join(', ');

  return (
    <>
      <div className="toolbar"><p className="muted" style={{ margin: 0 }}>Chaque livreur se connecte avec son numéro et son code. Il ne voit que les colis que vous lui confiez.</p>
        <button className="btn primary" onClick={() => setInvite(true)}>+ Ajouter un livreur</button></div>
      {!list ? <p className="muted">Chargement…</p> : !list.length ? <p className="empty" style={{ marginTop: 12 }}>Aucun livreur pour l’instant.</p> :
        <ul className="rows">{list.map((d) => (
          <li key={d.id}><div className="grow"><strong>{d.display_name}</strong> <span className={'pill t-' + (d.status === 'active' ? 'ok' : 'warn')}>{d.status === 'active' ? 'Connecté' : 'Invitation envoyée'}</span>
            <span className="muted">+223 {fmtPhone(d.phone)} · {d.area || '—'} · {names(d)}</span>
            {stats[d.id] && <Reliab s={stats[d.id]} />}</div>
            <button className="btn sm" onClick={() => newCode(d)}>Nouveau code</button>
            <button className="btn sm" onClick={() => setPerm(d)}>Produits</button>
            <RemoveBtn onConfirm={() => remove(d)} />
          </li>))}</ul>}
      {shop.errands_on && list && list.length > 0 && <Errands shop={shop} toast={toast} drivers={list.filter((d) => d.status === 'active')} />}
      {list && list.length > 0 && <Payments shop={shop} toast={toast} />}
      {invite && <InviteForm shop={shop} onClose={() => setInvite(false)} onDone={(m: any) => { setInvite(false); setMsg(m); load(); }} />}
      {msg && (
        <Sheet title={'Invitation de ' + msg.name.split(' ')[0]} onClose={() => setMsg(null)}>
          <p className="muted">Envoyez-lui ce message sur WhatsApp. Le code est valable 7 jours, une seule fois. La connexion des livreurs doit être activée une fois dans Supabase : Authentication → Sign In / Providers → « Allow anonymous sign-ins ».</p>
          <div className="msg">{msg.text}</div>
          <div className="stack"><a className="btn wa wide" href={'https://wa.me/223' + msg.phone + '?text=' + encodeURIComponent(msg.text)} target="_blank" rel="noopener">Envoyer sur WhatsApp</a>
            <button className="btn wide" onClick={() => copy(msg.text, toast, 'Message copié')}>Copier le message</button></div>
        </Sheet>)}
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

function RemoveBtn({ onConfirm }: { onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return armed ? <button className="btn sm" style={{ background: 'var(--bad)', color: '#fff' }} onClick={onConfirm} onBlur={() => setArmed(false)}>Confirmer le retrait</button>
    : <button className="btn sm danger" onClick={() => setArmed(true)}>Retirer l’accès</button>;
}

function InviteForm({ shop, onClose, onDone }: any) {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [area, setArea] = useState(''); const [err, setErr] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault(); const ph = mlPhone(phone);
    if (name.trim().length < 2) return setErr('Entrez le nom du livreur.');
    if (!ph.ok) return setErr('Entrez un numéro malien valide (8 chiffres ou +223).');
    const { data: code, error } = await sb().rpc('invite_driver', { p_shop: shop.id, p_name: name.trim(), p_phone: ph.digits, p_area: area.trim() || null, p_products: null });
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Ce numéro est déjà dans votre équipe.' : errText(error));
    const text = 'Bonjour ' + name.trim().split(' ')[0] + ', tu es ajouté comme livreur de ' + shop.name + '.\n1. Ouvre ce lien : ' + location.origin + '/livreur\n2. Ajoute-le à ton écran d’accueil (iPhone : Safari, Partager, Sur l’écran d’accueil. Android : Chrome, Installer l’application).\n3. Connecte-toi avec ton numéro +223 ' + fmtPhone(ph.digits) + ' et le code ' + String(code).replace(/(\d{3})(\d{3})/, '$1 $2') + '.';
    onDone({ name: name.trim(), phone: ph.digits, text });
  }
  return (
    <Sheet title="Ajouter un livreur" onClose={onClose}>
      <form onSubmit={send}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="iv-n">Nom et prénom</label><input id="iv-n" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="iv-p">Téléphone</label><div className="phone"><span>+223</span><input id="iv-p" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="70 00 00 00" /></div></div>
        <div className="field"><label htmlFor="iv-a">Zone</label><input id="iv-a" value={area} onChange={(e) => setArea(e.target.value)} placeholder="Ex. Communes V et VI" /></div>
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
