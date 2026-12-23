// Zelvo : notifications même quand l'app est fermée.
// L'alerte arrive sans contenu (aucune donnée client ne passe par le service de push) : on affiche
// « Nouvelle commande » et un appui ouvre l'app au bon endroit.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  const title = d.title || '🔔 Nouvelle commande';
  const body = d.body || 'Un client vient de commander. Ouvrez Zelvo pour l’appeler.';
  e.waitUntil(self.registration.showNotification(title, {
    body, tag: 'zelvo-order', renotify: true, requireInteraction: true,
    icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [300, 120, 300, 120, 300],
    data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const want = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      const p = new URL(c.url).pathname;
      if (p.startsWith('/equipe') || p.startsWith('/livreur') || p.startsWith('/admin')) { await c.focus(); return; }
    }
    // Pas de fenêtre ouverte : l'espace équipe s'ouvre, et renvoie le vendeur vers son espace s'il le faut.
    await self.clients.openWindow(want === '/' ? '/equipe' : want);
  })());
});
