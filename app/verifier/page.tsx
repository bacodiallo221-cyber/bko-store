import { getStore } from '@/lib/supabase';
import { Header, Footer, NotReady } from '@/components/Shell';
import VerifyNumber from '@/components/VerifyNumber';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vérifier un numéro' };

export default async function Verifier() {
  const store = await getStore(); if (!store) return <NotReady />;
  return (
    <main className="wrap"><Header shop={store.shop} categories={store.categories} />
        <section className="vf" style={{ maxWidth: 640, marginInline: 'auto' }}>
          <span className="vf-eye">Sécurité</span>
          <h1>Quelqu’un vous a appelé au nom de {store.shop.name} ?</h1>
          <p>Entrez son numéro : on vous dit tout de suite s’il s’agit bien de la boutique ou d’un de nos livreurs. Ne payez jamais un colis à une personne dont le numéro n’est pas reconnu ici.</p>
          <VerifyNumber />
          <ul className="vf-tips">
            <li>Nos livreurs ne vous demandent jamais d’envoyer de l’argent à l’avance : vous payez à la livraison, après avoir vu le colis.</li>
            <li>Pour une nouvelle commande, passez toujours par le site ou le WhatsApp de la boutique, pas par le numéro personnel d’un livreur.</li>
          </ul>
        </section>
      <Footer shop={store.shop} />
    </main>
  );
}
