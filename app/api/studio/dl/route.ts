// Téléchargement direct des photos et vidéos libres de droits (Pexels) : force l'enregistrement du fichier.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const OK = /^https:\/\/(images|videos)\.pexels\.com\//;
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get('u') || '';
  if (!OK.test(u)) return new Response('Lien non autorisé', { status: 400 });
  const r = await fetch(u, { cache: 'no-store' });
  if (!r.ok || !r.body) return new Response('Fichier indisponible', { status: 502 });
  const type = r.headers.get('content-type') || 'application/octet-stream';
  const ext = type.includes('video') ? 'mp4' : type.includes('png') ? 'png' : 'jpg';
  return new Response(r.body, { headers: { 'content-type': type, 'content-disposition': `attachment; filename="zelvo-${Date.now()}.${ext}"`, 'cache-control': 'no-store' } });
}
