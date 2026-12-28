'use client';
import { I } from '@/lib/icons';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { fmt, num, errText } from '@/lib/format';
import { Q, HUBS, norm } from '@/lib/places';
import { areasOf, fillFromMap, findP, groupsOf, origin, readSheet, type Group } from '@/lib/areas';
import { PLACES } from '@/lib/bamako';
import { readFile } from '@/lib/xlsx';
import { Sheet } from './ui';

const COMPANIES = ['Diarra Transport', 'Bani Transport', 'Nour Transport', 'Sonef', 'Somatra', 'Binké Transport', 'Gana Transport'];
// Lignes habituelles par grande gare (prix d'envoi d'un colis : EXEMPLES à vérifier au guichet)
const SUGGEST: [string, string, number, number][] = [
  ['Ségou', 'Diarra Transport', 2000, 1], ['Ségou', 'Bani Transport', 2000, 1], ['Ségou', 'Sonef', 2500, 1], ['San', 'Diarra Transport', 2500, 1], ['San', 'Bani Transport', 2500, 1],
  ['Sikasso', 'Diarra Transport', 2500, 1], ['Sikasso', 'Bani Transport', 2500, 1], ['Sikasso', 'Nour Transport', 2000, 1], ['Koutiala', 'Diarra Transport', 2500, 1], ['Bougouni', 'Diarra Transport', 2000, 1],
  ['Mopti', 'Bani Transport', 3000, 1], ['Mopti', 'Sonef', 3000, 1], ['Douentza', 'Bani Transport', 3500, 2], ['Kayes', 'Diarra Transport', 3000, 1], ['Kayes', 'Binké Transport', 3000, 1],
  ['Kita', 'Binké Transport', 2500, 1], ['Nioro', 'Binké Transport', 3500, 2], ['Koulikoro', 'Diarra Transport', 1500, 1], ['Dioïla', 'Diarra Transport', 2000, 1], ['Tombouctou', 'Gana Transport', 5000, 3], ['Gao', 'Gana Transport', 5000, 2],
];

export default function Zones({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved?: () => void }) {
  const [zones, setZones] = useState<any[] | null>(null); const [depots, setDepots] = useState<any[]>([]);
  const [editZ, setEditZ] = useState<any>(null); const [editD, setEditD] = useState<any>(null); const [base, setBase] = useState(false);
  const load = useCallback(async () => {
    const [z, d] = await Promise.all([
      sb().from('delivery_zones').select('*').eq('shop_id', shop.id).eq('country', shop.country_code || 'ML').order('city').order('label'),
      sb().from('transport_depots').select('*').eq('shop_id', shop.id).order('company'),
    ]);
    if (z.error) return toast(errText(z.error)); setZones(z.data || []); setDepots(d.data || []);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);

  const distAny = (zones || []).find((z) => z.by_distance);
  const dist = distAny && distAny.active !== false ? distAny : undefined;
  const legacy = (zones || []).filter((z) => !z.by_distance && z.mode !== 'bus' && z.active !== false);
  const city0 = shop.home_city || 'Bamako';
  const fixed = (zones || []).find((z) => !z.by_distance && z.mode === 'livreur' && z.label === 'Prix unique');
  const fixedOn = !!fixed && fixed.active !== false && !dist;
  const [fx, setFx] = useState<{ fee: string; cost: string; areas: Group[] } | null>(null); const [fxe, setFxe] = useState('');
  const bus = (zones || []).filter((z) => z.mode === 'bus');
  const tiers: [number, number][] = Array.isArray(shop.fee_tiers) ? shop.fee_tiers : [];

  async function enableDistance() {
    const { error } = distAny ? await sb().from('delivery_zones').update({ active: true }).eq('id', distAny.id)
      : await sb().from('delivery_zones').insert({ shop_id: shop.id, city: 'Bamako', label: 'Selon la distance', fee: tiers[0]?.[1] || 1500, delay_days: 1, mode: 'livreur', by_distance: true, driver_cost: (tiers[0] as any)?.[2] ?? tiers[0]?.[1] ?? 1500 });
    if (error) return toast(errText(error));
    if (legacy.length) await sb().from('delivery_zones').update({ active: false }).in('id', legacy.map((z) => z.id));
    toast('Prix au kilomètre activé'); load();
  }
  // Sans prix donné, on part des prix calculés sur la carte (boutique de Bamako seulement).
  const carte = () => (norm(city0) === 'bamako' && (shop.country_code || 'ML') === 'ML' ? fillFromMap([]).groups : []);
  // Prix unique : un seul tarif pour toute la ville, sans calcul de distance.
  async function saveFixed(e: React.FormEvent) {
    e.preventDefault(); if (!fx) return;
    const fee = Number(fx.fee.replace(/\D/g, '') || 0), cost = Number(fx.cost.replace(/\D/g, '') || 0);
    if (fee > 20000 || cost > 20000) return toast('Montant trop élevé.');
    const ar = areasOf(fx.areas); if (ar.err) return setFxe(ar.err); setFxe('');
    const row = { shop_id: shop.id, city: city0, label: 'Prix unique', fee, driver_cost: cost, delay_days: 1, mode: 'livreur', by_distance: false, active: true, driver_areas: ar.list };
    const { error } = fixed ? await sb().from('delivery_zones').update(row).eq('id', fixed.id) : await sb().from('delivery_zones').insert(row);
    if (error) return setFxe(/driver_areas/.test(error.message) ? 'Lancez d’abord le script Supabase « course par quartier ».' : errText(error));
    const off = (zones || []).filter((z) => z.mode !== 'bus' && z.id !== fixed?.id && z.active !== false && !(z.label === 'Prix unique'));
    if (off.length) await sb().from('delivery_zones').update({ active: false }).in('id', off.map((z) => z.id));
    // Les commandes déjà ouvertes prennent aussi le prix de leur quartier (celles changées à la main restent telles quelles).
    if (fixed) await sb().rpc('recompute_courses', { p_zone: fixed.id });
    setFx(null); toast(fee ? 'Prix unique activé : ' + num(fee) + ' F partout à ' + city0 : 'Livraison offerte partout à ' + city0); load();
  }
  async function useKm() {
    if (fixed) await sb().from('delivery_zones').update({ active: false }).eq('id', fixed.id);
    await enableDistance();
  }
  async function suggestLines() {
    const rows = SUGGEST.filter(([c, co]) => !bus.some((z) => norm(z.city) === norm(c) && norm(z.label) === norm(co)))
      .map(([c, co, fee, d]) => ({ shop_id: shop.id, city: c, label: co, fee: 0, delay_days: d, mode: 'bus', driver_cost: 1000, depot_id: depots.find((x) => norm(x.company) === norm(co))?.id || null }));
    if (!bus.some((z) => norm(z.city) === 'autreville')) rows.push({ shop_id: shop.id, city: 'Autre ville', label: 'Compagnie à confirmer', fee: 0, delay_days: 2, mode: 'bus', driver_cost: 1000, depot_id: null });
    if (!rows.length) return toast('Toutes ces lignes existent déjà.');
    const { error } = await sb().from('delivery_zones').insert(rows);
    if (error) return toast(errText(error)); toast(rows.length + ' lignes ajoutées : vérifiez les prix'); load();
  }
  const hubs = Array.from(new Set(bus.map((z) => z.city)));

  return (
    <>
      <h2 style={{ fontSize: 16, marginTop: 18 }}>{I.mapPin} {city0} et environs : prix de la livraison</h2>
      <div className="zn-mode" role="radiogroup" aria-label="Façon de calculer la livraison">
        <button type="button" role="radio" aria-checked={fixedOn} className={fixedOn ? 'on' : ''} onClick={() => setFx({ fee: String(fixed?.fee ?? 1000), cost: String(fixed?.driver_cost ?? 1000), areas: fixed?.driver_areas?.length ? groupsOf(fixed.driver_areas) : carte() })}>
          <b>{I.banknote} Prix unique</b><small>Le même prix partout à {city0}. Pas de distance, pas de position. Idéal pour démarrer.</small></button>
        <button type="button" role="radio" aria-checked={!!dist} className={dist ? 'on' : ''} onClick={() => !dist && useKm()}>
          <b>{I.ruler} Selon la distance</b><small>Le prix change selon les kilomètres depuis le point de départ du livreur.</small></button>
      </div>
      {fixedOn && fixed && <div className="panel" style={{ marginTop: 10 }}><span className="badge t-ok">Actif</span> <strong>{fixed.fee ? num(fixed.fee) + ' F' : 'Offerte'}</strong> partout à {city0} · le livreur touche <strong>{num(fixed.driver_cost)} F</strong> par livraison réussie
        {fixed.driver_areas?.length > 0 && <ul className="ar-sum">{groupsOf(fixed.driver_areas).map((g) => <li key={g.p}><b>{num(Number(g.p))} F</b> {g.t}</li>)}</ul>}
        <div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => setFx({ fee: String(fixed.fee), cost: String(fixed.driver_cost), areas: fixed.driver_areas?.length ? groupsOf(fixed.driver_areas) : carte() })}>Modifier</button></div></div>}
      {fx && <Sheet title={'Prix unique à ' + city0} onClose={() => setFx(null)}>
        <form onSubmit={saveFixed}>
          <div className="field" style={{ marginTop: 0 }}><label htmlFor="fx-f">Prix payé par le client (F CFA)</label><input id="fx-f" inputMode="numeric" value={fx.fee} onChange={(e) => setFx({ ...fx, fee: e.target.value })} /><span className="muted">0 = livraison offerte. Les packs « livraison offerte » de vos offres restent valables.</span></div>
          <div className="field"><label htmlFor="fx-c">Ce que touche le livreur par livraison réussie (F CFA)</label><input id="fx-c" inputMode="numeric" value={fx.cost} onChange={(e) => setFx({ ...fx, cost: e.target.value })} /><span className="muted">Même si la livraison est offerte au client.</span></div>
          <AreaPrices fx={fx} setFx={setFx} />
          {fxe && <p className="err">{fxe}</p>}
          <div className="actions"><button type="button" className="btn" onClick={() => setFx(null)}>Annuler</button><button className="btn primary">Activer ce prix</button></div>
        </form></Sheet>}
      {!fixedOn && <div className="panel" style={{ marginTop: 10 }}>
        {!dist ? <>
          <p style={{ margin: 0 }}>Le prix se calcule selon la distance.</p>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={enableDistance}>Activer le prix au kilomètre</button>
          {legacy.length > 0 && <p className="muted" style={{ marginTop: 6 }}>Vos {legacy.length} anciennes zones par commune seront désactivées.</p>}
        </> : <>
          <p style={{ margin: 0 }}><span className="badge t-ok">Actif</span> Départ : <strong>{shop.base_label}</strong></p>
          <div className="tiers-adm">{tiers.map(([k, f, dv]: any, i) => <div key={i}><b>{num(f)} F</b>{dv != null ? <small>livreur {num(dv)} F</small> : null}{i === 0 ? 'jusqu’à ' + k + ' km' : Number(k) >= 999 ? 'plus de ' + tiers[i - 1][0] + ' km' : tiers[i - 1][0] + ' à ' + k + ' km'}</div>)}</div>
          <button className="btn sm" onClick={() => setBase(true)}>Modifier le départ et les tarifs</button>
        </>}
      </div>}

      <h2 style={{ fontSize: 16, marginTop: 24 }}>{I.trainFront} Gares des compagnies</h2>
      <p className="muted">Votre livreur y est guidé (itinéraire, numéro, horaires) et son arrivée vous est signalée.</p>
      <ul className="rows">{depots.map((d) => (
        <li key={d.id}><div className="grow"><strong>{d.company} · {d.label}</strong><span className="muted">{d.phone ? (I.phone + ' ') + d.phone + ' · ' : ''}{d.hours || 'horaires ?'}{d.last_departure ? ' · dernier départ ' + d.last_departure : ''}</span></div>
          <button className="btn sm" onClick={() => setEditD(d)}>Modifier</button></li>))}</ul>
      <div style={{ marginTop: 10 }}><button className="btn" onClick={() => setEditD({})}>+ Ajouter une gare</button></div>

      <div className="toolbar" style={{ marginTop: 24 }}><h2 style={{ fontSize: 16 }}>{I.bus} Envois par car : compagnies par ville</h2>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn" onClick={suggestLines}>Préremplir les lignes habituelles</button><button className="btn primary" onClick={() => setEditZ({ mode: 'bus' })}>+ Ligne</button></span></div>
      <p className="muted">Le client tape sa ville et choisit sa compagnie.</p>
      <p className="info-line t-info">Les compagnies ne publient pas leurs tarifs colis en ligne. Par défaut, le client ne voit <b>aucun montant</b> : la compagnie, et des frais d’envoi donnés avec la preuve. Un prix s’affiche seulement s’il est officiel.</p>
      {!zones ? <p className="muted">Chargement…</p> : !bus.length ? <p className="empty" style={{ marginTop: 12 }}>Aucune ligne. Utilisez « Préremplir les lignes habituelles ».</p> :
        hubs.map((h) => (
          <div key={h} style={{ marginTop: 12 }}><strong style={{ fontSize: 14 }}>{h}</strong>
            <ul className="rows">{bus.filter((z) => z.city === h).map((z) => (
              <li key={z.id}><div className="grow"><strong>{z.label}</strong><span className="muted">{z.fee_official ? fmt(z.fee) + ' (officiel)' : 'Montant avec la preuve'} · {z.delay_days <= 1 ? '24 h' : z.delay_days + ' j'}{z.depot_id ? ' · gare ' + (depots.find((d) => d.id === z.depot_id)?.label || '') : ' · gare non liée'}{z.active ? '' : ' · désactivée'}</span></div>
                <button className="btn sm" onClick={() => setEditZ(z)}>Modifier</button></li>))}</ul></div>))}

      {editZ && <LineForm shop={shop} z={editZ} depots={depots} onClose={() => setEditZ(null)} onSaved={() => { setEditZ(null); load(); toast('Ligne enregistrée'); }} />}
      {editD && <DepotForm shop={shop} d={editD} onClose={() => setEditD(null)} onSaved={() => { setEditD(null); load(); toast('Gare enregistrée'); }} />}
      {base && <BaseForm shop={shop} onClose={() => setBase(false)} onSaved={() => { setBase(false); toast('Tarifs enregistrés'); onSaved?.(); }} />}
    </>
  );
}

// Le client paie toujours pareil ; le livreur est payé selon le quartier. Un prix, puis les quartiers à ce prix.
function AreaPrices({ fx, setFx }: { fx: { fee: string; cost: string; areas: Group[] }; setFx: (v: any) => void }) {
  const [imp, setImp] = useState<{ ok: boolean; m: string } | null>(null);
  async function take(f: File) {
    try {
      const r = (await readFile(f)).map(readSheet).find(Boolean); if (!r) return setImp({ ok: false, m: 'Colonnes « Quartier » et « Prix » introuvables. Utilisez le fichier à envoyer au livreur.' });
      if (!r.count) return setImp({ ok: false, m: 'Aucun prix rempli dans ce fichier.' + (r.bad.length ? ' À vérifier : ' + r.bad.slice(0, 6).join(', ') + '.' : '') });
      const all = fillFromMap(r.groups); setFx({ ...fx, areas: all.groups }); setAt(-1);
      setImp({ ok: !r.bad.length, m: r.count + ' prix du livreur pris comme base' + (all.map ? ', ' + all.map + ' quartiers vides complétés avec la carte' : '') + '. Vérifiez les prix ci-dessous, puis touchez « Activer ce prix ».' + (r.bad.length ? ' À corriger à la main : ' + r.bad.slice(0, 12).join(', ') + '.' : '') });
    } catch { setImp({ ok: false, m: 'Fichier illisible. Envoyez le fichier Excel (.xlsx), pas une photo ni un PDF.' }); }
  }
  const [at, setAt] = useState(0); const set = (i: number, v: Partial<Group>) => setFx({ ...fx, areas: fx.areas.map((g, j) => (j === i ? { ...g, ...v } : g)) });
  const used = new Set(fx.areas.flatMap((g) => g.t.split(/[,;\n]+/).map((x) => norm(findP(x)?.n || x)).filter(Boolean))); const n = (s: string) => Number(s.replace(/\D/g, '') || 0);
  return <div className="ar"><b>Prix du livreur selon le quartier</b><p className="muted">Le client ne le voit pas. Zelvo cherche le quartier dans son adresse. Pas trouvé : le prix du livreur ci-dessus s’applique, et vous pouvez changer la course dans Commandes.</p>
    <div className="ar-f"><a className="btn sm" href="/quartiers-bamako.xlsx" download="Prix livreur par quartier.xlsx">{I.download} Fichier à envoyer au livreur</a><label className="btn sm">Importer le fichier rempli<input type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) take(f); }} /></label></div>
    {!imp && fx.areas.length > 0 && <p className="info-line">{(() => { const o = origin(fx.areas); return o.own ? o.own + ' prix donnés par vous ou le livreur, ' + o.map + ' identiques à la carte.' : 'Prix calculés sur la carte, par la route depuis Boulkassoumbougou : 1 000 F jusqu’à 5 km, puis 500 F tous les 5 km. Le fichier du livreur les remplacera.'; })()}</p>}
    {imp && <p className={imp.ok ? 'info-line t-ok' : 'err'} role="status">{imp.m}</p>}
    {fx.areas.map((g, i) => <div className="ar-g" key={i}>
      <div className="ar-h"><label className="field"><span>Le livreur touche (F)</span><input inputMode="numeric" value={g.p} onFocus={() => setAt(i)} onChange={(e) => set(i, { p: e.target.value })} placeholder="3000" /></label>
        <button type="button" className="btn sm" onClick={() => setFx({ ...fx, areas: fx.areas.filter((_, j) => j !== i) })} aria-label={'Supprimer le prix ' + g.p}>Supprimer</button></div>
      <label className="field"><span>Quartiers à ce prix, séparés par des virgules</span><textarea rows={g.t.length > 120 ? 5 : 2} value={g.t} onFocus={() => setAt(i)} onChange={(e) => set(i, { t: e.target.value })} placeholder="Sébénikoro, Kalaban Coura" /></label>
      {n(g.p) > 0 && <small className="muted">{n(g.p) > n(fx.fee) ? 'Vous ajoutez ' + num(n(g.p) - n(fx.fee)) + ' F par course, ' + num(n(g.p)) + ' F si la livraison est offerte.' : 'Le client couvre la course.'}</small>}
      {at === i && <details className="ar-q"><summary>Choisir dans la liste</summary><div>{PLACES.filter((q) => !used.has(norm(q.n))).map((q) => <button type="button" key={q.n} className="btn sm" onClick={() => set(i, { t: (g.t.trim().replace(/,$/, '') ? g.t.trim().replace(/,$/, '') + ', ' : '') + q.n })}>{q.n}</button>)}</div></details>}
    </div>)}
    <button type="button" className="btn" onClick={() => { setAt(fx.areas.length); setFx({ ...fx, areas: [...fx.areas, { p: '', t: '' }] }); }}>+ Ajouter un prix</button><small className="muted">Distances : © contributeurs OpenStreetMap.</small></div>;
}

function BaseForm({ shop, onClose, onSaved }: any) {
  const t0: [number, number][] = Array.isArray(shop.fee_tiers) && shop.fee_tiers.length ? shop.fee_tiers : [[10, 1500], [15, 2000], [20, 2500], [999, 3000]];
  const [label, setLabel] = useState(shop.base_label || 'Boulkassoumbougou'); const [lat, setLat] = useState(shop.base_lat); const [lng, setLng] = useState(shop.base_lng);
  const [tiers, setTiers] = useState(t0.map(([k, f, dv]: any) => [String(k), String(f), String(dv ?? f)])); const [freeBus, setFreeBus] = useState(!!shop.free_shipping_bus); const [pay, setPay] = useState(shop.region_payment || 'gare');
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  function pickQ(n: string) { const x = Q.find((q) => q[0] === n); if (x) { setLabel(x[0]); setLat(x[1]); setLng(x[2]); } }
  function here() { setMsg('Recherche…'); navigator.geolocation?.getCurrentPosition((p) => { setLat(+p.coords.latitude.toFixed(6)); setLng(+p.coords.longitude.toFixed(6)); setMsg('Position exacte enregistrée.'); }, () => setMsg('Position refusée.'), { enableHighAccuracy: true, timeout: 10000 }); }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ft = tiers.map(([k, f, dv], i) => [i === tiers.length - 1 ? 999 : Number(k), Number(f), Number(dv)]);
    if (ft.some(([k], i) => i > 0 && k <= ft[i - 1][0])) return setErr('Les distances doivent aller de la plus petite à la plus grande.');
    if (ft.some(([k, f, dv]) => !(k > 0) || !(f >= 0) || !(dv >= 0))) return setErr('Vérifiez les distances et les prix.');
    const { error } = await sb().from('shops').update({ base_label: label.trim(), base_lat: Number(lat), base_lng: Number(lng), fee_tiers: ft, free_shipping_bus: freeBus, region_payment: pay }).eq('id', shop.id);
    if (error) return setErr(errText(error)); onSaved();
  }
  return (
    <Sheet title="Départ du livreur et tarifs" onClose={onClose}>
      <form onSubmit={save}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="bq">Quartier de départ du livreur</label>
          <select id="bq" value={Q.some((q) => q[0] === label) ? label : ''} onChange={(e) => pickQ(e.target.value)}><option value="">— choisir —</option>{Q.map((q) => <option key={q[0]} value={q[0]}>{q[0]}</option>)}</select></div>
        <div className="field"><button type="button" className="btn sm" onClick={here}>Je suis au point de départ : prendre ma position exacte</button>{msg && <span className="muted">{msg}</span>}</div>
        <p className="muted" style={{ marginTop: 10 }}>Selon la distance par la route (estimée) : ce que paie le client et ce que touche le livreur.</p>
        {tiers.map(([k, f], i) => (
          <div className="tier3" key={i}><div className="field"><label>{i === tiers.length - 1 ? 'Au-delà' : 'Jusqu’à (km)'}</label><input inputMode="numeric" disabled={i === tiers.length - 1} value={i === tiers.length - 1 ? '∞' : k} onChange={(e) => setTiers(tiers.map((t, j) => (j === i ? [e.target.value, t[1], t[2]] : t)))} /></div>
            <div className="field"><label>Client paie (F)</label><input inputMode="numeric" value={f} onChange={(e) => setTiers(tiers.map((t, j) => (j === i ? [t[0], e.target.value, t[2]] : t)))} /></div>
            <div className="field"><label>Livreur touche (F)</label><input inputMode="numeric" value={tiers[i][2]} onChange={(e) => setTiers(tiers.map((t, j) => (j === i ? [t[0], t[1], e.target.value] : t)))} /></div></div>))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{tiers.length < 8 && <button type="button" className="btn sm" onClick={() => { const n = tiers.length - 1, prev = tiers[n - 1] || ['0', '0', '0']; setTiers([...tiers.slice(0, n), [String((Number(prev[0]) || 0) + 5), prev[1], prev[2]], tiers[n]]); }}>+ Palier</button>}{tiers.length > 2 && <button type="button" className="btn sm" onClick={() => setTiers([...tiers.slice(0, -2), tiers[tiers.length - 1]])}>− Palier</button>}</div>
        {tiers.some((t) => Number(t[2]) > Number(t[1])) && <p className="info-line t-warn">Attention : sur une distance, le livreur vous coûte plus que ce que paie le client.</p>}
        <label className="check"><input type="checkbox" checked={freeBus} onChange={(e) => setFreeBus(e.target.checked)} /><span>« Livraison offerte » des packs aussi pour les envois par car</span></label>
        <div className="field"><label htmlFor="rp">Paiement des clients en région</label><select id="rp" value={pay} onChange={(e) => setPay(e.target.value)}><option value="gare">Après l’envoi, avec la preuve (Orange Money, Wave)</option><option value="avance">Avant l’envoi (Orange Money, Moov, Wave)</option></select></div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14 }}><button className="btn primary wide">Enregistrer</button></div>
      </form>
    </Sheet>
  );
}

function LineForm({ shop, z, depots, onClose, onSaved }: any) {
  const [f, setF] = useState<any>({ city: z.city || 'Ségou', label: z.label || COMPANIES[0], fee: z.fee ?? 0, delay_days: z.delay_days ?? 1, depot_id: z.depot_id || '', active: z.active ?? true, fee_official: !!z.fee_official, fee_source: z.fee_source || '' });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.city.trim() || !f.label.trim()) return setErr('Indiquez la gare de destination et la compagnie.');
    if (f.fee_official && (!(Number(f.fee) > 0) || !/^https?:\/\/\S+\.\S+/.test(f.fee_source.trim()))) return setErr('Pour afficher un tarif officiel, indiquez le prix et le lien de la page où la compagnie le publie.');
    const row = { shop_id: shop.id, city: f.city.trim(), label: f.label.trim(), fee: Number(f.fee) || 0, delay_days: Number(f.delay_days) || 1, mode: 'bus', depot_id: f.depot_id || depots.find((d: any) => norm(d.company) === norm(f.label))?.id || null, driver_cost: 1000, active: !!f.active, fee_official: !!f.fee_official, fee_source: f.fee_official ? f.fee_source.trim() : null };
    const { error } = z.id ? await sb().from('delivery_zones').update(row).eq('id', z.id) : await sb().from('delivery_zones').insert(row);
    if (error) return setErr(String(error.message).includes('duplicate') ? 'Cette compagnie existe déjà pour cette ville.' : errText(error)); onSaved();
  }
  async function remove() { const { error } = await sb().from('delivery_zones').update({ active: false }).eq('id', z.id); if (error) return setErr(errText(error)); onSaved(); }
  return (
    <Sheet title={z.id ? 'Modifier la ligne' : 'Nouvelle ligne de car'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="lc">Grande gare de destination</label>
          <select id="lc" value={f.city} onChange={set('city')}>{[...Object.values(HUBS), 'Autre ville'].map((h) => <option key={h}>{h}</option>)}</select>
          <span className="muted">Les petites villes de la région y sont reliées automatiquement (ex. Kéniéba → Kayes).</span></div>
        <div className="field"><label htmlFor="ll">Compagnie</label><input id="ll" list="cos" value={f.label} onChange={set('label')} /><datalist id="cos">{COMPANIES.map((c) => <option key={c} value={c} />)}</datalist></div>
        <div className="field"><label htmlFor="ld">Délai (jours)</label><input id="ld" inputMode="numeric" value={f.delay_days} onChange={set('delay_days')} /></div>
        <label className="check"><input type="checkbox" checked={f.fee_official} onChange={set('fee_official')} /><span>Tarif officiel vérifié (publié par la compagnie)</span></label>
        {f.fee_official ? <div className="two"><div className="field"><label htmlFor="lf">Prix officiel d’un colis (FCFA)</label><input id="lf" inputMode="numeric" value={f.fee} onChange={set('fee')} /></div>
          <div className="field"><label htmlFor="ls">Lien de la page officielle</label><input id="ls" type="url" value={f.fee_source} onChange={set('fee_source')} placeholder="https://…" /></div></div>
          : <p className="muted" style={{ marginTop: 6 }}>Sans tarif officiel, le client paie l’envoi et le déplacement du livreur, avec la preuve.</p>}
        <div className="field"><label htmlFor="lg">Gare de départ à Bamako</label><select id="lg" value={f.depot_id} onChange={set('depot_id')}><option value="">Automatique (même compagnie)</option>{depots.map((d: any) => <option key={d.id} value={d.id}>{d.company} · {d.label}</option>)}</select></div>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /><span>Proposée aux clients</span></label>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14, display: 'flex', gap: 8 }}><button className="btn primary" style={{ flex: 1 }}>Enregistrer</button>{z.id && <button type="button" className="btn danger" onClick={remove}>Retirer</button>}</div>
      </form>
    </Sheet>
  );
}

function DepotForm({ shop, d, onClose, onSaved }: any) {
  const [f, setF] = useState<any>({ company: d.company || 'Diarra Transport', label: d.label || 'Sogoniko', lat: d.lat ?? '', lng: d.lng ?? '', radius_m: d.radius_m ?? 150, phone: d.phone || '', address: d.address || '', hours: d.hours || '6 h – 20 h', last_departure: d.last_departure || '' });
  const [err, setErr] = useState(''); const [gpsMsg, setGpsMsg] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  function here() {
    setGpsMsg('Recherche de votre position…');
    navigator.geolocation?.getCurrentPosition((p) => { setF((x: any) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })); setGpsMsg('Position de la gare enregistrée (± ' + Math.round(p.coords.accuracy) + ' m).'); },
      () => setGpsMsg('Position refusée. Autorisez la localisation ou saisissez-la.'), { enableHighAccuracy: true, timeout: 10000 });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const lat = Number(f.lat), lng = Number(f.lng);
    if (!f.company.trim() || !f.label.trim()) return setErr('Indiquez la compagnie et le nom de la gare.');
    if (!(lat >= 10 && lat <= 25.5 && lng >= -12.5 && lng <= 4.5)) return setErr('Position hors du Mali : utilisez « Je suis à la gare » sur place, ou copiez les coordonnées depuis Google Maps.');
    const row = { shop_id: shop.id, company: f.company.trim(), label: f.label.trim(), lat, lng, radius_m: Number(f.radius_m) || 150, phone: f.phone.trim() || null, address: f.address.trim() || null, hours: f.hours.trim() || null, last_departure: f.last_departure.trim() || null };
    const { error } = d.id ? await sb().from('transport_depots').update(row).eq('id', d.id) : await sb().from('transport_depots').insert(row);
    if (error) return setErr(errText(error)); onSaved();
  }
  return (
    <Sheet title={d.id ? 'Modifier la gare' : 'Nouvelle gare'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="two"><div className="field" style={{ marginTop: 0 }}><label htmlFor="dc">Compagnie</label><input id="dc" list="cos2" value={f.company} onChange={set('company')} /><datalist id="cos2">{COMPANIES.map((c) => <option key={c} value={c} />)}</datalist></div>
          <div className="field" style={{ marginTop: 0 }}><label htmlFor="dl">Nom de la gare</label><input id="dl" value={f.label} onChange={set('label')} placeholder="Sogoniko" /></div></div>
        <div className="two"><div className="field"><label htmlFor="dp">Numéro du guichet colis</label><input id="dp" type="tel" value={f.phone} onChange={set('phone')} placeholder="+223 …" /></div>
          <div className="field"><label htmlFor="dh">Horaires</label><input id="dh" value={f.hours} onChange={set('hours')} /></div></div>
        <div className="two"><div className="field"><label htmlFor="dd">Dernier départ</label><input id="dd" value={f.last_departure} onChange={set('last_departure')} placeholder="15 h 00" /></div>
          <div className="field"><label htmlFor="dad">Adresse / repère</label><input id="dad" value={f.address} onChange={set('address')} placeholder="Gare routière de Sogoniko" /></div></div>
        <div className="field"><button type="button" className="btn" onClick={here}>Je suis à la gare : prendre ma position</button>{gpsMsg && <span className="muted">{gpsMsg}</span>}</div>
        <div className="two"><div className="field"><label htmlFor="da">Latitude</label><input id="da" inputMode="decimal" value={f.lat} onChange={set('lat')} placeholder="12.59" /></div>
          <div className="field"><label htmlFor="dg">Longitude</label><input id="dg" inputMode="decimal" value={f.lng} onChange={set('lng')} placeholder="-7.96" /></div></div>
        <div className="field"><label htmlFor="dr">Rayon de détection (mètres)</label><input id="dr" inputMode="numeric" value={f.radius_m} onChange={set('radius_m')} /></div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14 }}><button className="btn primary wide">Enregistrer</button></div>
      </form>
    </Sheet>
  );
}
