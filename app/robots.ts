import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/store';
export const dynamic = 'force-dynamic';
export default async function robots(): Promise<MetadataRoute.Robots> {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/livreur', '/equipe', '/connexion', '/api', '/auth'] }], sitemap: await siteUrl() + '/sitemap.xml' };
}
