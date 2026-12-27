// Alerte par Telegram : la seule façon gratuite d'avoir le son Zelvo sur un téléphone verrouillé, iPhone compris.
// Réglage : variable TELEGRAM_BOT_TOKEN dans Vercel (le code secret donné par @BotFather). Il ne sort jamais du serveur.
import { createHash, createHmac, timingSafeEqual } from 'crypto';
const token = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const HOST = process.env.TELEGRAM_API || 'https://api.telegram.org';
export const PRE = 'https://t.me/zelvo-alerte/';
// Empreinte courte d'un téléphone : dit quelle alerte Zelvo est remplacée par Telegram.
export const short = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 16);
export const ready = () => /^\d{5,}:[\w-]{30,}$/.test(token());
export async function tg(method: string, body: any = {}) {
  const r = await fetch(HOST + '/bot' + token() + '/' + method, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  return { status: r.status, ...((await r.json().catch(() => ({ ok: false }))) as any) };
}
// L'adresse enregistrée est signée : impossible d'en fabriquer une pour écrire à quelqu'un d'autre.
const sign = (chat: string) => createHmac('sha256', token()).update('zelvo:' + chat).digest('base64url').slice(0, 27);
export const addressOf = (chat: number | string) => PRE + chat + '/' + sign(String(chat));
export function chatOf(endpoint: string) {
  if (!endpoint.startsWith(PRE) || !ready()) return null; const [chat, mac] = endpoint.slice(PRE.length).split('/'); if (!/^\d{3,20}$/.test(chat || '') || !mac) return null;
  const a = Buffer.from(mac), b = Buffer.from(sign(chat)); return a.length === b.length && timingSafeEqual(a, b) ? chat : null;
}
// court = le téléphone affiche déjà l'alerte Zelvo : Telegram ne fait que le son, sans détail de commande, et le message s'efface ensuite.
export async function sendTelegram(endpoint: string, m: { title: string; body: string }, court: boolean): Promise<{ r: 'ok' | 'gone' | 'ko'; id?: number; chat?: string }> {
  if (!ready()) return { r: 'ko' }; const chat = chatOf(endpoint); if (!chat) return { r: 'gone' };
  try {
    const r = await tg('sendMessage', { chat_id: chat, text: court ? m.title.split(' · ')[0] : m.title + '\n' + m.body + '\nOuvrez Zelvo pour la traiter.' });
    return r.ok ? { r: 'ok', id: r.result?.message_id, chat } : { r: r.status === 403 || (r.status === 400 && /chat not found/i.test(r.description || '')) ? 'gone' : 'ko' };
  } catch { return { r: 'ko' }; }
}
export const erase = (l: { chat: string; id: number }[]) => Promise.all(l.map((x) => tg('deleteMessage', { chat_id: x.chat, message_id: x.id }).catch(() => {})));
