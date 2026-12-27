import type { MetadataRoute } from 'next';
import { productPath } from '@/lib/seo';
import { getStore, siteUrl } from '@/lib/store';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteUrl();
  const store = await getStore();
  const pages = ['', '/produits', '/catalogue', '/aide', '/contact', '/conditions', '/mentions', '/confidentialite'].map((p) => ({ url: base + p, changeFrequency: 'weekly' as const }));
  return [...pages, ...((store?.categories || []).map((c: any) => ({ url: base + '/collection/' + c.slug, changeFrequency: 'weekly' as const }))), ...((store?.products || []).map((p: any) => ({ url: base + productPath(p), changeFrequency: 'daily' as const, images: (p.images || []).slice(0, 5).map((u: string) => (/^https?:/.test(u) ? u : base + u).replace(/&/g, '&amp;')) })))];
}
