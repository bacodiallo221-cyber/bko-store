'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { mlPhone } from '@/lib/phone';
import { SOUNDS, playSound, getPref, setPref } from '@/lib/sounds';
import { THEMES, themeOf, inkOn, ALL_THEME_FONTS } from '@/lib/themes';

const PHONES = ['whatsapp', 'phone2', 'phone3', 'owner_phone'];
const FIELDS: [string, string, string][] = [
  ['name', 'Nom de la boutique', 'BKO-STORE'], ['whatsapp', 'Numéro principal (WhatsApp)', '71 89 56 70'],
  ['phone2', 'Numéro secondaire', '71 88 84 09'], ['phone3', 'Autre numéro (facultatif)', ''],
  ['owner_phone', 'Votre numéro perso (jamais affiché sur le site)', '66 24 76 71'],
  ['legal_name', 'Responsable ou société', 'Souleymane Diallo'], ['rccm', 'N° RCCM (facultatif)', ''], ['nif', 'NIF (facultatif)', ''],
  ['address', 'Adresse', 'Hamdallaye ACI, Bamako'], ['email', 'E-mail', 'contact@boutique.ml'],
  ['announcement', 'Bandeau d’annonce (haut de la boutique)', 'Livraison rapide partout au Mali · Payez à la réception'], ['delivery_promise', 'Délai de livraison affiché', 'moins de 24 h'],
  ['apdp_number', 'N° de déclaration APDP (facultatif)', ''], ['refund_days', 'Satisfait ou remboursé (jours)', '2'],
  ['pixel_meta', 'Pixel Meta (ID)', ''], ['pixel_tiktok', 'Pixel TikTok (ID)', ''],
  ['cutoff_hour', 'Heure limite pour être livré le jour même (ex. 17 = 17 h ; après, livré le lendemain ; vide = pas de compte à rebours)', ''],
  ['exit_offer', 'Petit geste si un client hésite à partir (F retirés de sa commande, 0 = désactivé)', '0'],
];

export default function Settings({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(Object.fromEntries(FIELDS.map(([k]) => [k, shop[k] ?? ''])));
  const [err, setErr] = useState('');
  const [snd, setSnd] = useState(getPref('snd', 'tching')); const [on, setOn] = useState(getPref('sndOn', true)); const [twice, setTwice] = useState(getPref('twice', true));

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    for (const k of PHONES) if (f[k] && !mlPhone(f[k]).ok) return setErr('« ' + FIELDS.find((x) => x[0] === k)![1] + ' » doit être un numéro malien.');
    const ch = String(f.cutoff_hour ?? '').trim(); const chN = Number(ch);
    if (ch && !(Number.isInteger(chN) && chN >= 6 && chN <= 22)) return setErr('L’heure limite doit être un nombre entre 6 et 22 (ex. 15).');
    const eo = Number(String(f.exit_offer ?? '0').replace(/\D/g, '')) || 0; if (eo > 5000) return setErr('Le petit geste ne peut pas dépasser 5 000 F.');
    const row: any = { ...f, refund_days: Number(f.refund_days) || 2, cutoff_hour: ch ? chN : null, exit_offer: eo };
    for (const k of PHONES) if (row[k]) row[k] = mlPhone(row[k]).digits;
    Object.keys(row).forEach((k) => { if (row[k] === '') row[k] = k === 'name' ? shop.name : null; });
    row.exit_offer = eo;
    const { error } = await sb().from('shops').update(row).eq('id', shop.id);
    if (error) return setErr(errText(error)); toast('Boutique enregistrée'); onSaved();
  }
  const pick = (k: string) => { setSnd(k); setPref('snd', k); playSound(k, 1); };

  return (
    <>
      <Identity shop={shop} toast={toast} onSaved={onSaved} />
      <PayNumbers shop={shop} toast={toast} onSaved={onSaved} />
      <Modules shop={shop} toast={toast} onSaved={onSaved} />
      <MailKeys shop={shop} toast={toast} />
      <AgentKeys shop={shop} toast={toast} />
      <MetaAds shop={shop} toast={toast} />
      <h2 style={{ fontSize: 16, marginTop: 22 }}>Sons des nouvelles commandes</h2>
      <div className="panel" style={{ marginTop: 10, display: 'grid', gap: 10 }}>
        <label className="check" style={{ marginTop: 0 }}><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setPref('sndOn', e.target.checked); }} /><span>Son à chaque nouvelle commande (application ouverte)</span></label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{Object.keys(SOUNDS).map((k) => <button key={k} type="button" className={'btn sm' + (snd === k ? ' primary' : '')} onClick={() => pick(k)}>{SOUNDS[k].label}</button>)}</div>
        <label className="check" style={{ marginTop: 0 }}><input type="checkbox" checked={twice} onChange={(e) => { setTwice(e.target.checked); setPref('twice', e.target.checked); }} /><span>Sonner deux fois</span></label>
      </div>
      <h2 style={{ fontSize: 16, marginTop: 22 }}>Informations de la boutique</h2>
      <p className="muted">Affichées dans les mentions légales, les conditions de vente et la politique de confidentialité.</p>
      <form className="panel" style={{ marginTop: 10 }} onSubmit={save}>
        <div className="two">{FIELDS.map(([k, l, ph]) => <div className="field" key={k}><label htmlFor={'s-' + k}>{l}</label><input id={'s-' + k} value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>)}</div>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 14 }}><button className="btn primary wide">Enregistrer</button></div>
      </form>
    </>
  );
}

const ACCENTS = [['#169B45', 'Vert'], ['#0C0C0E', 'Noir'], ['#C9302C', 'Rouge'], ['#1F3A93', 'Bleu'], ['#B8860B', 'Or'], ['#7A3EB1', 'Violet']];

// Tampon : le fond blanc devient transparent et l'encre devient bleu cachet, pour un rendu réaliste sur la facture.
async function inkStamp(file: File): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(file); });
  const max = 700, k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const a = Math.max(0, Math.min(255, (205 - l) * 1.7));
    px[i] = 23; px[i + 1] = 45; px[i + 2] = 120; px[i + 3] = a;
  }
  x.putImageData(d, 0, 0);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/png'));
}

function Identity({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved: () => void }) {
  const [busy, setBusy] = useState('');
  async function up(kind: 'logo' | 'stamp', e: any) {
    const file: File | undefined = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('Image trop lourde (3 Mo maximum).');
    setBusy(kind);
    let body: Blob = file; let ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (kind === 'stamp') { try { body = await inkStamp(file); ext = 'png'; } catch { /* image gardée telle quelle */ } }
    const path = shop.id + '/marque/' + kind + '-' + Date.now() + '.' + ext;
    const { error } = await sb().storage.from('produits').upload(path, body, { upsert: false, contentType: kind === 'stamp' && ext === 'png' ? 'image/png' : file.type });
    if (error) { setBusy(''); return toast(errText(error)); }
    const url = sb().storage.from('produits').getPublicUrl(path).data.publicUrl;
    const { error: e2 } = await sb().from('shops').update({ [kind + '_url']: url }).eq('id', shop.id);
    setBusy(''); if (e2) return toast(errText(e2));
    toast(kind === 'logo' ? 'Logo enregistré' : 'Tampon enregistré'); onSaved();
  }
  async function clear(kind: 'logo' | 'stamp') {
    const { error } = await sb().from('shops').update({ [kind + '_url']: null }).eq('id', shop.id);
    if (error) return toast(errText(error)); onSaved();
  }
  async function accent(c: string) {
    const { error } = await sb().from('shops').update({ accent: c }).eq('id', shop.id);
    if (error) return toast(errText(error)); toast('Couleur enregistrée'); onSaved();
  }
  const Slot = ({ kind, label, hint }: { kind: 'logo' | 'stamp'; label: string; hint: string }) => (
    <div className="panel" style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
      <strong>{label}</strong><span className="muted" style={{ marginTop: -6 }}>{hint}</span>
      <div style={{ height: 110, display: 'grid', placeItems: 'center', background: '#fff', border: '1px solid var(--line)' }}>
        {shop[kind + '_url'] ? <img src={shop[kind + '_url']} alt="" style={{ maxHeight: 96, maxWidth: '90%', objectFit: 'contain' }} /> : <span style={{ color: '#888', fontSize: 13 }}>Aucune image</span>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label className="btn sm primary" style={{ cursor: 'pointer' }}>{busy === kind ? 'Envoi…' : shop[kind + '_url'] ? 'Changer' : 'Ajouter'}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => up(kind, e)} /></label>
        {shop[kind + '_url'] && <button type="button" className="btn sm" onClick={() => clear(kind)}>Retirer</button>}
      </div>
    </div>
  );
  async function pickTheme(id: string) {
    const t = themeOf(id);
    const { error } = await sb().from('shops').update({ theme: t.id, accent: t.accent }).eq('id', shop.id);
    if (error) return toast(errText(error)); toast('Thème « ' + t.name + ' » appliqué à la vitrine'); onSaved();
  }
  async function saveContact(on: boolean) {
    const { error } = await sb().from('shops').update({ save_contact_on: on }).eq('id', shop.id);
    if (error) return toast(errText(error)); toast(on ? 'Bloc « Enregistrer notre numéro » affiché' : 'Bloc « Enregistrer notre numéro » masqué'); onSaved();
  }
  const cur = themeOf(shop.theme);
  return (
    <>
      <link rel="stylesheet" href={ALL_THEME_FONTS} />
      <h2 style={{ fontSize: 16, marginTop: 18 }}>Thème de la vitrine</h2>
      <p className="muted">{THEMES.length} thèmes. Un clic change tout le rendu côté client : fond, couleurs, polices et coins. Vous pouvez en changer quand vous voulez, rien n’est perdu.</p>
      <div className="th-grid">{THEMES.map((t) => {
        const on = cur.id === t.id;
        return (
          <button key={t.id} type="button" className={'th-card' + (on ? ' on' : '')} onClick={() => !on && pickTheme(t.id)} aria-pressed={on}>
            <span className="th-prev" style={{ background: t.bg, color: t.fg, borderRadius: t.round ? 12 : 0 }}>
              <span className="th-bar" style={{ borderColor: t.line }}><i style={{ background: t.accent, borderRadius: t.round ? 4 : 0 }} /><b style={{ fontFamily: `'${t.display}',system-ui` }}>Boutique</b></span>
              <span className="th-item" style={{ background: t.surface, borderColor: t.line, borderRadius: t.round ? 10 : 0 }}>
                <span className="th-img" style={{ background: t.surface2, borderRadius: t.round ? 7 : 0 }} />
                <span className="th-tx"><b style={{ fontFamily: `'${t.display}',system-ui` }}>Montre Pro</b><em style={{ color: t.accent }}>15 000 F</em>
                  <span className="th-cta" style={{ background: t.accent, color: inkOn(t.accent), borderRadius: t.round ? 8 : 0 }}>Commander</span></span>
              </span>
            </span>
            <span className="th-name">{on && <span aria-hidden="true">✓ </span>}{t.name}{t.dark && <small> · sombre</small>}</span>
            <span className="th-hint">{t.hint}</span>
          </button>);
      })}</div>
      {themeOf(shop.theme).accent !== shop.accent && <p className="muted" style={{ marginTop: 8 }}>Couleur personnalisée active ({shop.accent}). <button type="button" className="btn sm" onClick={() => pickTheme(cur.id)}>Revenir à la couleur du thème</button></p>}

      <h2 style={{ fontSize: 16, marginTop: 22 }}>Après la commande</h2>
      <label className="panel" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginTop: 10, cursor: 'pointer' }}>
        <input type="checkbox" checked={shop.save_contact_on !== false} onChange={(e) => saveContact(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2 }} />
        <span><strong>Bloc « Enregistrez notre numéro »</strong>
          <span className="muted">Montré seulement aux clients du Mali sur la page de remerciement. Les clients des autres pays ne le voient jamais.</span></span>
      </label>

      <h2 style={{ fontSize: 16, marginTop: 22 }}>Identité de la boutique</h2>
      <p className="muted">Votre logo et votre couleur habillent la vitrine ; le tampon s’imprime sur les factures.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10, marginTop: 10 }}>
        <Slot kind="logo" label="Logo" hint="PNG ou JPG, fond blanc ou transparent." />
        <Slot kind="stamp" label="Tampon" hint="Photo nette du cachet sur fond blanc." />
        <div className="panel" style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <strong>Couleur de la vitrine</strong><span className="muted" style={{ marginTop: -6 }}>Boutons et prix. Remplace la couleur du thème choisi.</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{ACCENTS.map(([c, l]) =>
            <button key={c} type="button" title={l} aria-label={l} onClick={() => accent(c)}
              style={{ width: 40, height: 40, background: c, border: shop.accent === c ? '3px solid var(--fg)' : '1px solid var(--line)', cursor: 'pointer' }} />)}</div>
          <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Autre :
            <input type="color" defaultValue={shop.accent || '#169B45'} onBlur={(e) => accent(e.target.value.toUpperCase())} style={{ width: 48, height: 32, border: 0, padding: 0, background: 'none' }} /></label>
        </div>
      </div>
    </>
  );
}

function MetaAds({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [f, setF] = useState<any>(null); const [err, setErr] = useState(''); const [open, setOpen] = useState(false);
  useEffect(() => { sb().from('shop_integrations').select('*').eq('shop_id', shop.id).maybeSingle().then(({ data }: any) => setF({ meta_account: data?.meta_account || '', meta_token: data?.meta_token || '', fx_rate: data?.fx_rate || 600, note: data?.last_sync_note || '', connected: !!data?.meta_token })); }, [shop.id]);
  if (!f) return null;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const acc = String(f.meta_account).replace(/^act_/, '').replace(/\D/g, '');
    if (acc && acc.length < 5) return setErr('Identifiant du compte publicitaire invalide.');
    const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, meta_account: acc || null, meta_token: f.meta_token.trim() || null, fx_rate: Number(f.fx_rate) || 1 });
    if (error) return setErr(errText(error));
    setF({ ...f, meta_account: acc, connected: !!f.meta_token.trim() }); toast('Meta Ads enregistré'); setOpen(false);
  }
  return (
    <>
      <h2 style={{ fontSize: 16, marginTop: 22 }}>Meta Ads (Facebook et Instagram)</h2>
      <div className="panel" style={{ marginTop: 10 }}>
        <p style={{ margin: 0 }}>{f.connected ? <><span className="badge t-ok">Connecté</span> compte {f.meta_account}{f.note ? ' · ' + f.note : ''}</> : 'Non connecté : les dépenses de chaque pub s’afficheront par produit dans le tableau de bord.'}</p>
        {!open ? <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setOpen(true)}>{f.connected ? 'Modifier' : 'Connecter Meta Ads'}</button> :
          <form onSubmit={save}>
            <div className="field"><label htmlFor="ma">Identifiant du compte publicitaire</label><input id="ma" value={f.meta_account} onChange={(e) => setF({ ...f, meta_account: e.target.value })} placeholder="act_123456789 ou 123456789" /></div>
            <div className="field"><label htmlFor="mt">Jeton d’accès (lecture seule « ads_read »)</label><input id="mt" type="password" autoComplete="off" value={f.meta_token} onChange={(e) => setF({ ...f, meta_token: e.target.value })} /></div>
            <div className="field"><label htmlFor="mf">Taux de change si le compte n’est pas en FCFA (1 unité = … FCFA)</label><input id="mf" inputMode="decimal" value={f.fx_rate} onChange={(e) => setF({ ...f, fx_rate: e.target.value })} />
              <span className="muted">Compte en XOF : rien à faire. En EUR : 655,957 automatique. En USD : mettez le taux de votre banque (ex. 600).</span></div>
            {err && <p className="err">{err}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn primary">Enregistrer</button><button type="button" className="btn" onClick={() => setOpen(false)}>Annuler</button></div>
          </form>}
      </div>
    </>
  );
}

// Numéros de paiement officiels (dépôt) et numéros du responsable : affichés au client dans les consignes de paiement,
// dans les messages des livreurs et reconnus par la page « Vérifier un numéro ».
function PayNumbers({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved: () => void }) {
  const fmt = (a: any) => (a || []).map((x: string) => x.replace(/(\d{2})(?=\d)/g, '$1 ')).join(', ');
  const [f, setF] = useState({ pay_orange: fmt(shop.pay_orange), pay_wave: fmt(shop.pay_wave), boss_phones: fmt(shop.boss_phones) }); const [err, setErr] = useState('');
  async function save() {
    setErr(''); const row: any = {};
    for (const [k, l] of [['pay_orange', 'Orange Money'], ['pay_wave', 'Wave'], ['boss_phones', 'Responsable']] as const) {
      const parts = (f as any)[k].split(/[,;\n]+/).map((x: string) => x.trim()).filter(Boolean);
      const bad = parts.find((x: string) => !mlPhone(x).ok); if (bad) return setErr('« ' + bad + ' » (' + l + ') n’est pas un numéro malien à 8 chiffres.');
      row[k] = parts.map((x: string) => mlPhone(x).digits);
    }
    const { error } = await sb().from('shops').update(row).eq('id', shop.id); if (error) return setErr(errText(error)); toast('Numéros de paiement enregistrés'); onSaved();
  }
  return (<>
    <h2 style={{ fontSize: 16, marginTop: 22 }}>Paiement par dépôt et numéros de confiance</h2>
    <p className="muted">Montrés au client dans une petite notice sur la page de remerciement, une fois sa commande terminée, et reconnus par « Vérifier un numéro ». Séparez plusieurs numéros par une virgule.</p>
    <div className="panel" style={{ marginTop: 10, display: 'grid', gap: 10 }}>
      <div className="field"><label htmlFor="pn-o">Numéros Orange Money</label><input id="pn-o" value={f.pay_orange} onChange={(e) => setF({ ...f, pay_orange: e.target.value })} placeholder="71 89 56 70" /></div>
      <div className="field"><label htmlFor="pn-w">Numéros Wave</label><input id="pn-w" value={f.pay_wave} onChange={(e) => setF({ ...f, pay_wave: e.target.value })} placeholder="74 06 34 99" /></div>
      <div className="field"><label htmlFor="pn-b">Responsable à appeler en cas de problème</label><input id="pn-b" value={f.boss_phones} onChange={(e) => setF({ ...f, boss_phones: e.target.value })} placeholder="71 88 84 09, 66 24 76 71" /></div>
      {err && <p className="err">{err}</p>}
      <button type="button" className="btn primary wide" onClick={save}>Enregistrer les numéros</button>
    </div>
  </>);
}

// Modules optionnels : la boutique choisit ce qu'elle ajoute, pour garder les écrans simples.
function Modules({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved: () => void }) {
  const [st, setSt] = useState<Record<string, boolean>>({ closers_on: !!shop.closers_on, errands_on: !!shop.errands_on });
  async function flip(k: string, v: boolean, on: string, off: string) {
    setSt((x) => ({ ...x, [k]: v })); const { error } = await sb().from('shops').update({ [k]: v }).eq('id', shop.id);
    if (error) { setSt((x) => ({ ...x, [k]: !v })); return toast(errText(error)); }
    toast(v ? on : off); onSaved();
  }
  const M: [string, string, string, string, string, string][] = [
    ['closers_on', '📞', 'Espace closeur', 'Vos closeurs reçoivent les nouvelles commandes en premier : ils appellent, confirment, puis envoient au livreur de leur choix. Les livreurs ne voient une commande qu’une fois envoyée. Ajoutez vos closeurs dans Équipe.', 'Espace closeur activé', 'Espace closeur désactivé : les commandes reviennent à votre circuit habituel'],
    ['errands_on', '🛒', 'Courses d’approvisionnement', 'Envoyer un livreur chercher des produits au Grand marché ou chez un fournisseur, avec avance, prime et reçu. Comptées dans ses paiements.', 'Courses d’approvisionnement activées', 'Courses d’approvisionnement retirées'],
  ];
  return (<>
    <h2 style={{ fontSize: 16, marginTop: 22 }}>Modules optionnels</h2>
    <p className="muted">Ajoutez seulement ce dont vous avez besoin. Un module désactivé disparaît de votre interface et de l’application de l’équipe.</p>
    <div className="panel md-list" style={{ marginTop: 10 }}>
      {M.map(([k, ic, t, d, on, off]) => (
        <label className="md-row" key={k}>
          <span className="md-ic" aria-hidden="true">{ic}</span>
          <span className="md-tx"><b>{t}</b><small>{d}</small></span>
          <span className={'md-sw' + (st[k] ? ' on' : '')}><input type="checkbox" checked={st[k]} onChange={(e) => flip(k, e.target.checked, on, off)} aria-label={'Activer : ' + t} /><i /></span>
        </label>))}
    </div>
  </>);
}

// E-mails des reçus (Brevo, gratuit jusqu'à 300 e-mails par jour). La clé reste dans votre base, lisible par vous seul.
function MailKeys({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [st, setSt] = useState<{ key: boolean; from: string } | null>(null); const [k, setK] = useState(''); const [from, setFrom] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { (async () => { const { data } = await sb().from('shop_integrations').select('brevo_key,mail_from').eq('shop_id', shop.id).maybeSingle(); setSt({ key: !!data?.brevo_key, from: data?.mail_from || '' }); setFrom(data?.mail_from || ''); })(); }, [shop.id]);
  async function save() {
    const patch: any = {}; if (k.trim()) patch.brevo_key = k.trim(); if (from.trim()) patch.mail_from = from.trim().toLowerCase();
    if (!Object.keys(patch).length) return;
    setBusy(true); const { error } = await sb().from('shop_integrations').upsert({ shop_id: shop.id, ...patch }, { onConflict: 'shop_id' }); setBusy(false);
    if (error) return toast(String(error.message).includes('mail_from') ? 'Adresse d’expéditeur invalide.' : String(error.message).includes('brevo_key') ? 'Clé Brevo invalide.' : errText(error));
    setK(''); setSt({ key: st?.key || !!patch.brevo_key, from: patch.mail_from || st?.from || '' }); toast('E-mails des reçus enregistrés');
  }
  return (<>
    <h2 style={{ fontSize: 16, marginTop: 22 }}>E-mails des reçus</h2>
    <p className="muted">Quand vous payez un closeur, son reçu part par e-mail. Service utilisé : Brevo, gratuit jusqu’à 300 e-mails par jour.</p>
    <div className="panel" style={{ marginTop: 10, padding: 16, display: 'grid', gap: 10 }}>
      <span className={'pill t-' + (st?.key && st?.from ? 'ok' : 'warn')} style={{ justifySelf: 'start' }}>{st?.key && st?.from ? '✓ Prêt : envoi depuis ' + st.from : 'Pas encore configuré'}</span>
      <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
        <li>Créez un compte gratuit sur <a href="https://www.brevo.com" target="_blank" rel="noopener">brevo.com</a>.</li>
        <li>Dans « Expéditeurs, domaines », ajoutez votre adresse (ex. bkostore@gmail.com) et validez le code reçu.</li>
        <li>Dans « SMTP et API », onglet « Clés API », créez une clé et collez-la ici. Ne l’envoyez jamais dans une discussion.</li>
      </ol>
      <div className="two"><div className="field" style={{ marginTop: 0 }}><label htmlFor="mk-f">Adresse d’expéditeur vérifiée</label><input id="mk-f" type="email" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="bkostore@gmail.com" /></div>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="mk-k">Clé API Brevo {st?.key ? '(déjà enregistrée)' : ''}</label><input id="mk-k" type="password" value={k} onChange={(e) => setK(e.target.value)} placeholder={st?.key ? '•••••••• (laisser vide pour garder)' : 'xkeysib-…'} /></div></div>
      <button type="button" className="btn primary" style={{ justifySelf: 'start' }} disabled={busy} onClick={save}>Enregistrer</button>
    </div>
  </>);
}

// Connecter une IA (Claude ou une autre) : serveur MCP de la boutique, une clé par agent, révocable, tout est journalisé.
function AgentKeys({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [keys, setKeys] = useState<any[] | null>(null); const [logs, setLogs] = useState<any[]>([]); const [name, setName] = useState('Claude'); const [scope, setScope] = useState('lecture');
  const [fresh, setFresh] = useState<any>(null); const [busy, setBusy] = useState(false); const [arm, setArm] = useState('');
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const load = async () => {
    const [k, l] = await Promise.all([sb().from('agent_keys').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }),
      sb().from('agent_logs').select('*, k:agent_keys(name)').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(30)]);
    setKeys(k.data || []); setLogs(l.data || []);
  };
  useEffect(() => { load(); }, [shop.id]); // eslint-disable-line
  async function create() {
    setBusy(true); const { data, error } = await sb().rpc('agent_key_create', { p_shop: shop.id, p_name: name.trim() || 'Agent', p_scope: scope }); setBusy(false);
    if (error) return toast(String(error.message).includes('TOO_MANY') ? '10 clés actives au maximum : révoquez-en une.' : errText(error)); setFresh(data); load();
  }
  async function revoke(id: string) { const { error } = await sb().rpc('agent_key_revoke', { p_id: id }); setArm(''); if (error) return toast(errText(error)); toast('Clé révoquée : l’agent n’a plus accès'); load(); }
  const cp = async (t: string, m: string) => { try { await navigator.clipboard.writeText(t); toast(m); } catch { toast('Copie impossible : sélectionnez le texte'); } };
  const url = fresh ? origin + '/api/agent/' + fresh.key : '';
  const active = (keys || []).filter((k) => !k.revoked_at);
  return (<>
    <h2 style={{ fontSize: 16, marginTop: 22 }}>Connecter une IA (Claude ou autre)</h2>
    <p className="muted">Votre boutique a un serveur MCP, le standard utilisé par Claude et de plus en plus d’IA. Un agent peut lire vos commandes, chiffres, stock et équipe, et, si vous le permettez, faire certaines actions. Tout est noté dans le journal.</p>
    <div className="panel ag-box">
      <div className="ag-new">
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="ag-n">Nom de l’agent</label><input id="ag-n" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex. Claude, ChatGPT, n8n" /></div>
        <div className="ag-sc">
          <label className={'cr-opt' + (scope === 'lecture' ? ' on' : '')}><input type="radio" name="ag-s" checked={scope === 'lecture'} onChange={() => setScope('lecture')} /><span><b>Lecture seule</b><small>Il lit commandes, chiffres, produits, équipe. Il ne change rien. Recommandé pour commencer.</small></span></label>
          <label className={'cr-opt' + (scope === 'actions' ? ' on' : '')}><input type="radio" name="ag-s" checked={scope === 'actions'} onChange={() => setScope('actions')} /><span><b>Lecture + actions</b><small>Il peut aussi confirmer ou annuler une commande, la confier à un livreur, noter une dépense, changer un stock ou un prix. Jamais d’argent ni de suppression.</small></span></label>
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={create}>Créer la connexion</button>
      </div>
      {fresh && <div className="ag-fresh">
        <b>✅ Connexion créée. Copiez l’adresse maintenant : elle ne sera plus affichée.</b>
        <code>{url}</code>
        <div className="stack" style={{ flexDirection: 'row', flexWrap: 'wrap' }}><button type="button" className="btn sm primary" onClick={() => cp(url, 'Adresse copiée')}>Copier l’adresse</button><button type="button" className="btn sm" onClick={() => cp(fresh.key, 'Clé copiée')}>Copier la clé seule</button></div>
        <details open><summary>Avec Claude (claude.ai, appli ordinateur ou téléphone)</summary><ol><li>Ouvrez <b>Personnaliser → Connecteurs</b>, puis <b>Ajouter un connecteur personnalisé</b>.</li><li>Collez l’adresse ci-dessus dans « URL du serveur MCP », choisissez <b>Sans connexion</b>, puis <b>Ajouter</b>.</li><li>Dans une discussion, activez le connecteur avec le bouton <b>+</b> → Connecteurs, puis demandez par exemple : « Combien de commandes livrées cette semaine et quel bénéfice ? »</li></ol></details>
        <details open><summary>Exemples de demandes à Claude, une fois connecté</summary><ul className="ag-ex">
          <li>« Lis la fiche du produit Ventilateur et écris-moi 3 scripts de pub TikTok de 30 secondes sur les formats qui marchent le mieux en e-commerce (problème → solution, démonstration, avant/après, réaction client), avec les plans à filmer. »</li>
          <li>« Avec la fiche du Ventilateur, prépare le storyboard d’une vidéo UGC, puis génère la voix off et les images avec mes autres outils connectés. »</li>
          <li>« Réécris l’accroche et la description du Correcteur de posture pour qu’elles vendent mieux, montre-moi avant de modifier. »</li>
          <li>« Quels produits ont le plus de refus ce mois-ci, et pourquoi d’après les commandes ? »</li>
          <li>« Crée un brouillon pour une lampe solaire à 12 900 F avec une description, et donne-moi le lien d’aperçu. »</li>
        </ul><p className="muted">Claude ne peut pas filmer : il écrit les scripts et, si vous avez connecté un outil de vidéo ou de voix (par exemple ElevenLabs), il peut s’en servir avec les données de votre boutique.</p></details>
        <details><summary>Avec Claude Code</summary><code>claude mcp add --transport http bko-store {url}</code></details>
        <details><summary>Avec ChatGPT (GPT personnalisé), Gemini ou une autre IA</summary><ol>
          <li><b>Si l’IA accepte MCP</b> (ChatGPT en mode développeur, Cursor, Windsurf…) : donnez-lui l’adresse ci-dessus.</li>
          <li><b>Sinon, avec des « Actions » OpenAPI</b> (GPT personnalisé de ChatGPT, Gemini, n8n, Make, Zapier) : importez le schéma <code>{origin + '/api/agent/openapi'}</code>, authentification <b>Clé API · Bearer</b>, et collez la clé seule.</li>
          <li>Les mêmes protections s’appliquent à toutes les IA : seulement votre boutique, rien de secret, tout est noté dans le journal.</li></ol></details>
        <details><summary>Avec une autre IA ou un outil d’automatisation (ChatGPT, n8n, Make…)</summary><p>Si elle accepte un serveur MCP, donnez-lui la même adresse. Sinon, en HTTP simple :</p><code>{'POST ' + origin + '/api/agent\nAuthorization: Bearer ' + fresh.key + '\n{"tool": "commandes", "args": {"periode": "semaine"}}'}</code><p>Liste des outils : ouvrez {origin}/api/agent dans un navigateur.</p></details>
        <p className="muted" style={{ fontSize: 12.5 }}>Cette adresse donne accès à votre boutique : ne la partagez pas, ne la collez pas dans une discussion publique. En cas de doute, révoquez-la.</p>
      </div>}
      {keys && keys.length > 0 && <ul className="rows">{keys.map((k) => (
        <li key={k.id}><div className="grow"><strong>{k.name}</strong> <span className={'pill t-' + (k.revoked_at ? 'mute' : k.scope === 'actions' ? 'warn' : 'ok')}>{k.revoked_at ? 'Révoquée' : k.scope === 'actions' ? 'Lecture + actions' : 'Lecture seule'}</span>
          <span className="muted">{k.prefix}… · créée le {new Date(k.created_at).toLocaleDateString('fr-FR')}{k.last_used_at ? ' · utilisée le ' + new Date(k.last_used_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ' · jamais utilisée'}</span></div>
          {!k.revoked_at && (arm === k.id ? <button type="button" className="btn sm danger" onClick={() => revoke(k.id)} onBlur={() => setArm('')}>Confirmer</button> : <button type="button" className="btn sm" onClick={() => setArm(k.id)}>Révoquer</button>)}</li>))}</ul>}
      {active.length > 0 && <details className="ag-log"><summary>Journal des agents ({logs.length} dernières demandes)</summary>
        {!logs.length ? <p className="muted">Aucune demande pour l’instant.</p> : <ul>{logs.map((l) => <li key={l.id}><span className={l.ok ? 'ok' : 'bad'}>{l.ok ? '✓' : '✕'}</span><b>{l.tool}</b><small>{l.k?.name || 'Agent'} · {new Date(l.created_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{l.args && Object.keys(l.args).length ? ' · ' + JSON.stringify(l.args).slice(0, 80) : ''}{l.error ? ' · ' + l.error : ''}</small></li>)}</ul>}</details>}
    </div>
  </>);
}
