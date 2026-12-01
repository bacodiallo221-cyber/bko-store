import DriverApp from '@/components/DriverApp';
export const metadata = { title: 'Espace équipe', manifest: '/livreur/app.webmanifest', robots: { index: false } };
export default function Livreur() {
  return <DriverApp />;
}
