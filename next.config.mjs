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
// Pages publiques gardées en mémoire près du visiteur : elles s'ouvrent sans réveiller le serveur ni interroger la base.
// Fraîches 60 secondes, puis servies pendant que la suivante se prépare. components/Fresh.tsx vérifie prix et stock à chaque visite.
// Les liens de pub (fbclid, utm…) partagent la même copie. Jamais les pages qui dépendent du visiteur : suivi, vérification, produits, aperçu, api.
const vary = 'query=pays|apercu|__b|maj,cookie=mk,country=' + 'bf bj cd cg ci cm fr ga gh gn ma ml mr ne ng sn td tg'.split(' ').join('|');
const garde = (s) => [{ key: 'Netlify-CDN-Cache-Control', value: s }, { key: 'Netlify-Vary', value: vary }];
const vitrine = garde('public, s-maxage=60, stale-while-revalidate=86400');
const coquille = garde('public, s-maxage=3600, stale-while-revalidate=604800'); // espaces vendeur et équipe : la page est vide, les données arrivent après connexion
const RESERVE = 'admin|aide|api|auth|avis|catalogue|collection|conditions|confidentialite|connexion|contact|course|equipe|installer|livreur|mentions|produit|produits|suivi|verifier|b';
const nextConfig = {
  images: { unoptimized: true },
  // Numéro de version gravé à la construction, chez n'importe quel hébergeur (Netlify, Vercel…) : les apps installées savent quand se mettre à jour.
  env: { ZV_BUILD: process.env.DEPLOY_ID || process.env.VERCEL_DEPLOYMENT_ID || process.env.COMMIT_REF || process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()), ZV_HOST: process.env.NETLIFY ? 'Netlify' : process.env.VERCEL ? 'Vercel' : '' },
  poweredByHeader: false,
  async headers() { return [{ source: '/:path*', headers: security },
    { source: '/', headers: vitrine }, { source: '/:p(aide|conditions|contact|confidentialite|mentions)', headers: vitrine },
    { source: '/:lien((?!(?:' + RESERVE + ')$)[a-z0-9]+(?:-[a-z0-9]+)*)', headers: vitrine },
    { source: '/:p(admin|equipe|livreur|connexion|installer)', headers: coquille },
    // Polices gardées dans le téléphone : les visites suivantes s'ouvrent sans les retélécharger.
    { source: '/:f(titre|texte).woff2', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/icones.woff2', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] }]; },
};
export default nextConfig;
