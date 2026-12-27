// Relie le téléphone d'un membre connecté au robot Telegram de Zelvo. Le lien n'est rendu qu'à celui qui possède le code aléatoire.
import { addressOf, chatOf, ready, tg } from '@/lib/telegram';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const SONS: Record<string, string> = { tching: 'Tching', cloche: 'Cloche', retro: 'Caisse rétro', pieces: 'Pluie de pièces', caisse: 'Caisse', djembe: 'Djembé', kora: 'Kora' };
const sendSound = (chat: string | number, son: any, fois: any, origin: string) => {
  const k = SONS[son] ? son : 'tching', n = fois === 1 ? 1 : 2; const t = 'Zelvo ' + SONS[k] + ' ' + n + ' fois';
  return tg('sendAudio', { chat_id: chat, audio: origin + '/sons/' + k + '-' + n + '.mp3', title: t, performer: 'Zelvo', caption: t + '. Enregistrez-le dans vos sons de notification, puis choisissez-le pour cette discussion.' });
};
let name = '';
export async function GET() {
  if (!ready()) return Response.json({ on: false });
  try { if (!name) name = (await tg('getMe')).result?.username || ''; } catch { /* réseau */ }
  return Response.json({ on: !!name, bot: name });
}
export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || ''; const { code, son, fois, envoyer } = await req.json().catch(() => ({}) as any);
  if (!auth.startsWith('Bearer ')) return Response.json({ error: 'AUTH' }, { status: 401 });
  if (!ready() || (!envoyer && !/^[a-f0-9]{32}$/.test(code || ''))) return Response.json({ error: 'BAD' }, { status: 400 });
  const u = await fetch(URL_ + '/auth/v1/user', { cache: 'no-store', headers: { apikey: KEY, Authorization: auth }, signal: AbortSignal.timeout(8000) }).catch(() => null); if (!u?.ok) return Response.json({ error: 'AUTH' }, { status: 401 });
  const origin = new URL(req.url).origin;
  try {
    // Changer de son : le robot renvoie le son choisi, seulement dans les discussions de la personne connectée.
    if (envoyer) {
      const l = await fetch(URL_ + '/rest/v1/rpc/my_push_targets', { method: 'POST', cache: 'no-store', headers: { apikey: KEY, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) }).then((x) => x.json());
      const chats = (Array.isArray(l) ? l : []).map((x: any) => chatOf(x.endpoint)).filter(Boolean) as string[]; const ok = await Promise.all(chats.slice(0, 5).map((c) => sendSound(c, son, fois, origin)));
      return Response.json({ sent: ok.filter((x) => x.ok).length });
    }
    const r = await tg('getUpdates', { offset: -100, limit: 100, allowed_updates: ['message'] });
    const m = (r.result || []).map((x: any) => x.message).find((x: any) => x?.chat?.type === 'private' && x.text === '/start ' + code); if (!m) return Response.json({ wait: true });
    await sendSound(m.chat.id, son, fois, origin).catch(() => {});
    return Response.json({ endpoint: addressOf(m.chat.id) });
  } catch { return Response.json({ error: 'NET' }, { status: 502 }); }
}
