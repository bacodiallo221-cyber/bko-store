/** @type {import('next').NextConfig} */
// En-têtes de sécurité : pas d'affichage de Zelvo dans le cadre d'un autre site (vol de clics),
// pas de devinette de type de fichier, liens sortants sans l'adresse complète, HTTPS imposé.
const security = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), payment=()' },
];
const nextConfig = {
  images: { unoptimized: true },
  // Numéro de version gravé à la construction, chez n'importe quel hébergeur (Netlify, Vercel…) : les apps installées savent quand se mettre à jour.
  env: { ZV_BUILD: process.env.DEPLOY_ID || process.env.VERCEL_DEPLOYMENT_ID || process.env.COMMIT_REF || process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()), ZV_HOST: process.env.NETLIFY ? 'Netlify' : process.env.VERCEL ? 'Vercel' : '' },
  poweredByHeader: false,
  async headers() { return [{ source: '/:path*', headers: security },
    // Polices gardées dans le téléphone : les visites suivantes s'ouvrent sans les retélécharger.
    { source: '/:f(titre|texte).woff2', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/icones.woff2', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] }]; },
};
export default nextConfig;
