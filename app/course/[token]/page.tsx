import DelegateApp from '@/components/DelegateApp';
export const metadata = { title: 'Livraison confiée', robots: { index: false } };
export default async function Course({ params }: { params: Promise<{ token: string }> }) {
  return <DelegateApp token={(await params).token} />;
}
