'use client';
// Sélection préparée : le vendeur tape son prix d'achat et son stock, puis met en ligne en une fois. Sans prix d'achat ou sans stock, le produit reste en brouillon.
import { useState } from 'react';
import { sb } from '@/lib/supabase';
import { fmt, errText } from '@/lib/format';
import { achatMax, resteParVente, type Choix } from '@/lib/importer';
import { Sheet, uploadFile } from './ui';

export type Pick = Choix & { cost: string; stock: string; on: boolean; deja: boolean; etat: '' | 'cours' | 'ok' | 'ko'; msg?: string; files?: File[] };
const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const pret = (p: Pick) => num(p.cost) > 0 && num(p.cost) < p.price && num(p.stock) > 0 && (p.images.length > 0 || !!p.files?.length);

async function recadre(b: Blob, c?: number[]): Promise<Blob> {
  if (!c) return b;
  const url = URL.createObjectURL(b);
  try {
    const im = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const w = Math.round(im.naturalWidth * c[2]), h = Math.round(im.naturalHeight * c[3]); const v = document.createElement('canvas'); v.width = w; v.height = h;
    v.getContext('2d')!.drawImage(im, Math.round(im.naturalWidth * c[0]), Math.round(im.naturalHeight * c[1]), w, h, 0, 0, w, h);
    return await new Promise<Blob>((ok) => v.toBlob((x) => ok(x || b), 'image/jpeg', 0.92));
  } finally { URL.revokeObjectURL(url); }
}

const vues = new WeakMap<File, string>();
const apercu = (f: File) => { let u = vues.get(f); if (!u) { u = URL.createObjectURL(f); vues.set(f, u); } return u; };

export default function Selection({ shop, toast, onClose, api, start }: { shop: any; toast: (m: string) => void; onClose: () => void; api: (b: any) => Promise<Response>; start: Pick[] }) {
  const [l, setL] = useState(start); const [busy, setBusy] = useState(''); const [fini, setFini] = useState(false);
  const maj = (cle: string, c: Partial<Pick>) => setL((x) => x.map((p) => p.cle === cle ? { ...p, ...c } : p));
  async function photo(i: { u: string; c?: number[] }): Promise<string | null> {
    for (const lit of [() => fetch(i.u, { mode: 'cors', credentials: 'omit' }), () => api({ img: i.u })]) {
      try { const r = await lit(); if (!r.ok) continue; const b0 = await r.blob(); if (!/^image\/(jpeg|png|webp|gif)$/.test(b0.type)) continue; const b = await recadre(b0, i.c); return await uploadFile(sb(), shop.id, new File([b], 'photo.' + b.type.slice(6).replace('jpeg', 'jpg'), { type: b.type }), 'produits'); } catch { /* autre chemin */ }
    }
    return null;
  }
  async function lancer() {
    const todo = l.filter((p) => p.on && p.etat !== 'ok'); const ids = new Map<string, string>(); let ligne = 0, brouillon = 0;
    for (const [n, p] of todo.entries()) {
      setBusy((n + 1) + ' sur ' + todo.length + ' : ' + p.name); maj(p.cle, { etat: 'cours', msg: '' });
      try {
        const all = [...p.images, ...p.media]; const got = await Promise.all(all.map(photo)); const miennes = await Promise.all((p.files || []).map((f) => uploadFile(sb(), shop.id, f, 'produits')));
        const images = [...miennes, ...(got.slice(0, p.images.length).filter(Boolean) as string[])];
        if (!images.length && p.images.length) throw new Error('Photos non copiées. Vérifiez votre connexion.');
        const media = got.slice(p.images.length).filter(Boolean).map((url) => ({ type: 'image', url })); const enLigne = pret(p); const cost = num(p.cost) < p.price ? num(p.cost) : 0;
        // Toujours créé hors ligne : la mise en ligne vient seulement quand les packs sont enregistrés aussi.
        const { data, error } = await sb().from('products').insert({ shop_id: shop.id, name: p.name, tagline: p.tagline || null, description: p.description, price: p.price, cost, stock: num(p.stock), images, blocks: [...p.blocks, ...media], closer_pitch: p.pitch || null, active: false }).select('id').single();
        if (error || !data) throw new Error(errText(error)); ids.set(p.cle, data.id);
        const jeter = async (e: any) => { await sb().from('products').delete().eq('id', data.id); ids.delete(p.cle); throw new Error(errText(e)); };
        if (p.packs.length) { const o = await sb().from('product_offers').insert(p.packs.map(([quantity, bundle_price], i) => ({ product_id: data.id, quantity, bundle_price, free_shipping: true, highlight: i === 0 }))); if (o.error) await jeter(o.error); }
        if (enLigne) { const u = await sb().from('products').update({ active: true }).eq('id', data.id); if (u.error) await jeter(u.error); ligne++; } else brouillon++;
        const perdues = all.length - got.filter(Boolean).length; maj(p.cle, { etat: 'ok', msg: (enLigne ? 'En ligne' : 'Brouillon') + (perdues ? ', ' + perdues + ' photo non copiée' : '') });
      } catch (x: any) { maj(p.cle, { etat: 'ko', msg: x?.message || 'Échec' }); }
    }
    // Produits qui vont ensemble : proposés l'un avec l'autre.
    for (const p of todo) if (p.lien && ids.has(p.cle) && ids.has(p.lien)) await sb().from('products').update({ upsell_product_id: ids.get(p.lien), upsell_discount: 10 }).eq('id', ids.get(p.cle)!);
    setBusy(''); setFini(true); toast(ligne + ' en ligne' + (brouillon ? ', ' + brouillon + ' en brouillon' : ''));
  }
  const choisis = l.filter((p) => p.on && p.etat !== 'ok'); const prets = choisis.filter(pret).length; const attente = choisis.length - prets; const ko = l.some((p) => p.etat === 'ko');
  return <Sheet wide title="Sélection préparée" onClose={() => { if (!busy || confirm('La copie est en cours. Fermer quand même ?')) onClose(); }}>
    <p className="muted">Tapez votre <b>prix d’achat</b> et votre <b>stock</b>. Un produit complet, avec photo, part en ligne tout de suite. Sinon, il reste en brouillon.</p>
    <p className="se-r">Les calculs comptent {fmt(Math.max(0, ...l.map((p) => p.pub)))} de pub par commande et 3 colis refusés sur 10. Ce sont des hypothèses.</p>
    <ul className="se-l">{l.map((p) => { const c = num(p.cost); const net = resteParVente(p.price, c, p.pub); const max = achatMax(p.price, p.pub); return <li key={p.cle} className={(p.on ? '' : 'off ') + p.etat}>
      <label className="se-h"><input type="checkbox" checked={p.on} disabled={!!busy || p.etat === 'ok'} onChange={(e) => maj(p.cle, { on: e.target.checked })} />{p.files?.length || p.images.length ? <img src={p.files?.length ? apercu(p.files[0]) : p.images[0].u} alt="" loading="lazy" /> : <i className="se-v">Photo</i>}<span><b>{p.name}</b><small>{fmt(p.price)}{p.packs.map(([q, v]) => ' · ' + q + ' pour ' + fmt(v)).join('')}</small>{p.preuve && <small>{p.preuve}</small>}{p.deja && <small className="w">Déjà dans Zelvo sous ce nom</small>}</span></label>
      {p.etat === 'ok' ? <p className="se-r ok" role="status">{p.msg} ✓</p> : p.on && <>{!p.images.length && <label className="se-p"><input type="file" accept="image/*" multiple disabled={!!busy} onChange={(e) => { const f = [...(e.target.files || [])].filter((x) => x.type.startsWith('image/')).slice(0, 8); if (f.length) maj(p.cle, { files: f }); e.target.value = ''; }} /><span className="btn ghost">{p.files?.length ? p.files.length + ' photo' + (p.files.length > 1 ? 's' : '') + ' · Changer' : 'Ajouter vos photos'}</span></label>}<div className="se-i"><label>Prix d’achat<input inputMode="numeric" value={p.cost} disabled={!!busy} placeholder={'max ' + max} onChange={(e) => maj(p.cle, { cost: e.target.value })} /></label><label>Stock<input inputMode="numeric" value={p.stock} disabled={!!busy} placeholder="0" onChange={(e) => maj(p.cle, { stock: e.target.value })} /></label></div>
        <p className={'se-r' + (c && net < 2500 ? ' w' : '')}>{!c ? 'Solide si vous l’achetez ' + fmt(max) + ' ou moins.' : c >= p.price ? 'Le prix d’achat dépasse le prix de vente.' : net <= 0 ? 'À ce prix d’achat, vous perdez de l’argent avec la pub.' : 'Il vous reste environ ' + fmt(net) + ' par vente livrée, pub comprise' + (net < 2500 ? '. C’est fragile.' : '.')}</p>
        {p.etat && <p className="se-r w">{p.etat === 'cours' ? 'Copie…' : p.msg}</p>}</>}
    </li>; })}</ul>
    <div className="yc-b">{busy ? <p role="status">{busy}. Gardez cette page ouverte.</p> : fini && !ko ? <button className="btn primary" onClick={onClose}>Voir mes produits</button> : <><button className="btn primary" disabled={!choisis.length} onClick={lancer}>{!choisis.length ? 'Cochez au moins un produit' : prets ? 'Mettre ' + prets + ' produit' + (prets > 1 ? 's' : '') + ' en ligne' : 'Enregistrer ' + attente + ' brouillon' + (attente > 1 ? 's' : '')}</button>{prets > 0 && attente > 0 && <p className="muted se-n">{attente} incomplet{attente > 1 ? 's restent' : ' reste'} en brouillon (photo, prix d’achat ou stock).</p>}</>}</div>
  </Sheet>;
}
