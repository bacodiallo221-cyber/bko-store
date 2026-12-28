// Envoie l'alerte « Nouvelle commande » aux téléphones de l'équipe et du vendeur, même app fermée.
// Appelé par la page produit juste après une commande. La base décide qui prévenir : une alerte, puis un seul rappel
// si personne n'a traité la commande. Impossible de s'en servir pour envoyer des alertes en boucle.
// Contenu : produit et montant seulement (chiffrés), jamais le nom, le numéro ou l'adresse du client.
// Réglage : variable VAPID_PRIVATE_KEY dans Vercel (créée dans Propriétaire → Notifications).
import { after } from 'next/server';
import { send as push, signer } from '@/lib/webpush';
import { PRE, erase, sendTelegram, short } from '@/lib/telegram';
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

// Nom court et lisible sur l'écran verrouillé : « Lampe Flamme Rétro solaire et rechargeable × 1 » devient « Lampe Flamme Rétro solaire × 1 ».
const brief = (l: string) => {
  const m = /^(.*?)( × \d+)?$/.exec(l) || [l, l, '']; let n = (m[1] || '').trim();
  if (n.length > 32) { const cut = n.slice(0, 33); n = cut.slice(0, Math.max(cut.lastIndexOf(' '), 12)).trim().replace(/(\s+(et|de|du|des|à|au|aux|la|le|les|avec|pour|en|sur|[-–,&+]))+$/i, ''); }
  return n + (m[2] || '');
};
const isTg = (t: any) => String(t.endpoint).startsWith(PRE);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Sur un téléphone relié à Telegram, on voit une seule alerte : celle de Zelvo, muette. Telegram joue le son au même moment, puis son message s'efface.
// Si Telegram échoue, l'alerte Zelvo sonne normalement. Sans alertes Zelvo sur le téléphone, Telegram garde le message complet.
async function sendAll(targets: any[], msg: (t: any) => any, pub: string, key: CryptoKey) {
  const here = new Set(targets.filter((t) => !isTg(t)).map((t) => short(t.endpoint))); const heard = new Set<string>(); const old: { chat: string; id: number }[] = []; let sent = 0;
  const gone = (t: any) => rpc('push_forget', { p_endpoint: t.endpoint }).catch(() => {});
  await Promise.all(targets.filter(isTg).map(async (t) => {
    const mine = String(t.p256dh || '').split(',').filter((x) => here.has(x)); const x = await sendTelegram(t.endpoint, msg(t), mine.length > 0);
    if (x.r === 'gone') await gone(t);
    if (x.r === 'ok') { sent++; mine.forEach((k) => heard.add(k)); if (mine.length && x.id && x.chat) old.push({ chat: x.chat, id: x.id }); }
  }));
  await Promise.all(targets.filter((t) => !isTg(t)).map(async (t) => { const r = await push(t, { ...msg(t), silent: heard.has(short(t.endpoint)) }, pub, key); if (r === 'gone') await gone(t); if (r === 'ok') sent++; }));
  return { sent, clean: async (ms: number) => { if (old.length) { await wait(ms); await erase(old); } } };
}

async function ring(slug: string, number: number, pub: string, round: number) {
  const targets: any[] = await rpc('order_push_targets', { p_slug: slug, p_number: number, ...(round ? { p_repeat: true } : {}) });
  if (!targets?.length) return { sent: 0, total: 0, clean: async (_: number) => {} };
  const key = await signer(pub);
  const x = await sendAll(targets, (t) => {
    const boss = t.who === 'vendeur'; const what = t.label ? brief(t.label) + '\n' : '';
    const m = round ? { title: 'Commande n° ' + number + ' en attente', body: what + 'Le client attend votre appel.' }
      : boss && t.amount ? { title: 'Nouvelle commande · ' + money(t.amount, t.currency), body: t.label ? brief(t.label) : 'Commande n° ' + number }
      : { title: 'Commande n° ' + number + ' à appeler', body: what + 'Appelez le client maintenant.' };
    return { ...m, tag: 'zelvo-' + number, url: boss ? '/admin#orders' : '/equipe', order: number };
  }, pub, key);
  return { ...x, total: targets.length };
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
      const x = await sendAll(mine, () => ({ title: 'Alertes activées', body: 'Chaque nouvelle commande s’affichera ici.', tag: 'zelvo-test', url: '/', test: true }), pub, key);
      after(() => x.clean(8000)); return Response.json({ sent: x.sent, total: mine.length });
    }
    const first = await ring(slug, number, pub, 0);
    if (first.total) after(() => Promise.all([first.clean(8000), wait(45000).then(async () => { try { await (await ring(slug, number, pub, 1)).clean(7000); } catch { /* le rappel est un plus */ } })]));
    return Response.json({ sent: first.sent, total: first.total });
  } catch (e: any) {
    return Response.json({ sent: 0, reason: String(e?.message || e) }, { status: 200 });
  }
}
