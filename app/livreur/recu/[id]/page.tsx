import PayoutReceipt from '@/components/PayoutReceipt';
export const metadata = { title: 'Reçu de paiement', robots: { index: false } };
// Reçu de paiement d'un closeur (le closeur concerné ou la boutique).
export default function Page({ params }: { params: { id: string } }) {
  return <PayoutReceipt id={params.id} />;
}
