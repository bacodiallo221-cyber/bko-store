'use client';
// Import depuis YouCan : le vendeur colle le lien de sa boutique, coche ses produits, et les fiches arrivent en brouillon avec leurs photos.
import { useState } from 'react';
import { sb } from '@/lib/supabase';
import { fmt, errText } from '@/lib/format';
import { I } from '@/lib/icons';
import { empreinte, fiche, lireSelection, type Fiche } from '@/lib/importer';
import { Sheet, uploadFile } from './ui';
import Selection, { type Pick } from './Selection';

type Item = { id: string; slug: string; price: number; compare: number; f: Fiche; note: string; warn: boolean; on: boolean; etat: '' | 'cours' | 'ok' | 'ko'; msg?: string };
const cle = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const FAIBLES = new Set(['rechargeable', 'electrique', 'portable', 'pliable', 'maison', 'cuisine', 'pro', 'mini', 'pack', 'avec', 'sans', 'pour']);
const mots = (s: string) => new Set(cle(s).split(' ').filter((w) => w.length > 4 && !FAIBLES.has(w)));
const ERR: Record<string, string> = { BAD_LINK: 'Ce lien n’est pas une boutique YouCan. Exemple : ma-boutique.youcan.store', SHOP_CLOSED: 'YouCan ne répond pas. Vérifiez que la boutique est ouverte au public, puis réessayez.', AUTH_REQUIRED: 'Reconnectez-vous, puis réessayez.' };

export default function ImportYouCan({ shop, all, toast, onClose }: { shop: any; all: any[]; toast: (m: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState(''); const [items, setItems] = useState<Item[] | null>(null); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [free, setFree] = useState(false); const [fini, setFini] = useState(false); const [sel, setSel] = useState<Pick[] | null>(null);
  const api = async (body: any) => { const { data } = await sb().auth.getSession(); return fetch('/api/importer', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token || '') }, body: JSON.stringify(body) }); };
  async function lire(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy('Lecture de votre boutique…');
    try {
      const raw: any[] = [];
      for (let page = 1; page <= 60; page++) { const r = await api({ url, page }); const j = await r.json(); if (!r.ok) throw new Error(j.error); const neufs = j.items.filter((x: any) => !raw.some((y) => y.id === x.id)); raw.push(...neufs); setBusy('Lecture de votre boutique… ' + raw.length + ' produits'); if (!j.more || !neufs.length) break; }
      if (!raw.length) throw new Error('SHOP_CLOSED');
      const vus = new Map<string, string>(); const deja = all.map((p) => ({ n: cle(p.name), m: mots(p.name), name: p.name }));
      setItems(raw.filter((p) => p.price > 0).map((p): Item => {
        const f = fiche(p); const e2 = empreinte(p.html); const jumeau = e2.length > 80 ? vus.get(e2) : undefined; if (!jumeau) vus.set(e2, f.name);
        const m = mots(f.name); const d = deja.find((x) => x.n === cle(f.name)) || deja.find((x) => [...x.m].filter((w) => m.has(w)).length >= 2);
        return { id: p.id, slug: p.slug, price: p.price, compare: p.compare, f, note: d ? 'Semble déjà dans Zelvo : ' + d.name : jumeau ? 'Même fiche que : ' + jumeau : '', warn: f.relire, on: !d && !jumeau, etat: '' };
      }));
    } catch (x: any) { setErr(ERR[x?.message] || 'Lecture impossible. Vérifiez votre connexion et réessayez.'); }
    setBusy('');
  }
  const maj = (id: string, c: Partial<Item>) => setItems((l) => l!.map((x) => x.id === id ? { ...x, ...c } : x));
  // La photo est copiée dans l'espace de la boutique : fermer YouCan plus tard ne casse rien.
  async function photo(u: string): Promise<string | null> {
    for (const lit of [() => fetch(u, { mode: 'cors', credentials: 'omit' }), () => api({ img: u })]) {
      try { const r = await lit(); if (!r.ok) continue; const b = await r.blob(); if (!/^image\/(jpeg|png|webp|gif)$/.test(b.type)) continue; return await uploadFile(sb(), shop.id, new File([b], 'youcan.' + b.type.slice(6).replace('jpeg', 'jpg'), { type: b.type }), 'produits'); } catch { /* autre chemin */ }
    }
    return null;
  }
  async function importer() {
    const l = items!.filter((x) => x.on && x.etat !== 'ok'); let ok = 0, manque = 0;
    for (const [n, it] of l.entries()) {
      setBusy('Copie ' + (n + 1) + ' sur ' + l.length + ' : ' + it.f.name); maj(it.id, { etat: 'cours' });
      try {
        const src = [...it.f.images, ...it.f.blocks.filter((b) => b.type === 'image').map((b) => b.url)]; const lien = new Map<string, string>(); let k = 0;
        await Promise.all([0, 1, 2, 3].map(async () => { while (k < src.length) { const u = src[k++]; const v = await photo(u); if (v) lien.set(u, v); } }));
        const images = it.f.images.map((u) => lien.get(u)).filter(Boolean) as string[]; const blocks = it.f.blocks.flatMap((b) => b.type !== 'image' ? [b] : lien.has(b.url) ? [{ ...b, url: lien.get(b.url) }] : []);
        const perdues = src.length - lien.size; if (src.length && !lien.size) throw new Error('Photos non copiées. Vérifiez votre connexion.');
        const { error } = await sb().from('products').insert({ shop_id: shop.id, name: it.f.name.slice(0, 120), tagline: it.f.tagline || null, description: it.f.description, price: it.price, compare_price: it.compare > it.price ? it.compare : null, cost: 0, stock: 0, images, blocks, active: false, free_delivery: free });
        if (error) throw new Error(errText(error)); ok++; manque += perdues; maj(it.id, { etat: 'ok', msg: perdues ? perdues + ' photo' + (perdues > 1 ? 's' : '') + ' non copiée' + (perdues > 1 ? 's' : '') : '' });
      } catch (x: any) { maj(it.id, { etat: 'ko', msg: x?.message || 'Échec' }); }
    }
    setBusy(''); setFini(true); toast(ok + ' produit' + (ok > 1 ? 's' : '') + ' copié' + (ok > 1 ? 's' : '') + ' en brouillon' + (manque ? ', ' + manque + ' photos à revoir' : ''));
  }
  // Une sélection préparée (fichier .json) : fiches déjà écrites, photos choisies, prix et packs.
  async function ouvrir(file?: File) {
    setErr(''); if (!file) return;
    try {
      if (file.size > 2_000_000) throw 0; const j = JSON.parse(await file.text()); const l = lireSelection(j); if (!l.length) throw 0;
      setSel(l.map((p) => ({ ...p, cost: '', stock: '', on: !all.some((x) => cle(x.name) === cle(p.name)), deja: all.some((x) => cle(x.name) === cle(p.name)), etat: '' })));
    } catch { setErr('Ce fichier n’est pas une sélection Zelvo.'); }
  }
  if (sel) return <Selection shop={shop} toast={toast} onClose={onClose} api={api} start={sel} />;
  const n = items?.filter((x) => x.on && x.etat !== 'ok').length || 0; const ko = items?.filter((x) => x.etat === 'ko').length || 0;
  return <Sheet wide title="Importer de YouCan" onClose={() => { if (!busy || confirm('La copie est en cours. Fermer quand même ?')) onClose(); }}>
    {!items ? <form onSubmit={lire}>
      <p className="muted">Collez le lien de votre boutique. Aucun mot de passe : Zelvo lit seulement ce que vos clients voient déjà.</p>
      <div className="field"><label htmlFor="yc">Lien de la boutique YouCan</label><input id="yc" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="ma-boutique.youcan.store" autoCapitalize="none" autoCorrect="off" inputMode="url" required /></div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn primary" disabled={!!busy}>{busy || 'Voir mes produits'}</button>
      <label className="yc-f"><b>Vous avez une sélection préparée ?</b><span className="muted">Ouvrez le fichier .json : textes, photos et prix sont déjà faits.</span><input type="file" accept=".json,application/json" onChange={(e) => { ouvrir(e.target.files?.[0]); e.target.value = ''; }} /><span className="btn ghost">Ouvrir le fichier</span></label>
    </form> : <>
      <p className="muted">{items.length} produits trouvés. Ils arrivent <b>en brouillon</b> : vos clients ne les voient pas tant que vous ne les mettez pas en ligne. Décochez ceux que vous ne vendez plus.</p>
      {!fini && <label className="yc-free"><input type="checkbox" checked={free} disabled={!!busy} onChange={(e) => setFree(e.target.checked)} /><span><b>Livraison offerte sur ces produits</b><span className="muted">Cochez si vos prix YouCan comprenaient déjà la livraison.</span></span></label>}
      <ul className="yc-l">{items.map((x) => <li key={x.id} className={x.etat}><label><input type="checkbox" checked={x.on} disabled={!!busy || x.etat === 'ok'} onChange={(e) => maj(x.id, { on: e.target.checked })} />
        {x.f.images[0] ? <img src={x.f.images[0]} alt="" loading="lazy" /> : <i />}<span><b>{x.f.name}</b><small>{fmt(x.price)}{x.compare > x.price ? ', barré ' + fmt(x.compare) : ''} · {x.f.images.length + x.f.blocks.filter((b) => b.type === 'image').length} photos</small>
          {x.note && <small className="w">{x.note}</small>}{x.warn && <small className="w">Texte à relire : il promet un effet sur la santé</small>}{x.msg && <small className="w">{x.msg}</small>}</span>
        <em>{x.etat === 'ok' ? 'Copié ✓' : x.etat === 'cours' ? 'Copie…' : x.etat === 'ko' ? 'Échec' : ''}</em></label></li>)}</ul>
      <div className="yc-b">{busy ? <p role="status">{busy}. Gardez cette page ouverte.</p> : fini && !ko ? <><p>C’est fait. Pour chaque produit, ajoutez le <b>prix d’achat</b> et le <b>stock</b>, relisez, puis mettez en ligne.</p><button className="btn primary" onClick={onClose}>Voir mes produits</button></>
        : <button className="btn primary" disabled={!n} onClick={importer}>{ko ? 'Réessayer (' + ko + ')' : n ? 'Copier ' + n + ' produit' + (n > 1 ? 's' : '') + ' en brouillon' : 'Cochez au moins un produit'}</button>}</div>
    </>}
  </Sheet>;
}
