'use client';
// Scaling : à quelle étape est chaque produit, jusqu'où monter la pub, et la méthode selon son prix.
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num } from '@/lib/format';
import { netOf, packsOf } from '@/lib/pricing';
import { guardOf } from '@/lib/insights';
import { LEVERS, PLAYS, RULES, TICKETS, ladder, limitsOf, stageOf, ticketOf, type Stage, type Ticket } from '@/lib/scale';
import { verdictOf } from './PriceCoach';
import { loadStock } from './StockPlan';

const F = (n: number) => num(Math.round(n)) + ' F'; const sg = (n: number) => (n < 0 ? '−' : '+') + F(Math.round(Math.abs(n) / 100) * 100); const pc = (n: number) => Math.round(n * 100) + ' %';
const TXT: Record<Stage, [string, string, string]> = {
  monter: ['Prêt à monter', 'ok', 'Les ventes sont prouvées. Suivez les paliers, un seul à la fois.'],
  tenir: ['Montée prudente', 'ok', 'Rentable, mais sous votre objectif. Mettez le pack en avant et montez d’un seul palier à la fois.'],
  stock: ['Stock d’abord', 'no', 'Il se vend, mais le stock ne tiendra pas jusqu’au prochain palier. Rachetez avant de monter la pub.'],
  test: ['En test', '', ''], proteger: ['À protéger', 'no', 'Les ventes baissent. Divisez la pub par deux et changez de vidéo avant de remonter.'],
  refus: ['Trop de refus', 'no', 'Monter la pub ferait monter les refus. Appelez plus vite, confirmez le montant, montrez mieux le produit.'],
  reparer: ['À réparer', 'no', 'Il ne laisse pas assez. Travaillez le prix, le pack, l’achat ou la vidéo. Ne montez pas.'],
  couper: ['À couper', 'no', 'Coupez la pub et sortez le stock dans l’onglet Stock.'], vide: ['Stock vide', '', 'Remettez du stock avant toute pub.'], cout: ['Prix d’achat manquant', 'no', 'Ajoutez-le dans Produits pour calculer.'] };
const ORDER: Stage[] = ['monter', 'tenir', 'stock', 'proteger', 'refus', 'reparer', 'couper', 'test', 'cout', 'vide'];
type Data = NonNullable<Awaited<ReturnType<typeof load>>>;
async function load(shopId: string) {
  const since = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const [d, a] = await Promise.all([loadStock(shopId), sb().from('product_ad_spend').select('product_id,day,amount').eq('shop_id', shopId).gte('day', since)]); if (!d) return null;
  const goal = d.co.facts.min_net; const rows = d.rows.filter((r) => r.p.active).map((r) => { const t = ticketOf(r.p.price); const m = (a.data || []).filter((x: any) => x.product_id === r.p.id && x.amount > 0); const days = new Set(m.map((x: any) => x.day)).size; const spend = days ? Math.round(m.reduce((s: number, x: any) => s + x.amount, 0) / days) : 0;
    return { ...r, t, spend, stage: stageOf({ ...r.p, state: r.state, cover: r.cover, cut: verdictOf(d.co, r.p).action === 'couper' }, r.c, goal, RULES[t]) }; });
  return { goal, rows: rows.sort((x, y) => ORDER.indexOf(x.stage) - ORDER.indexOf(y.stage)) };
}

export default function ScalePlan({ shop, onStock }: { shop: any; onStock: () => void }) {
  const [d, setD] = useState<Data | null>(); const [t, setT] = useState<Ticket>('mid'); const [all, setAll] = useState(20);
  const go = useCallback(async () => { const x = await load(shop.id); setD(x); if (x?.rows[0]) setT(x.rows[0].t); }, [shop.id]); useEffect(() => { go(); }, [go]);
  if (d === undefined) return <div className="cp-skel" />; if (!d) return <p className="empty">Impossible de lire vos ventes. Rechargez la page.</p>;
  const up = d.rows.filter((r) => r.stage === 'monter' || r.stage === 'tenir').length; const pl = PLAYS[t], ru = RULES[t];
  return <>
    <section className="cap-hero"><h2>{up ? up + ' produit' + (up > 1 ? 's prêts' : ' prêt') + ' à monter' : 'Rien à monter pour l’instant'}</h2><p>{up ? 'On monte un produit prouvé, jamais un espoir.' : 'Un produit se monte quand ses ventes livrées le prouvent.'}</p></section>
    {d.rows.length === 0 && <p className="empty">Mettez un produit en ligne pour voir sa méthode.</p>}
    {d.rows.length > 0 && <Guard rows={d.rows} goal={d.goal} />}
    {d.rows.slice(0, all).map((r) => <Row key={r.p.id} r={r} goal={d.goal} onStock={onStock} />)}
    {d.rows.length > all && <button type="button" className="btn wide" onClick={() => setAll(all + 20)}>Voir plus ({d.rows.length - all})</button>}
    <section className="cap-plan"><h2>La méthode selon le prix</h2>
      <div className="cp-pills" role="tablist" aria-label="Gamme de prix">{TICKETS.map((k) => <button key={k} type="button" role="tab" aria-selected={t === k} className={t === k ? 'on' : ''} onClick={() => setT(k)}>{PLAYS[k].name}</button>)}</div>
      <p><b>{pl.name}, {pl.range}.</b> {pl.idea}</p>
      <h3>Vendre</h3><ol className="cap-ol">{pl.sell.map((x) => <li key={x}>{x}</li>)}</ol>
      <h3>Monter</h3><p>Après {ru.min} ventes livrées : + {pc(ru.step)} de budget tous les {ru.every} jours, tant que les refus restent sous {pc(ru.refus)}.</p><ol className="cap-ol">{pl.scale.map((x) => <li key={x}>{x}</li>)}</ol>
      <h3>Prendre de l’avance</h3><ol className="cap-ol">{pl.pro.map((x) => <li key={x}>{x}</li>)}</ol>
      <p className="cap-stop"><b>À éviter :</b> {pl.never}</p></section>
    <section className="cap-plan"><h2>Les six leviers, dans l’ordre</h2><p className="muted">Passez au suivant quand le précédent ne fait plus monter le bénéfice.</p><ol className="stk">{LEVERS.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ol></section>
  </>;
}

function Row({ r, goal, onStock }: { r: Data['rows'][number]; goal: number; onStock: () => void }) {
  const [b, setB] = useState(r.spend ? String(r.spend) : ''); const x = TXT[r.stage]; const ru = RULES[r.t]; const { p, c } = r;
  const l = limitsOf(p.price, p.cost, c, goal); const need = Math.max(0, ru.min - p.delivered); const packs = packsOf(p.price, p.cost, c, goal); const best = p.packs.filter((y) => y.q > 1).map((y) => ({ q: y.q, price: y.price, net: netOf(y.price, p.cost, y.q, c, y.free) })).sort((m, n) => n.net - m.net)[0] || packs[0];
  const bud = Number(b.replace(/\D/g, '')) || 0; const steps = ladder(bud, p.price, p.cost, c, goal, ru); const on = steps.filter((s) => s.ok); const top = on[on.length - 1]; const calc = !['cout', 'couper', 'vide'].includes(r.stage);
  return <section className="cap-plan"><span className="cap-gt" style={{ width: '100%' }}><b>{p.name}</b><em className={x[1]}>{x[0]}</em></span>
    <p className="muted">{PLAYS[r.t].name}, {F(p.price)}. {p.delivered} livrée{p.delivered > 1 ? 's' : ''}, {p.refused} refusée{p.refused > 1 ? 's' : ''}.</p>
    <p>{r.stage === 'test' ? (need ? <>Encore <b>{need} vente{need > 1 ? 's' : ''} livrée{need > 1 ? 's' : ''}</b> avant de monter. Budget de test : {F(l.test)}, pas plus.</> : 'Notez la pub dépensée pour connaître le vrai coût d’une vente.') : x[2]}</p>
    {(r.stage === 'couper' || r.stage === 'stock' || r.stage === 'vide') && <button type="button" className="btn sm" onClick={onStock}>Voir le stock</button>}
    {calc && <><dl className="cap-dl" style={{ width: '100%' }}><div><dt>Une vente rapporte avant pub</dt><dd>{F(l.before)}</dd></div><div><dt>Pub par vente, idéal</dt><dd>{l.good ? F(l.good) + ' ou moins' : 'vendez en pack'}</dd></div><div><dt>Pub par vente, limite</dt><dd>{l.max ? F(l.max) : 'aucune marge'}</dd></div>{best && <div><dt>Pack de {best.q} à {F(best.price)}</dt><dd>{F(best.net)} net</dd></div>}</dl>
      <details open={r.stage === 'monter' || r.stage === 'tenir'}><summary>Paliers de budget{r.stage === 'monter' || r.stage === 'tenir' ? '' : ' (simulation)'}</summary>
        <div className="field"><label htmlFor={'sc-' + p.id}>Pub par jour aujourd’hui (F)</label><input id={'sc-' + p.id} inputMode="numeric" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} placeholder="Ex. 3000" /></div>
        {bud > 0 && steps.length > 0 && <>{!steps[0].ok ? <p className="cap-warn">Au coût actuel ({F(steps[0].cpa)} de pub par vente), monter ne rapporte pas. Baissez d’abord ce coût ou vendez en pack.</p> : <><ol className="stk">{on.map((s) => <li key={s.day}><small>Jour {s.day}</small><b>{F(s.budget)} de pub par jour</b><span>Environ {s.sales < 10 ? s.sales.toFixed(1).replace('.', ',') : Math.round(s.sales)} {s.sales < 2 ? 'vente livrée' : 'ventes livrées'} et <b>{sg(s.profit)}</b> par jour.</span><span>Prévoir {s.stock} pièces et {F(s.cash)} pour la semaine, pub comprise.</span></li>)}</ol>
          <p className="cap-stop"><b>Avant chaque palier :</b> pub par vente sous {F(l.max)}, refus sous {pc(ru.refus)}, stock prêt. Sinon, revenez au palier d’avant et changez la vidéo.{on.length < steps.length ? ' Au-delà de ' + F(top.budget) + ', le gain ne suit plus : passez au levier suivant.' : ''}</p></>}
          <p className="muted">Estimation {c.cpaReal ? 'sur votre vrai coût de pub' : 'avec ' + F(c.cpa) + ' de pub par vente, en attendant vos chiffres'}, avec un coût qui monte un peu à chaque palier.</p></>}</details></>}
  </section>;
}

// Plafond de perte : ce qu'un test raté peut coûter au maximum, décidé avant de lancer.
function Guard({ rows, goal }: { rows: Data['rows']; goal: number }) {
  const [cap, setCap] = useState(() => { try { return localStorage.getItem('zv-capital') || ''; } catch { return ''; } }); const [id, setId] = useState(rows[0].p.id); const r = rows.find((x) => x.p.id === id) || rows[0]; const n = Number(cap) || 0;
  const l = limitsOf(r.p.price, r.p.cost, r.c, goal); const g = n && r.p.cost > 0 ? guardOf(n, r.p.cost, l.before, netOf(r.p.price, r.p.cost, 1, r.c), l.test) : null;
  return <section className="cap-plan"><h2>Plafond de perte</h2><p className="muted">Personne ne gagne à tous les coups. La méthode : perdre petit, vite et rarement, puis laisser les gagnants payer le reste.</p>
    <div className="stk-g"><div className="field"><label htmlFor="g-c">Argent disponible pour le business (F)</label><input id="g-c" inputMode="numeric" value={cap} placeholder="Ex. 200000" onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCap(v); try { localStorage.setItem('zv-capital', v); } catch { /* stockage bloqué */ } }} /></div>
      <div className="field"><label htmlFor="g-p">Produit à tester</label><select id="g-p" value={r.p.id} onChange={(e) => setId(e.target.value)}>{rows.slice(0, 200).map((x) => <option key={x.p.id} value={x.p.id}>{x.p.name}</option>)}</select></div></div>
    {g && (g.ok ? <><dl className="cap-dl" style={{ width: '100%' }}><div><dt>Stock pour tester</dt><dd>{g.units} pièces, {F(g.units * r.p.cost)}</dd></div><div><dt>Pub maximum du test</dt><dd>{F(g.ads)}</dd></div><div><dt>Perte maximum prévue</dt><dd>{F(g.lossOne)}, {pc(g.lossOne / n)} du capital</dd></div><div><dt>Tests ratés supportables</dt><dd>{g.tests}, avec la moitié du capital intacte</dd></div>{g.win30 > 0 && <div><dt>30 ventes gagnantes rapportent</dt><dd>{F(g.win30)}</dd></div>}</dl>
      <p className="cap-stop"><b>La règle :</b> à {F(g.ads)} de pub sans vente livrée, on coupe, sans exception. {g.cover > 0 ? 'Un produit qui marche à 30 ventes paie environ ' + g.cover + ' test' + (g.cover > 1 ? 's' : '') + ' raté' + (g.cover > 1 ? 's.' : '.') : ''} Calcul fait si le stock restant se revend avec 20 % de perte.</p></>
      : <p className="cap-warn">Avec ce capital, ce produit est trop risqué à tester. Prenez-en un moins cher à l’achat, demandez 2 pièces en dépôt au fournisseur, ou commencez par des vidéos gratuites.</p>)}
  </section>;
}
