import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/store';
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/livreur', '/equipe', '/connexion', '/api', '/auth'] }], sitemap: siteUrl() + '/sitemap.xml' };
}
