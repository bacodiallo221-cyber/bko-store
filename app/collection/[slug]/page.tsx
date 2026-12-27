import { base } from '@/lib/store';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import { Header, Footer, NotReady } from '@/components/Shell';
import { ProductCard } from '@/components/Showcase';

export const dynamic = 'force-dynamic';

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const store = await getStore(); const c = store?.categories?.find((x: any) => x.slug === params.slug);
  const city = store?.shop?.city_label || 'Bamako';
  return c ? { title: c.name + ' à ' + city, description: c.name + ' à ' + city + ' chez ' + store.shop.name + '. Commandez en ligne, payez à la livraison.', alternates: { canonical: (await base()) + '/collection/' + c.slug } } : {};
}

export default async function Collection(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const B = await base();
  const store = await getStore(); if (!store) return <NotReady />;
  const c = (store.categories || []).find((x: any) => x.slug === params.slug); if (!c) notFound();
  const items = store.products.filter((p: any) => p.category_id === c.id);
  const loyalty = Number(store.shop.loyalty_percent) || 0;
  return (
    <main className="wrap">
      <Header shop={store.shop} categories={store.categories} active={'c:' + c.slug} />
      <section className="col-hero"><span className="kicker"><Link href={B + '/catalogue'}>Catalogue</Link></span><h1>{c.name}</h1><p className="muted">{items.length} article{items.length > 1 ? 's' : ''} · paiement à la livraison</p></section>
      <div className="cat-chips">{(store.categories || []).map((x: any) => <Link key={x.id} href={B + '/collection/' + x.slug} className={x.slug === c.slug ? 'on' : ''}>{x.name}</Link>)}<Link href={B + '/produits'}>Tout voir</Link></div>
      {!items.length ? <p className="empty" style={{ marginTop: 16 }}>Aucun produit dans cette collection pour le moment.</p> :
        <div className="grid2">{items.map((p: any, i: number) => <ProductCard key={p.id} p={p} i={i} loyalty={loyalty} />)}</div>}
      <Footer shop={store.shop} />
    </main>
  );
}
