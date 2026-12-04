// Manifeste de l'app équipe (livreur ou closeur) : s'installe et s'ouvre directement sur /equipe.
export const dynamic = 'force-static';
export function GET() {
  return new Response(JSON.stringify({
    id: '/equipe', name: 'Zelvo Équipe', short_name: 'Zelvo Équipe', description: 'Livraisons, appels et paiements de l’équipe.',
    start_url: '/equipe', scope: '/', display: 'standalone', orientation: 'portrait',
    background_color: '#F4F2EC', theme_color: '#F4F2EC', lang: 'fr',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  }), { headers: { 'content-type': 'application/manifest+json' } });
}
