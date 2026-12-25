import PayoutReceipt from '@/components/PayoutReceipt';
export const metadata = { title: 'Reçu de paiement', robots: { index: false } };
// Reçu de paiement d'un closeur (le closeur concerné ou la boutique).
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PayoutReceipt id={(await params).id} />;
}
