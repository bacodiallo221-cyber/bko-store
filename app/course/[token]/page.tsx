import DelegateApp from '@/components/DelegateApp';
export const metadata = { title: 'Livraison confiée', robots: { index: false } };
export default function Course({ params }: { params: { token: string } }) {
  return <DelegateApp token={params.token} />;
}
