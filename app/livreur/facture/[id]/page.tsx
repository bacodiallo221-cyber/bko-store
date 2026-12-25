import StaffInvoice from '@/components/StaffInvoice';
export const metadata = { title: 'Facture', robots: { index: false } };
// Facture prégénérée pour le livreur ou le closeur d'une commande confirmée.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StaffInvoice orderId={(await params).id} />;
}
