'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText, num } from '@/lib/format';
import { BASE_RULE, CHANNELS, loadRules, saveRule, type Rule } from '@/lib/rules';
import { showPhone } from '@/lib/phone';
import { COUNTRIES, country, guide, HOME, curLabel, mergeGuide } from '@/lib/countries';
import PhoneIntl, { CountrySelect, phoneFor } from '@/components/PhoneIntl';

// Pays et marchés : le Mali reste la base ; chaque autre pays d'Afrique a son closeur, ses prix, sa monnaie et ses numéros.
export default function Markets({ shop, toast, onSaved: onShop, onGo }: { shop: any; toast: (m: string) => void; onSaved?: () => void; onGo?: (t: string) => void }) {
  const home = shop.country_code || HOME;
  const [list, setList] = useState<any[] | null>(null); const [team, setTeam] = useState<any[]>([]); const [counts, setCounts] = useState<Record<string, number>>({});
  const [add, setAdd] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [m, t, o] = await Promise.all([
      sb().from('shop_markets').select('*').eq('shop_id', shop.id).order('created_at'),
      sb().from('shop_members').select('id,display_name,kind,country,status,phone').eq('shop_id', shop.id).eq('role', 'driver').neq('status', 'removed'),
      sb().from('product_markets').select('country').eq('shop_id', shop.id).eq('active', true),
    ]);
    if (m.error) return toast(errText(m.error));
    setList(m.data || []); setTeam(t.data || []);
    const c: Record<string, number> = {}; (o.data || []).forEach((x: any) => { c[x.country] = (c[x.country] || 0) + 1; }); setCounts(c);
  }, [shop.id, toast]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    if (!add) return;
    const c = country(add);
    const { error } = await sb().from('shop_markets').insert({ shop_id: shop.id, country: add, currency: c.cur, city: guide(add)?.capital || c.name });
    if (error) return toast(errText(error));
    toast(c.name + ' ouvert. Ajoutez un closeur de ce pays dans Équipe, puis les prix dans chaque produit.'); setOpen(add); setAdd(''); load();
  }
  const used = new Set([home, ...(list || []).map((m) => m.country)]);
  const who = (cc: string) => team.filter((m) => m.country === cc);

  return <div className="mk">
    <p className="muted" style={{ marginTop: 0 }}>Le {country(home).name} garde vos réglages actuels, tous modifiables ci-dessous. Pour vendre dans un autre pays d’Afrique : ouvrez-le ici, ajoutez son closeur (Équipe), puis mettez le prix du pays dans chaque produit. Les commandes de ce pays ne vont qu’à ses closeurs, et ses clients ne voient que leurs numéros.</p>
    <HomeCard shop={shop} home={home} team={who(home)} toast={toast} onSaved={onShop} onGo={onGo} />
    {!list ? <p className="muted">Chargement…</p> : list.map((m) => <MarketCard key={m.country} m={m} team={who(m.country)} products={counts[m.country] || 0} open={open === m.country}
      onToggle={() => setOpen(open === m.country ? null : m.country)} toast={toast} onSaved={load} shop={shop} />)}
    <div className="mk-add">
      <label htmlFor="mk-new">Ouvrir un pays</label>
      <div className="ow-row"><select id="mk-new" value={add} onChange={(e) => setAdd(e.target.value)}>
        <option value="">Choisir un pays d’Afrique…</option>
        {COUNTRIES.filter((c) => !used.has(c.code)).map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name} · {curLabel(c.cur)}</option>)}</select>
        <button type="button" className="btn primary" disabled={!add} onClick={create}>Ouvrir</button></div>
    </div>
  </div>;
}

function MarketCard({ m, team, products, open, onToggle, toast, onSaved, shop }: any) {
  const [del, setDel] = useState(false);
  const c = country(m.country); const g = guide(m.country);
  const closers = team.filter((x: any) => x.kind === 'closeur'); const drivers = team.filter((x: any) => x.kind !== 'closeur');
  const [f, setF] = useState(() => ({
    city: m.city, active: m.active, km_on: m.km_on, tiers: (m.km_tiers || []).map((t: any) => [String(t[0]), String(t[1])]),
    call: m.call_phone ? '+' + m.call_phone : '', wa: m.wa_phone ? '+' + m.wa_phone : '',
    pays: (m.pay_numbers || []).map((p: any) => ({ op: p.op || '', number: p.number ? '+' + String(p.number).replace(/^\+/, '') : '', name: p.name || '' })),
    companies: (m.companies || []).join('\n'), note: m.note || '',
  }));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    setErr('');
    const call = f.call.trim() ? phoneFor(m.country, f.call) : null; const wa = f.wa.trim() ? phoneFor(m.country, f.wa) : null;
    if (f.call.trim() && !call) return setErr('Numéro d’appel invalide pour ' + c.name + '.');
    if (f.wa.trim() && !wa) return setErr('Numéro WhatsApp invalide pour ' + c.name + '.');
    const pays = []; for (const p of f.pays) { if (!p.number.trim()) continue; const n = phoneFor(m.country, p.number); if (!n) return setErr('Numéro de dépôt invalide : ' + p.number); pays.push({ op: p.op.trim() || 'Mobile Money', number: n.replace(/^\+/, ''), name: p.name.trim() || null }); }
    const tiers = f.tiers.map((t: string[]) => [parseFloat(t[0].replace(',', '.')), parseInt(t[1].replace(/\D/g, ''), 10)]).filter((t: number[]) => t[0] > 0 && t[1] >= 0);
    setBusy(true);
    const { error } = await sb().from('shop_markets').update({ city: f.city.trim() || m.city, active: f.active, km_on: f.km_on, km_tiers: tiers.length ? tiers : m.km_tiers,
      call_phone: call ? call.replace(/^\+/, '') : null, wa_phone: wa ? wa.replace(/^\+/, '') : null, pay_numbers: pays,
      companies: f.companies.split('\n').map((x: string) => x.trim()).filter(Boolean).slice(0, 20), note: f.note.trim() || null })
      .eq('shop_id', m.shop_id).eq('country', m.country);
    setBusy(false);
    if (error) setErr(errText(error)); else { toast(c.name + ' enregistré'); onSaved(); }
  }
  return <article className={'mk-card' + (m.active ? '' : ' off')}>
    <button type="button" className="mk-h" onClick={onToggle} aria-expanded={open}>
      <b>{c.flag} {c.name}</b>
      <span className="muted">{curLabel(m.currency)} · {products} produit{products > 1 ? 's' : ''} · {closers.length} closeur{closers.length > 1 ? 's' : ''} · {drivers.length} livreur{drivers.length > 1 ? 's' : ''}</span>
      <span className={'pill t-' + (m.active ? (closers.some((x: any) => x.status === 'active') ? 'ok' : 'warn') : 'mute')}>{!m.active ? 'Fermé' : closers.some((x: any) => x.status === 'active') ? 'Ouvert' : 'Sans closeur connecté'}</span>
    </button>
    {open && <div className="mk-body">
      {!closers.length && <p className="info-line t-warn">Ajoutez un closeur de ce pays dans Équipe : sans lui, personne n’appelle ses clients.</p>}
      <div className="tm-2">
        <div className="field"><label>Ville principale (livraison à domicile)</label><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
        <div className="field"><label>Pays ouvert aux commandes</label><select value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">Oui</option><option value="0">Non, fermé</option></select></div>
      </div>
      <div className="tm-2">
        <div className="field"><label>Numéro d’appel montré aux clients</label><PhoneIntl code={m.country} value={f.call} onChange={(v) => setF({ ...f, call: v })} placeholder={closers[0] ? 'Vide = ' + showPhone(closers[0].phone) : ''} /></div>
        <div className="field"><label>WhatsApp (si différent)</label><PhoneIntl code={m.country} value={f.wa} onChange={(v) => setF({ ...f, wa: v })} /></div>
      </div>
      <div className="field"><label>Numéros de dépôt (Mobile Money) du closeur</label>
        {f.pays.map((p: any, i: number) => <div key={i} className="mk-pay">
          <select value={p.op} onChange={(e) => setF({ ...f, pays: f.pays.map((x: any, j: number) => j === i ? { ...x, op: e.target.value } : x) })}>
            <option value="">Moyen…</option>{(g?.money || ['Mobile Money']).map((o) => <option key={o} value={o}>{o}</option>)}</select>
          <input value={p.number} placeholder={'+' + c.dial + '…'} onChange={(e) => setF({ ...f, pays: f.pays.map((x: any, j: number) => j === i ? { ...x, number: e.target.value } : x) })} />
          <input value={p.name} placeholder="Au nom de" onChange={(e) => setF({ ...f, pays: f.pays.map((x: any, j: number) => j === i ? { ...x, name: e.target.value } : x) })} />
          <button type="button" className="btn sm" onClick={() => setF({ ...f, pays: f.pays.filter((_: any, j: number) => j !== i) })}>×</button></div>)}
        {f.pays.length < 6 && <button type="button" className="btn sm" onClick={() => setF({ ...f, pays: [...f.pays, { op: g?.money?.[0] || '', number: '', name: '' }] })}>+ Numéro de dépôt</button>}
        <small className="muted">Montrés au client après sa commande. Vide : il est invité à appeler le closeur.</small></div>
      <div className="field"><label className="mk-chk"><input type="checkbox" checked={f.km_on} onChange={(e) => setF({ ...f, km_on: e.target.checked })} /> Livraison au kilomètre en ville (sinon gratuite, le closeur paie le livreur en espèces)</label>
        {f.km_on && <div className="mk-tiers">{f.tiers.map((t: string[], i: number) => <span key={i}>≤ <input value={t[0]} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x: string[], j: number) => j === i ? [e.target.value, x[1]] : x) })} /> km : <input value={t[1]} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x: string[], j: number) => j === i ? [x[0], e.target.value] : x) })} /> {curLabel(m.currency)}</span>)}
          <small className="muted">Le closeur peut aussi régler le kilométrage et son point de départ depuis son application.</small></div>}</div>
      <div className="field"><label>Compagnies pour envoyer les colis vers les régions (une par ligne)</label>
        <textarea rows={3} value={f.companies} onChange={(e) => setF({ ...f, companies: e.target.value })} placeholder={(g?.transport || []).join('\n')} />
        {g && !f.companies.trim() && <button type="button" className="btn sm" onClick={() => setF({ ...f, companies: g.transport.join('\n') })}>Reprendre la liste proposée</button>}
        <small className="muted">Le client lit seulement : « la compagnie et le montant du transfert vous seront donnés à l’appel ». Aucun prix n’est affiché.</small></div>
      <div className="field"><label>Note pour l’équipe du pays</label><input value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      {err && <p className="err">{err}</p>}
      <button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer ' + c.name}</button>
      <RulesEditor shop={shop} code={m.country} toast={toast} />
      <GuideEditor shop={shop} code={m.country} toast={toast} />
      <div className="mk-del">{!del ? <button type="button" className="btn sm ow-bad" onClick={() => setDel(true)}>Supprimer {c.name}</button> : <div className="ow-confirm">
        <span>Supprimer {c.name} ? Les prix de ce pays sont retirés et la vitrine ne le propose plus. Les anciennes commandes restent visibles. Vous pourrez le rouvrir plus tard.</span>
        <div className="ow-row"><button type="button" className="btn sm ow-bad" onClick={async () => { const { error } = await sb().rpc('market_delete', { p_shop: m.shop_id, p_country: m.country }); if (error) toast(errText(error)); else { toast(c.name + ' supprimé'); onSaved(); } }}>Oui, supprimer</button>
          <button type="button" className="btn sm" onClick={() => setDel(false)}>Annuler</button></div></div>}</div>
    </div>}
  </article>;
}

export function GuideBox({ code, over }: { code: string; over?: any }) {
  const c = country(code); const g = over ? mergeGuide(code, over) : guide(code);
  if (!g) return <p className="muted" style={{ fontSize: 13 }}>Pas encore de guide détaillé pour {c.name} : monnaie {curLabel(c.cur)}, indicatif +{c.dial}.</p>;
  return <details className="mk-guide"><summary>📘 Guide {c.flag} {c.name} : réseaux, paiement, villes, astuces</summary>
    <dl>
      <dt>Monnaie</dt><dd>{curLabel(c.cur)} · numéros +{c.dial} ({c.min === c.max ? c.min : c.min + ' à ' + c.max} chiffres)</dd>
      <dt>Réseaux</dt><dd>{g.telcos.join(', ')}</dd>
      <dt>Paiement mobile</dt><dd>{g.money.join(', ')}</dd>
      <dt>Langues</dt><dd>{g.langs}</dd>
      <dt>Grandes villes</dt><dd>{g.cities.join(', ')}</dd>
      <dt>Livraison</dt><dd>{g.delivery}</dd>
      <dt>Envois de colis</dt><dd>{g.transport.join(' · ')}</dd>
      <dt>Prix</dt><dd>{g.prices}</dd>
      <dt>Publicité</dt><dd><ul>{g.ads.map((a) => <li key={a}>{a}</li>)}</ul></dd>
      <dt>Confiance</dt><dd>{g.trust.join(' · ')}</dd>
    </dl>
    <small className="muted">Données indicatives : à confirmer avec votre closeur sur place.</small>
  </details>;
}

// Le pays de la boutique (Mali) : rien n'est figé. Ville principale, reçus du car, position de l'équipe, guide.
function HomeCard({ shop, home, team, toast, onSaved, onGo }: any) {
  const c = country(home);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ city: shop.home_city || 'Bamako', receipts: shop.receipts_on !== false, pos: shop.staff_position_on !== false });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (f.city.trim().length < 2) return toast('Indiquez la ville principale.');
    setBusy(true);
    const { error } = await sb().from('shops').update({ home_city: f.city.trim(), receipts_on: f.receipts, staff_position_on: f.pos }).eq('id', shop.id);
    setBusy(false);
    if (error) toast(errText(error)); else { toast(c.name + ' enregistré'); onSaved?.(); }
  }
  return <article className="mk-card">
    <button type="button" className="mk-h" onClick={() => setOpen(!open)} aria-expanded={open}>
      <b>{c.flag} {c.name}</b>
      <span className="muted">Pays de la boutique · {team.filter((m: any) => m.kind === 'closeur').length} closeur(s) · {team.filter((m: any) => m.kind !== 'closeur').length} livreur(s)</span>
      <span className="pill t-ok">Modifiable</span>
    </button>
    {open && <div className="mk-body">
      <div className="field"><label>Ville principale (textes de la boutique, livraison à domicile)</label><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
      <label className="mk-chk"><input type="checkbox" checked={f.receipts} onChange={(e) => setF({ ...f, receipts: e.target.checked })} /> Le livreur prend en photo le reçu du car (envois en région)</label>
      <label className="mk-chk"><input type="checkbox" checked={f.pos} onChange={(e) => setF({ ...f, pos: e.target.checked })} /> Position obligatoire pour l’équipe de ce pays</label>
      <div className="ow-row" style={{ margin: '8px 0' }}>
        <button type="button" className="btn sm" onClick={() => onGo?.('settings')}>Numéros, dépôts, paiement → Réglages</button>
        <button type="button" className="btn sm" onClick={() => onGo?.('zones')}>Zones, cars, prix au km → Zones et gares</button>
      </div>
      <button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer ' + c.name}</button>
      <RulesEditor shop={shop} code={home} toast={toast} />
      <GuideEditor shop={shop} code={home} toast={toast} />
    </div>}
  </article>;
}

// Règles de vente du pays : objectifs, coûts estimés, réseaux et expérience du vendeur. Chaque pays a les siennes.
function RulesEditor({ shop, code, toast }: { shop: any; code: string; toast: (m: string) => void }) {
  const c = country(code); const home = shop.country_code || HOME; const cur = curLabel(c.cur);
  const [all, setAll] = useState<any>(null); const [f, setF] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const fill = (r: Rule) => setF({ ...r, goal: String(r.goal), safe: String(r.safe), cpa: String(r.cpa), refus: String(r.refus), test_max: String(r.test_max), supply: r.supply == null ? '' : String(r.supply) });
  useEffect(() => { loadRules(shop.id).then((a) => { setAll(a); fill({ ...BASE_RULE, ...(a[code] || {}) } as Rule); }); }, [shop.id, code]);
  if (!f) return null;
  const n = (k: string) => Number(String(f[k]).replace(/\D/g, '')) || 0;
  async function save() {
    setErr(''); if (n('safe') > n('goal')) return setErr('Le seuil « trop fragile » doit rester sous le bénéfice visé.'); if (n('refus') > 90) return setErr('Les refus vont de 0 à 90 %.');
    const row: Rule = { goal: n('goal'), safe: n('safe'), cpa: n('cpa'), refus: n('refus'), test_max: n('test_max'), supply: String(f.supply).trim() === '' ? null : n('supply'), channels: f.channels, organic: f.organic, sourcing: f.sourcing, note: f.note.trim() };
    setBusy(true); const { error } = await saveRule(shop.id, code, row); setBusy(false);
    if (error) return setErr(errText(error)); setAll({ ...all, [code]: row }); toast('Règles de vente : ' + c.name + ' enregistré');
  }
  const N = (k: string, l: string, h: string) => <div className="field"><label htmlFor={'mr-' + code + k}>{l}</label><input id={'mr-' + code + k} inputMode="numeric" value={f[k]} placeholder={k === 'supply' ? 'Vide = moyenne réelle' : ''} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} /><small className="muted">{h}</small></div>;
  const flip = (x: string) => setF({ ...f, channels: f.channels.includes(x) ? f.channels.filter((y: string) => y !== x) : [...f.channels, x] });
  return <details className="mk-guide"><summary>🎯 Règles de vente {c.flag} {c.name} {all[code] ? '(les vôtres)' : code === home ? '(valeurs de départ)' : '(reprises du Mali, à adapter)'}</summary>
    <p className="muted" style={{ fontSize: 13 }}>Ces règles ne valent que pour {c.name}. Zelvo s’en sert pour la Veille et les conseils{code === home ? ', les prix et la calculette' : ''}. Montants en {cur}.</p>
    <div className="tm-2">{N('goal', 'Bénéfice visé par vente', 'Un objectif : un bénéfice plus petit reste accepté.')}{N('safe', 'Trop fragile en dessous de', 'Zelvo conseille alors de monter le prix.')}</div>
    <div className="tm-2">{N('cpa', 'Pub par vente (estimation)', 'Remplacée par vos vrais chiffres dès 5 ventes livrées.')}{N('refus', 'Colis refusés (%, estimation)', 'Remplacés par vos vrais refus dès 5 colis.')}</div>
    <div className="tm-2">{N('test_max', 'Pub maximum pour un test', 'Au-delà sans vente livrée, Zelvo dit de couper.')}{N('supply', 'Commission d’appro par commande', 'Seulement s’il va chercher une pièce par commande. Un voyage de plusieurs pièces se note dans Équipe → Courses d’appro.')}</div>
    <div className="field"><label>Où vous vendez</label><div className="mr-ch">{CHANNELS.map((x) => <button key={x} type="button" className={'btn sm' + (f.channels.includes(x) ? ' primary' : '')} aria-pressed={f.channels.includes(x)} onClick={() => flip(x)}>{x}</button>)}</div></div>
    <label className="mk-chk"><input type="checkbox" checked={f.organic} onChange={(e) => setF({ ...f, organic: e.target.checked })} /> Je publie aussi des vidéos sans pub, et des clients m’appellent</label>
    <div className="field"><label htmlFor={'mr-s' + code}>J’achète surtout</label><select id={'mr-s' + code} value={f.sourcing} onChange={(e) => setF({ ...f, sourcing: e.target.value })}><option value="local">Sur place, au marché</option><option value="import">À l’étranger (Chine…)</option></select></div>
    <div className="field"><label htmlFor={'mr-n' + code}>Mon expérience dans ce pays</label><textarea id={'mr-n' + code} rows={4} maxLength={1500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ce qui se vend, ce qui ne marche pas, les périodes, les habitudes des clients…" /><small className="muted">L’IA en tient compte dans la Veille et les conseils.</small></div>
    {err && <p className="err">{err}</p>}
    <div className="ow-row"><button type="button" className="btn sm primary" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer les règles'}</button>{code !== home && <button type="button" className="btn sm" onClick={() => fill({ ...BASE_RULE, ...(all[home] || {}), note: f.note } as Rule)}>Copier celles du pays de la boutique</button>}</div>
  </details>;
}

// Guide du pays modifiable : on garde ce qui est proposé, on remplace, on supprime ce qu'on veut.
export function GuideEditor({ shop, code, toast }: { shop: any; code: string; toast: (m: string) => void }) {
  const c = country(code);
  const [over, setOver] = useState<any>(undefined); const [f, setF] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { sb().from('shop_guides').select('data').eq('shop_id', shop.id).eq('country', code).maybeSingle().then(({ data }: any) => {
    const o = data?.data || null; setOver(o); const g = mergeGuide(code, o);
    setF({ cities: g.cities.join('\n'), money: g.money.join('\n'), transport: g.transport.join('\n'), ads: g.ads.join('\n'), delivery: g.delivery, prices: g.prices });
  }); }, [shop.id, code]);
  if (!f) return null;
  const lines = (x: string) => x.split('\n').map((y) => y.trim()).filter(Boolean).slice(0, 40);
  async function save() {
    setBusy(true);
    const data = { cities: lines(f.cities), money: lines(f.money), transport: lines(f.transport), ads: lines(f.ads), delivery: f.delivery.trim(), prices: f.prices.trim() };
    const { error } = await sb().from('shop_guides').upsert({ shop_id: shop.id, country: code, data, updated_at: new Date().toISOString() });
    setBusy(false); if (error) toast(errText(error)); else { setOver(data); toast('Guide ' + c.name + ' enregistré'); }
  }
  async function reset() {
    const { error } = await sb().from('shop_guides').delete().eq('shop_id', shop.id).eq('country', code);
    if (error) return toast(errText(error));
    const g = mergeGuide(code, null); setOver(null);
    setF({ cities: g.cities.join('\n'), money: g.money.join('\n'), transport: g.transport.join('\n'), ads: g.ads.join('\n'), delivery: g.delivery, prices: g.prices }); toast('Guide proposé remis');
  }
  const ta = (k: string, label: string, hint: string) => <div className="field"><label>{label}</label><textarea rows={3} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /><small className="muted">{hint}</small></div>;
  return <details className="mk-guide"><summary>📘 Guide {c.flag} {c.name} {over ? '(personnalisé)' : '(proposé, modifiable)'}</summary>
    <p className="muted" style={{ fontSize: 13 }}>Une ligne par élément. Modifiez, remplacez ou effacez : vos clients et votre closeur voient votre version.</p>
    {ta('cities', 'Villes proposées au client', 'Liste des villes dans le formulaire de commande.')}
    {ta('money', 'Moyens de paiement (Mobile Money…)', 'Affichés au client avec « espèces à la réception ».')}
    {ta('transport', 'Compagnies de transport / transfert', 'Proposées pour les commandes en région (sans prix).')}
    {ta('ads', 'Conseils publicité', 'Pour vous et votre closeur.')}
    <div className="tm-2"><div className="field"><label>Délai de livraison</label><input value={f.delivery} onChange={(e) => setF({ ...f, delivery: e.target.value })} /></div>
      <div className="field"><label>Conseil prix</label><input value={f.prices} onChange={(e) => setF({ ...f, prices: e.target.value })} /></div></div>
    <div className="ow-row"><button type="button" className="btn sm primary" disabled={busy} onClick={save}>Enregistrer le guide</button>{over && <button type="button" className="btn sm" onClick={reset}>Revenir au guide proposé</button>}</div>
    <GuideBox code={code} over={over} />
  </details>;
}
