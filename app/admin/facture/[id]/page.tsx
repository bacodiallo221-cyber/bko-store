import InvoiceDoc from '@/components/admin/InvoiceDoc';
export const metadata = { title: 'Facture', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <InvoiceDoc id={(await params).id} />;
}
