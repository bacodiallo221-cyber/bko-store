'use client';
// Stock : quoi racheter, quoi ralentir, quoi écouler. Et la commande à l'avance pour les produits introuvables sur place.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText, num } from '@/lib/format';
import { costsOf, netOf } from '@/lib/pricing';
import { clearOf, importOf, speedOf, stateOf, type Sale, type State } from '@/lib/stock';
import { calendar } from '@/lib/ambiances';
import { loadCoach, verdictOf, type Coach } from './PriceCoach';
import { Sheet } from './ui';

const F = (n: number) => num(Math.round(n)) + ' F'; const sg = (n: number) => (n < 0 ? '− ' : '+ ') + F(Math.abs(n));
const iso = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dm = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const TXT: Record<State, [string, string, string]> = {
  ecouler: ['À écouler', 'no', 'Coupez la pub, ne rachetez plus et sortez le stock avec les étapes ci-dessous.'],
  ralentir: ['Ça ralentit', 'no', 'Ne rachetez pas. Divisez la pub par deux et testez une nouvelle vidéo. Sans reprise dans 7 jours, écoulez.'],
  racheter: ['À racheter', 'ok', ''], ok: ['Tout va bien', 'ok', 'Continuez. Ne rachetez que par petites quantités.'], nouveau: ['En test', '', 'Moins de 5 pièces vendues : trop tôt pour juger. Ne rachetez pas encore.'],
  vide: ['Stock vide', '', 'Rachetez seulement s’il se vendait encore bien.'], cout: ['Prix d’achat manquant', 'no', 'Ajoutez-le dans Produits pour calculer.'] };
const ORDER: State[] = ['ecouler', 'ralentir', 'racheter', 'cout', 'ok', 'nouveau', 'vide'];

export async function loadStock(shopId: string) {
  const [co, o] = await Promise.all([loadCoach(shopId), sb().rpc('stock_sales', { p_shop: shopId })]);
  if (!co) return null; let sales: Sale[] = (o.data as any) || [];
  if (o.error) { const old = await sb().from('orders').select('created_at,status,order_items(product_id,quantity)').eq('shop_id', shopId).gte('created_at', new Date(Date.now() - 28 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(1000); if (old.error) return null; // avant le dernier script Supabase
    sales = (old.data || []).filter((x: any) => !['annulee', 'refusee'].includes(x.status)).flatMap((x: any) => (x.order_items || []).map((i: any) => ({ day: iso(new Date(x.created_at)), product: i.product_id, qty: i.quantity }))); }
  const by = new Map<string, Sale[]>(); sales.forEach((x) => { const l = by.get(x.product); if (l) l.push(x); else by.set(x.product, [x]); });
  const rows = co.facts.products.filter((p) => p.active || p.stock > 0).map((p) => { const c = costsOf(co.facts, p, co.cpa), s = speedOf(by.get(p.id) || [], p.id, iso()); const v = verdictOf(co, p); return { p, c, s, ...stateOf(p, s, v.action === 'couper', netOf(p.price, p.cost, 1, c)) }; });
  return { co, rows: rows.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)) };
}
type Data = NonNullable<Awaited<ReturnType<typeof loadStock>>>;

export default function StockPlan({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [d, setD] = useState<Data | null>(); const [ask, setAsk] = useState<any>(null); const [busy, setBusy] = useState(false); const [more, setMore] = useState(20);
  const load = useCallback(async () => setD(await loadStock(shop.id)), [shop.id]); useEffect(() => { load(); }, [load]);
  if (d === undefined) return <div className="cp-skel" />; if (!d) return <p className="empty">Impossible de lire le stock. Rechargez la page.</p>;
  const stuck = d.rows.filter((r) => r.state === 'ecouler').reduce((t, r) => t + r.p.stock * r.p.cost, 0); const all = d.rows.reduce((t, r) => t + r.p.stock * r.p.cost, 0);
  // Le prix barré affiché est le vrai prix d'avant, jamais un prix inventé.
  async function apply() {
    setBusy(true); const { p, s } = ask; let e: any;
    if (s.key !== 'pack') e = (await sb().from('products').update({ price: s.price, compare_price: Math.max(p.price, p.compare || 0) }).eq('id', p.id)).error;
    if (!e) e = (await sb().from('product_offers').delete().eq('product_id', p.id).in('quantity', [2, 3])).error;
    if (!e && s.key === 'pack') e = (await sb().from('product_offers').insert({ product_id: p.id, quantity: 2, bundle_price: s.price, free_shipping: true, highlight: true })).error;
    setBusy(false); if (e) return toast(errText(e)); setAsk(null); toast('C’est en ligne'); load();
  }
  return <>
    <section className="cap-hero"><h2>{stuck > 0 ? F(stuck) + ' à récupérer' : 'Aucun stock en danger'}</h2><p>{F(all)} de marchandise en tout. Zelvo compare chaque jour les 7 derniers jours aux 7 d’avant.</p></section>
    {d.rows.length === 0 && <p className="empty">Ajoutez un produit pour suivre son stock.</p>}
    {d.rows.slice(0, more).map((r) => { const t = TXT[r.state]; const cl = r.state === 'ecouler' && r.p.cost > 0 ? clearOf(Math.max(r.p.price, r.p.compare || 0), r.p.cost, r.c) : null; const live = (k: any) => (k.key === 'pack' ? r.p.packs.some((y) => y.q === 2 && y.price === k.price) : r.p.price === k.price); const show = (k: any) => k.key === 'lot' || (k.q === 2 ? k.price < r.p.price * 2 : k.price <= r.p.price); return <section key={r.p.id} className="cap-plan"><span className="cap-gt" style={{ width: '100%' }}><b>{r.p.name}</b><em className={t[1]}>{t[0]}</em></span>
      <p className="muted">{r.p.stock} en stock, {r.s.last} vendu{r.s.last > 1 ? 's' : ''} en 7 jours{r.s.days > 7 ? ' contre ' + r.s.prev + ' avant' : ''}.{r.cover != null && r.p.stock > 0 ? ' Il reste ' + r.cover + ' jour' + (r.cover > 1 ? 's' : '') + ' de ventes.' : ''}</p>
      <p>{r.state === 'racheter' ? <>Rachetez <b>{r.buy} pièces</b>, soit {F(r.buy * r.p.cost)} : une semaine de ventes, pas plus.</> : t[2]}</p>
      {cl && <ol className="stk">{cl.steps.filter(show).map((s) => <li key={s.key}><small>{s.when}</small><b>{s.title}, {F(s.price)}{s.key === 'lot' ? ' la pièce au moins' : ''}</b><span>{s.how}</span><span>Il rentre {F(s.cash)} par pièce : <b className={s.gain < 0 ? 'err' : ''}>{sg(s.gain)}</b> par rapport à l’achat.</span>{live(s) ? <em className="ok">En ligne</em> : s.key !== 'lot' && <button type="button" className="btn sm" onClick={() => setAsk({ p: r.p, s })}>Appliquer</button>}</li>)}</ol>}
      {cl && <p className="cap-stop"><b>Quand c’est vide :</b> cachez le produit, puis mettez l’argent récupéré dans un nouveau test, pas dans un gros achat.</p>}</section>; })}
    {d.rows.length > more && <button type="button" className="btn wide" onClick={() => setMore(more + 20)}>Voir plus ({d.rows.length - more})</button>}
    <Import co={d.co} />
    {ask && <Sheet title={ask.s.title} onClose={() => setAsk(null)}><p>{ask.s.key === 'pack' ? <>2 pièces à <b>{F(ask.s.price)}</b>, livraison offerte. Vos packs actuels sont remplacés.</> : <>Le prix passe de {F(ask.p.price)} à <b>{F(ask.s.price)}</b>. L’ancien prix est barré et les packs sont retirés.</>}</p><p className="muted">Coupez aussi la pub de ce produit dans Meta et TikTok : Zelvo ne le fait pas à votre place.</p><button type="button" className="btn primary wide" disabled={busy} onClick={apply}>{busy ? 'Mise en ligne…' : 'Confirmer'}</button></Sheet>}
  </>;
}

function Import({ co }: { co: Coach }) {
  const ev = useMemo(() => calendar(iso()).filter((x) => x.day > iso()).slice(0, 6), []); const [x, setX] = useState<Record<string, string>>({ perDay: '3', cost: '2500', ship: '1000', price: '15000', lead: '20', safety: '7', cover: '15', when: '' }); const n = (k: string) => Number(String(x[k]).replace(/\D/g, '')) || 0;
  const c = costsOf(co.facts, { delivered: 0, refused: 0, ads: 0 }, co.cpa); const per = c.driver + c.closer + c.supply + c.refus + c.cpa - c.fee;
  const e = ev.find((y) => y.a.id + y.day === x.when); const plus = new Date(); plus.setDate(plus.getDate() + n('lead') + n('safety')); const start = e ? (e.from > iso() ? e.from : e.day) : iso(plus);
  const r = importOf({ perDay: n('perDay'), cost: n('cost'), ship: n('ship'), price: n('price'), lead: n('lead'), safety: n('safety'), cover: Math.max(1, n('cover')), per, start }, iso());
  const inp = (k: string, l: string, h?: string) => <div className="field"><label htmlFor={'im-' + k}>{l}</label><input id={'im-' + k} inputMode="numeric" value={x[k]} onChange={(z) => setX({ ...x, [k]: z.target.value.replace(/\D/g, '') })} />{h && <small className="muted">{h}</small>}</div>;
  return <section className="cap-plan"><h2>Commander à l’avance</h2><p className="muted">Pour un produit introuvable sur place. Changez les chiffres avec ceux de votre transitaire.</p>
    <div className="stk-g">{inp('perDay', 'Ventes par jour espérées')}{inp('cover', 'Jours de vente à couvrir')}{inp('cost', 'Achat par pièce (F)')}{inp('ship', 'Transport et douane par pièce (F)')}{inp('price', 'Prix de vente (F)')}{inp('lead', 'Délai total (jours)', 'Fabrication, transport et douane')}{inp('safety', 'Marge de retard (jours)')}
      <div className="field"><label htmlFor="im-w">Pour quand</label><select id="im-w" value={x.when} onChange={(z) => setX({ ...x, when: z.target.value })}><option value="">Dès que possible</option>{ev.map((y) => <option key={y.a.id + y.day} value={y.a.id + y.day}>{y.a.name}, {dm(y.day)}</option>)}</select></div></div>
    {r.net <= 0 ? <p className="cap-warn">À ce prix, chaque vente vous fait perdre {F(-r.net)}. Ne commandez pas : montez le prix ou négociez l’achat.</p> : <>
      <dl className="cap-dl" style={{ width: '100%' }}><div><dt>Quantité</dt><dd>{num(r.qty)} pièces</dd></div><div><dt>Argent à sortir</dt><dd>{F(r.cash)}</dd></div><div><dt>Commander avant le</dt><dd>{r.wait < 0 ? 'trop tard' : r.wait === 0 ? 'aujourd’hui' : dm(r.by)}</dd></div><div><dt>Argent récupéré après</dt><dd>{r.back ? num(r.back) + ' ventes' : 'jamais'}</dd></div></dl>
      {r.wait < 0 && <p className="cap-warn">Il manque {-r.wait} jours pour cette date. Prenez un transport plus rapide, cherchez sur place, ou visez la fête suivante.</p>}
      <h3>Et si ça se vend mal ?</h3><dl className="cap-dl" style={{ width: '100%' }}>{r.cases.map((y) => <div key={y.k}><dt>{Math.round(y.k * 100)} % vendus, {num(y.n)} pièces</dt><dd className={y.net < 0 ? 'err' : ''}>{sg(y.net)}</dd></div>)}</dl>
      <p className="cap-stop"><b>Avant de payer :</b> prouvez la demande avec 20 à 30 pièces, demandez un échantillon, et n’engagez jamais l’argent de la réserve. {r.cases[2].net < 0 ? 'Si seulement 30 % partent, vous perdez ' + F(-r.cases[2].net) + ' : commandez seulement si vous pouvez le supporter.' : ''}</p></>}
  </section>;
}
