// Zelvo : notifications même quand l'app est fermée, avec l'icône Zelvo.
// Le contenu arrive chiffré (produit et montant, jamais les données du client). Sans contenu : texte par défaut.
// Sans réseau, une page claire remplace l'erreur du navigateur. Aucune donnée n'est gardée en cache.
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('zelvo-1').then((c) => c.addAll(['/hors-ligne.html'])).catch(() => {})); });
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(async () => (await caches.match('/hors-ligne.html')) || Response.error())); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // App ouverte, même en arrière-plan : elle joue aussi le son Zelvo (sauf si Telegram s'en charge : muet).
    wins.forEach((c) => c.postMessage({ zelvo: 'order', order: d.order || null, title: d.title || '', body: d.body || '', test: !!d.test, muet: !!d.silent }));
    await self.registration.showNotification(d.title || 'Nouvelle commande', {
      body: d.body || 'Un client vient de commander. Ouvrez Zelvo pour l’appeler.',
      tag: d.tag || 'zelvo-order', renotify: true, requireInteraction: true, silent: !!d.silent,
      icon: '/icon-192.png', badge: '/badge-96.png', ...(d.silent ? {} : { vibrate: [300, 120, 300] }),
      timestamp: Date.now(), actions: [{ action: 'open', title: 'Voir' }], data: { url: d.url || '/' },
    });
    try { const n = (await self.registration.getNotifications()).length; if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n || 1); } catch (_) { /* facultatif */ }
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const want = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      const p = new URL(c.url).pathname;
      if (p.startsWith('/equipe') || p.startsWith('/livreur') || p.startsWith('/admin')) { c.postMessage({ zelvo: 'open' }); await c.focus(); return; }
    }
    // Pas de fenêtre ouverte : l'espace équipe s'ouvre, et renvoie le vendeur vers son espace s'il le faut.
    await self.clients.openWindow(want === '/' ? '/equipe' : want);
  })());
});
