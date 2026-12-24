'use client';
import { useEffect } from 'react';

// Pixels Meta et TikTok de la boutique : chargés une fois (sauf si le visiteur a refusé la mesure),
// puis événements : PageView, ViewContent (page produit), InitiateCheckout (premier clic dans le formulaire).
// Purchase / CompletePayment sont envoyés par le formulaire après la commande.
const W = () => window as any;
function load(meta0?: string | null, tiktok0?: string | null) {
  // Numéros collés avec des espaces ou du texte autour : on garde seulement l'identifiant.
  const meta = String(meta0 || '').replace(/\D/g, ''); const tiktok = String(tiktok0 || '').replace(/[^A-Za-z0-9]/g, '');
  const w = W(); if (w.__zvpx) return; w.__zvpx = true;
  try { if (localStorage.getItem('consent') === 'refused') return; } catch { /* stockage bloqué : on charge */ }
  if (meta && /^\d{8,20}$/.test(meta)) {
    /* eslint-disable */
    (function (f: any, b: any, e: any, v: any) { if (f.fbq) return; const n: any = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []; const t = b.createElement(e); t.async = true; t.src = v; const s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    w.fbq('init', meta); w.fbq('track', 'PageView');
  }
  if (tiktok && /^[A-Z0-9]{10,30}$/i.test(tiktok)) {
    (function (w2: any, d: any, t: string) { w2.TiktokAnalyticsObject = t; const ttq = w2[t] = w2[t] || []; ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie']; ttq.setAndDefer = function (o: any, e: string) { o[e] = function () { o.push([e].concat(Array.prototype.slice.call(arguments, 0))); }; }; for (let i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]); ttq.load = function (e: string) { const s = d.createElement('script'); s.async = true; s.src = 'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + e + '&lib=' + t; const f = d.getElementsByTagName('script')[0]; f.parentNode.insertBefore(s, f); }; ttq.load(tiktok); ttq.page(); })(window, document, 'ttq');
    /* eslint-enable */
  }
}
export default function Pixels({ meta, tiktok, product }: { meta?: string | null; tiktok?: string | null; product?: { id: string; name: string; price: number } }) {
  useEffect(() => { load(meta, tiktok); }, [meta, tiktok]);
  useEffect(() => {
    if (!product) return;
    const w = W(); const ev = { content_ids: [product.id], content_type: 'product', content_name: product.name, value: product.price, currency: 'XOF' };
    try { w.fbq?.('track', 'ViewContent', ev); w.ttq?.track?.('ViewContent', { content_id: product.id, content_type: 'product', content_name: product.name, value: product.price, currency: 'XOF' }); } catch { /* facultatif */ }
    let sent = false;
    const onFocus = (e: Event) => {
      if (sent || !(e.target as HTMLElement)?.closest?.('#commander, form')) return; sent = true;
      try { w.fbq?.('track', 'InitiateCheckout', ev); w.ttq?.track?.('InitiateCheckout', { content_id: product.id, content_type: 'product', value: product.price, currency: 'XOF' }); } catch { /* facultatif */ }
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, [product?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
