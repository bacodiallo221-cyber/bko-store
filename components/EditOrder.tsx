'use client';
// Modifier une commande pendant l'appel : quantité, choix, quartier, repère. Le serveur recalcule le prix, personne ne tape de montant.
import { useEffect, useRef, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { Q, find, norm } from '@/lib/places';

const num = (n: number) => Math.round(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0');
export default function EditOrder({ id, onDone, big }: { id: string; onDone: (m: string) => void; big?: string }) {
  const [d, setD] = useState<any>(null); const [qty, setQty] = useState(1); const [opt, setOpt] = useState(''); const [quart, setQuart] = useState(''); const [land, setLand] = useState('');
  const [p, setP] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const seq = useRef(0);
  const spot = quart.trim() ? Q.find((q) => norm(q[0]) === norm(quart)) || (norm(quart).length > 3 ? find(Q, quart)[0]?.[1] : undefined) : undefined;
  // Prix unique : quartier choisi dans la liste, la course du livreur suit toute seule.
  const [pl, setPl] = useState<string[]>([]); useEffect(() => { if (d?.flat) import('@/lib/bamako').then((m) => setPl(m.PLACES.map((x) => x.n)), () => {}); }, [d?.flat]);
  const args = () => ({ p_order: id, p_qty: qty, p_option: opt || null, p_landmark: spot ? spot[0] + (land.trim() ? ' · ' + land.trim() : '') : land.trim() || null, p_lat: spot ? spot[1] : null, p_lng: spot ? spot[2] : null });
  useEffect(() => { sb().rpc('edit_order', { p_order: id }).then(({ data, error }: any) => { if (error) return setErr(errText(error)); setD(data); setP(data); setQty(data.quantity); setOpt(data.option || ''); setLand(data.landmark || ''); }); }, [id]);
  // Le nouveau total s'affiche avant d'enregistrer, pour l'annoncer au client.
  useEffect(() => { if (!d) return; const n = ++seq.current; const t = setTimeout(async () => { const { data, error } = await sb().rpc('edit_order', args()); if (n !== seq.current) return; if (error) setErr(errText(error)); else { setErr(''); setP(data); } }, 300); return () => clearTimeout(t); }, [qty, opt, spot?.[0], d]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (d.by_distance && quart.trim() && !spot) return setErr('Quartier inconnu : choisissez-en un proche dans la liste.');
    setBusy(true); const { data, error } = await sb().rpc('edit_order', { ...args(), p_save: true }); setBusy(false);
    if (error) return setErr(errText(error)); onDone('Commande modifiée : ' + num((data as any).total) + ' F à encaisser');
  }
  if (!d) return <p className="muted">{err || 'Chargement…'}</p>;
  return <div className="eo">
    <p className="muted" style={{ margin: 0 }}>{d.product}</p>
    {!d.on_way && <div className="eo-q"><span>Quantité</span><div><button type="button" aria-label="Moins" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>−</button><b>{qty}</b><button type="button" aria-label="Plus" disabled={qty >= d.max} onClick={() => setQty(qty + 1)}>+</button></div></div>}
    {!d.on_way && d.options?.length > 1 && <label>{d.option_label || 'Choix'}<select value={opt} onChange={(e) => setOpt(e.target.value)}>{!d.options.includes(opt) && <option value={opt}>{opt}</option>}{d.options.map((x: string) => <option key={x}>{x}</option>)}</select></label>}
    {d.by_distance && <label>Nouveau quartier (si le client en change)<input list="eo-ql" value={quart} onChange={(e) => { setQuart(e.target.value); if (land === d.landmark && e.target.value) setLand(''); if (!e.target.value && !land) setLand(d.landmark); }} placeholder="Ex. Kalaban Coura" /><datalist id="eo-ql">{Q.map((q) => <option key={q[0]} value={q[0]} />)}</datalist>{spot && <small>{spot[0]}</small>}</label>}
    <label>{d.bus ? 'Ville et compagnie' : d.flat ? 'Quartier de livraison' : 'Précision pour le livreur (facultatif)'}<input value={land} maxLength={150} list={d.flat ? 'eo-fl' : undefined} autoComplete="off" onChange={(e) => setLand(e.target.value)} placeholder={d.bus ? 'Koutiala · Diarra Transport' : d.flat ? 'Ex. Kalaban Coura' : 'Ex. près du marché'} />{d.flat && <datalist id="eo-fl">{pl.map((x) => <option key={x} value={x} />)}</datalist>}</label>
    {p && <div className="eo-t"><span>Livraison {p.free ? 'gratuite pour le client' : p.after ? 'par compagnie : envoi et déplacement ajoutés après la preuve' : num(p.shipping) + ' F'}</span><b>{num(p.total)} F</b></div>}
    {err && <p className="err" role="alert">{err}</p>}
    <button type="button" className={big || 'btn primary wide'} disabled={busy || !!err} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer la modification'}</button>
  </div>;
}
