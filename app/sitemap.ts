import type { MetadataRoute } from 'next';
import { getStore, siteUrl } from '@/lib/store';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteUrl();
  const store = await getStore();
  const pages = ['', '/produits', '/catalogue', '/aide', '/contact', '/suivi', '/conditions', '/mentions', '/confidentialite'].map((p) => ({ url: base + p, changeFrequency: 'weekly' as const }));
  return [...pages, ...((store?.categories || []).map((c: any) => ({ url: base + '/collection/' + c.slug, changeFrequency: 'weekly' as const }))), ...((store?.products || []).map((p: any) => ({ url: base + '/produit/' + p.id, changeFrequency: 'daily' as const })))];
}
