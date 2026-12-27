// Signal d'activité quotidien (remplace la tâche de vercel.json) : la base gratuite Supabase ne se met pas en pause.
export default async () => {
  const r = await fetch((process.env.URL || 'https://zelvo-afrique.netlify.app') + '/api/keepalive', { signal: AbortSignal.timeout(25000) }).catch((e) => ({ status: 0, text: async () => String(e) }));
  console.log('keepalive', r.status, (await r.text()).slice(0, 200));
};
export const config = { schedule: '17 4 * * *' };
