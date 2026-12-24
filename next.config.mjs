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
  poweredByHeader: false,
  async headers() { return [{ source: '/:path*', headers: security }]; },
};
export default nextConfig;
