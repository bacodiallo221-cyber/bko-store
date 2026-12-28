'use client';
// Conseiller de prix : ce que rapporte vraiment chaque vente, les prix des concurrents, le prix conseillé.
// Et « Conseils de la semaine » sur l'Accueil.
import { I } from '@/lib/icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb } from '@/lib/supabase';
import { api } from '@/lib/veilleApi';
import { errText } from '@/lib/format';
import { country } from '@/lib/countries';
import { Sheet } from './ui';
import { ruleOf, saveRule, type Rule } from '@/lib/rules';
import { costsOf, decide, floorOf, maxCost, maxCpa, netOf, safeNet, tierOf, canScale, type Tier, packsOf, roomOf, hardOf, stale, DEFAULT_CPA, type Facts, type PF, type Verdict } from '@/lib/pricing';

const num = (n: number) => Math.round(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0');
const F = (n: number) => num(n) + ' F';
const signed = (n: number) => (n < 0 ? '− ' : '') + F(Math.abs(n));
const TONE: Record<Verdict['action'], string> = { monter: 'warn', baisser: 'warn', garder: 'ok', attention: 'bad', cout: 'mute', couper: 'bad' };
const TIER: Record<Tier, [string, string]> = { gros: ['ok', I.flame + ' Grosse marge'], bon: ['ok', '✓ Bonne marge'], petit: ['mute', 'Petit bénéfice'], fragile: ['bad', 'Trop fragile'], perte: ['bad', 'Vous perdez'] };
const SHORT: Record<Verdict['action'], string> = { monter: '↑ Monter à ', baisser: '↓ Baisser à ', garder: '✓ Bon prix', attention: I.triangleAlert + ' Difficile à rentabiliser', cout: '? Prix d’achat manquant', couper: I.scissors + ' À couper' };

export type Coach = { facts: Facts; cpa: number | null; ai: boolean; google: boolean; sourcing: string; rule: Rule };
export async function loadCoach(shopId: string): Promise<Coach | null> {
  const [f, ig] = await Promise.all([sb().rpc('pricing_facts', { p_shop: shopId }), sb().from('shop_integrations').select('*').eq('shop_id', shopId).maybeSingle()]);
  if (f.error || !f.data) return null; // script Supabase pas encore lancé : le reste de l'app continue
  const g: any = ig.data || {}; const facts = f.data as Facts; const rule = ruleOf({ X: facts.rule || {} }, 'X');
  return { facts, rule, cpa: rule.cpa, ai: !!g.gemini_key, google: !!g.serper_key, sourcing: rule.sourcing };
}
export const verdictOf = (co: Coach, p: PF) => decide(p, costsOf(co.facts, p, co.cpa), co.facts.min_net, p.advice?.market || null);

// Petite étiquette sur chaque produit de la liste.
export function PriceChip({ co, id, busy, onOpen }: { co: Coach | null; id: string; busy: boolean; onOpen: () => void }) {
  const p = co?.facts.products.find((x) => x.id === id); if (!co || !p) return null;
  const v = verdictOf(co, p); const tr = TIER[tierOf(v.net, co.facts.min_net, co.rule.safe)];
  const keep = v.action === 'garder';
  return <button type="button" className={'pc-chip t-' + (keep ? tr[0] : TONE[v.action])} onClick={onOpen}>{busy ? 'Analyse du marché…' : <>{keep ? tr[1] : v.action === 'attention' ? (I.triangleAlert + ' ') + v.title : SHORT[v.action]}{v.action === 'monter' || v.action === 'baisser' ? F(v.price) : ''}{v.action !== 'cout' && v.action !== 'couper' && <small> · {signed(v.net)} net par vente</small>}</>}</button>;
}

// Sous les champs de prix de la fiche : le bénéfice en direct pendant la saisie.
export function PriceLine({ co, id, price, cost, free, fees, onUse }: { fees?: Record<string, number>; co: Coach | null; free?: boolean; id?: string; price: number; cost: number; onUse: (n: number) => void }) {
  if (!co || !(cost > 0)) return co ? <p className="pc-line t-mute">Indiquez le prix d’achat : Zelvo calcule votre vrai bénéfice par vente.</p> : null;
  const p = co.facts.products.find((x) => x.id === id) || { delivered: 0, refused: 0, ads: 0 };
  const c = costsOf(co.facts, { ...p, free_delivery: !!free, ...(fees ? { client_fees: fees } : {}) }, co.cpa); const fl = floorOf(cost, 1, c, co.facts.min_net); const net = netOf(price, cost, 1, c); const ok = price >= fl; const tr = TIER[tierOf(net, co.facts.min_net, c.safe)];
  return <p className={'pc-line t-' + (!price ? 'mute' : tr[0])}>
    {price > 0 && <span><b>{tr[1]}.</b> Bénéfice net par vente livrée : <b>{signed(net)}</b>{free ? `, livraison gratuite payée par vous (${F(c.driver)} au plus loin)` : ''}{c.cpaReal ? '' : ` (avec ${F(c.cpa)} de pub estimée)`}. </span>}
    {!ok && <><span>Pour votre objectif de {F(co.facts.min_net)} : <b>{F(fl)}</b>.</span> <button type="button" className="btn sm" onClick={() => onUse(fl)}>Mettre {F(fl)}</button></>}</p>;
}

// Sous les prix des packs : ce que chaque pack rapporte vraiment, et des prix qui ne font pas perdre.
export function PackLine({ co, id, price, cost, packs, free, allFree, fees, onUse }: { fees?: Record<string, number>; co: Coach | null; allFree?: boolean; id?: string; price: number; cost: number; packs: [number, number][]; free: boolean; onUse: (a: number, b: number) => void }) {
  if (!co || !(cost > 0) || !(price > 0)) return null;
  const p = co.facts.products.find((x) => x.id === id) || { delivered: 0, refused: 0, ads: 0 }; const c = costsOf(co.facts, { ...p, free_delivery: !!allFree, ...(fees ? { client_fees: fees } : {}) }, co.cpa);
  const nets = packs.filter(([, v]) => v > 0).map(([q, v]) => ({ q, n: netOf(v, cost, q, c, free) })); const bad = nets.some((x) => x.n < safeNet(co.facts.min_net, c.safe));
  const sug = packsOf(price, cost, c, co.facts.min_net, free);
  return <p className={'pc-line t-' + (!nets.length ? 'mute' : bad ? 'bad' : 'ok')}>
    {nets.map((x) => <span key={x.q}>Pack de {x.q} : <b>{signed(x.n)}</b> net{x.n < 0 ? ', vous perdez' : ''}. </span>)}
    {sug.length > 0 ? <>Prix conseillés : {sug.map((k) => `${k.q} pièces ${F(k.price)} (net ${F(k.net)})`).join(', ')}. <button type="button" className="btn sm" onClick={() => onUse(sug.find((k) => k.q === 2)?.price || 0, sug.find((k) => k.q === 3)?.price || 0)}>Mettre ces prix</button></> : 'Aucun pack rentable à ce prix d’achat : vendez à l’unité.'}
    {free && c.driverMax > 0 && <span> Livraison offerte comptée à {F(c.driverMax)}.</span>}</p>;
}

// Un achat au marché : le stock monte et le prix d'achat moyen se recalcule.
function BuyForm({ shopId, id, buys, toast, onDone }: { shopId: string; id: string; buys: NonNullable<PF['buys']>; toast: (m: string) => void; onDone: () => void }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [u, setU] = useState(''); const [x, setX] = useState(''); const [s, setS] = useState(buys[0]?.supplier || ''); const [busy, setBusy] = useState(false);
  const [keep, setKeep] = useState(''); const [team, setTeam] = useState<any[]>([]); useEffect(() => { if (open) sb().from('shop_members').select('id,display_name').eq('shop_id', shopId).eq('role', 'driver').eq('kind', 'livreur').eq('status', 'active').then(({ data }: any) => setTeam(data || [])); }, [open, shopId]);
  const d = (fn: (v: string) => void) => (e: any) => fn(e.target.value.replace(/\D/g, ''));
  async function save() {
    setBusy(true); const { data, error } = await sb().rpc('buy_stock', { p_product: id, p_qty: Number(q), p_unit: Number(u), p_extra: Number(x) || 0, p_supplier: s || null, p_keep: keep || null }); setBusy(false);
    if (error) return toast(errText(error)); const r = data as any; toast(`Stock : ${r.stock} pièces. Prix d’achat moyen : ${F(r.cost)}`); onDone();
  }
  return <div className="pc-buy">{!open ? <button type="button" className="btn sm" onClick={() => setOpen(true)}>{I.shoppingCart} J’ai racheté du stock</button> : <>
    <div className="pc-buyg"><label>Pièces<input inputMode="numeric" value={q} onChange={d(setQ)} /></label><label>Prix d’une pièce (F)<input inputMode="numeric" value={u} onChange={d(setU)} /></label><label>Transport ou commission, total (F)<input inputMode="numeric" value={x} onChange={d(setX)} placeholder="0" /></label><label>Vendeur ou marché<input value={s} onChange={(e) => setS(e.target.value)} maxLength={80} placeholder="Grand marché" /></label>{team.length > 0 && <label>Qui garde les pièces ?<select value={keep} onChange={(e) => setKeep(e.target.value)}><option value="">Moi</option>{team.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select></label>}</div>
    <div className="pc-two"><button type="button" className="btn primary" disabled={busy || !(Number(q) > 0) || !(Number(u) > 0)} onClick={save}>Ajouter au stock</button><button type="button" className="btn" onClick={() => setOpen(false)}>Annuler</button></div></>}
    {buys.length > 0 && <ul className="pc-list">{buys.map((b, i) => <li key={i}><span>{b.qty} pièces{b.supplier ? ' · ' + b.supplier : ''}{b.keeper ? ' · chez ' + b.keeper : ''}</span><small>{new Date(b.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</small><b>{F(Math.ceil(b.unit_cost + b.extra / b.qty))}</b></li>)}</ul>}</div>;
}

// Calculette à ouvrir au marché, avant de payer : acheter, négocier ou laisser.
export function BuyCalc({ co, onClose }: { co: Coach; onClose: () => void }) {
  const [buy, setBuy] = useState(''); const [sell, setSell] = useState(''); const B = Number(buy) || 0, S = Number(sell) || 0, mn = co.facts.min_net;
  const c = costsOf(co.facts, { delivered: 0, refused: 0, ads: 0 }, co.cpa); const mc = maxCost(S, c, mn); const fl = B ? floorOf(B, 1, c, mn) : 0; const net = netOf(S, B, 1, c); const packs = B && S ? packsOf(S, B, c, mn) : [];
  const sf = safeNet(mn, c.safe), mcs = maxCost(S, c, sf), t = tierOf(net, mn, c.safe), x = B ? (S / B).toFixed(1).replace('.', ',') : '';
  const r: [string, string, string] | null = !B || !S ? null : t === 'gros' ? ['ok', I.flame + ' Grosse marge, achetez', `${F(net)} net par vente livrée, vendu ${x} fois le prix d’achat. Testez vite avec une petite quantité et une bonne vidéo.`]
    : t === 'petit' ? ['warn', 'Rentable, petit bénéfice', `${F(net)} net par vente. À prendre s’il se vend vite ou en pack.${mc > 0 ? ` Négociez à ${F(mc)} pour atteindre ${F(mn)}.` : ''}`]
    : B <= mc ? ['ok', 'Vous pouvez acheter', `Il vous reste ${F(net)} par vente livrée. Commencez par une petite quantité pour tester.`]
    : mcs >= B * 0.7 ? ['warn', `Négociez à ${F(mcs)}`, `À ${F(B)}, le bénéfice est de ${signed(net)} par vente : trop risqué. Au-dessus de ${F(mcs)}, laissez-le.`]
    : ['bad', 'Laissez ce produit', mcs > 0 ? `Il faudrait l’avoir à ${F(mcs)}, trop loin de ${F(B)}. Ou alors le vendre ${F(floorOf(B, 1, c, sf))}.` : `À ${F(S)}, ce produit ne peut pas être rentable.`];
  return <Sheet title="Calculette d’achat" onClose={onClose}>
    <p className="muted">À utiliser au marché, avant de payer.</p>
    <div className="two"><div className="field"><label htmlFor="bc-b">Prix demandé, transport compris (F)</label><input id="bc-b" inputMode="numeric" value={buy} onChange={(e) => setBuy(e.target.value.replace(/\D/g, ''))} placeholder="5000" /></div>
      <div className="field"><label htmlFor="bc-s">Vous le vendrez combien ? (F)</label><input id="bc-s" inputMode="numeric" value={sell} onChange={(e) => setSell(e.target.value.replace(/\D/g, ''))} placeholder="17500" /></div></div>
    {r ? <div className={'pc-v t-' + r[0]}><b>{r[1]}</b><span>{r[2]}</span></div> : B > 0 ? <div className="pc-v"><b>Vendez-le {F(fl)} pour gagner {F(mn)}</b><span>Rentable dès {F(floorOf(B, 1, c, sf))}. Grosse marge à partir de {F(floorOf(B, 1, c, mn * 2))}.</span></div> : S > 0 ? <div className="pc-v"><b>{mcs > 0 ? `N’achetez pas au-dessus de ${F(mcs)}` : 'Laissez ce produit'}</b><span>{mcs > 0 ? `${mc > 0 ? `À ${F(mc)}, vous gagnez ${F(mn)} par vente. ` : ''}${maxCost(S, c, mn * 2) > 0 ? `À ${F(maxCost(S, c, mn * 2))}, c’est une grosse marge.` : ''}` : 'À ce prix de vente, impossible d’être rentable.'}</span></div> : null}
    {packs.length > 0 && <p className="pc-tip">Offres possibles : {packs.map((k) => `${k.q} pièces ${F(k.price)} (net ${F(k.net)})`).join(' · ')}</p>}
    <p className="pc-tip muted">Compté : livraison, appel, {c.supply > 0 ? `${F(c.supply)} d’appro, ` : ''} {Math.round(c.refusRate * 100)} % de refus et {F(c.cpa)} de pub par vente.</p>
  </Sheet>;
}

// Jusqu'où baisser, et ce que l'équipe a le droit de donner elle-même sur ce produit. L'équipe voit seulement ses montants.
type RR = { q: number; price: number; good: number; limit: number; hard: number };
function StaffRule({ shopId, id, rows, safe, toast }: { shopId: string; id: string; rows: RR[]; safe: number; toast: (m: string) => void }) {
  const [v, setV] = useState<Record<string, number>>({}); const [saved, setSaved] = useState('{}'); const [busy, setBusy] = useState(false); const [ready, setReady] = useState(false);
  useEffect(() => { sb().from('products').select('staff_discount').eq('id', id).maybeSingle().then(({ data, error }: any) => { if (error) return; const { force, ...x } = data?.staff_discount || {}; setV(x); setSaved(JSON.stringify(data?.staff_discount || {})); setReady(true); }); }, [id]);
  const on = Object.values(v).some((x) => x > 0); const val = (k: RR) => Math.min(v[k.q] || 0, k.hard); const over = (k: RR) => val(k) > k.limit;
  const clean: any = Object.fromEntries(rows.map((k) => [k.q, val(k)])); if (rows.some(over)) clean.force = true; const dirty = ready && JSON.stringify(on ? clean : {}) !== saved;
  async function save(x: any) {
    setBusy(true); const { error } = await sb().from('products').update({ staff_discount: x }).eq('id', id).eq('shop_id', shopId); setBusy(false);
    if (error) return toast(errText(error)); const { force, ...y } = x; setV(y); setSaved(JSON.stringify(x)); toast(Object.values(y).some((n: any) => n > 0) ? 'Votre équipe peut baisser jusqu’aux montants choisis' : 'Votre équipe ne peut plus baisser le prix de ce produit');
  }
  const any = rows.some((k) => k.hard > 0);
  return <div className="pc-rem"><h4>Jusqu’où baisser si le client insiste</h4>
    <div className="pc-remt"><span /><small>Conseillé</small><small>Vraie limite</small></div>
    {rows.map((k) => <div className="pc-remt" key={k.q}><span>{k.q === 1 ? '1 pièce' : k.q + ' pièces'}<small>{F(k.price)}</small></span><b className="t-ok">{k.good ? '− ' + F(k.good) : 'Aucune'}</b><b>{k.limit ? '− ' + F(k.limit) : 'Aucune'}</b></div>)}
    <p className="pc-tip">Conseillé : vous gardez au moins {F(safe)}. Vraie limite : il vous reste au moins {F(Math.min(1000, safe))}. Vous seul voyez ces chiffres.</p>
    {ready && <div className="pc-staff"><label className="pc-sw"><input type="checkbox" checked={on} disabled={busy || (!any && !on)} onChange={(e) => { if (e.target.checked) setV(Object.fromEntries(rows.map((k) => [k.q, k.good || Math.min(500, k.hard)]))); else save({}); }} /><span><b>Autoriser mon équipe à baisser</b><small>{on ? 'Closeur et livreur-closeur voient des boutons de 500 en 500, jusqu’au maximum choisi ici.' : any ? 'Désactivé : ils doivent vous appeler.' : 'Le prix couvre à peine l’achat et la course : montez-le d’abord.'}</small></span></label>
      {on && <>{rows.map((k) => <label className="pc-max" key={k.q}><span>{k.q === 1 ? '1 pièce' : k.q + ' pièces'}</span><select value={val(k)} disabled={!k.hard} onChange={(e) => setV({ ...v, [k.q]: Number(e.target.value) })}>{Array.from({ length: Math.floor(k.hard / 500) + 1 }, (_, i) => i * 500).map((x) => <option key={x} value={x}>{x ? '− ' + F(x) + (x === k.good ? ' (conseillé)' : x > k.limit ? ' (risqué)' : '') : 'Interdit'}</option>)}</select></label>)}
        {rows.some(over) ? <p className="cap-warn">Au-delà de la vraie limite, la vente peut vous coûter de l’argent une fois la pub et les refus comptés. C’est vous qui décidez.</p> : <p className="pc-tip">Si le quartier coûte cher en livraison, Zelvo baisse ce maximum tout seul.</p>}</>}
      {on && dirty && <button type="button" className="btn primary" disabled={busy} onClick={() => save(clean)}>{busy ? 'Enregistrement…' : 'Enregistrer pour mon équipe'}</button>}</div>}
  </div>;
}

export function PriceSheet({ shop, id, co, toast, onClose, onChanged }: { shop: any; id: string; co: Coach; toast: (m: string) => void; onClose: () => void; onChanged: () => void }) {
  const p0 = co.facts.products.find((x) => x.id === id)!;
  const [adv, setAdv] = useState<any>(p0.advice || null); const [at, setAt] = useState<string | null>(p0.advice_at || null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [saving, setSaving] = useState(false); const [withPacks, setWithPacks] = useState(p0.packs.length > 0);
  const [minNet, setMinNet] = useState(String(co.facts.min_net)); const [cpa, setCpa] = useState(String(co.cpa ?? DEFAULT_CPA)); const [cost, setCost] = useState(p0.cost ? String(p0.cost) : '');
  const ctry = country(shop.country_code).name;
  const run = useCallback(async () => {
    setBusy(true); setErr('');
    try { const j: any = await api({ action: 'price', shop: shop.id, product: id, country: ctry }); setAdv(j.advice); setAt(j.advice_at); onChanged(); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }, [shop.id, id, ctry, onChanged]);
  const asked = useRef(false);
  useEffect(() => { if (!asked.current && co.ai && co.google && stale(p0)) { asked.current = true; run(); } }, [co.ai, co.google, p0, run]);

  const [sup, setSup] = useState(String(co.facts.supply || 0));
  const p = { ...p0, cost: Number(cost) || 0 }; const mn = Number(minNet) || 0;
  const c = costsOf({ ...co.facts, supply: Number(sup) || 0 }, p, Number(cpa) || 0); const m = adv?.market || null; const v = decide(p, c, mn, m);
  const target = v.action === 'monter' || v.action === 'baisser' ? v.price : p.price; const packFree = p0.packs.length > 0 && p0.packs.every((k) => k.free); const packs = packsOf(target, p.cost, c, mn, packFree);
  // Des packs actuels plus chers que l'achat à l'unité au nouveau prix : il faut les changer avec le prix.
  const mustPacks = p0.packs.some((k) => k.price >= target * k.q); const change = target !== p0.price;
  const packsDiffer = packs.some((k) => p0.packs.find((x) => x.q === k.q)?.price !== k.price);

  const home = shop.country_code || 'ML';
  const rule = async (patch: Partial<Rule>, msg: string) => { const { error } = await saveRule(shop.id, home, patch); if (error) toast(errText(error)); else { toast(msg); onChanged(); } };
  const saveMin = () => { if (mn !== co.facts.min_net) rule({ goal: mn }, 'Bénéfice visé : ' + F(mn) + ' par vente'); };
  const saveCpa = () => { const n = Number(cpa) || 0; if (n !== co.cpa) rule({ cpa: n }, 'Pub estimée : ' + F(n) + ' par vente'); };
  const saveSup = () => { const n = Math.min(100000, Number(sup) || 0); if (n !== (co.facts.supply || 0)) rule({ supply: n }, 'Commission d’appro : ' + F(n) + ' par commande'); };
  const saveCost = async () => { if (!p.cost || p.cost === p0.cost) return; const { error } = await sb().from('products').update({ cost: p.cost }).eq('id', id).eq('shop_id', shop.id); if (error) toast(errText(error)); else { toast('Prix d’achat enregistré'); onChanged(); } };
  const [cut, setCut] = useState(false);
  async function setLive(active: boolean, fresh = false) {
    setSaving(true); const { error } = await sb().from('products').update(fresh ? { active, test_from: new Date().toISOString() } : { active }).eq('id', id).eq('shop_id', shop.id); setSaving(false);
    if (error) return toast(errText(error)); toast(active ? 'Nouveau test lancé : le compteur repart de zéro' : 'Produit retiré de la boutique. Coupez aussi sa pub sur Facebook et TikTok.'); onChanged(); onClose();
  }
  async function apply() {
    setSaving(true);
    const row: any = { price: target }; if (p0.compare && p0.compare <= target) { row.compare_price = null; row.promo_ends_at = null; }
    const { error } = await sb().from('products').update(row).eq('id', id).eq('shop_id', shop.id);
    if (error) { setSaving(false); return toast(errText(error)); }
    if (withPacks || mustPacks) {
      const d = await sb().from('product_offers').delete().eq('product_id', id).in('quantity', [2, 3]);
      const o = d.error ? d : packs.length ? await sb().from('product_offers').insert(packs.map((k, i) => ({ product_id: id, quantity: k.q, bundle_price: k.price, free_shipping: packFree, highlight: i === 0 }))) : { error: null };
      if (o.error) { setSaving(false); return toast('Prix changé, mais pas les packs : ' + errText(o.error)); }
    }
    setSaving(false); toast('Nouveau prix en ligne : ' + F(target)); onChanged(); onClose();
  }
  const Row = ({ k, n, note }: { k: string; n: number; note?: string }) => <div className="pc-row"><span>{k}{note && <small>{note}</small>}</span><b>{n > 0 ? '+ ' : n < 0 ? '− ' : ''}{F(Math.abs(n))}</b></div>;
  const list = adv?.listings || [];

  return <Sheet wide title={(I.wallet + ' Prix · ') + p0.name} onClose={onClose}>
    <div className={'pc-v t-' + TONE[v.action]}>
      <b>{v.title}</b><span>{v.why}</span>
      <small>{busy ? 'Recherche des concurrents en cours : ce conseil peut encore changer.' : v.sure === 'solide' ? `Appuyé sur ${m.n} prix concurrents au ${ctry}.` : v.sure === 'faible' ? `Appuyé sur ${m.n} prix concurrent${m.n > 1 ? 's' : ''} seulement : à confirmer.` : 'Calculé sur vos coûts seulement, sans prix concurrent.'}{!c.cpaReal && ' La pub par vente est une estimation tant que ce produit n’a pas 5 ventes livrées.'}</small>
    </div>
    {(change || (packsDiffer && packs.length > 0)) && v.action !== 'cout' && v.action !== 'attention' && v.action !== 'couper' && !busy && <div className="pc-apply">
      {packs.length > 0 && <label><input type="checkbox" checked={withPacks || (mustPacks && change)} disabled={mustPacks && change} onChange={(e) => setWithPacks(e.target.checked)} /> <span>Mettre aussi les packs : {packs.map((k) => `${k.q} pièces ${F(k.price)} (net ${F(k.net)})`).join(' · ')}{packFree ? ', livraison offerte' : ', livraison payée par le client'}</span></label>}
      <button type="button" className="btn primary" disabled={saving || p.cost !== p0.cost || (!change && !withPacks)} onClick={apply}>{saving ? 'Enregistrement…' : change ? `Appliquer ${F(target)}` : 'Appliquer les packs'}</button></div>}

    {v.action === 'couper' && p0.active && <div className="pc-apply">{!cut ? <button type="button" className="btn pc-cut" onClick={() => setCut(true)}>{I.scissors} Couper ce produit</button>
      : <><p className="pc-tip">Le produit disparaît de la boutique, les commandes déjà reçues restent. <b>Zelvo ne peut pas arrêter la pub à votre place</b> : coupez-la aussi dans Facebook et TikTok.</p><div className="pc-two"><button type="button" className="btn pc-cut" disabled={saving} onClick={() => setLive(false)}>Oui, couper</button><button type="button" className="btn" onClick={() => setCut(false)}>Annuler</button></div></>}</div>}
    {!p0.active && <div className="pc-apply"><p className="pc-tip">Produit hors ligne. Un nouveau test repart de zéro.</p><button type="button" className="btn" disabled={saving} onClick={() => setLive(true, true)}>Remettre en ligne, nouveau test</button></div>}
    <div className="pc-grid">
      <section><h3>Ce que rapporte une vente à {F(p.price)}</h3>
        <Row k="Prix de vente" n={p.price} />
        <div className="pc-row"><span>Prix d’achat</span><b>− <input inputMode="numeric" aria-label="Prix d’achat" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} onBlur={saveCost} /> F</b></div>
        <Row k="Livraison" n={c.fee - c.driver} note={p0.free_delivery ? 'gratuite pour le client : vous payez le livreur, compté au tarif le plus loin' : co.facts.zone ? `le client paie ${F(c.fee)}, le livreur coûte ${F(c.driver)}` : 'ajoutez une zone de livraison'} />
        {c.closer > 0 && <Row k="Appel (closeur)" n={-c.closer} />}
        <div className="pc-row"><span>Commission d’appro<small>seulement s’il achète une pièce par commande</small></span><b>− <input inputMode="numeric" aria-label="Commission d’appro" value={sup} onChange={(e) => setSup(e.target.value.replace(/\D/g, ''))} onBlur={saveSup} /> F</b></div>
        <Row k="Colis refusés" n={-c.refus} note={`${Math.round(c.refusRate * 100)} % de refus${c.refusReal ? '' : ' (estimation, le temps d’avoir de vrais colis)'}`} />
        <div className="pc-row"><span>Pub par vente livrée{c.cpaReal && <small>vrai chiffre des 60 derniers jours{(p0.organic || 0) > 0 ? `, dont ${p0.organic} vente${p0.organic! > 1 ? 's' : ''} sans pub` : ''}</small>}</span><b>− {c.cpaReal ? F(c.cpa) : <><input inputMode="numeric" aria-label="Pub par vente" value={cpa} onChange={(e) => setCpa(e.target.value.replace(/\D/g, ''))} onBlur={saveCpa} /> F</>}</b></div>
        <div className={'pc-row tot t-' + (v.net >= safeNet(mn, c.safe) ? 'ok' : 'bad')}><span>Bénéfice net{p.cost > 0 && <small>{TIER[tierOf(v.net, mn, c.safe)][1]} · vendu {(p.price / p.cost).toFixed(1).replace('.', ',')} fois l’achat{c.cpaReal ? ` · 1 F de pub rapporte ${(p.price / Math.max(1, c.cpa)).toFixed(1).replace('.', ',')} F de ventes` : ''}</small>}</span><b>{signed(v.net)}</b></div>
        <div className="pc-row"><span>Bénéfice visé par vente</span><b><input inputMode="numeric" aria-label="Bénéfice visé" value={minNet} onChange={(e) => setMinNet(e.target.value.replace(/\D/g, ''))} onBlur={saveMin} /> F</b></div>
        {p.cost > 0 && <p className="pc-tip">Rentable dès <b>{F(floorOf(p.cost, 1, c, safeNet(mn, c.safe)))}</b>, objectif atteint à <b>{F(v.floor)}</b>. {maxCost(target, c, mn) > 0 ? <>Vendu {F(target)}, achetez-le à <b>{F(maxCost(target, c, mn))}</b> ou moins, transport compris, pour gagner {F(mn)}.</> : null}  {maxCpa(target, p.cost, c, safeNet(mn, c.safe)) > 0 && <>Coupez une pub qui coûte plus de <b>{F(maxCpa(target, p.cost, c, safeNet(mn, c.safe)))}</b> par vente livrée.</>}</p>}
        {p.cost > 0 && p0.packs.length > 0 && <p className="pc-tip">Vos packs{p0.packs.some((k) => k.free) && c.driverMax > c.driver ? `, livraison offerte comptée à ${F(c.driverMax)} (zone la plus chère)` : ''} : {p0.packs.map((k) => { const n = netOf(k.price, p.cost, k.q, c, k.free); return <span key={k.q} className={n < safeNet(mn, c.safe) ? 'pc-low' : ''}>{k.q} pièces {F(k.price)}, net {signed(n)}. </span>; })}</p>}
        {p.cost > 0 && <StaffRule shopId={shop.id} id={id} toast={toast} safe={safeNet(mn, c.safe)} rows={[{ q: 1, price: p.price, free: false }, ...p0.packs].map((k) => ({ q: k.q, price: k.price, ...roomOf(netOf(k.price, p.cost, k.q, c, k.free), k.price, safeNet(mn, c.safe)), hard: hardOf(netOf(k.price, p.cost, k.q, { ...c, cpa: 0, refus: 0, supply: 0 }, k.free), k.price) }))} />}
        {(p0.held || []).length > 0 && <p className="pc-tip">Où est le stock : {p0.held!.map((h) => `${h.name} ${h.left}`).join(' · ')} · vous {Math.max(0, p0.stock - p0.held!.reduce((a, h) => a + h.left, 0))}</p>}
        <BuyForm shopId={shop.id} id={id} buys={p0.buys || []} toast={toast} onDone={() => { onChanged(); onClose(); }} />
      </section>
      <section><h3>Concurrents au {ctry}</h3>
        {busy ? <p className="muted">Google cherche les annonces, puis l’IA garde celles du même produit… (30 à 50 secondes)</p> : <>
          {m && <div className="pc-mk"><div><span>Le moins cher</span><b>{F(m.min)}</b></div><div><span>Milieu</span><b>{F(m.med)}</b></div><div><span>Le plus cher</span><b>{F(m.max)}</b></div></div>}
          {list.length > 0 ? <ul className="pc-list">{list.slice(0, 10).map((x: any, i: number) => <li key={i} className={x.match}><a href={x.url} target="_blank" rel="noopener">{x.title || x.where} ↗</a><small>{x.where}{x.match === 'proche' ? ' · proche, non compté' : ''}{x.date ? ' · ' + x.date : ''}</small><b>{x.price ? F(x.price) : 'sans prix'}</b></li>)}</ul>
            : adv ? <p className="muted">Google n’a trouvé aucune annonce de ce produit au {ctry}. Demandez aussi le prix à 2 ou 3 vendeurs du marché.</p> : <p className="muted">Pas encore analysé.</p>}
          {adv?.sorted === false && <p className="muted">L’IA n’a pas pu trier les annonces : aucun prix n’est compté. Relancez l’analyse.</p>}</>}
        {err && <p className="pc-err">{err}</p>}
        {!co.google && <p className="pc-err">Branchez Google (Veille produits → « Brancher Google ») pour voir les vrais prix des concurrents.</p>}
        <button type="button" className="btn sm" disabled={busy || !co.ai || !co.google} onClick={run}>{busy ? 'Analyse…' : adv ? (I.refreshCw + ' Refaire l’analyse') : (I.search + ' Analyser le marché')}</button>
        {at && !busy && <small className="muted"> Analysé le {new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, refait chaque semaine.</small>}
      </section>
    </div>
    {adv?.demand && !busy && <section className="pc-ai"><h3>Demande et arguments <small>avis de l’IA, à vérifier sur le terrain</small></h3>
      <dl><dt>Demande</dt><dd><b>{adv.demand.charAt(0).toUpperCase() + adv.demand.slice(1)}</b>. {adv.demand_why}</dd>
        <dt>Importance pour le client</dt><dd><b>{({ urgent: I.siren + ' Besoin urgent', utile: 'Vrai besoin', envie: 'Envie', gadget: 'Gadget' } as any)[adv.need]}</b>. {adv.need_why}</dd>
        {adv.season && <><dt>Meilleure période</dt><dd>{adv.season}</dd></>}{adv.rivals && <><dt>Concurrents</dt><dd>{adv.rivals}</dd></>}
        {adv.edge?.length > 0 && <><dt>Pour justifier votre prix</dt><dd><ul>{adv.edge.map((x: string) => <li key={x}>{x}</li>)}</ul></dd></>}{adv.risk && <><dt>Risque</dt><dd>{adv.risk}</dd></>}</dl></section>}
  </Sheet>;
}

// Analyse des produits en ligne dont le marché n'a pas été vérifié depuis 7 jours : 2 par ouverture, en arrière-plan.
export function useAutoPrice(shop: any, co: Coach | null, reload: () => void) {
  const [busyId, setBusyId] = useState(''); const done = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!co?.ai || !co.google || busyId || done.current.size >= 2) return;
    const p = co.facts.products.find((x) => x.active && x.cost > 0 && stale(x) && !done.current.has(x.id)); if (!p) return;
    const k = 'zv-price-' + p.id; try { if (Date.now() - Number(localStorage.getItem(k) || 0) < 6 * 36e5) { done.current.add(p.id); return; } localStorage.setItem(k, String(Date.now())); } catch { /* stockage bloqué */ }
    done.current.add(p.id); setBusyId(p.id);
    api({ action: 'price', shop: shop.id, product: p.id, country: country(shop.country_code).name }).then(reload).catch(() => {}).finally(() => setBusyId(''));
  }, [co, busyId, shop.id, shop.country_code, reload]);
  return busyId;
}

type Alert = { t: 'bad' | 'warn' | 'ok'; title: string; why: string; id?: string; go?: string };
function alertsOf(co: Coach): Alert[] {
  const out: Alert[] = []; const f = co.facts;
  for (const p of f.products.filter((x) => x.active)) {
    const c = costsOf(f, p, co.cpa); const v = decide(p, c, f.min_net, p.advice?.market || null);
    if (v.action !== 'couper') for (const h of p.held || []) if (h.left <= 2) out.push({ t: 'warn', go: 'team', title: `${I.shoppingCart} ${p.name} : ${h.left ? `plus que ${h.left} pièce${h.left > 1 ? 's' : ''} chez ${h.name}` : `${h.name} n’en a plus`}`, why: 'Renvoyez-le au marché : Équipe → Courses d’approvisionnement → « ↻ Renvoyer ».' });
    if (v.action === 'couper') { out.push({ t: 'bad', id: p.id, title: `${I.scissors} ${p.name} : ${v.title.charAt(0).toLowerCase() + v.title.slice(1)}`, why: v.why }); continue; }
    if (c.cpaReal && c.cpa > maxCpa(p.price, p.cost, c, safeNet(f.min_net, c.safe))) out.push({ t: 'bad', id: p.id, title: `${p.name} : la pub coûte trop cher`, why: `${F(c.cpa)} de pub par vente livrée, il ne faut pas dépasser ${F(maxCpa(p.price, p.cost, c, safeNet(f.min_net, c.safe)))}. Coupez les vidéos qui ne vendent pas.` });
    if (canScale(p, c, v.net, f.min_net)) out.push({ t: 'ok', id: p.id, title: `${I.flame} ${p.name} : augmentez la pub`, why: `${p.delivered} ventes livrées, ${F(v.net)} net chacune. Montez le budget de 20 % tous les 2 ou 3 jours tant que la pub reste sous ${F(maxCpa(p.price, p.cost, c, f.min_net))} par vente.${p.stock < 10 ? ` Rachetez du stock d’abord : il reste ${p.stock} pièce${p.stock > 1 ? 's' : ''}.` : ''}` });
    if (co.rule.organic && (p.organic || 0) >= 3 && p.ads === 0 && v.net >= safeNet(f.min_net, c.safe)) out.push({ t: 'ok', id: p.id, title: `${I.clapperboard} ${p.name} : votre vidéo vend sans pub`, why: `${p.organic} ventes livrées venues de vos publications gratuites. Mettez cette même vidéo en pub avec un petit budget : elle a déjà fait ses preuves.` });
    if (v.action !== 'garder') out.push({ t: v.action === 'attention' || v.net < 0 ? 'bad' : 'warn', id: p.id, title: `${p.name} : ${v.title.charAt(0).toLowerCase() + v.title.slice(1)}`, why: v.why });
    const low = p.cost > 0 ? p.packs.find((k) => netOf(k.price, p.cost, k.q, c, k.free) < safeNet(f.min_net, c.safe)) : null; if (low) out.push({ t: netOf(low.price, p.cost, low.q, c, low.free) < 0 ? 'bad' : 'warn', id: p.id, title: `${p.name} : le pack de ${low.q} rapporte trop peu`, why: `À ${F(low.price)}, il laisse ${signed(netOf(low.price, p.cost, low.q, c, low.free))} : presque rien. Votre prix d’achat a peut-être augmenté.` });
    const n = p.delivered + p.refused; if (n >= 5 && p.refused / n > 0.35) out.push({ t: 'warn', id: p.id, title: `${p.name} : ${Math.round((p.refused / n) * 100)} % de refus`, why: 'Relisez la page (promesse, photos) et faites confirmer le prix au téléphone avant chaque départ.' });
    if (p.stock > 0 && p.delivered + p.pending >= 5 && p.stock < ((p.delivered + p.pending) / 60) * 10) out.push({ t: 'warn', id: p.id, title: `${p.name} : stock pour moins de 10 jours`, why: `${p.stock} pièce${p.stock > 1 ? 's' : ''} au rythme actuel. Recommandez maintenant.` });
  }
  return out.sort((a, b) => ({ bad: 0, ok: 1, warn: 2 })[a.t] - ({ bad: 0, ok: 1, warn: 2 })[b.t]).slice(0, 6);
}

// Ce qu'il manque pour l'objectif de bénéfice du mois, traduit en ventes par produit.
function GainPlan({ co, goal, net }: { co: Coach; goal: number; net: number }) {
  const n = new Date(); const days = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate() - n.getDate() + 1; const left = goal - net;
  const best = co.facts.products.filter((p) => p.active && p.cost > 0).map((p) => { const c = costsOf(co.facts, p, co.cpa); return { p, c, v: verdictOf(co, p) }; }).filter((x) => x.v.action !== 'couper' && x.v.net >= safeNet(co.facts.min_net, co.rule.safe)).sort((a, b) => b.v.net - a.v.net).slice(0, 3);
  if (left <= 0) return <p className="wa-m"><b>Objectif du mois atteint :</b> {F(net)} de bénéfice pour {F(goal)} visés.</p>;
  return <div className="wa-plan"><p className="wa-m"><b>Il manque {F(left)}</b> de bénéfice pour votre objectif de {F(goal)}, dépenses notées déduites. Il reste {days} jour{days > 1 ? 's' : ''}.</p>
    {best.length > 0 ? <ul className="pc-list">{best.map(({ p, c, v }) => { const q = Math.ceil(left / v.net); return <li key={p.id}><span>{p.name}</span><small>{F(v.net)} net par vente{c.cpaReal ? '' : ' (estimé)'}</small><b>{num(q)} vente{q > 1 ? 's' : ''}, {num(Math.ceil(q / days))} par jour</b></li>; })}</ul> : <p className="muted">Aucun produit rentable en ligne avec un prix d’achat rempli.</p>}</div>;
}

export function WeeklyAdvice({ shop, onGo, toast, goal, net }: { goal: number; net: number | null; shop: any; onGo: (t: string) => void; toast: (m: string) => void }) {
  const [co, setCo] = useState<Coach | null>(null); const [w, setW] = useState<any>(undefined); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const ctry = country(shop.country_code).name;
  const load = useCallback(async () => {
    const [c, a] = await Promise.all([loadCoach(shop.id), sb().from('shop_advice').select('week_start,data,created_at').eq('shop_id', shop.id).order('week_start', { ascending: false }).limit(1).maybeSingle()]);
    setCo(c); setW(a.error ? null : a.data || null);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  const run = useCallback(async (manual: boolean) => {
    if (!co) return; setErr('');
    try {
      const since = new Date(Date.now() - 7 * 864e5).toISOString();
      const { count } = await sb().from('veille_items').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id).eq('kind', 'radar').eq('country', ctry).gte('created_at', since);
      if (!count) { setBusy('Recherche des produits qui montent au ' + ctry + '…'); const { data: ig } = await sb().from('shop_integrations').select('veille_prefs').eq('shop_id', shop.id).maybeSingle(); const vp = (ig as any)?.veille_prefs || {};
        await api({ action: 'radar', shop: shop.id, zone: 'Afrique francophone', country: ctry, category: '', budget: Number(vp.budget) || 300000, usd: Number(vp.usd) || 600, air_kg: Number(vp.air) || 10000, cpa: co.cpa ?? DEFAULT_CPA, min_net: co.facts.min_net, sourcing: co.sourcing }).catch(() => null); }
      setBusy('Rédaction de vos conseils…');
      const j: any = await api({ action: 'weekly', shop: shop.id, country: ctry, cpa: co.cpa ?? DEFAULT_CPA, sourcing: co.sourcing });
      if (!j?.data) throw new Error('Conseils indisponibles pour le moment. Réessayez plus tard.');
      setW({ week_start: j.week_start, data: j.data, created_at: j.data.at });
    } catch (e: any) { setErr(e.message); if (manual) toast(e.message); }
    setBusy('');
  }, [co, shop.id, ctry, toast]);
  // Une fois par semaine, tout seul, à la première ouverture de l'Accueil (un seul essai par jour si ça échoue).
  const asked = useRef(false);
  useEffect(() => {
    if (!co?.ai || w === undefined || asked.current) return; if (w && Date.now() - +new Date(w.created_at) < 7 * 864e5) return;
    asked.current = true; const k = 'zv-week-' + shop.id; try { if (Date.now() - Number(localStorage.getItem(k) || 0) < 864e5) return; localStorage.setItem(k, String(Date.now())); } catch { /* stockage bloqué */ }
    run(false);
  }, [co, w, shop.id, run]);
  const alerts = useMemo(() => (co ? alertsOf(co) : []), [co]);
  if (!co || w === undefined) return null;
  const d = w?.data; const GO: Record<string, [string, string]> = { produits: ['products', 'Produits'], pub: ['stats', 'Pub'], equipe: ['team', 'Équipe'], veille: ['veille', 'Veille'], reglages: ['settings', 'Réglages'] };
  return <section className="wk" aria-label="Conseils de la semaine">
    <div className="wa-h"><div><b>Conseils de la semaine</b><span>{d ? `${ctry} · ${new Date(w.created_at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}` : `${ctry} · objectif : ${F(co.facts.min_net)} visés par vente`}</span></div>
      <button type="button" className="btn sm" disabled={!!busy || !co.ai} onClick={() => run(true)}>{busy ? 'En cours…' : d ? 'Actualiser' : 'Préparer mes conseils'}</button></div>
    {busy && <p className="wa-busy">{busy} Vous pouvez continuer à utiliser l’app, mais restez sur l’Accueil.</p>}
    {err && !busy && <p className="pc-err">{err}</p>}
    {!co.ai && <p className="muted">Ajoutez la clé IA (Studio IA → Clés) pour recevoir des conseils chaque semaine.</p>}
    {goal > 0 && net != null && <GainPlan co={co} goal={goal} net={net} />}
    {alerts.length > 0 && <><h3>Vos produits : quoi couper, quoi pousser</h3><ul className="wa-l">{alerts.map((x, i) => <li key={i} className={'t-' + x.t}><div><b>{x.title}</b><span>{x.why}</span></div>{x.id ? <button type="button" className="btn sm" onClick={() => setOpen(x.id!)}>Voir</button> : x.go && <button type="button" className="btn sm" onClick={() => onGo(x.go!)}>Équipe →</button>}</li>)}</ul></>}
    {d && <>
      {d.moment && <p className="wa-m">{d.moment}</p>}
      {d.picks?.length > 0 && <><h3>Produits à étudier cette semaine</h3><ul className="wa-p">{d.picks.map((x: any) => <li key={x.id}>{x.image ? <img src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <i aria-hidden="true">{I.package}</i>}<div><b>{x.need === 'urgent' ? (I.siren + ' ') : ''}{x.name}</b><span>{x.why}</span><small>{x.sell ? 'vente ' + F(x.sell) : ''}{x.margin != null && co.sourcing === 'import' ? ' · marge estimée ' + F(x.margin) : ''}</small></div></li>)}</ul><button type="button" className="btn sm" onClick={() => onGo('veille')}>Ouvrir la Veille →</button></>}
      {d.actions?.length > 0 && <><h3>À faire</h3><ol className="wa-a">{d.actions.map((x: any, i: number) => <li key={i}><div><b>{x.title}</b><span>{x.why}</span></div>{GO[x.where] && <button type="button" className="btn sm" onClick={() => onGo(GO[x.where][0])}>{GO[x.where][1]} →</button>}</li>)}</ol></>}
      {d.avoid && <p className="wa-no"><b>À éviter :</b> {d.avoid}</p>}
    </>}
    {open && co.facts.products.some((x) => x.id === open) && <PriceSheet shop={shop} id={open} co={co} toast={toast} onClose={() => setOpen(null)} onChanged={load} />}
  </section>;
}
