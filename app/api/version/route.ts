// Numéro de la version en ligne. Une app restée ouverte le compare au sien et se recharge quand une mise à jour est sortie.
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ v: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || process.env.VERCEL_GIT_COMMIT_SHA || '' }, { headers: { 'Cache-Control': 'no-store' } });
}
