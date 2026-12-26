// Envoie l'alerte « Nouvelle commande » aux téléphones de l'équipe et du vendeur, même app fermée.
// Appelé par la page produit juste après une commande. La base décide qui prévenir : une alerte, puis un seul rappel
// si personne n'a traité la commande. Impossible de s'en servir pour envoyer des alertes en boucle.
// Contenu : produit et montant seulement (chiffrés), jamais le nom, le numéro ou l'adresse du client.
// Réglage : variable VAPID_PRIVATE_KEY dans Vercel (créée dans Propriétaire → Notifications).
import { after } from 'next/server';
import { send, signer } from '@/lib/webpush';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const SLUG = process.env.NEXT_PUBLIC_SHOP_SLUG || 'bko-store';

async function rpc(name: string, body: any, auth = 'Bearer ' + KEY) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', cache: 'no-store', headers: { apikey: KEY, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('RPC_' + r.status);
  return r.json();
}
const money = (n: number, cur: string) => Math.round(n).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0') + '\u00a0' + (cur === 'XOF' || cur === 'XAF' ? 'F' : cur);

async function ring(slug: string, number: number, pub: string, round: number) {
  const targets: any[] = await rpc('order_push_targets', { p_slug: slug, p_number: number, ...(round ? { p_repeat: true } : {}) });
  if (!targets?.length) return { sent: 0, total: 0 };
  const key = await signer(pub);
  const res = await Promise.all(targets.map(async (t) => {
    const boss = t.who === 'vendeur'; const what = t.label ? t.label + ' · n° ' + number : 'Commande n° ' + number;
    const m = round ? { title: 'Commande en attente', body: what + '. Le client attend votre appel.' }
      : boss && t.amount ? { title: 'Nouvelle commande · ' + money(t.amount, t.currency), body: what }
      : { title: 'Nouvelle commande à appeler', body: what };
    const r = await send(t, { ...m, tag: 'zelvo-' + number, url: boss ? '/admin#orders' : '/equipe', order: number }, pub, key);
    if (r === 'gone') await rpc('push_forget', { p_endpoint: t.endpoint }).catch(() => {});
    return r === 'ok' ? 1 : 0;
  }));
  return { sent: res.reduce((a: number, x: number) => a + x, 0), total: targets.length };
}

export async function POST(req: Request) {
  let slug = SLUG, number = 0, test = false;
  try { const b = await req.json(); test = b?.test === true; slug = /^[a-z0-9-]{3,40}$/.test(b?.slug || '') ? b.slug : SLUG; number = Number(b?.number) | 0; } catch { /* corps invalide */ }
  if (!test && number <= 0) return Response.json({ sent: 0 }, { status: 400 });
  try {
    const pub = String(await rpc('vapid_public', {}) || ''); if (!pub) return Response.json({ sent: 0, reason: 'no-key' });
    if (test) {
      // Vraie alerte envoyée aux téléphones de la personne connectée, dans 6 secondes : le temps de fermer l'app.
      const auth = req.headers.get('authorization') || ''; if (!auth.startsWith('Bearer ')) return Response.json({ sent: 0, reason: 'AUTH' }, { status: 401 });
      const mine: any[] = await rpc('my_push_targets', {}, auth); if (!mine.length) return Response.json({ sent: 0, reason: 'none' });
      const key = await signer(pub); await new Promise((r) => setTimeout(r, 6000));
      const res = await Promise.all(mine.map((t) => send(t, { title: 'Nouvelle commande · 24 900 F', body: 'Test réussi : vos alertes marchent.', tag: 'zelvo-test', url: '/', test: true }, pub, key)));
      return Response.json({ sent: res.filter((x) => x === 'ok').length, total: mine.length });
    }
    const first = await ring(slug, number, pub, 0);
    if (first.total) after(async () => { await new Promise((r) => setTimeout(r, 45000)); try { await ring(slug, number, pub, 1); } catch { /* le rappel est un plus */ } });
    return Response.json(first);
  } catch (e: any) {
    return Response.json({ sent: 0, reason: String(e?.message || e) }, { status: 200 });
  }
}
