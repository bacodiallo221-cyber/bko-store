'use client';
// Analyses : où part l'argent, ce qui rapporte, quand, d'où et avec qui. Un écart n'est affiché que s'il est solide.
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num } from '@/lib/format';
import { keep, seen } from '@/lib/memo';
import Rates from './Rates';
import { forecast, leaksOf, rateOf, spread, type G, type Ins } from '@/lib/insights';

const F = (n: number) => num(Math.round(n / 100) * 100) + ' F'; const sg = (n: number) => (n < 0 ? '−' : '+') + F(Math.abs(n)); const pc = (n: number) => Math.round(n * 100) + ' %'; const s = (n: number) => (n > 1 ? 's' : '');
const DAY = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']; const H = (k: number) => k * 3 + ' h à ' + (k * 3 + 3) + ' h';

export default function Insights({ shop }: { shop: any }) {
  const [days, setDays] = useState(30); const [n, setN] = useState(0);
  return <><div className="cp-pills" role="tablist" aria-label="Période">{[7, 30, 90].map((x) => <button key={x} type="button" role="tab" aria-selected={days === x} className={days === x ? 'on' : ''} onClick={() => setDays(x)}>{x} jours</button>)}</div>
    <Rates shop={shop} days={days} onReset={() => setN((x) => x + 1)} /><Body key={n} shop={shop} days={days} /></>;
}
function Body({ shop, days }: { shop: any; days: number }) {
  const key = 'ins' + shop.id + days; const [d, setD] = useState<Ins | null | undefined>(() => seen(key)); const [old, setOld] = useState(false);
  useEffect(() => { let on = true; setD(seen(key)); sb().rpc('shop_insights', { p_shop: shop.id, p_days: days }).then(({ data, error }: any) => { if (!on) return; setOld(!!error && /shop_insights|PGRST202/.test(error.message + error.code)); setD(error ? null : keep(key, data)); }); return () => { on = false; }; }, [shop.id, days, key]);
  if (d === undefined) return <div className="cp-skel" />; if (!d) return <p className="empty">{old ? 'Lancez le dernier script Supabase : il ajoute les analyses.' : 'Impossible de lire vos commandes. Rechargez la page.'}</p>;
  if (!d.orders) return <><p className="empty">Aucune commande sur cette période. Les analyses commencent à la première.</p></>;
  const net = d.gross - d.refused_cost - d.ads; const leaks = leaksOf(d); const lost = leaks.reduce((t, x) => t + x.amount, 0); const c = forecast(d); const rate = rateOf(d); const each = d.ok ? d.gross / d.ok : 0;
  const hr = spread(d.hours), wk = spread(d.week), sr = spread(d.sources), pl = spread(d.places), dr = spread(d.drivers); const solid = d.sent >= 20; const rep = d.clients ? d.repeat.n / d.clients : 0; const top = Math.max(1, ...d.products.map((x) => Math.abs(x.net)));
  const moves: string[] = [];
  if (sr) moves.push(`${sr.best.k} livre ${pc(rateOf(sr.best))} de ses commandes, ${sr.worst.k} ${pc(rateOf(sr.worst))}. Mettez la prochaine hausse de budget sur ${sr.best.k}.`);
  if (hr) moves.push(`Les commandes de ${H(hr.best.k)} aboutissent le mieux (${pc(rateOf(hr.best))}). Celles de ${H(hr.worst.k)} tombent à ${pc(rateOf(hr.worst))} : rappelez-les deux fois avant de livrer.`);
  if (wk) moves.push(`Meilleur jour : ${DAY[wk.best.k]} (${pc(rateOf(wk.best))} livrées). Plus faible : ${DAY[wk.worst.k]} (${pc(rateOf(wk.worst))}).`);
  if (pl) moves.push(`${pl.worst.k} refuse beaucoup : ${pc(1 - rateOf(pl.worst))} des colis, contre ${pc(1 - rateOf(pl.best))} à ${pl.best.k}. Demandez une double confirmation pour cette zone.`);
  if (dr) moves.push(`${dr.best.k} livre ${pc(rateOf(dr.best))} de ses colis, ${dr.worst.k} ${pc(rateOf(dr.worst))}. Comparez leurs quartiers avant de juger, puis faites partager la méthode.`);
  if (solid && rep < 0.15) moves.push(`${pc(rep)} de vos clients ont recommandé. Relancez les clients livrés : cette vente-là ne coûte pas de pub.`);
  return <>
    <section className="cap-hero"><h2>{sg(net)} de bénéfice</h2><p>Sur {d.days} jours, pub et refus déduits, avant vos autres dépenses. {num(d.ok)} colis livré{s(d.ok)} sur {num(d.sent)}{d.sent ? ', soit ' + pc(rate) : ''}.</p></section>
    <section className="cap-plan"><h2>Où part votre argent</h2>{leaks.length ? <><p className="muted">Environ {F(lost)} à récupérer ou à protéger, du plus gros au plus petit.</p><ol className="stk">{leaks.map((x) => <li key={x.key}><small>{x.real ? 'Argent déjà sorti' : 'Estimation'}</small><b>{x.title} : {F(x.amount)}</b><span>{x.do}</span></li>)}</ol></> : <p>Aucune fuite importante sur cette période.</p>}</section>
    <section className="cap-plan"><h2>Les 7 prochains jours</h2>{c ? <><dl className="cap-dl" style={{ width: '100%' }}><div><dt>Commandes attendues</dt><dd>{num(c.orders)}</dd></div><div><dt>Bénéfice probable</dt><dd>{sg(c.mid)}</dd></div><div><dt>Fourchette</dt><dd>de {sg(c.low)} à {sg(c.high)}</dd></div><div><dt>Tendance</dt><dd>{Math.abs(c.trend) < 0.05 ? 'stable' : (c.trend > 0 ? '+' : '−') + pc(Math.abs(c.trend)) + ' en 7 jours'}</dd></div></dl><p className="muted">Calcul sur vos jours passés, sans fête ni rupture de stock.</p></> : <p className="muted">Il faut 14 jours d’activité et 20 colis livrés pour prévoir sans vous tromper.</p>}</section>
    <section className="cap-plan"><h2>À faire en premier</h2>{moves.length ? <ol className="cap-ol">{moves.slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ol> : <p className="muted">{solid ? 'Aucun écart assez net entre vos heures, zones, sources ou livreurs. C’est bon signe : tout avance au même rythme.' : 'Encore ' + Math.max(1, 20 - d.sent) + ' colis à faire partir avant de comparer. Trop tôt, un écart n’est que du hasard.'}</p>}</section>
    <section className="cap-plan"><h2>Ce qui rapporte</h2><p className="muted">{d.core.all > 4 ? d.core.n + ' produit' + s(d.core.n) + ' sur ' + d.core.all + ' font 80 % du bénéfice : protégez leur stock en priorité.' : 'Une vente livrée rapporte ' + F(each) + ' avant pub.'}</p>
      <ul className="ins">{d.products.map((x) => <li key={x.name}><span><b>{x.name}</b><em className={x.net < 0 ? 'err' : ''}>{sg(x.net)}</em></span><i style={{ width: Math.max(2, (Math.abs(x.net) / top) * 100) + '%' }} className={x.net < 0 ? 'neg' : ''} /><small>{x.ok} livrée{s(x.ok)} sur {x.orders}{x.ads ? ', ' + F(x.ads) + ' de pub' : ''}</small></li>)}</ul>
      {d.worst.length > 0 && <p className="cap-warn">En perte : {d.worst.map((x) => x.name + ' (' + sg(x.net) + ')').join(', ')}.</p>}</section>
    <Table title="D’où viennent les ventes" l={d.sources} m name={(k) => k} /><Table title="Où vous livrez" l={d.places} m name={(k) => k || 'Non précisé'} /><Table title="Vos livreurs" l={d.drivers} name={(k) => k} /><Table title="À quelle heure on commande" l={d.hours} name={H} /><Table title="Quel jour" l={d.week} name={(k) => DAY[k]} />
  </>;
}
function Table({ title, l, m, name }: { title: string; l: G[]; m?: boolean; name: (k: any) => string }) {
  if (!l.length) return null;
  return <section className="cap-plan"><h2>{title}</h2><div className="ins-t"><table><thead><tr><th scope="col"><span className="sr">Nom</span></th><th scope="col">Reçues</th><th scope="col">Livrées</th>{m && <th scope="col">Marge</th>}</tr></thead><tbody>{l.map((g) => <tr key={String(g.k)}><th scope="row">{name(g.k)}</th><td>{num(g.n)}</td><td>{g.sent ? pc(rateOf(g)) : '–'}</td>{m && <td>{F(g.m || 0)}</td>}</tr>)}</tbody></table></div></section>;
}
