'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num, errText } from '@/lib/format';
import { fmtPhone, waLink } from '@/lib/phone';
import { PERIODS, periodRange } from '@/lib/period';
import { Sheet, copy, fullDate } from './ui';

// Fichier clients : toutes les commandes et paniers abandonnés d'une période, avec statut et motif.
// Export Excel (.xlsx en couleurs) et liaison Google Sheets en direct.
type Row = { kind: string; number: number | null; created_at: string; customer_name: string; phone: string; city: string | null; place: string | null; products: string; quantity: number; total: number; shipping: number; discount: number; source: string | null; driver: string | null; status: string; label: string; outcome_note: string | null; scheduled_for: string | null; call_attempts: number; updated_at: string };
export const TONES: Record<string, [string, string, string]> = {
  'Livré': ['ok', 'DCF2E5', '127A45'], 'Confirmé': ['info', 'E1ECFB', '1D63C9'], 'Programmé': ['vio', 'ECE4FB', '6B3FC4'], 'En route': ['info', 'E1ECFB', '1D63C9'], 'Dans le car': ['info', 'E1ECFB', '1D63C9'],
  'À appeler': ['warn', 'FAEBC9', '8A5A00'], 'À rappeler': ['warn', 'FAEBC9', '8A5A00'], 'Pas de réponse': ['warn', 'FAEBC9', '8A5A00'], 'Injoignable': ['warn', 'FAEBC9', '8A5A00'],
  'Refusé à la porte': ['bad', 'FCE3D8', 'C93A0E'], 'Annulé · trop cher': ['bad', 'FCE3D8', 'C93A0E'], 'Annulé · a changé d’avis': ['bad', 'FCE3D8', 'C93A0E'], 'Annulé · pas disponible': ['bad', 'FCE3D8', 'C93A0E'], 'Annulé': ['bad', 'FCE3D8', 'C93A0E'],
  'Abandonné': ['mute', 'E9E8E3', '5E5E5A'], 'Faux numéro': ['mute', 'E9E8E3', '5E5E5A'], 'Doublon': ['mute', 'E9E8E3', '5E5E5A'],
};
const ORDER = Object.keys(TONES);
const LOST = (l: string) => l.startsWith('Annulé') || l === 'Refusé à la porte';
const RELANCE = (l: string) => ['À rappeler', 'Pas de réponse', 'Injoignable', 'Programmé', 'À appeler'].includes(l);
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const two = (n: number) => String(n).padStart(2, '0');

function loadExcelJS(): Promise<any> {
  const w = window as any; if (w.ExcelJS) return Promise.resolve(w.ExcelJS);
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload = () => ok(w.ExcelJS); s.onerror = () => ko(new Error('ExcelJS')); document.head.appendChild(s); });
}

export default function ClientFile({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [per, setPerS] = useState('week');
  useEffect(() => { try { const v = localStorage.getItem('zelvo-cf-per'); if (v && v !== 'custom' && PERIODS.some((x) => x[0] === v)) setPerS(v); } catch {} }, []);
  const setPer = (v: string) => { setPerS(v); try { localStorage.setItem('zelvo-cf-per', v); } catch {} }; const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null); const [st, setSt] = useState('Tous'); const [q, setQ] = useState('');
  const [sort, setSort] = useState<'date' | 'total'>('date'); const [busy, setBusy] = useState(false); const [gs, setGs] = useState(false);
  const [ct, setCt] = useState(false); const [src, setSrc] = useState('Toutes'); const [page, setPage] = useState(1); const [open, setOpen] = useState<Row | null>(null);
  const range = useMemo(() => periodRange(per === 'custom' ? 'week' : per, per === 'custom' ? from : null, per === 'custom' ? to : null), [per, from, to]);
  const load = useCallback(async () => {
    setRows(null);
    const { data, error } = await sb().rpc('shop_client_rows', { p_shop: shop.id, p_from: range[0], p_to: range[1] });
    if (error) { toast(errText(error)); setRows([]); return; } setRows(data || []);
  }, [shop.id, range, toast]);
  useEffect(() => { load(); }, [load]);
  const [prev, setPrev] = useState<{ cash: number; n: number } | null>(null);
  useEffect(() => {
    const a = new Date(range[0] + 'T00:00:00Z'), b = new Date(range[1] + 'T00:00:00Z'); const len = Math.round((+b - +a) / 864e5) + 1;
    const pe = new Date(+a - 864e5), ps = new Date(+pe - (len - 1) * 864e5); let off = false; setPrev(null);
    sb().rpc('shop_client_rows', { p_shop: shop.id, p_from: ps.toISOString().slice(0, 10), p_to: pe.toISOString().slice(0, 10) }).then(({ data }: any) => {
      if (off || !data) return; const d = (data as Row[]); setPrev({ cash: d.filter((r) => r.label === 'Livré').reduce((x, r) => x + r.total, 0), n: d.filter((r) => r.kind === 'commande').length });
    });
    return () => { off = true; };
  }, [shop.id, range]);

  const all = rows || [];
  const cnt = (l: string) => all.filter((r) => r.label === l).length;
  const list = useMemo(() => {
    const k = q.trim().toLowerCase().replace(/\s/g, '');
    let x = all.filter((r) => (st === 'Tous' || r.label === st || (st === 'Perdues' && LOST(r.label)) || (st === 'À relancer' && RELANCE(r.label))) && (src === 'Toutes' || (r.source || 'Direct') === src));
    if (k) x = x.filter((r) => (r.customer_name + r.phone + (r.place || '') + (r.city || '') + r.products + (r.number ?? '')).toLowerCase().replace(/\s/g, '').includes(k));
    return [...x].sort((a, b) => (sort === 'total' ? b.total - a.total : +new Date(b.created_at) - +new Date(a.created_at)));
  }, [all, st, q, sort, src]);
  useEffect(() => { setPage(1); }, [st, q, sort, src, rows]);
  const orders = all.filter((r) => r.kind === 'commande');
  const delivered = all.filter((r) => r.label === 'Livré'); const cash = delivered.reduce((a, r) => a + r.total, 0);
  const lost = all.filter((r) => LOST(r.label)); const relance = all.filter((r) => RELANCE(r.label)); const carts = all.filter((r) => r.kind === 'panier');
  const perLabel = per === 'custom' ? 'Du ' + range[0].split('-').reverse().join('/') + ' au ' + range[1].split('-').reverse().join('/') : PERIODS.find((p) => p[0] === per)![1];

  async function excel() {
    if (!all.length) return toast('Aucune ligne sur cette période.');
    setBusy(true);
    try {
      const ExcelJS = await loadExcelJS(); const wb = new ExcelJS.Workbook(); wb.creator = 'Zelvo'; wb.created = new Date();
      const INK = 'FF0C0C0E', LIME = 'FFC8F031';
      // Résumé
      const r = wb.addWorksheet('Résumé', { views: [{ showGridLines: false }] });
      r.columns = [{ width: 34 }, { width: 18 }, { width: 18 }];
      r.addRow([shop.name + ' · Fichier clients']).font = { bold: true, size: 18 };
      r.addRow([perLabel + ' (' + range[0].split('-').reverse().join('/') + ' → ' + range[1].split('-').reverse().join('/') + ')']).font = { color: { argb: 'FF62625D' } };
      r.addRow(['Créé le ' + fullDate(new Date())]).font = { color: { argb: 'FF62625D' }, size: 9 };
      r.addRow([]);
      const kp = [['Commandes reçues', orders.length], ['Livrées', delivered.length], ['Argent encaissé (F)', cash], ['Perdues (refus + annulations)', lost.length], ['À relancer', relance.length], ['Paniers abandonnés', carts.length], ['Valeur des paniers abandonnés (F)', carts.reduce((a, x) => a + x.total, 0)]];
      const h1 = r.addRow(['Indicateur', 'Valeur']); h1.eachCell((c: any) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }; c.font = { bold: true, color: { argb: LIME } }; });
      kp.forEach(([a, b]) => { const x = r.addRow([a, b]); x.getCell(2).numFmt = '#,##0'; x.getCell(2).font = { bold: true }; });
      r.addRow([]);
      const h2 = r.addRow(['Statut', 'Nombre', 'Montant (F)']); h2.eachCell((c: any) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }; c.font = { bold: true, color: { argb: LIME } }; });
      ORDER.filter((l) => cnt(l)).forEach((l) => { const x = r.addRow([l, cnt(l), all.filter((y) => y.label === l).reduce((a, y) => a + y.total, 0)]); x.getCell(3).numFmt = '#,##0'; x.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + TONES[l][1] } }; x.getCell(1).font = { color: { argb: 'FF' + TONES[l][2] }, bold: true }; });
      r.addRow([]);
      const h3 = r.addRow(['Source', 'Commandes', 'Livrées']); h3.eachCell((c: any) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }; c.font = { bold: true, color: { argb: LIME } }; });
      ['Facebook', 'TikTok', 'WhatsApp', 'Direct'].forEach((s) => { const n = orders.filter((y) => y.source === s).length; if (n) r.addRow([s, n, orders.filter((y) => y.source === s && y.label === 'Livré').length]); });
      // Feuilles de détail
      const detail = (name: string, data: Row[]) => {
        const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
        ws.columns = [{ header: 'N°', key: 'n', width: 7 }, { header: 'Date', key: 'd', width: 12 }, { header: 'Jour', key: 'j', width: 11 }, { header: 'Heure', key: 'h', width: 8 }, { header: 'Client', key: 'c', width: 24 }, { header: 'Téléphone', key: 't', width: 14 }, { header: 'Ville', key: 'v', width: 13 }, { header: 'Quartier / gare', key: 'q', width: 22 },
          { header: 'Produits', key: 'p', width: 34 }, { header: 'Qté', key: 'qt', width: 6 }, { header: 'Total (F)', key: 'tot', width: 12 }, { header: 'Source', key: 's', width: 11 }, { header: 'Livreur', key: 'l', width: 14 }, { header: 'Statut', key: 'st', width: 22 }, { header: 'Programmé le', key: 'pr', width: 22 }, { header: 'Appels', key: 'a', width: 8 }, { header: 'Note', key: 'no', width: 30 }];
        ws.getRow(1).eachCell((c: any) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }; c.font = { bold: true, color: { argb: LIME } }; c.alignment = { vertical: 'middle' }; });
        ws.getRow(1).height = 22;
        data.forEach((x) => {
          const d = new Date(x.created_at);
          const row = ws.addRow({ n: x.number ?? '', d: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())), j: JOURS[d.getUTCDay()], h: two(d.getUTCHours()) + ':' + two(d.getUTCMinutes()), c: x.customer_name, t: fmtPhone(x.phone), v: x.city || '', q: x.place || '', p: x.products, qt: x.quantity, tot: x.total, s: x.source || '', l: x.driver || '', st: x.label, pr: x.scheduled_for ? fullDate(x.scheduled_for) : '', a: x.call_attempts || '', no: x.outcome_note || '' });
          row.getCell('d').numFmt = 'dd/mm/yyyy'; row.getCell('tot').numFmt = '#,##0';
          const t = TONES[x.label]; if (t) { const c = row.getCell('st'); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + t[1] } }; c.font = { bold: true, color: { argb: 'FF' + t[2] } }; }
        });
        ws.autoFilter = { from: 'A1', to: { row: 1, column: 17 } };
        const tot = ws.addRow({ c: 'TOTAL', tot: data.reduce((a, x) => a + x.total, 0) }); tot.font = { bold: true }; tot.getCell('tot').numFmt = '#,##0';
      };
      detail('Tous les clients', [...all].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)));
      detail('Livrés', delivered); detail('Perdus', lost); detail('À relancer', relance); if (carts.length) detail('Paniers abandonnés', carts);
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = (shop.slug || 'boutique') + '_clients_' + range[0] + '_' + range[1] + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
      toast('Fichier Excel téléchargé');
    } catch { toast('Téléchargement impossible. Vérifiez votre connexion.'); }
    setBusy(false);
  }

  const relaunch = (r: Row) => waLink(r.phone, 'Bonjour ' + r.customer_name.split(' ')[0] + ', ici ' + shop.name + '. ' + (r.kind === 'panier' ? 'Vous avez commencé une commande (' + r.products + ') sans la terminer. Voulez-vous qu’on vous la livre ? Paiement à la livraison.' : 'Nous revenons vers vous pour votre commande n° ' + r.number + ' (' + r.products + '). Êtes-vous disponible pour la recevoir ?'));
  const shown = list.slice(0, page * 50);
  const visits = useMemo(() => { const m: Record<string, number> = {}; all.forEach((r) => { if (r.kind === 'commande') m[r.phone] = (m[r.phone] || 0) + 1; }); return m; }, [all]);
  const fid = (r: Row) => (visits[r.phone] > 1 ? <span className="cf2-fid" title="Client qui a commandé plusieurs fois">★ {visits[r.phone]} commandes</span> : null);
  const delta = (now: number, before: number) => { if (!prev || (!now && !before)) return null; const d = before ? Math.round(((now - before) / before) * 100) : 100; return <span className={'cf2-delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '')}>{d > 0 ? '↑' : d < 0 ? '↓' : '='} {Math.abs(d)} %<small> vs période d’avant</small></span>; };
  const sum = list.reduce((a, r) => a + r.total, 0);
  const rate = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
  const cartVal = carts.reduce((a, x) => a + x.total, 0);
  const groups = GROUPS.map((g) => ({ ...g, n: all.filter((r) => g.f(r.label)).length })).filter((g) => g.n);
  const srcCount = (s: string) => all.filter((r) => (r.source || 'Direct') === s).length;
  const fullFr = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const KP: [string, string, number, string, string][] = [
    ['Tous', 'bag', orders.length, 'Commandes reçues', num(orders.reduce((a, x) => a + x.total, 0)) + ' F de valeur'],
    ['Livré', 'check', delivered.length, 'Livrées', rate(delivered.length, orders.length) + ' % de livraison'],
    ['À relancer', 'phone', relance.length, 'À relancer', relance.length ? 'Argent à aller chercher' : 'Rien en attente'],
    ['Perdues', 'x', lost.length, 'Perdues', rate(lost.length, orders.length) + ' % · refus et annulations'],
    ['Abandonné', 'cart', carts.length, 'Paniers abandonnés', num(cartVal) + ' F à récupérer'],
  ];
  return (
    <div className="cf2">
      <div className="cf2-top">
        <div className="cf2-per" role="tablist" aria-label="Période">{PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={per === k} className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{l}</button>)}</div>
        <div className="cf2-acts">
          <button type="button" className="cf2-btn ghost" onClick={() => setCt(true)}><Ic n="phone" /> Contacts</button>
          <button type="button" className="cf2-btn ghost" onClick={() => setGs(true)}><Ic n="grid" /> Google Sheets</button>
          <button type="button" className="cf2-btn lime" disabled={busy || !rows} onClick={excel}><Ic n="down" /> {busy ? 'Préparation…' : 'Excel'}</button>
        </div>
      </div>
      {per === 'custom' && <div className="cf-dates"><label>Du <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label><label>au <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label></div>}

      <section className="cf2-hero">
        <div className="cf2-h1">
          <span className="cf2-eyebrow"><i />{perLabel} · {range[0].split('-').reverse().slice(0, 2).join('/')} → {range[1].split('-').reverse().slice(0, 2).join('/')}</span>
          <b className="big">{num(cash)}<small> F</small></b>
          <span className="lbl">encaissés sur {delivered.length} livraison{delivered.length > 1 ? 's' : ''}</span>
          {prev && delta(cash, prev.cash)}
        </div>
        <div className="cf2-ring" style={{ ['--p' as any]: rate(delivered.length, orders.length) }} aria-label={'Taux de livraison ' + rate(delivered.length, orders.length) + ' %'}>
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" /><circle cx="60" cy="60" r="50" pathLength="100" /></svg>
          <div><b>{rate(delivered.length, orders.length)}<small>%</small></b><span>livrées</span></div>
        </div>
        <dl className="cf2-h3">
          <div><dt>Valeur des commandes</dt><dd>{num(orders.reduce((a, x) => a + x.total, 0))} F</dd></div>
          <div><dt>Panier moyen</dt><dd>{num(orders.length ? Math.round(orders.reduce((a, x) => a + x.total, 0) / orders.length) : 0)} F</dd></div>
          <div><dt>À récupérer (relances + paniers)</dt><dd className="warn">{num(relance.reduce((a, x) => a + x.total, 0) + cartVal)} F</dd></div>
        </dl>
      </section>

      <div className="cf2-kpi">{KP.map(([k, ic, v, l, s]) => (
        <button key={k} type="button" className={'k-' + ic + (st === k ? ' on' : '')} onClick={() => setSt(k)} aria-pressed={st === k}>
          <i><Ic n={ic} /></i><span className="t"><b>{rows ? v : '–'}</b><span>{l}</span></span><small>{rows ? s : ' '}</small>
          <em style={{ width: (k === 'Tous' ? 100 : rate(v, all.length)) + '%' }} />
        </button>))}
      </div>

      {groups.length > 0 && <section className="cf2-dist" aria-label="Répartition des statuts">
        <div className="cf2-dist-h"><b>Répartition</b><span className="muted">{all.length} au total</span></div>
        <div className="cf2-bar">{groups.map((g) => <span key={g.k} className={'t-' + g.t} style={{ flexGrow: g.n }} title={g.l + ' : ' + g.n} />)}</div>
        <ul className="cf2-leg">{groups.map((g) => <li key={g.k} className={'t-' + g.t}><i />{g.l}<b>{g.n}</b><span>{rate(g.n, all.length)} %</span></li>)}</ul>
      </section>}

      <section className="cf2-panel">
      <div className="cf2-tools">
        <label className="cf2-search"><Ic n="search" /><input type="search" placeholder="Nom, numéro, quartier, produit, n° de commande…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="cf2-src" role="group" aria-label="Source">{['Toutes', ...SOURCES].map((s) => <button key={s} type="button" className={(src === s ? 'on ' : '') + 's-' + s.toLowerCase()} onClick={() => setSrc(s)}>{s !== 'Toutes' && <i />}{s}{s !== 'Toutes' && <small>{srcCount(s)}</small>}</button>)}</div>
        <select className="cf2-sort" value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Trier"><option value="date">Plus récent</option><option value="total">Plus gros montant</option></select>
      </div>
      <div className="cf-st">{['Tous', ...ORDER.filter((l) => cnt(l))].map((l) => <button key={l} type="button" className={'st-' + (TONES[l]?.[0] || 'all') + (st === l ? ' on' : '')} onClick={() => setSt(l)}>{l}<small>{l === 'Tous' ? all.length : cnt(l)}</small></button>)}</div>
      </section>

      {!rows ? <div className="cp-skel" style={{ height: 300, marginTop: 14 }} /> : !list.length ? (
        <div className="cf2-empty"><Ic n="search" /><b>Aucun client ici</b><span>Rien sur cette période{st !== 'Tous' || src !== 'Toutes' || q ? ' avec ces filtres' : ''}.</span>{(st !== 'Tous' || src !== 'Toutes' || q) && <button type="button" className="cf2-btn ghost sm" onClick={() => { setSt('Tous'); setSrc('Toutes'); setQ(''); }}>Effacer les filtres</button>}</div>
      ) : <>
        <div className="cf2-count"><b>{list.length}</b> résultat{list.length > 1 ? 's' : ''} · <b>{num(sum)} F</b><span className="muted"> · touchez une ligne pour voir la fiche</span></div>
        <div className="cf2-tw"><table className="cf2-t">
          <thead><tr><th>N°</th><th>Date et heure</th><th>Client</th><th>Lieu</th><th>Produits</th><th className="n">Qté</th><th className="n">Total</th><th>Source</th><th>Livreur</th><th>Statut</th><th className="act"><span className="sr">Actions</span></th></tr></thead>
          <tbody>{shown.map((r, i) => {
            const t = TONES[r.label] || ['mute']; const [d, h] = fullDate(r.created_at).split(' · ');
            return (
              <tr key={(r.number ?? 'p') + '-' + r.phone + '-' + i} onClick={() => setOpen(r)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(r); }}>
                <td>{r.number != null ? <span className="no">#{r.number}</span> : <span className="no cart">Panier</span>}</td>
                <td className="dt"><b>{d}</b><span>{h}</span></td>
                <td className="who"><b>{r.customer_name}</b><span className="mono">{fmtPhone(r.phone)}</span>{fid(r)}</td>
                <td className="lieu"><b>{r.city || '—'}</b><span>{r.place || ''}</span></td>
                <td className="pr"><span>{r.products}</span></td>
                <td className="n mono">{r.quantity}</td>
                <td className="n"><b>{num(r.total)} F</b></td>
                <td><span className={'src s-' + (r.source || 'Direct').toLowerCase()}><i />{r.source || 'Direct'}</span></td>
                <td>{r.driver || <span className="muted">—</span>}</td>
                <td><span className={'cf2-pill t-' + t[0]}><i />{r.label}</span><Meta r={r} noDriver /></td>
                <td className="act" onClick={(e) => e.stopPropagation()}>
                  <a className="ib" href={'tel:+223' + r.phone} aria-label={'Appeler ' + r.customer_name}><Ic n="phone" /></a>
                  {(r.kind === 'panier' || RELANCE(r.label)) && <a className="ib wa" href={relaunch(r)} target="_blank" rel="noopener" aria-label={'Relancer ' + r.customer_name + ' sur WhatsApp'}><Ic n="chat" /></a>}
                </td>
              </tr>);
          })}</tbody>
          <tfoot><tr><td colSpan={5}>Total · {list.length} ligne{list.length > 1 ? 's' : ''}</td><td className="n mono">{list.reduce((a, r) => a + r.quantity, 0)}</td><td className="n">{num(sum)} F</td><td colSpan={4} /></tr></tfoot>
        </table></div>

        <div className="cf2-cards">{shown.map((r, i) => {
          const t = TONES[r.label] || ['mute']; const [d, h] = fullDate(r.created_at).split(' · ');
          return (
            <article key={'c' + (r.number ?? 'p') + '-' + r.phone + '-' + i} className={'cf2-card b-' + t[0]} onClick={() => setOpen(r)}>
              <div className="top"><span className="no">{r.number != null ? '#' + r.number : 'Panier'}</span><span className="d">{d} · {h}</span><strong>{num(r.total)} F</strong></div>
              <header><span className={'av t-' + t[0]}>{initials(r.customer_name)}</span><div><b>{r.customer_name}</b><span className="mono">{fmtPhone(r.phone)}</span>{fid(r)}</div></header>
              <p>{r.products} <span className="muted">· qté {r.quantity}</span></p>
              <div className="ln"><span className={'cf2-pill t-' + t[0]}><i />{r.label}</span><span className={'src s-' + (r.source || 'Direct').toLowerCase()}><i />{r.source || 'Direct'}</span><span className="muted">{r.city || ''}{r.place ? ' · ' + r.place : ''}</span></div>
              <Meta r={r} />
              <footer onClick={(e) => e.stopPropagation()}><a className="cf2-btn ghost sm" href={'tel:+223' + r.phone}><Ic n="phone" /> Appeler</a>{(r.kind === 'panier' || RELANCE(r.label)) && <a className="cf2-btn wa sm" href={relaunch(r)} target="_blank" rel="noopener"><Ic n="chat" /> Relancer</a>}</footer>
            </article>);
        })}</div>
        {shown.length < list.length && <button type="button" className="cf2-more" onClick={() => setPage(page + 1)}>Afficher plus · {list.length - shown.length} restant{list.length - shown.length > 1 ? 's' : ''}</button>}
      </>}

      {open && <Detail r={open} shop={shop} toast={toast} wa={relaunch(open)} onClose={() => setOpen(null)} />}
      {gs && <GoogleSheets shop={shop} toast={toast} onClose={() => setGs(false)} />}
      {ct && <ContactsSheet shop={shop} toast={toast} onClose={() => setCt(false)} onScript={() => { setCt(false); setGs(true); }} />}
    </div>
  );
}

const SOURCES = ['Facebook', 'TikTok', 'WhatsApp', 'Direct'];
const GROUPS: { k: string; l: string; t: string; f: (l: string) => boolean }[] = [
  { k: 'ok', l: 'Livrées', t: 'ok', f: (l) => l === 'Livré' },
  { k: 'go', l: 'En cours', t: 'info', f: (l) => ['Confirmé', 'En route', 'Dans le car'].includes(l) },
  { k: 'pl', l: 'Programmées', t: 'vio', f: (l) => l === 'Programmé' },
  { k: 'wa', l: 'À appeler / relancer', t: 'warn', f: (l) => ['À appeler', 'À rappeler', 'Pas de réponse', 'Injoignable'].includes(l) },
  { k: 'lo', l: 'Perdues', t: 'bad', f: LOST },
  { k: 'ab', l: 'Abandons et autres', t: 'mute', f: (l) => ['Abandonné', 'Faux numéro', 'Doublon'].includes(l) },
];
const initials = (n: string) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Meta({ r, noDriver }: { r: Row; noDriver?: boolean }) {
  if (!r.scheduled_for && !r.outcome_note && !(r.call_attempts > 0) && (noDriver || !r.driver)) return null;
  return (
    <div className="cf2-meta">
      {r.scheduled_for && <span><Ic n="cal" />{fullDate(r.scheduled_for)}</span>}
      {r.call_attempts > 0 && <span><Ic n="phone" />{r.call_attempts} appel{r.call_attempts > 1 ? 's' : ''}</span>}
      {r.driver && !noDriver && <span><Ic n="bike" />{r.driver}</span>}
      {r.outcome_note && <span className="note">« {r.outcome_note} »</span>}
    </div>
  );
}

function Detail({ r, shop, toast, wa, onClose }: { r: Row; shop: any; toast: (m: string) => void; wa: string | null; onClose: () => void }) {
  const t = TONES[r.label] || ['mute'];
  const net = r.total;
  const fiche = [shop.name + ' · ' + (r.number != null ? 'Commande n° ' + r.number : 'Panier abandonné'), 'Client : ' + r.customer_name + ' · ' + fmtPhone(r.phone), 'Lieu : ' + [r.city, r.place].filter(Boolean).join(', '), 'Produits : ' + r.products + ' (× ' + r.quantity + ')', 'Total : ' + num(net) + ' F', 'Statut : ' + r.label + (r.outcome_note ? ' · ' + r.outcome_note : ''), 'Date : ' + fullDate(r.created_at)].join('\n');
  const F: [string, React.ReactNode][] = [
    ['Reçue le', fullDate(r.created_at)], ['Dernière mise à jour', fullDate(r.updated_at)],
    ['Ville', r.city || '—'], ['Quartier / gare', r.place || '—'],
    ['Source', r.source || 'Direct'], ['Livreur', r.driver || '—'],
    ['Appels', r.call_attempts ? String(r.call_attempts) : '—'], ['Programmé le', r.scheduled_for ? fullDate(r.scheduled_for) : '—'],
  ];
  return (
    <Sheet title={r.number != null ? 'Commande n° ' + r.number : 'Panier abandonné'} onClose={onClose}>
      <div className="cf2-dh">
        <span className={'av lg t-' + t[0]}>{initials(r.customer_name)}</span>
        <div><b>{r.customer_name}</b><span className="mono">{fmtPhone(r.phone)}</span></div>
        <span className={'cf2-pill t-' + t[0]}><i />{r.label}</span>
      </div>
      <div className="cf2-sum">
        <div><span>Produits</span><b>{r.products}</b><small>Quantité : {r.quantity}</small></div>
        <div className="tot"><span>Total à encaisser</span><b>{num(net)} F</b><small>{r.shipping ? 'dont livraison ' + num(r.shipping) + ' F' : 'livraison comprise'}{r.discount ? ' · réduction ' + num(r.discount) + ' F' : ''}</small></div>
      </div>
      {r.outcome_note && <p className={'cf2-note t-' + t[0]}>« {r.outcome_note} »</p>}
      <dl className="cf2-dl">{F.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="cf2-da">
        <a className="cf2-btn ink" href={'tel:+223' + r.phone}><Ic n="phone" /> Appeler</a>
        {wa && <a className="cf2-btn wa" href={wa} target="_blank" rel="noopener"><Ic n="chat" /> {r.kind === 'panier' || RELANCE(r.label) ? 'Relancer sur WhatsApp' : 'Écrire sur WhatsApp'}</a>}
        <button type="button" className="cf2-btn ghost" onClick={() => copy(r.phone, toast, 'Numéro copié')}><Ic n="copy" /> Copier le numéro</button>
        <button type="button" className="cf2-btn ghost" onClick={() => copy(fiche, toast, 'Fiche copiée')}><Ic n="file" /> Copier la fiche</button>
      </div>
    </Sheet>
  );
}

const IC: Record<string, string> = {
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  down: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
  bag: 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2',
  check: 'M20 6 9 17l-5-5',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  x: 'M18 6 6 18M6 6l12 12',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  bike: 'M5.5 17.5a3 3 0 1 0 0-.01M18.5 17.5a3 3 0 1 0 0-.01M5.5 17.5 9 10h5l4.5 7.5M12 10l-1.5-3H8',
  chat: 'M4 5h16v11H9l-5 4z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
function Ic({ n }: { n: string }) {
  return <svg className="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={IC[n]} /></svg>;
}

const APPS_SCRIPT = (base: string, token: string, name: string) => `// Zelvo · ${name} · fichier clients en direct
// Extensions > Apps Script > collez ce code > Enregistrer > Exécuter « installer » une seule fois.
const LIEN = '${base}/api/export?t=${token}&f=json';
const ONGLETS = [['Aujourd’hui','today'],['Cette semaine','week'],['Ce mois-ci','month'],['Mois dernier','lastmonth'],['Cette année','year']];
const COULEURS = {'Livré':['#DCF2E5','#127A45'],'Confirmé':['#E1ECFB','#1D63C9'],'Programmé':['#ECE4FB','#6B3FC4'],'En route':['#E1ECFB','#1D63C9'],'Dans le car':['#E1ECFB','#1D63C9'],'À appeler':['#FAEBC9','#8A5A00'],'À rappeler':['#FAEBC9','#8A5A00'],'Pas de réponse':['#FAEBC9','#8A5A00'],'Injoignable':['#FAEBC9','#8A5A00'],'Refusé à la porte':['#FCE3D8','#C93A0E'],'Annulé · trop cher':['#FCE3D8','#C93A0E'],'Annulé · a changé d’avis':['#FCE3D8','#C93A0E'],'Annulé · pas disponible':['#FCE3D8','#C93A0E'],'Annulé':['#FCE3D8','#C93A0E'],'Abandonné':['#E9E8E3','#5E5E5A'],'Faux numéro':['#E9E8E3','#5E5E5A'],'Doublon':['#E9E8E3','#5E5E5A']};
function installer(){ ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='actualiser').forEach(t=>ScriptApp.deleteTrigger(t)); ScriptApp.newTrigger('actualiser').timeBased().everyMinutes(5).create(); actualiser(); }
function onOpen(){ SpreadsheetApp.getUi().createMenu('Zelvo').addItem('Actualiser maintenant','actualiser').addItem('Synchroniser les contacts Google','contacts').addToUi(); }

// ---- Contacts Google (facultatif) ----
// Chaque client devient un contact « BKO 23 · Cissé · Lampe · Badialan » dans le groupe « Clients ${name} ».
// Une seule fois : à gauche « Services + » > People API > Ajouter, puis Exécuter « installerContacts ».
// Les contacts arrivent sur tous les téléphones connectés à ce compte Google.
const PREFIXE = 'BKO';
function installerContacts(){ ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='contacts').forEach(t=>ScriptApp.deleteTrigger(t)); ScriptApp.newTrigger('contacts').timeBased().everyHours(1).create(); contacts(); }
function contacts(){
  if (typeof People === 'undefined') throw new Error('Ajoutez le service « People API » (Services + à gauche), puis relancez.');
  const props = PropertiesService.getScriptProperties(); const tout = props.getProperties();
  let groupe = tout.groupe;
  if (!groupe) { groupe = People.ContactGroups.create({contactGroup:{name:'Clients ${name}'}}).resourceName; props.setProperty('groupe', groupe); }
  const j = JSON.parse(UrlFetchApp.fetch(LIEN + '&p=all', {muteHttpExceptions:true}).getContentText() || '{"rows":[]}');
  const parTel = {};
  (j.rows || []).forEach(r => { const t = String(r['Téléphone'] || '').replace(/\\D/g,'').slice(-8); if (t.length === 8 && (!parTel[t] || Number(r['N°'] || 0) > Number(parTel[t]['N°'] || 0))) parTel[t] = r; });
  const nouveaux = [], ecrire = {}; let maj = 0;
  Object.keys(parTel).forEach(t => {
    const r = parTel[t];
    const produit = String(r['Produits'] || '').split(/[,(×]/)[0].trim().split(/\\s+/).slice(0, 2).join(' ');
    const lieu = String(r['Quartier / gare'] || r['Ville'] || '').split(',')[0].trim();
    const nom = [PREFIXE + ' ' + (r['N°'] || 'panier'), r['Client'], produit, lieu].filter(Boolean).join(' · ');
    const deja = tout['c' + t];
    if (!deja) nouveaux.push({t: t, nom: nom});
    else if (deja.split('|')[1] !== nom && maj < 40) {
      try { const res = deja.split('|')[0]; const p = People.People.get(res, {personFields: 'names'}); p.names = [{givenName: nom}]; People.People.updateContact(p, res, {updatePersonFields: 'names'}); ecrire['c' + t] = res + '|' + nom; maj++; }
      catch (e) { props.deleteProperty('c' + t); }
    }
  });
  for (let i = 0; i < nouveaux.length && i < 600; i += 200) {
    const lot = nouveaux.slice(i, i + 200);
    const res = People.People.batchCreateContacts({contacts: lot.map(x => ({contactPerson: {names: [{givenName: x.nom}], phoneNumbers: [{value: '+223' + x.t, type: 'mobile'}], memberships: [{contactGroupMembership: {contactGroupResourceName: groupe}}]}})), readMask: 'names,phoneNumbers'});
    (res.createdPeople || []).forEach((c, k) => { ecrire['c' + lot[k].t] = c.person.resourceName + '|' + lot[k].nom; });
  }
  if (Object.keys(ecrire).length) props.setProperties(ecrire);
}
function actualiser(){
  const ss = SpreadsheetApp.getActive();
  ONGLETS.forEach(([nom, p]) => {
    const j = JSON.parse(UrlFetchApp.fetch(LIEN + '&p=' + p, {muteHttpExceptions:true}).getContentText() || '{"rows":[]}');
    const sh = ss.getSheetByName(nom) || ss.insertSheet(nom); sh.clear(); sh.clearConditionalFormatRules();
    const rows = j.rows || []; const head = rows.length ? Object.keys(rows[0]) : ['Aucune commande sur cette période'];
    const data = [head].concat(rows.map(r => head.map(h => r[h])));
    sh.getRange(1,1,data.length,head.length).setValues(data);
    sh.getRange(1,1,1,head.length).setBackground('#0C0C0E').setFontColor('#C8F031').setFontWeight('bold');
    sh.setFrozenRows(1);
    const col = head.indexOf('Statut') + 1;
    if (col > 0) rows.forEach((r, i) => { const c = COULEURS[r['Statut']]; if (c) sh.getRange(i+2, col).setBackground(c[0]).setFontColor(c[1]).setFontWeight('bold'); });
    if (rows.length && !sh.getFilter()) sh.getRange(1,1,data.length,head.length).createFilter();
    sh.autoResizeColumns(1, head.length);
  });
  const now = new Date(); ss.setName('${name} · Clients (mis à jour ' + Utilities.formatDate(now, 'GMT', 'dd/MM HH:mm') + ')');
}`;

// Contacts : fichier .vcf à importer dans Google Contacts (ou le téléphone), ou synchronisation automatique par Apps Script.
function ContactsSheet({ shop, toast, onClose, onScript }: any) {
  const [busy, setBusy] = useState(false); const [n, setN] = useState<number | null>(null);
  const prefix = 'BKO';
  async function vcf() {
    setBusy(true);
    const [a, b] = periodRange('all');
    const { data, error } = await sb().rpc('shop_client_rows', { p_shop: shop.id, p_from: a, p_to: b });
    setBusy(false); if (error) return toast(errText(error));
    const by: Record<string, Row> = {};
    (data as Row[]).forEach((r) => { const t = String(r.phone || '').replace(/\D/g, '').slice(-8); if (t.length === 8 && (!by[t] || (r.number || 0) > (by[t].number || 0))) by[t] = r; });
    const esc = (x: string) => x.replace(/([,;\\])/g, '\\$1');
    const cards = Object.entries(by).map(([t, r]) => {
      const prod = String(r.products || '').split(/[,(×]/)[0].trim().split(/\s+/).slice(0, 2).join(' ');
      const nom = [prefix + ' ' + (r.number ?? 'panier'), r.customer_name, prod, (r.place || r.city || '').split(',')[0].trim()].filter(Boolean).join(' · ');
      return ['BEGIN:VCARD', 'VERSION:3.0', 'N:;' + esc(nom) + ';;;', 'FN:' + esc(nom), 'TEL;TYPE=CELL:+223' + t, 'CATEGORIES:' + esc('Clients ' + shop.name), 'END:VCARD'].join('\r\n');
    });
    if (!cards.length) return toast('Aucun client à exporter');
    const url = URL.createObjectURL(new Blob([cards.join('\r\n')], { type: 'text/vcard' }));
    const a2 = document.createElement('a'); a2.href = url; a2.download = shop.name.replace(/[^\w-]+/g, '-') + '-clients.vcf'; a2.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    setN(cards.length);
  }
  return (
    <Sheet title="Clients dans vos contacts" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>Chaque client est enregistré une seule fois, sous la forme <b>{prefix} 23 · Cissé · Lampe · Badialan</b> (n° de commande, nom, produit, quartier). Tapez « {prefix} » dans vos contacts pour tous les retrouver, puis appelez d’un geste.</p>
      <div className="cf-opt">
        <b>1. Automatique, conseillé</b>
        <span>Avec votre compte Google : les nouveaux clients arrivent tout seuls dans Google Contacts toutes les heures, sur tous les téléphones connectés à ce compte. Cela se règle dans le script Google Sheets (étape « Contacts Google »).</span>
        <button type="button" className="btn primary" onClick={onScript}>Voir le script et les étapes</button>
      </div>
      <div className="cf-opt">
        <b>2. En une fois, avec un fichier</b>
        <span>Téléchargez tous vos clients (3 dernières années) en fichier de contacts, puis importez-le sur <a href="https://contacts.google.com" target="_blank" rel="noopener">contacts.google.com</a> → Importer. Sur Android, vous pouvez aussi l’ouvrir directement.</span>
        <button type="button" className="btn" disabled={busy} onClick={vcf}>{busy ? 'Préparation…' : 'Télécharger les contacts (.vcf)'}</button>
        {n != null && <span className="t-ok" style={{ fontWeight: 600 }}>{n} contacts prêts. Importez le fichier sur contacts.google.com.</span>}
      </div>
    </Sheet>
  );
}

function GoogleSheets({ shop, toast, onClose }: any) {
  const [tok, setTok] = useState<string | null>(null); const [tab, setTab] = useState<'simple' | 'pro'>('pro');
  const get = useCallback(async (renew = false) => { const { data, error } = await sb().rpc('export_link', { p_shop: shop.id, p_renew: renew }); if (error) return toast(errText(error)); setTok(data); if (renew) toast('Nouveau lien créé : l’ancien ne marche plus'); }, [shop.id, toast]);
  useEffect(() => { get(); }, [get]);
  const base = typeof location !== 'undefined' ? location.origin : '';
  const f = (p: string) => '=IMPORTDATA("' + base + '/api/export?t=' + tok + '&p=' + p + '")';
  return (
    <Sheet title="Google Sheets en direct" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>Votre fichier clients dans Google Sheets, mis à jour tout seul. Il s’ouvre aussi dans l’appli Excel ou Google Sheets du téléphone.</p>
      <div className="chips2" style={{ margin: '10px 0' }}><button type="button" className={'btn sm' + (tab === 'pro' ? ' primary' : '')} onClick={() => setTab('pro')}>Version pro (couleurs, toutes les 5 min)</button><button type="button" className={'btn sm' + (tab === 'simple' ? ' primary' : '')} onClick={() => setTab('simple')}>Version simple (formule)</button></div>
      {!tok ? <p className="muted">Préparation du lien…</p> : tab === 'pro' ? <>
        <ol className="cf-steps"><li>Ouvrez <a href="https://sheets.new" target="_blank" rel="noopener">sheets.new</a> (nouvelle feuille Google).</li><li>Menu <b>Extensions → Apps Script</b>, effacez tout, collez le code ci-dessous, puis <b>Enregistrer</b>.</li><li>En haut, choisissez <b>installer</b> puis <b>Exécuter</b>, et acceptez les autorisations Google (une seule fois).</li><li>C’est fait : 5 onglets (Aujourd’hui, Cette semaine, Ce mois-ci, Mois dernier, Cette année) en couleurs, mis à jour toutes les 5 minutes. Menu <b>Zelvo → Actualiser</b> pour forcer.</li><li><b>Contacts Google (facultatif)</b> : à gauche, <b>Services +</b> → <b>People API</b> → Ajouter. Puis choisissez <b>installerContacts</b> et Exécuter. Vos clients arrivent dans vos contacts Google toutes les heures.</li></ol>
        <pre className="cf-code">{APPS_SCRIPT(base, tok, shop.name)}</pre>
        <button type="button" className="btn primary wide" onClick={() => copy(APPS_SCRIPT(base, tok, shop.name), toast, 'Code copié')}>Copier le code</button></>
        : <>
        <ol className="cf-steps"><li>Ouvrez <a href="https://sheets.new" target="_blank" rel="noopener">sheets.new</a>.</li><li>Dans la case A1, collez une des formules ci-dessous (un onglet par période si vous voulez).</li><li>Google Sheets la met à jour tout seul environ toutes les heures.</li></ol>
        {[['Aujourd’hui', 'today'], ['Cette semaine', 'week'], ['Ce mois-ci', 'month'], ['Cette année', 'year']].map(([l, p]) => <div key={p} className="cf-f"><span>{l}</span><code>{f(p)}</code><button type="button" className="btn sm" onClick={() => copy(f(p), toast, 'Formule copiée')}>Copier</button></div>)}</>}
      <p className="info-line t-warn" style={{ marginTop: 14 }}>Ce lien donne accès à vos clients : ne le partagez qu’avec des personnes de confiance. <button type="button" className="btn sm" onClick={() => get(true)}>Couper et créer un nouveau lien</button></p>
    </Sheet>
  );
}
