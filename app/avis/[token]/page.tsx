'use client';
// Page d'avis du client : lien personnel reçu après la livraison. Un seul avis par commande, marqué « Achat vérifié ».
import { I } from '@/lib/icons';
import { shrink } from '@/components/admin/ui';
import { use, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';

const ERR: Record<string, string> = { NOT_DELIVERED: 'Vous pourrez donner votre avis une fois la commande livrée.', ALREADY_REVIEWED: 'Merci, votre avis est déjà enregistré.', ORDER_NOT_FOUND: 'Ce lien n’est pas valable.', PRODUCT_NOT_FOUND: 'Ce produit n’est plus en vente.' };
const LABEL = ['', 'Décevant', 'Moyen', 'Bien', 'Très bien', 'Excellent'];

export default function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [d, setD] = useState<any>(undefined); const [rating, setRating] = useState(0); const [body, setBody] = useState(''); const [name, setName] = useState(''); const [city, setCity] = useState('');
  const [file, setFile] = useState<File | null>(null); const [prev, setPrev] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) { setD(null); return; }
    sb().rpc('review_get', { p_token: token }).then(({ data }) => { setD(data || null); if (data?.first_name) setName(data.first_name); });
  }, [token]);
  function pick(f: File | null) { setFile(f); setPrev(f ? URL.createObjectURL(f) : ''); }
  async function send() {
    setErr(''); if (!rating) return setErr('Touchez les étoiles pour donner une note.');
    setBusy(true);
    let image: string | null = null;
    if (file && file.size < 15_000_000 && /^image\//.test(file.type)) {
      const file2 = await shrink(file);
      const path = d.shop_id + '/avis/' + token + '/' + Date.now() + '.' + (file2.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const up = await sb().storage.from('produits').upload(path, file2, { contentType: file2.type, upsert: false });
      if (!up.error) image = sb().storage.from('produits').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await sb().rpc('review_submit', { p_token: token, p_rating: rating, p_body: body.trim(), p_author: name.trim(), p_city: city.trim(), p_image: image });
    setBusy(false);
    if (error) { const k = Object.keys(ERR).find((x) => String(error.message).includes(x)); if (k === 'ALREADY_REVIEWED') { setDone(true); return; } return setErr(k ? ERR[k] : 'Envoi impossible. Réessayez.'); }
    setDone(true);
  }
  if (d === undefined) return <main className="rvp"><p className="muted">Chargement…</p></main>;
  if (!d) return <main className="rvp"><div className="rvp-card"><h1>Lien non valable</h1><p className="muted">Ce lien d’avis n’existe pas ou plus.</p></div></main>;
  const thanks = done || d.done;
  return (
    <main className="rvp">
      <div className="rvp-card">
        <div className="rvp-head">{d.logo && <img src={d.logo} alt="" className="rvp-logo" />}<span>{d.shop}</span></div>
        {d.image && <img src={d.image} alt={d.product} className="rvp-img" />}
        {thanks ? <>
          <h1>Merci {d.first_name} ! {I.heart}</h1>
          <p>Votre avis aide d’autres clients à choisir, et nous aide à faire encore mieux.</p>
          <a className="btn primary" href={(d.slug && d.slug !== 'bko-store' ? '/b/' + d.slug : '') + '/'}>Voir la boutique</a>
        </> : !d.delivered ? <>
          <h1>Bientôt chez vous</h1><p>{ERR.NOT_DELIVERED}</p>
        </> : <>
          <h1>Votre avis sur « {d.product} »</h1>
          <p className="muted">Bonjour {d.first_name}, merci pour votre commande. Comment trouvez-vous votre produit ?</p>
          <div className="rvp-stars" role="radiogroup" aria-label="Note">{[1, 2, 3, 4, 5].map((k) => <button key={k} type="button" role="radio" aria-checked={rating === k} aria-label={k + ' étoile' + (k > 1 ? 's' : '')} className={k <= rating ? 'on' : ''} onClick={() => setRating(k)}>★</button>)}</div>
          <p className="rvp-lbl">{LABEL[rating] || ' '}</p>
          <label className="field"><span>Votre avis (facultatif)</span><textarea rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Qualité, livraison, ce que vous aimez…" /></label>
          <div className="two"><label className="field"><span>Prénom affiché</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Ville (facultatif)</span><input value={city} maxLength={40} onChange={(e) => setCity(e.target.value)} placeholder="Ex. Bamako" /></label></div>
          <label className="rvp-photo">{prev ? <img src={prev} alt="Votre photo" /> : <span>{I.camera} Ajouter une photo du produit (facultatif)</span>}<input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0] || null)} /></label>
          {err && <p className="err">{err}</p>}
          <button type="button" className="btn primary big" disabled={busy} onClick={send}>{busy ? 'Envoi…' : 'Envoyer mon avis'}</button>
          <p className="muted small">Votre avis sera affiché avec votre prénom et la mention « Achat vérifié ».</p>
        </>}
      </div>
    </main>
  );
}
