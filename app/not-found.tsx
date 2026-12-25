import { base } from '@/lib/store';
import Link from 'next/link';
import { getStore } from '@/lib/store';
import { Header, Footer } from '@/components/Shell';

export default async function NotFound() {
  const B = await base();
  const store = await getStore();
  return (
    <main className="wrap">{store && <Header shop={store.shop} categories={store.categories} />}
      <section className="hero"><span className="kicker">Erreur 404</span><h1>Cette page n’existe plus</h1>
        <p>Le produit a peut-être été retiré, ou le lien est incomplet.</p>
        <p style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}><Link className="btn primary" href={B + '/produits'}>Voir tous les produits</Link><Link className="btn" href={B + '/contact'}>Nous contacter</Link></p></section>
      {store && <Footer shop={store.shop} />}
    </main>
  );
}
