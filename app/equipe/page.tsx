import DriverApp from '@/components/DriverApp';
export const metadata = { title: 'Espace équipe', manifest: '/livreur/app.webmanifest', robots: { index: false } };
// Même application que /livreur : le livreur ou le closeur choisit son rôle à la connexion.
export default function Equipe() {
  return <DriverApp />;
}
