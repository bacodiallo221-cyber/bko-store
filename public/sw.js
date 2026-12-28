// Zelvo : notifications même quand l'app est fermée, avec l'icône Zelvo.
// Le contenu arrive chiffré (produit et montant, jamais les données du client). Sans contenu : texte par défaut.
// Ouverture instantanée : l'habillage de l'app (page vide, programmes, polices) est gardé dans le téléphone. Aucune donnée de commande.
const FIXE = 'zelvo-fixe-1', PAGE = 'zelvo-page-1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(PAGE).then((c) => c.addAll(['/hors-ligne.html'])).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== FIXE && k !== PAGE) await caches.delete(k);
  const c = await caches.open(FIXE), l = await c.keys(); for (const r of l.slice(0, Math.max(0, l.length - 160))) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const q = e.request; if (q.method !== 'GET') return; const u = new URL(q.url); if (u.origin !== self.location.origin) return;
  // Programmes et polices : leur nom change à chaque version, la copie du téléphone est donc toujours bonne.
  if (u.pathname.startsWith('/_next/static/') || /^\/(titre|texte)\.woff2$/.test(u.pathname)) {
    e.respondWith((async () => { const c = await caches.open(FIXE); const m = await c.match(q); if (m) return m; const r = await fetch(q); if (r.ok) c.put(q, r.clone()); return r; })()); return;
  }
  if (q.mode !== 'navigate') return;
  const app = /^\/(admin|equipe|livreur)\/?$/.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(PAGE); const net = fetch(q).then((r) => { if (app && r.ok && !r.redirected) c.put(u.pathname, r.clone()); return r; });
    const old = app ? await c.match(u.pathname) : null;
    if (!old) return net.catch(async () => (await c.match('/hors-ligne.html')) || Response.error());
    // Réseau rapide : la page du jour. Réseau lent ou coupé : la copie, sans attendre.
    net.catch(() => {}); return Promise.race([net.catch(() => old), new Promise((ok) => setTimeout(() => ok(old), 500))]);
  })());
});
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
