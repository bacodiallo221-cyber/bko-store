import { promesse } from '@/lib/livraison';
import Pixels from '@/components/Pixels';
import { base } from '@/lib/store';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getStore } from '@/lib/store';
import { fmt, num } from '@/lib/format';
import { Header, Footer, NotReady } from '@/components/Shell';
import Consent from '@/components/Consent';
import OrderForm from '@/components/OrderForm';
import IntlOrderForm from '@/components/IntlLazy';
import Blocks from '@/components/Blocks';
import { Countdown, StickyCta, Gallery, Tabs } from '@/components/Urgency';
import { ProductCard } from '@/components/Showcase';
import ProductLanding from '@/components/ProductLanding';
import { getPreview, SHOP_SLUG } from '@/lib/supabase';
import Fresh from '@/components/Fresh';
import { siteUrl } from '@/lib/store';
import { cut, findByLink, productId, productPath, seoDesc, seoTitle } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(props: { params: Promise<{ id: string }>; searchParams: Promise<{ apercu?: string }> }) {
  const seg = (await props.params).id, params = { id: productId(seg) }, searchParams = await props.searchParams;
  if (searchParams?.apercu) return { title: 'Aperçu', robots: { index: false, follow: false } };
  const store = await getStore(); const p: any = store && findByLink(store.products as any[], seg);
  if (!p) return {};
  // Google : titre et description calculés depuis la fiche. WhatsApp et Facebook : le nom, le prix et « paiement à la livraison ».
  const city = store.shop.city_label || 'Bamako'; const url = (await base()) + productPath(p);
  const d = [Number(p.price) ? Number(p.price).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' F' : '', 'Paiement à la livraison', p.tagline || p.description?.slice(0, 110)].filter(Boolean).join(' · ');
  return { title: seoTitle(p, city, store.shop.name), description: seoDesc(p, city), alternates: { canonical: url }, openGraph: { title: p.name, description: d, url, images: p.images?.slice(0, 1), type: 'website', siteName: store.shop.name, locale: 'fr_FR' }, twitter: { card: 'summary_large_image', title: p.name, description: d, images: p.images?.slice(0, 1) } };
}

export default async function ProductPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ apercu?: string }> }) {
  const seg = (await props.params).id, params = { id: productId(seg) }, searchParams = await props.searchParams;
  const B = await base();
  const store = await getStore();
  if (!store) return <NotReady />;
  const { shop } = store;
  let p: any = findByLink(store.products as any[], seg);
  // Ancien lien ou nom changé : le client arrive sur l'adresse courte, avec le suivi de la pub intact.
  if (p && !(props as any).court && !searchParams?.apercu && p.link && seg !== p.link) {
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(searchParams || {})) for (const x of Array.isArray(v) ? v : [v]) if (x != null) q.append(k, String(x));
    redirect(B + '/' + p.link + (q.size ? '?' + q : ''));
  }
  // Aperçu du vendeur : la page d'un brouillon, avec le lien secret (formulaire désactivé).
  let preview = false;
  if (searchParams?.apercu) {
    const d = await getPreview(params.id, String(searchParams.apercu));
    if (d) { p = { ...(p || {}), ...d, cur: p?.cur || 'XOF' }; preview = !d.active; }
  }
  if (!p) notFound();
  const off = p.compare_price ? Math.round((1 - p.price / p.compare_price) * 100) : 0;
  const showStock = p.stock > 0 && (p.stock_display === 'always' || (p.stock_display === 'low' && p.stock <= (p.low_stock_at || 10)));
  const reviews = p.reviews || [];
  const avg = reviews.length ? reviews.reduce((a: number, r: any) => a + r.rating, 0) / reviews.length : 0;
  const blocks = Array.isArray(p.blocks) ? p.blocks : [];
  const desc = blocks.filter((b: any) => b.type !== 'faq'); const faq = blocks.filter((b: any) => b.type === 'faq');
  const cat = (store.categories || []).find((c: any) => c.id === p.category_id);
  const related = [...store.products.filter((x: any) => x.id !== p.id && x.stock > 0 && x.category_id && x.category_id === p.category_id),
    ...store.products.filter((x: any) => x.id !== p.id && x.stock > 0 && x.category_id !== p.category_id)].slice(0, 4);
  // Page de vente moderne par défaut ; « classique » garde l'ancienne mise en page à onglets.
  const rv = p.reviews || [];
  const site = await siteUrl(); const abs = (u: string) => /^https?:/.test(u) ? u : site + u; const url = site + B + productPath(p);
  const zone = (store.zones || []).find((z: any) => z.mode === 'livreur' && !z.by_distance); const qa = faq.flatMap((b: any) => (b.items || []).filter((x: any) => x?.q && x?.a));
  const ld: any[] = [{ '@context': 'https://schema.org', '@type': 'Product', '@id': url, url, sku: p.id, name: p.name, image: (p.images || []).map(abs), description: cut([p.tagline, p.description].filter(Boolean).join('. ').replace(/([.!?])\s*\./g, '$1') || p.name, 900), ...(cat ? { category: cat.name } : {}),
    offers: { '@type': 'Offer', url, price: p.price, priceCurrency: p.cur || 'XOF', itemCondition: 'https://schema.org/NewCondition', availability: 'https://schema.org/' + (p.stock > 0 ? 'InStock' : 'OutOfStock'), seller: { '@type': 'Organization', name: store.shop.name },
      ...(p.promo_ends_at ? { priceValidUntil: String(p.promo_ends_at).slice(0, 10) } : {}),
      ...(zone ? { shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: p.free_delivery ? 0 : Number(p.client_fees?.['1'] ?? zone.fee) || 0, currency: p.cur || 'XOF' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: store.country || 'ML' } } } : {}) },
    ...(rv.length ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: (rv.reduce((x: number, r: any) => x + r.rating, 0) / rv.length).toFixed(1), reviewCount: rv.length } } : {}) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ n: store.shop.name, u: site + (B || '/') }, cat ? { n: cat.name, u: site + B + '/collection/' + cat.slug } : { n: 'Produits', u: site + B + '/produits' }, { n: p.name, u: url }].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.n, item: x.u })) },
    ...(qa.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.slice(0, 10).map((x: any) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) }] : [])];
  const Ld = preview ? null : <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />;
  if (p.page_style !== 'classique' || preview) return <>{Ld}{!preview && <Fresh slug={store.shop.slug || SHOP_SLUG} sig={store.sig} />}<ProductLanding store={store} p={p} B={B} cat={cat} related={related} preview={preview} /></>;
  return (
    <main className="wrap">
      <Header shop={shop} categories={store.categories} active={cat ? 'c:' + cat.slug : 'all'} />
      <Consent /><Pixels meta={shop.pixel_meta} tiktok={shop.pixel_tiktok} product={{ id: p.id, name: p.name, price: p.price }} />
      <nav className="crumb2" aria-label="Fil d’Ariane"><Link href={B || '/'}>Accueil</Link> / {cat ? <Link href={B + '/collection/' + cat.slug}>{cat.name}</Link> : <Link href={B + '/produits'}>Produits</Link>}</nav>
      <div className="pp">
        <Gallery images={p.images || []} name={p.name} badge={off >= 5 ? '−' + off + ' %' : null} />
        <div>
          <h1>{p.name}</h1>
          {p.tagline && <p className="tagline">{p.tagline}</p>}
          {reviews.length > 0 && <a href="#avis" className="stars-line"><span className="stars">{'★'.repeat(Math.round(avg))}</span> {reviews.length} avis client{reviews.length > 1 ? 's' : ''}</a>}
          <div className="pricebig">{fmt(p.price, p.cur)}{p.compare_price && <s className="was">{num(p.compare_price)}</s>}</div>
          {p.compare_price && <p className="save">Vous économisez {fmt(p.compare_price - p.price, p.cur)}</p>}
          {p.promo_ends_at && <Countdown until={p.promo_ends_at} daily={!!p.promo_daily} after={'le prix repasse à ' + fmt(p.compare_price, p.cur) + (p.promo_daily ? ' jusqu’à demain ' + p.promo_daily.f + ' h' : '')} />}
          {showStock && <div className="stockline"><span className="dotlive" />{p.stock <= (p.low_stock_at || 10) ? <>Plus que <b>{p.stock} pièce{p.stock > 1 ? 's' : ''}</b> en stock</> : <>En stock : <b>{p.stock} pièces</b></>}
            <span className="bar"><i style={{ width: Math.max(6, Math.min(100, (p.stock / Math.max(p.low_stock_at || 10, p.stock, 1)) * 100)) + '%' }} /></span></div>}
          <ul className="badges4">
            <li><b>Paiement à la livraison</b><span>Vous payez en main propre</span></li>
            <li><b>Satisfait ou remboursé</b><span>{shop.refund_days || 2} jours après réception</span></li>
            <li><b>{store.market ? (p.delivery === 'km' && store.market.km_on ? 'Livraison selon la distance' : 'Livraison gratuite') : p.free_delivery ? 'Livraison gratuite' : promesse(shop).titre}</b><span>{store.market ? 'à ' + store.market.city + ' · autres villes par transfert' : promesse(shop).note + ' · régions en 48 h'}</span></li>
            <li><b>Service client</b><span>Réponse sur WhatsApp</span></li>
          </ul>
          <div id="commander">{store.shop.pause ? <div className="pz" role="status"><b>Commandes en pause</b><p>Reprise le {new Date(store.shop.pause.until).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.{store.shop.pause.note ? ' ' + store.shop.pause.note : ''}</p></div> : store.market ? <IntlOrderForm product={p} store={store} /> : <OrderForm product={p} zones={store.zones} shop={shop} />}</div>
        </div>
      </div>
      <Tabs tabs={[
        ...(p.description || desc.length ? [{ id: 'desc', label: 'Description', body: <>{p.description && <p className="lead2">{p.description}</p>}<Blocks blocks={desc} /></> }] : []),
        ...(reviews.length ? [{ id: 'avis', label: 'Avis (' + reviews.length + ')', body: <div id="avis">
          <div className="z-rsum"><div className="big">{avg.toFixed(1).replace('.', ',')}<small>{reviews.length} avis</small></div>
            <div className="bars">{[5, 4, 3, 2, 1].map((k) => { const n = reviews.filter((r: any) => r.rating === k).length; const pc = Math.round((n / reviews.length) * 100); return <div key={k} className="rb">{k}★<i><b style={{ width: pc + '%' }} /></i>{pc} %</div>; })}</div></div>
          <div className="rv-grid">{reviews.map((r: any, i: number) => (
            <figure key={i} className="rv">{r.image_url && <img src={r.image_url} alt={'Retour de ' + r.author} loading="lazy" />}
              <figcaption><span className="stars">{'★'.repeat(r.rating)}</span>{r.body && <p>« {r.body} »</p>}<b>{r.author}</b>{r.city && <span className="muted" style={{ display: 'inline' }}> · {r.city}</span>}</figcaption></figure>))}</div></div> }] : []),
        { id: 'liv', label: 'Livraison et questions', body: <>
          <div className="z-dl">
            <div><b>{promesse(shop).titre} à {shop.city_label || 'Bamako'}</b><p>{shop.cutoff_hour != null ? promesse(shop).phrase + ' ' : ''}Le livreur vous appelle et vient chez vous. Le prix dépend de la distance et s’affiche quand vous tapez votre quartier.</p></div>
            <div><b>Régions · 48 à 72 h</b><p>Envoi par car avec la compagnie de votre choix. {shop.region_payment === 'avance' ? 'Paiement avant l’envoi : nous vous expliquons au téléphone.' : 'Nous envoyons le colis, vous recevez la preuve, puis vous payez par Orange Money ou Wave.'}</p></div>
            <div><b>Paiement</b><p>En espèces, à la réception, après avoir vu votre colis.</p></div>
            <div><b>Retour</b><p>Satisfait ou remboursé sous {shop.refund_days || 2} jours.</p></div>
          </div>
          <Blocks blocks={faq} /></> },
      ]} />
      {related.length > 0 && <section className="homeblock"><div className="section-h"><h2>Vous aimerez aussi</h2></div>
        <div className="grid2">{related.map((x: any, i: number) => <ProductCard key={x.id} p={x} i={i} loyalty={Number(shop.loyalty_percent) || 0} />)}</div></section>}
      <Footer shop={shop} />
      {p.stock > 0 && <StickyCta label={'Commander — ' + fmt(p.price, p.cur)} />}
    </main>
  );
}
