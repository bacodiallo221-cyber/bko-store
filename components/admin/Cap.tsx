'use client';
// Mon cap : objectifs et plan, pays à ouvrir, épargne, fêtes, idées et actualités.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { I } from '@/lib/icons';
import { sb } from '@/lib/supabase';
import { api as call } from '@/lib/veilleApi';
import { errText, num } from '@/lib/format';
import { BASE, METRIC, POTS, paceOf, ruleSum, split, type Goal, type Rule } from '@/lib/cap';
import { REGIONS, REPERES } from '@/lib/expansion';
import { COUNTRIES } from '@/lib/countries';
import { autoAmbiance, calendar, type Fete } from '@/lib/ambiances';
import { netOf, costsOf, packsOf, DEFAULT_CPA } from '@/lib/pricing';
import { loadCoach, type Coach } from './PriceCoach';
import { copy, Sheet } from './ui';
import StockPlan, { loadStock } from './StockPlan';
import ScalePlan from './ScalePlan';
import Insights from './Insights';
import { drawFete } from '@/lib/fete';

const F = (n: number) => num(Math.round(n)) + ' F';
const iso = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const dm = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const till = (s: string) => Math.round((+new Date(s + 'T00:00:00') - +new Date(iso() + 'T00:00:00')) / 864e5);
export const netFin = (f: any) => (f ? f.sales - f.goods - f.drivers - f.closers - f.ads_meta - f.expenses_total : 0);
const GO: Record<string, string> = { produits: 'products', pub: 'stats', equipe: 'team', veille: 'veille', marches: 'markets', finance: 'finance', studio: 'studio', reglages: 'settings', commandes: 'orders', epargne: 'cap:epargne' };
const NAME: Record<string, string> = { produits: 'Produits', pub: 'Pub', equipe: 'Équipe', veille: 'Veille', marches: 'Pays', finance: 'Bénéfices', studio: 'Studio', reglages: 'Réglages', commandes: 'Commandes', epargne: 'Épargne' };
type Plan = { kind: string; key: string; data: any; sources: { title: string; url: string }[]; created_at: string };
type P = { shop: any; toast: (m: string) => void };

const Out = ({ u, children }: { u?: string | null; children: React.ReactNode }) => (u ? <a href={u} target="_blank" rel="noopener noreferrer">{children}</a> : null);
const Sources = ({ p }: { p: Plan }) => <div className="cap-src">Mis à jour le {new Date(p.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, écrit par l’IA : à vérifier avant de payer.{p.sources?.length > 0 && <details><summary>{p.sources.length} source{p.sources.length > 1 ? 's' : ''}</summary>{p.sources.map((s) => <Out key={s.url} u={s.url}>{s.title || 'Source'}</Out>)}</details>}</div>;
function Ask({ busy, on, children, ai, soft }: { busy: string; on: () => void; children: React.ReactNode; ai: boolean; soft?: boolean }) {
  if (!ai) return <p className="muted cap-n">Ajoutez votre clé IA dans Veille produits pour lancer cette recherche.</p>;
  return <button type="button" className={'btn' + (soft ? '' : ' primary')} disabled={!!busy} onClick={on}>{busy || children}</button>;
}

export default function Cap({ shop, toast, onGo, onSaved }: P & { onGo: (t: string) => void; onSaved: () => void }) {
  const [v, setV] = useState('cap'); const [plans, setPlans] = useState<Plan[] | null>(null); const [ai, setAi] = useState(false); const [old, setOld] = useState(false); const [busy, setBusy] = useState<Record<string, boolean>>({});
  useEffect(() => { const s = sessionStorage.getItem('zv-cap'); if (s) { setV(s); sessionStorage.removeItem('zv-cap'); } }, []);
  const load = useCallback(async () => {
    const [p, g] = await Promise.all([sb().from('shop_plans').select('kind,key,data,sources,created_at').eq('shop_id', shop.id), sb().from('shop_integrations').select('gemini_key').eq('shop_id', shop.id).maybeSingle()]);
    if (p.error) return setOld(true); setPlans((p.data as Plan[]) || []); setAi(!!(g.data as any)?.gemini_key);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  const run = useCallback(async (kind: string, body: any = {}, quiet = false) => {
    setBusy((x) => ({ ...x, [kind]: true }));
    try { await call({ action: kind, shop: shop.id, ...body }, '/api/cap'); await load(); } catch (e: any) { if (!quiet) toast(e.message); }
    setBusy((x) => ({ ...x, [kind]: false }));
  }, [shop.id, load, toast]);
  // Une étape cochée est gardée dans le plan. On repart de la version affichée.
  const patch = useCallback(async (p: Plan, data: any) => { setPlans((l) => (l || []).map((x) => (x.kind === p.kind && x.key === p.key ? { ...x, data } : x))); const { error } = await sb().from('shop_plans').update({ data }).eq('shop_id', shop.id).eq('kind', p.kind).eq('key', p.key); if (error) { toast(errText(error)); load(); } }, [shop.id, toast, load]);
  if (old) return <p className="empty">Lancez d’abord le dernier script Supabase : il ajoute vos objectifs et votre épargne.</p>;
  if (!plans) return <div className="cp-skel" />;
  const get = (k: string, key = '') => plans.find((x) => x.kind === k && x.key === key); const go = (w: string) => { const t = GO[w]; if (t?.startsWith('cap:')) { setV(t.slice(4)); scrollTo({ top: 0 }); } else if (t) onGo(t); };
  const c = { shop, toast, ai, busy, run, get, patch, go, plans, onGo, onSaved, setV };
  return <div className="cap">
    <div className="cp-pills" role="tablist">{[['cap', 'Objectifs'], ['analyse', 'Analyses'], ['scale', 'Scaling'], ['stock', 'Stock'], ['pays', 'Pays'], ['epargne', 'Épargne'], ['fetes', 'Fêtes'], ['idees', 'Opportunités']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={v === k} className={v === k ? 'on' : ''} onClick={() => setV(k)}>{l}</button>)}</div>
    {v === 'cap' && <Goals {...c} />}{v === 'analyse' && <Insights shop={shop} />}{v === 'scale' && <ScalePlan shop={shop} onStock={() => { setV('stock'); scrollTo({ top: 0 }); }} />}{v === 'stock' && <StockPlan shop={shop} toast={toast} />}{v === 'pays' && <Countries {...c} />}{v === 'epargne' && <Savings {...c} />}{v === 'fetes' && <Events {...c} />}{v === 'idees' && <Ideas {...c} />}
  </div>;
}
type C = P & { ai: boolean; busy: Record<string, boolean>; run: (k: string, b?: any, q?: boolean) => Promise<void>; get: (k: string, key?: string) => Plan | undefined; patch: (p: Plan, d: any) => void; go: (w: string) => void; plans: Plan[]; onGo: (t: string) => void; onSaved: () => void; setV: (v: string) => void };

// ---------- Objectifs et plan ----------
export async function goalsNow(shopId: string) {
  const { data, error } = await sb().from('shop_goals').select('*').eq('shop_id', shopId).eq('status', 'actif').order('due_on').limit(6); if (error) return null;
  const list = (data || []) as Goal[]; const starts = [...new Set(list.filter((g) => ['net', 'ventes', 'livrees'].includes(g.metric)).map((g) => g.start_on))];
  const [r60, sv, ...fs] = await Promise.all([sb().rpc('shop_finance', { p_shop: shopId, p_from: plus(-59), p_to: iso() }), sb().from('shop_savings').select('pot,amount,created_at').eq('shop_id', shopId).in('pot', ['reserve', 'expansion']).limit(5000), ...starts.map((s) => sb().rpc('shop_finance', { p_shop: shopId, p_from: s, p_to: iso() }))]);
  const { data: db } = await sb().rpc('dashboard', { p_shop: shopId, p_from: plus(-59), p_to: iso() });
  const f: any = r60.data; const real = (f?.delivered || 0) >= 10; const by = Object.fromEntries(starts.map((s, i) => [s, fs[i].data]));
  const k = { avg: real ? netFin(f) / f.delivered : 7000, basket: real ? f.sales / f.delivered : 15000, close: db?.orders >= 20 ? db.delivered / db.orders : 0.6, cpa: real && f.ads_meta > 0 ? f.ads_meta / f.delivered : DEFAULT_CPA, real };
  const done: Record<string, number> = {}; list.forEach((g) => { const x: any = by[g.start_on]; done[g.id] = g.metric === 'net' ? netFin(x) : g.metric === 'ventes' ? x?.sales || 0 : g.metric === 'livrees' ? x?.delivered || 0 : g.metric === 'epargne' ? (sv.data || []).filter((m: any) => iso(new Date(m.created_at)) >= g.start_on).reduce((a: number, m: any) => a + m.amount, 0) : g.done; });
  return { list, done, k };
}
const STATE: Record<string, [string, string]> = { atteint: ['Objectif atteint', 'ok'], avance: ['En avance', 'ok'], rythme: ['Dans le rythme', 'ok'], retard: ['En retard', 'no'], fini: ['Date passée', 'no'] };
function Goals({ shop, toast, ai, busy, run, get, patch, go }: C) {
  const [d, setD] = useState<Awaited<ReturnType<typeof goalsNow>>>(); const [edit, setEdit] = useState<Partial<Goal> | null>(null); const s = get('strategie');
  const load = useCallback(async () => setD(await goalsNow(shop.id)), [shop.id]); useEffect(() => { load(); }, [load]);
  const make = useCallback((q = false) => d && run('strategie', { progress: d.done }, q), [d, run]);
  // Le plan se refait seul chaque semaine, à l'ouverture (un seul essai par jour).
  const asked = useRef(false);
  useEffect(() => { if (!ai || !d?.list.length || asked.current || !s || Date.now() - +new Date(s.created_at) < 7 * 864e5) return; asked.current = true; try { const k = 'zv-strat-' + shop.id; if (Date.now() - Number(localStorage.getItem(k) || 0) < 864e5) return; localStorage.setItem(k, String(Date.now())); } catch { /* stockage bloqué */ } make(true); }, [ai, d, s, make, shop.id]);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const x = new FormData(e.currentTarget); const n = (k: string) => Number(String(x.get(k) || '').replace(/\D/g, '')) || 0; const metric = String(x.get('metric')) as Goal['metric']; const due = String(x.get('due'));
    if (metric !== 'libre' && !n('target')) return toast('Indiquez le montant à atteindre.');
    const row = { title: String(x.get('title')).trim() || METRIC[metric][0], metric, target: metric === 'libre' ? n('target') || 100 : n('target'), due_on: due, ...(metric === 'libre' ? { done: n('done') } : {}) };
    const q = edit?.id ? sb().from('shop_goals').update(row).eq('id', edit.id) : sb().from('shop_goals').insert({ ...row, shop_id: shop.id, start_on: String(x.get('start') || iso()) });
    const { error } = await q; if (error) return toast(errText(error)); setEdit(null); toast('Objectif enregistré'); load();
  }
  async function close(status: string) { const { error } = await sb().from('shop_goals').update({ status }).eq('id', edit!.id!); if (error) return toast(errText(error)); setEdit(null); toast(status === 'atteint' ? 'Bravo, objectif atteint' : 'Objectif arrêté'); load(); }
  if (d === undefined) return <div className="cp-skel" />; const [m, setM] = [edit?.metric || 'net', (x: any) => setEdit({ ...edit, metric: x })];
  const steps = (s?.data.weeks || []).flatMap((w: any, i: number) => w.steps.map((_: any, j: number) => [i, j])); const dn = steps.filter(([i, j]: number[]) => s!.data.weeks[i].steps[j].ok).length;
  const week = s ? Math.min(s.data.weeks.length - 1, Math.max(0, Math.floor((Date.now() - +new Date(s.created_at)) / (7 * 864e5)))) : 0;
  return <>
    {!d?.list.length && <section className="cap-hero"><h2>Où voulez-vous être dans trois mois ?</h2><p>Choisissez un montant et une date. Zelvo calcule les ventes à faire chaque jour, puis écrit le plan.</p>
      <div className="cap-row">{([['Premier mois', 'net', 300000, 30], ['Trois mois', 'net', 1500000, 90], ['Fonds nouveau pays', 'epargne', 500000, 90]] as const).map(([t, k, n, j]) => <button key={t} type="button" onClick={() => setEdit({ title: t, metric: k, target: n, due_on: plus(j) })}><b>{F(n)}</b><span>{METRIC[k][0]}, {j} jours</span></button>)}</div></section>}
    {d?.list.map((g) => { const x = paceOf(g, d.done[g.id], d.k, iso()); const st = STATE[x.state]; const u = METRIC[g.metric][1]; const val = (n: number) => num(Math.round(n)) + (u ? ' ' + u : '');
      return <button key={g.id} type="button" className="cap-goal" onClick={() => setEdit(g)}><span className="cap-gt"><b>{g.title}</b><em className={st[1]}>{st[0]}</em></span>
        <span className="cap-v"><b>{val(d.done[g.id])}</b> sur {val(g.target)}</span><span className="cap-bar"><i style={{ width: x.pct + '%' }} /></span>
        <span className="cap-m">{x.state === 'atteint' ? 'Touchez pour le ranger et viser plus haut.' : x.state === 'fini' ? 'Touchez pour changer la date ou l’arrêter.' : x.sales ? <>Encore {x.days} jour{x.days > 1 ? 's' : ''} : <b>{x.sales} colis livré{x.sales > 1 ? 's' : ''} par jour</b>, soit environ {x.orders} commande{x.orders! > 1 ? 's' : ''} et {F(x.ads!)} de pub.</> : <>Avant le {dm(g.due_on)}, encore {x.days} jours.</>}</span></button>; })}
    {!!d?.list.length && <><div className="cap-act"><button type="button" className="btn" onClick={() => setEdit({ metric: 'net', due_on: plus(90) })}>Ajouter un objectif</button><Ask ai={ai} soft={!!s} busy={busy.strategie ? 'Analyse en cours, une minute…' : ''} on={() => make()}>{s ? 'Refaire le plan' : 'Écrire mon plan'}</Ask></div>
      {!d.k.real && <p className="muted cap-n">Moins de 10 colis livrés : le calcul part de 7 000 F gagnés par colis. Il passera à vos vrais chiffres tout seul.</p>}</>}
    {s && <section className="cap-plan"><h2>Votre plan</h2><p className="cap-lead">{s.data.diagnostic}</p>{s.data.realiste !== 'oui' && <p className="cap-warn">{s.data.realiste === 'non' ? 'Objectif trop haut avec les chiffres actuels : visez d’abord l’étape du plan.' : 'Objectif serré : chaque semaine compte.'}</p>}
      <ul className="cap-lev">{s.data.levers.map((l: any) => <li key={l.title}><b>{l.title}</b><span>{l.why}</span><span>{l.how}</span></li>)}</ul>
      <div className="cap-prog"><span>{dn} étape{dn > 1 ? 's' : ''} faite{dn > 1 ? 's' : ''} sur {steps.length}</span><span className="cap-bar"><i style={{ width: (steps.length ? (dn / steps.length) * 100 : 0) + '%' }} /></span></div>
      {s.data.weeks.map((w: any, i: number) => <details key={i} open={i === week} className="cap-week"><summary><b>Semaine {i + 1}</b><span>{w.focus}</span></summary>{w.steps.map((x: any, j: number) => <div key={j} className={'cap-st' + (x.ok ? ' ok' : '')}><label><input type="checkbox" checked={!!x.ok} onChange={() => { const n = JSON.parse(JSON.stringify(s.data)); n.weeks[i].steps[j].ok = !x.ok; patch(s, n); }} /><span>{x.t}</span></label>{x.where && <button type="button" onClick={() => go(x.where)}>{NAME[x.where]}</button>}</div>)}</details>)}
      {s.data.mid.length > 0 && <><h3>Ensuite, dans les 3 à 6 mois</h3><ol className="cap-ol">{s.data.mid.map((x: string) => <li key={x}>{x}</li>)}</ol></>}
      {s.data.stop && <p className="cap-stop"><b>À surveiller.</b> {s.data.stop}</p>}<Sources p={s} /></section>}
    {edit && <Sheet title={edit.id ? 'Modifier l’objectif' : 'Nouvel objectif'} onClose={() => setEdit(null)}><form onSubmit={save}>
      <div className="field"><label htmlFor="cg-m">Je veux suivre</label><select id="cg-m" name="metric" value={m} onChange={(e) => setM(e.target.value)}>{Object.entries(METRIC).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor="cg-t">Nom</label><input id="cg-t" name="title" maxLength={120} defaultValue={edit.title || ''} placeholder={METRIC[m][0]} required={m === 'libre'} minLength={2} /></div>
      <div className="two"><div className="field"><label htmlFor="cg-n">À atteindre{METRIC[m][1] && ' (' + METRIC[m][1] + ')'}</label><input id="cg-n" name="target" inputMode="numeric" defaultValue={edit.target || ''} placeholder={m === 'libre' ? '100' : '1 000 000'} /></div>
        {m === 'libre' ? <div className="field"><label htmlFor="cg-f">Déjà fait</label><input id="cg-f" name="done" inputMode="numeric" defaultValue={edit.done || 0} /></div> : <div className="field"><label htmlFor="cg-s">Compter depuis</label><input id="cg-s" name="start" type="date" disabled={!!edit.id} defaultValue={edit.start_on || iso()} max={iso()} /></div>}</div>
      <div className="field"><label htmlFor="cg-d">Avant le</label><input id="cg-d" name="due" type="date" required min={edit.id ? edit.start_on : iso()} defaultValue={edit.due_on} /></div>
      <button className="btn primary wide">Enregistrer</button>{edit.id && <div className="cap-act"><button type="button" className="btn" onClick={() => close('atteint')}>Atteint, le ranger</button><button type="button" className="btn" onClick={() => close('arrete')}>Arrêter</button></div>}</form></Sheet>}
  </>;
}

// ---------- Pays ----------
const Dots = ({ n, l }: { n: number | null; l: string }) => (n ? <span className="cap-dots">{l}<i aria-label={n + ' sur 5'}>{[1, 2, 3, 4, 5].map((x) => <u key={x} className={x <= n ? 'on' : ''} />)}</i></span> : null);
function Countries({ ai, busy, run, get, patch, plans, onGo, toast }: C) {
  const [reg, setReg] = useState(REGIONS[0]); const [open, setOpen] = useState<string | null>(null); const [other, setOther] = useState(''); const cmp = get('pays', reg); const made = plans.filter((p) => p.kind === 'plan'); const [target, setTarget] = useState('');
  const want = (c: string) => { setTarget(c); setOpen(c); if (!get('plan', c)) run('plan', { country: c }); };
  const pl = open ? get('plan', open) : null; const rep = open ? REPERES.find((r) => r.name === open) : null;
  if (open) return <section className="cap-plan"><button type="button" className="cap-back" onClick={() => setOpen(null)}>Tous les pays</button><h2>{rep ? rep.flag + ' ' : ''}{open}</h2>
    {rep && <><p className="cap-lead">{rep.lead}</p><dl className="cap-dl">{rep.facts.map(([k, v, u]) => <div key={k}><dt>{k}</dt><dd>{v} <Out u={u}>source</Out></dd></div>)}</dl>
      {rep.partners.length > 0 && <><h3>À appeler d’abord</h3><ul className="cap-li">{rep.partners.map(([n, w, u]) => <li key={n}><b>{n}</b><span>{w}</span><Out u={u}>Voir la page</Out></li>)}</ul></>}<h3>Pour commencer</h3><ol className="cap-ol">{rep.first.map((x) => <li key={x}>{x}</li>)}</ol></>}
    {!pl && <><h3>Plan complet</h3><p className="muted">Livreurs, transitaires, produits, budget et étapes, cherchés sur le web pour vous.</p><Ask ai={ai} busy={busy.plan ? 'Recherche ' + (target || open) + ', une minute…' : ''} on={() => want(open)}>Préparer le plan</Ask></>}
    {pl && <><h3>Plan de test</h3><p>{pl.data.summary}</p>{pl.data.steps.map((x: any, i: number) => <div key={i} className={'cap-st' + (x.ok ? ' ok' : '')}><label><input type="checkbox" checked={!!x.ok} onChange={() => { const n = JSON.parse(JSON.stringify(pl.data)); n.steps[i].ok = !x.ok; patch(pl, n); }} /><span>{x.t}{x.when && <small>{x.when}</small>}</span></label></div>)}
      {pl.data.partners.length > 0 && <><h3>Partenaires trouvés</h3><ul className="cap-li">{pl.data.partners.map((x: any) => <li key={x.name}><b>{x.name}</b><em className={x.ok ? 'ok' : 'no'}>{x.ok ? 'Page vérifiée' : 'À vérifier'}</em><span>{[x.role, x.city].filter(Boolean).join(', ')}. {x.what}</span><span className="cap-lk">{x.phone && <a href={'tel:' + x.phone.replace(/\s/g, '')}>{x.phone}</a>}<Out u={x.website}>Site</Out><Out u={x.source}>Source</Out></span></li>)}</ul></>}
      {pl.data.ask.length > 0 && <><h3>À demander au livreur</h3><ol className="cap-ol">{pl.data.ask.map((x: string) => <li key={x}>{x}</li>)}</ol><button type="button" className="btn" onClick={() => copy('Bonjour, je vends en ligne avec paiement à la livraison et je cherche un partenaire (' + open + ').\n' + pl.data.ask.map((x: string, i: number) => i + 1 + '. ' + x).join('\n'), toast, 'Questions copiées')}>Copier les questions</button></>}
      {pl.data.products.length > 0 && <><h3>Produits à essayer</h3><ul className="cap-li">{pl.data.products.map((x: any) => <li key={x.name}><b>{x.name}</b>{x.sell && <em>vers {F(x.sell)}</em>}<span>{x.why}</span></li>)}</ul></>}
      {pl.data.budget.length > 0 && <><h3>Budget estimé</h3><dl className="cap-dl">{pl.data.budget.map((x: any) => <div key={x.t}><dt>{x.t}</dt><dd>{x.fcfa != null ? F(x.fcfa) : 'à demander'}</dd></div>)}<div className="tot"><dt>Total</dt><dd>{F(pl.data.total)}</dd></div></dl></>}
      {pl.data.legal.length > 0 && <><h3>À vérifier avant</h3><ul className="cap-ol">{pl.data.legal.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
      {(pl.data.go || pl.data.stop) && <p className="cap-stop">{pl.data.go && <><b>On agrandit si</b> {pl.data.go} </>}{pl.data.stop && <><b>On arrête si</b> {pl.data.stop}</>}</p>}<Sources p={pl} />
      <div className="cap-act"><button type="button" className="btn primary" onClick={() => onGo('markets')}>Ouvrir ce pays dans Zelvo</button><Ask ai={ai} soft busy={busy.plan ? 'Recherche en cours…' : ''} on={() => { setTarget(open); run('plan', { country: open }); }}>Refaire la recherche</Ask></div></>}
  </section>;
  return <>
    <section className="cap-hero"><h2>Le prochain pays</h2><p>Commencez par un voisin qui partage votre monnaie, testez un seul produit, puis agrandissez.</p></section>
    <div className="cap-ctry">{REPERES.map((r) => <button key={r.code} type="button" onClick={() => setOpen(r.name)}><span className="fl">{r.flag}</span><b>{r.name}</b><span>{r.lead}</span><em>{r.money === 'FCFA' ? 'Même monnaie' : r.money}</em>{get('plan', r.name) && <em className="ok">Plan prêt</em>}</button>)}</div>
    {made.filter((p) => !REPERES.some((r) => r.name === p.key)).length > 0 && <div className="cap-act">{made.filter((p) => !REPERES.some((r) => r.name === p.key)).map((p) => <button key={p.key} type="button" className="btn" onClick={() => setOpen(p.key)}>Plan {p.key}</button>)}</div>}
    <h2 className="cap-h">Voir plus loin</h2><div className="cap-form"><label className="sr" htmlFor="cp-r">Zone</label><select id="cp-r" value={reg} onChange={(e) => setReg(e.target.value)}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select><Ask ai={ai} soft={!!cmp} busy={busy.pays ? 'Comparaison, une minute…' : ''} on={() => run('pays', { region: reg })}>{cmp ? 'Comparer à nouveau' : 'Comparer les pays'}</Ask></div>
    {cmp && <section className="cap-plan"><p className="cap-lead">{cmp.data.advice}</p><ul className="cap-li">{cmp.data.countries.map((x: any) => <li key={x.name}><b>{x.name}</b><Dots n={x.ease} l="Facilité" /><Dots n={x.profit} l="Rentabilité" /><span>{x.why}</span><span>{x.delivery}</span><span>{x.money}</span>{x.products.length > 0 && <span>À essayer : {x.products.join(', ')}.</span>}<span className="cap-r">Risque : {x.risk}</span><span className="cap-lk"><button type="button" onClick={() => want(x.name)}>Préparer le plan</button><Out u={x.url}>Source</Out></span></li>)}</ul><p className="muted">Les notes sont l’avis de l’IA, pas une mesure.</p><Sources p={cmp} /></section>}
    <h2 className="cap-h">Un pays précis</h2><div className="cap-form"><label className="sr" htmlFor="cp-o">Pays</label><input id="cp-o" list="cp-ol" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Gabon, Maroc, France…" maxLength={40} /><datalist id="cp-ol">{COUNTRIES.map((c) => <option key={c.code} value={c.name} />)}</datalist><button type="button" className="btn" disabled={other.trim().length < 3} onClick={() => setOpen(other.trim())}>Voir</button></div>
  </>;
}

// ---------- Épargne ----------
function Savings({ shop, toast, plans, onSaved }: C) {
  const [rule, setRule] = useState<Rule>({ ...BASE, ...(shop.save_rule || {}) }); const [mv, setMv] = useState<any[] | null>(null); const [fin, setFin] = useState<any>(null); const [last, setLast] = useState(false); const [edit, setEdit] = useState(false); const [out, setOut] = useState(false); const [f30, setF30] = useState<any>(null); const [busy, setBusy] = useState(false);
  const d0 = new Date(); const a = new Date(d0.getFullYear(), d0.getMonth() - (last ? 1 : 0), 1); const m0 = iso(a); const m1 = last ? iso(new Date(d0.getFullYear(), d0.getMonth(), 0)) : iso();
  const load = useCallback(async () => { const [x, y, z] = await Promise.all([sb().from('shop_savings').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(5000), sb().rpc('shop_finance', { p_shop: shop.id, p_from: m0, p_to: m1 }), sb().rpc('shop_finance', { p_shop: shop.id, p_from: plus(-29), p_to: iso() })]); if (x.error || y.error) return toast(errText(x.error || y.error)); setMv(x.data || []); setFin(y.data); setF30(z.data); }, [shop.id, m0, m1, toast]);
  useEffect(() => { load(); }, [load]); if (!mv || !fin) return <div className="cp-skel" />;
  const net = netFin(fin); const already = mv.filter((x) => x.month === m0).reduce((s, x) => s + x.amount, 0); const rest = Math.max(0, net - already); const cut = split(rest, rule); const bal = (k: string) => mv.filter((x) => x.pot === k).reduce((s, x) => s + x.amount, 0); const mn = a.toLocaleDateString('fr-FR', { month: 'long' });
  const need = f30 ? 3 * (f30.expenses_total + f30.ads_meta) : 0; const fund = plans.filter((p) => p.kind === 'plan' && p.data.total > 0).sort((p, q) => p.data.total - q.data.total)[0]; const goalOf = (k: string): [number, string] | null => (k === 'reserve' && need > 0 ? [need, 'trois mois de dépenses'] : k === 'expansion' && fund ? [fund.data.total, 'test ' + fund.key] : null);
  async function put() { setBusy(true); const rows = POTS.map(([k]) => ({ shop_id: shop.id, pot: k, amount: cut[k], month: m0, note: 'Bénéfice de ' + mn })).filter((x) => x.amount > 0); const { error } = await sb().from('shop_savings').insert(rows); setBusy(false); if (error) return toast(errText(error)); toast(F(rest) + ' répartis'); load(); }
  async function take(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); const x = new FormData(e.currentTarget); const n = Number(String(x.get('n')).replace(/\D/g, '')); const pot = String(x.get('pot')); const s = x.get('way') === 'in' ? 1 : -1; if (!n) return toast('Indiquez un montant.'); if (s < 0 && n > bal(pot)) return toast('Il n’y a que ' + F(bal(pot)) + ' dans ce pot.'); const { error } = await sb().from('shop_savings').insert({ shop_id: shop.id, pot, amount: s * n, note: String(x.get('note') || '').trim() || null }); if (error) return toast(errText(error)); setOut(false); toast('Enregistré'); load(); }
  async function saveRule() { if (ruleSum(rule) !== 100) return toast('Le total doit faire 100 %.'); const { error } = await sb().from('shops').update({ save_rule: rule }).eq('id', shop.id); if (error) return toast(errText(error)); setEdit(false); toast('Répartition enregistrée'); onSaved(); }
  return <>
    <section className="cap-hero"><div className="cap-sw"><button type="button" aria-pressed={!last} onClick={() => setLast(false)}>Ce mois</button><button type="button" aria-pressed={last} onClick={() => setLast(true)}>Mois dernier</button></div>
      <p>À répartir, bénéfice de {mn} après toutes les dépenses</p><b className="cap-big">{F(rest)}</b>{already > 0 && <p>{F(already)} déjà répartis ce mois-là.</p>}
      {net <= 0 ? <p>Pas encore de bénéfice à répartir. Notez bien toutes vos dépenses dans « Bénéfices et dépenses ».</p> : rest > 0 && <><div className="cap-cut">{POTS.map(([k, l]) => <span key={k}><small>{l}, {rule[k]} %</small><b>{F(cut[k])}</b></span>)}</div><button type="button" className="btn cap-gold" disabled={busy || ruleSum(rule) !== 100} onClick={put}>{busy ? 'Enregistrement…' : 'C’est mis de côté'}</button><p className="cap-fine">Déplacez l’argent vous-même (compte séparé, Wave, Orange Money), puis touchez ce bouton : Zelvo tient les comptes, il ne touche pas à votre argent.</p></>}</section>
    <div className="cap-pots">{POTS.map(([k, l, t]) => { const g = goalOf(k); const b = bal(k); return <div key={k}><span>{l}</span><b>{F(b)}</b><small>{t}</small>{g && <><span className="cap-bar"><i style={{ width: Math.max(0, Math.min(100, (b / g[0]) * 100)) + '%' }} /></span><small>Cible {F(g[0])}, {g[1]}</small></>}</div>; })}</div>
    <div className="cap-act"><button type="button" className="btn" onClick={() => setOut(true)}>Ajouter ou retirer</button><button type="button" className="btn" onClick={() => setEdit(!edit)}>Changer la répartition</button></div>
    {edit && <div className="panel cap-rule">{POTS.map(([k, l]) => <label key={k}><span>{l}</span><input type="range" min={0} max={100} step={5} value={rule[k]} onChange={(e) => setRule({ ...rule, [k]: Number(e.target.value) })} /><b>{rule[k]} %</b></label>)}<div className="cap-act"><span className={ruleSum(rule) === 100 ? 'muted' : 'err'}>Total {ruleSum(rule)} %</span><button type="button" className="btn primary" onClick={saveRule}>Enregistrer</button></div></div>}
    {mv.length > 0 && <details className="cap-week"><summary><b>Mouvements</b><span>{mv.length}</span></summary><dl className="cap-dl">{mv.slice(0, 40).map((x) => <div key={x.id}><dt>{POTS.find((p) => p[0] === x.pot)?.[1]}<small>{x.note || dm(iso(new Date(x.created_at)))}</small></dt><dd>{x.amount > 0 ? '+ ' : '− '}{F(Math.abs(x.amount))}</dd></div>)}</dl></details>}
    {out && <Sheet title="Ajouter ou retirer" onClose={() => setOut(false)}><form onSubmit={take}><div className="two"><div className="field"><label htmlFor="sv-w">Mouvement</label><select id="sv-w" name="way"><option value="out">Je retire</option><option value="in">J’ajoute</option></select></div><div className="field"><label htmlFor="sv-p">Pot</label><select id="sv-p" name="pot">{POTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div></div><div className="field"><label htmlFor="sv-n">Montant (F)</label><input id="sv-n" name="n" inputMode="numeric" required /></div><div className="field"><label htmlFor="sv-t">Pour quoi</label><input id="sv-t" name="note" maxLength={160} placeholder="Stock de 30 pièces" /></div><button className="btn primary wide">Enregistrer</button></form></Sheet>}
  </>;
}

// ---------- Fêtes ----------
function Events({ shop, toast, ai, busy, run, get, onSaved, onGo }: C) {
  const list = useMemo(() => calendar(iso()).slice(0, 7), []); const [co, setCo] = useState<Coach | null>(null); const [sel, setSel] = useState<Fete | null>(null); const auto = !!shop.occasion_auto; const now = autoAmbiance(iso()); const live = shop.banner && shop.banner.until >= iso();
  useEffect(() => { loadCoach(shop.id).then(setCo); }, [shop.id]);
  async function up(row: any, m: string) { const { error } = await sb().from('shops').update(row).eq('id', shop.id); if (error) { toast(errText(error)); return false; } toast(m); onSaved(); return true; }
  return <>
    <div className="panel cap-auto"><div><b>Changer la boutique toute seule</b><span className="muted">{auto ? (shop.occasion ? 'Une ambiance choisie à la main passe avant.' : now ? '« ' + now.name + ' » est en ligne.' : 'Prochain changement : ' + list[0].a.name + ', le ' + dm(list[0].from) + '.') : 'Couleurs, accueil et bandeau suivent le calendrier.'}</span></div><button type="button" role="switch" aria-checked={auto} aria-label="Ambiance automatique" className="cap-tg" onClick={() => up({ occasion_auto: !auto }, auto ? 'Ambiance automatique arrêtée' : 'La boutique suivra le calendrier')} /></div>
    {live && <div className="cap-act"><span>Affiche en ligne jusqu’au {dm(shop.banner.until)}.</span><button type="button" className="btn" onClick={() => up({ banner: null }, 'Affiche retirée')}>La retirer</button></div>}
    <div className="cap-ev">{list.map((x) => { const n = till(x.day); const on = x.from <= iso(); const p = get('evenement', x.a.name + ' ' + x.day.slice(0, 4)); return <button key={x.a.id + x.day} type="button" style={{ background: `radial-gradient(90% 90% at 100% 0,${x.a.night2},transparent),${x.a.night}`, ['--g' as any]: x.a.gold }} onClick={() => setSel(x)}><small>{n > 0 ? 'dans ' + n + ' jour' + (n > 1 ? 's' : '') : on ? 'en ce moment' : ''}</small><b>{x.a.name}</b><span>{x.estimate ? 'vers le ' : ''}{dm(x.day)}</span><em>{p ? 'Produits trouvés' : on ? 'Lancer la campagne' : n <= 45 ? 'À préparer maintenant' : 'Préparer'}</em></button>; })}</div>
    <p className="muted cap-n">Ramadan, Korité et Tabaski dépendent de la lune : dates à un jour près.</p>
    {sel && <Campaign f={sel} shop={shop} co={co} toast={toast} ai={ai} busy={!!busy.evenement} run={run} plan={get('evenement', sel.a.name + ' ' + sel.day.slice(0, 4))} up={up} onClose={() => setSel(null)} onGo={onGo} />}
  </>;
}
function Campaign({ f, shop, co, toast, ai, busy, run, plan, up, onClose, onGo }: P & { f: Fete; co: Coach | null; ai: boolean; busy: boolean; run: C['run']; plan?: Plan; up: (r: any, m: string) => Promise<boolean>; onClose: () => void; onGo: (t: string) => void }) {
  const prods = (co?.facts.products || []).filter((p) => p.active && p.stock > 0); const [id, setId] = useState(''); const p = prods.find((x) => x.id === id) || prods[0]; const [title, setTitle] = useState(f.a.title); const [pack, setPack] = useState(false); const [fmt, setFmt] = useState('4:5'); const cv = useRef<HTMLCanvasElement>(null); const [ready, setReady] = useState(true); const [busy2, setB2] = useState(false);
  const c = p && co ? costsOf(co.facts, p, co.cpa) : null; const packs = p && p.cost > 0 && c ? packsOf(p.price, p.cost, c, co!.facts.min_net, true) : []; const cur = p?.packs.find((x) => x.q === 2); const two = pack && packs[0]?.q === 2 ? packs[0].price : cur?.price;
  const offer = two ? '2 pièces à ' + F(two) + (pack || cur?.free ? ', livraison offerte' : '') : undefined;
  useEffect(() => { if (!p || !cv.current) return; let on = true; const t = setTimeout(async () => { const tmp = document.createElement('canvas'); await drawFete(tmp, fmt, { a: f.a, title, name: p.name, price: num(p.price) + ' FCFA', offer, img: p.image || '', shop: shop.name }); if (!on || !cv.current) return; cv.current.width = tmp.width; cv.current.height = tmp.height; cv.current.getContext('2d')!.drawImage(tmp, 0, 0); }, 250); return () => { on = false; clearTimeout(t); }; }, [p, fmt, title, offer, f, shop.name]);
  function dl() { try { cv.current!.toBlob((b) => { if (!b) return toast('Affiche impossible à enregistrer.'); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = 'affiche-' + f.a.id + '.jpg'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }, 'image/jpeg', 0.93); } catch { setReady(false); toast('Cette photo bloque l’enregistrement : remettez-la dans Produits.'); } }
  async function launch() {
    if (!p) return; setB2(true);
    if (pack && packs.length) { const d = await sb().from('product_offers').delete().eq('product_id', p.id).in('quantity', [2, 3]); const o = d.error ? d : await sb().from('product_offers').insert(packs.map((k, i) => ({ product_id: p.id, quantity: k.q, bundle_price: k.price, free_shipping: true, highlight: i === 0 }))); if (o.error) { setB2(false); return toast(errText(o.error)); } }
    const ok = await up({ occasion: f.a.id, occasion_until: f.to, banner: { title: title.trim() || f.a.title, product_id: p.id, until: f.to } }, 'Campagne « ' + f.a.name + ' » en ligne'); setB2(false); if (ok) onClose();
  }
  const soon = till(f.day) > 45;
  return <Sheet title={f.a.name} wide onClose={onClose}><div className="cap-camp">
    {p ? <div className="cap-two"><div><canvas ref={cv} className="cap-cv" aria-label={'Affiche ' + f.a.name} /><div className="cap-act">{['4:5', '9:16', '1:1'].map((x) => <button key={x} type="button" className={'btn sm' + (fmt === x ? ' primary' : '')} aria-pressed={fmt === x} onClick={() => setFmt(x)}>{x === '4:5' ? 'Facebook' : x === '9:16' ? 'TikTok' : 'Carré'}</button>)}<button type="button" className="btn sm" disabled={!ready} onClick={dl}>Télécharger</button></div></div>
      <div><div className="field"><label htmlFor="ev-p">Produit mis en avant</label><select id="ev-p" value={p.id} onChange={(e) => { setId(e.target.value); setPack(false); }}>{prods.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div className="field"><label htmlFor="ev-t">Phrase de l’affiche</label><input id="ev-t" maxLength={70} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        {packs.length > 0 ? <label className="cap-ck"><input type="checkbox" checked={pack} onChange={(e) => setPack(e.target.checked)} /><span><b>Offre pack, livraison offerte</b>{packs.map((k) => <span key={k.q}>{k.q} pièces à {F(k.price)} : le client gagne {F(k.save)}, il vous reste environ {F(k.net)}.</span>)}<span className="muted">Remplace vos packs actuels et reste après la fête.</span></span></label>
          : <p className="muted">{p.cost > 0 && c ? 'Marge trop petite pour un pack : une seule pièce laisse ' + F(netOf(p.price, p.cost, 1, c)) + '.' : 'Ajoutez le prix d’achat du produit pour calculer une offre rentable.'}</p>}
        <button type="button" className="btn primary wide" disabled={busy2} onClick={launch}>{busy2 ? 'Mise en ligne…' : 'Mettre en ligne maintenant'}</button><p className="muted">Couleurs, accueil, bandeau et affiche jusqu’au {dm(f.to)}, puis tout revient seul.{soon ? ' C’est encore tôt : préparez surtout le stock.' : ''}</p></div></div>
      : <p className="empty">Ajoutez un produit en stock pour créer l’affiche.</p>}
    <h3>Produits qui partent à cette période</h3>{!plan ? <Ask ai={ai} busy={busy ? 'Recherche, une minute…' : ''} on={() => run('evenement', { name: f.a.name, date: f.day, country: 'Mali' })}>Trouver les produits et les vidéos</Ask>
      : <><p className="cap-lead">{plan.data.when}</p><ul className="cap-li">{plan.data.products.map((x: any) => <li key={x.name}><b>{x.name}</b>{x.sell && <em>vers {F(x.sell)}</em>}<span>{x.why}</span><span>Achat : {x.buy}</span><span className="cap-q">« {x.hook} »</span><Out u={x.url}>Source</Out></li>)}</ul>{plan.data.offer && <p className="cap-stop"><b>Offre.</b> {plan.data.offer}</p>}{plan.data.videos.length > 0 && <><h3>Vidéos à tourner</h3><ul className="cap-li">{plan.data.videos.map((x: any) => <li key={x.title}><b>{x.title}</b><span>{x.shots}</span></li>)}</ul></>}{plan.data.avoid && <p className="cap-warn">{plan.data.avoid}</p>}<Sources p={plan} /><div className="cap-act"><button type="button" className="btn" onClick={() => onGo('veille')}>Analyser un de ces produits</button><Ask ai={ai} soft busy={busy ? 'Recherche…' : ''} on={() => run('evenement', { name: f.a.name, date: f.day, country: 'Mali' })}>Refaire</Ask></div></>}
  </div></Sheet>;
}

// ---------- Opportunités ----------
function Ideas({ shop, ai, busy, run, get }: C) {
  const n = get('actus'), i = get('projets'); const [b, setB] = useState(String(i?.data.budget || 200000)); const [z, setZ] = useState(i?.data.zone || 'Mali'); const asked = useRef(false);
  useEffect(() => { if (!ai || !n || asked.current || Date.now() - +new Date(n.created_at) < 3 * 864e5) return; asked.current = true; try { const k = 'zv-actu-' + shop.id; if (Date.now() - Number(localStorage.getItem(k) || 0) < 864e5) return; localStorage.setItem(k, String(Date.now())); } catch { /* stockage bloqué */ } run('actus', {}, true); }, [ai, n, run, shop.id]);
  return <>
    <section className="cap-plan"><h2>Ce qui bouge</h2>{!n && <p className="muted">Commerce en ligne, mobile money, douane, TikTok, financements pour jeunes entrepreneurs : seulement des faits avec leur lien.</p>}
      {n && <>{n.data.news.length === 0 && <p className="muted">Rien de solide ces deux dernières semaines.</p>}<ul className="cap-li">{n.data.news.map((x: any) => <li key={x.title}><b>{x.title}</b>{x.date && <em>{dm(x.date)}</em>}<span>{x.what}</span><span className="cap-r">{x.you}</span><Out u={x.url}>{x.ok ? 'Lire l’article' : 'Lien à vérifier'}</Out></li>)}</ul>
        {n.data.chances.length > 0 && <><h3>Encore ouvert</h3><ul className="cap-li">{n.data.chances.map((x: any) => <li key={x.name}><b>{x.name}</b><em>{x.until ? 'avant le ' + dm(x.until) : 'date à vérifier'}</em><span>{x.for}</span><Out u={x.url}>Page officielle</Out></li>)}</ul></>}
        {n.data.learn && <><h3>À apprendre cette semaine : {n.data.learn.skill}</h3><p>{n.data.learn.why}</p><ol className="cap-ol">{n.data.learn.how.map((x: string) => <li key={x}>{x}</li>)}</ol></>}<Sources p={n} /></>}
      <Ask ai={ai} soft={!!n} busy={busy.actus ? 'Lecture des actualités…' : ''} on={() => run('actus')}>{n ? 'Actualiser' : 'Chercher les actualités'}</Ask></section>
    <section className="cap-plan"><h2>D’autres activités à étudier</h2><p className="muted">Des pistes pour vos propres recherches, pas des conseils de placement. N’engagez que l’argent du pot Expansion.</p>
      <div className="cap-form"><label className="sr" htmlFor="id-b">Budget</label><input id="id-b" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} placeholder="Budget en F" /><label className="sr" htmlFor="id-z">Lieu</label><input id="id-z" value={z} onChange={(e) => setZ(e.target.value)} maxLength={40} placeholder="Pays" /><Ask ai={ai} soft={!!i} busy={busy.projets ? 'Recherche, une minute…' : ''} on={() => run('projets', { budget: b, zone: z })}>{i ? 'Chercher encore' : 'Chercher des pistes'}</Ask></div>
      {i && <><ul className="cap-li">{i.data.ideas.map((x: any) => <li key={x.name}><b>{x.name}</b><em>{x.start}</em><span>{x.why}</span><span>{x.earn}</span><span><b>Premier test.</b> {x.first}</span><span className="cap-r">Risque : {x.risk}</span>{x.check.length > 0 && <details><summary>À vérifier avant de payer</summary><ol className="cap-ol">{x.check.map((y: string) => <li key={y}>{y}</li>)}</ol></details>}<Out u={x.url}>Source</Out></li>)}</ul><Sources p={i} /></>}</section>
  </>;
}

// ---------- Rappel sur l'Accueil ----------
export function CapCard({ shop, onGo }: { shop: any; onGo: (t: string) => void }) {
  const [d, setD] = useState<Awaited<ReturnType<typeof goalsNow>>>(); const [s, setS] = useState<Plan | null>(null); const [bad, setBad] = useState<string | null>(null);
  useEffect(() => { loadStock(shop.id).then((x) => { const l = (x?.rows || []).filter((r) => r.state === 'ecouler' || r.state === 'racheter'); if (l.length) setBad((l[0].state === 'ecouler' ? 'Écouler ' : 'Racheter ') + l[0].p.name + (l.length > 1 ? ' et ' + (l.length - 1) + ' autre' + (l.length > 2 ? 's' : '') : '')); }).catch(() => {}); goalsNow(shop.id).then(setD).catch(() => setD(null)); sb().from('shop_plans').select('kind,key,data,sources,created_at').eq('shop_id', shop.id).eq('kind', 'strategie').maybeSingle().then(({ data }) => setS(data as any)); }, [shop.id]);
  if (!d) return null; const open = (v: string) => { try { sessionStorage.setItem('zv-cap', v); } catch { /* stockage bloqué */ } onGo('cap'); };
  const g = d.list[0]; const x = g && paceOf(g, d.done[g.id], d.k, iso()); const next = (s?.data?.weeks || []).flatMap((w: any) => w.steps).find((y: any) => !y.ok); const ev = calendar(iso()).find((e) => till(e.day) >= 0 && till(e.day) <= 45 && shop.occasion !== e.a.id);
  return <section className="cap-card">{g ? <button type="button" onClick={() => open('cap')}><small>{g.title}, {x!.pct} %</small><b>{next ? next.t : x!.sales ? x!.sales + ' colis à livrer par jour pour y arriver' : STATE[x!.state][0]}</b><span className="cap-bar"><i style={{ width: x!.pct + '%' }} /></span></button> : <button type="button" onClick={() => open('cap')}><small>Mon cap</small><b>Fixer un objectif et recevoir le plan pour l’atteindre</b></button>}
    {bad && <button type="button" onClick={() => open('stock')}><small>Stock</small><b>{bad}</b></button>}
    {ev && <button type="button" onClick={() => open('fetes')}><small>{ev.a.name}, {till(ev.day) ? 'dans ' + till(ev.day) + ' jour' + (till(ev.day) > 1 ? 's' : '') : 'aujourd’hui'}</small><b>Préparer l’affiche et l’offre</b></button>}</section>;
}
