'use client';
// « Visible sur Google » dans la fiche produit : aperçu du résultat, points à compléter, aide à la rédaction.
import { I } from '@/lib/icons';
import { cut, productPath, seoChecks, seoDesc, seoTitle } from '@/lib/seo';
export default function SeoPanel({ f, blocks, shop, id, ai, busy, onWrite }: { f: any; blocks: any[]; shop: any; id?: string; ai: boolean; busy: boolean; onWrite: () => void }) {
  const city = shop.home_city || 'Bamako'; const list = seoChecks({ name: f.name, tagline: f.tagline, description: f.description, images: f.images, category_id: f.category_id, blocks }); const ok = list.filter((x) => x.ok).length;
  const host = typeof location !== 'undefined' ? location.host : ''; const path = productPath({ id: id || '', name: f.name || 'produit' }).replace(/^\//, '').replace(/-?[0-9a-f-]{36}$/, '').replace(/-$/, '');
  return <section className="seo-p"><div className="seo-h"><b>{I.search} Visible sur Google</b><span className={'badge ' + (ok >= 5 ? 't-ok' : 't-warn')}>{ok} sur {list.length}</span></div>
    <div className="seo-g" aria-label="Aperçu dans Google"><small>{host} › {cut(path.replace('produit/', 'produit › '), 60)}</small><strong>{f.name.trim() ? seoTitle(f, city, shop.name) + ' · ' + shop.name : 'Nom du produit'}</strong><span>{seoDesc({ ...f, price: String(f.price).replace(/\D/g, '') }, city)}</span></div>
    <ul>{list.map((x) => <li key={x.k} className={x.ok ? 'ok' : ''}>{x.ok ? '✓' : '○'} {x.t}</li>)}</ul>
    {ai && <button type="button" className="btn sm" disabled={busy || f.name.trim().length < 3} onClick={onWrite}>{busy ? 'Rédaction en cours…' : <>{I.sparkles} Rédiger pour Google avec l’IA</>}</button>}
    <p className="muted">Titre, adresse, prix et stock sont mis à jour pour Google tout seuls. L’apparition prend de quelques jours à quelques semaines, et la place dépend aussi des autres sites.</p></section>;
}
