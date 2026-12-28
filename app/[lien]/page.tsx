// Adresse courte d'un produit : /lampe-flamme-retro. Même page que /produit/…, sans rien dupliquer.
import { notFound } from 'next/navigation';
import ProductPage, { generateMetadata as meta } from '@/app/produit/[id]/page';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ lien: string }>; searchParams: Promise<any> };
const seg = async (p: P) => { const l = decodeURIComponent((await p.params).lien); if (!/^[a-z0-9]+(-[a-z0-9]+)*$/i.test(l) || l.length > 80) notFound(); return l; };
const id = (p: P) => ({ params: seg(p).then((l) => ({ id: l })), searchParams: p.searchParams });
export async function generateMetadata(p: P) { return meta(id(p)); }
export default async function Page(p: P) { return ProductPage({ ...id(p), court: true } as any); }
