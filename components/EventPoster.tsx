import { productPath } from '@/lib/seo';
// Affiche de la fête sur l'accueil : le produit choisi par le vendeur, avec son prix et son pack réels du moment.
import Link from 'next/link';
import { fmt } from '@/lib/format';
import { shopAmbiance } from '@/lib/ambiances';
export default function EventPoster({ shop, products, base }: { shop: any; products: any[]; base: string }) {
  const b = shop?.banner; const p = b?.product_id ? products.find((x) => x.id === b.product_id && x.stock > 0) : null; if (!p) return null;
  const am = shopAmbiance(shop); const own = b.title && b.title !== am?.title; const o = (p.offers || []).find((x: any) => x.quantity === 2);
  return <Link href={base + productPath(p)} className="fev" aria-label={String(b.title || am?.title || '') + ' ' + p.name}>
    <span className="fev-a">{p.images?.[0] ? <img src={p.images[0]} alt="" loading="lazy" /> : <i>{p.name.slice(0, 2).toUpperCase()}</i>}</span>
    <span className="fev-t"><b>{own ? String(b.title).slice(0, 90) : p.name}</b>{own ? <span>{p.name}</span> : p.tagline && <span>{p.tagline}</span>}<strong>{fmt(p.price, p.cur)}</strong>
      {o && <em>2 pièces à {fmt(o.bundle_price, p.cur)}{o.free_shipping ? ', livraison offerte' : ''}</em>}<u>Commander</u></span></Link>;
}
