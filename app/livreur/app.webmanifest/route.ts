// Manifeste de l'application livreur : s'installe sur l'écran d'accueil et s'ouvre directement sur /livreur.
export const dynamic = 'force-static';
export function GET() {
  return new Response(JSON.stringify({
    id: '/livreur', name: 'Zelvo Livreur', short_name: 'Livreur', start_url: '/livreur', scope: '/livreur', display: 'standalone',
    background_color: '#F4F2EC', theme_color: '#F4F2EC', lang: 'fr',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  }), { headers: { 'content-type': 'application/manifest+json' } });
}
