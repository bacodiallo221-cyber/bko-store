'use client';
// Accueil vendeur : « Mise en route » (chaque étape est vérifiée toute seule) et « Avis à demander ».
import { I } from '@/lib/icons';
import { useCallback, useEffect, useState } from 'react';
import { sb, shopBase } from '@/lib/supabase';
import { waLink } from '@/lib/phone';
import { pushState, enablePush } from '@/lib/push';

type Step = { k: string; title: string; why: string; done: boolean; go?: string; act?: () => void; label?: string; optional?: boolean };

export function Launchpad({ shop, onGo, toast }: { shop: any; onGo: (t: string) => void; toast: (m: string) => void }) {
  const [all, setAll] = useState(false);
  const [st, setSt] = useState<Record<string, boolean> | null>(null);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('zv-launch') !== 'closed'; } catch { return true; } });
  const load = useCallback(async () => {
    const c = sb(); const id = shop.id;
    const cnt = async (q: any) => { const { count } = await q; return count || 0; };
    const [ig, zones, prods, drivers, signed, orders, reviews, push] = await Promise.all([
      c.from('shop_integrations').select('*').eq('shop_id', id).maybeSingle().then((r: any) => r.data || {}),
      cnt(c.from('delivery_zones').select('id', { count: 'exact', head: true }).eq('shop_id', id).eq('active', true)),
      c.from('products').select('images,active,description').eq('shop_id', id).eq('active', true).limit(50).then((r: any) => r.data || []),
      cnt(c.from('shop_members').select('id', { count: 'exact', head: true }).eq('shop_id', id).eq('role', 'driver').eq('status', 'active')),
      cnt(c.from('contract_signatures').select('id', { count: 'exact', head: true }).eq('shop_id', id)),
      cnt(c.from('orders').select('id', { count: 'exact', head: true }).eq('shop_id', id)),
      cnt(c.from('product_reviews').select('id', { count: 'exact', head: true }).eq('shop_id', id)),
      pushState().catch(() => 'off'),
    ]);
    let installed = false; try { installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { /* rien */ }
    setSt({
      brand: !!(shop.logo_url && shop.whatsapp), zones: zones > 0, product: prods.some((p: any) => (p.images || []).length >= 3),
      driver: drivers > 0, contract: signed > 0, push: push === 'on', ai: !!ig.gemini_key, google: !!ig.serper_key,
      meta: /^\d{8,20}$/.test(String(shop.pixel_meta || '').replace(/\D/g, '')), tiktok: /^[A-Z0-9]{10,30}$/i.test(String(shop.pixel_tiktok || '').replace(/[^A-Za-z0-9]/g, '')),
      cutoff: shop.cutoff_hour != null, order: orders > 0, review: reviews > 0, installed,
    });
  }, [shop]);
  useEffect(() => { load(); }, [load]);
  if (!st) return null;
  const steps: Step[] = [
    { k: 'brand', title: 'Logo et numéro WhatsApp', why: 'Le client voit à qui il achète et peut vous écrire.', done: st.brand, go: 'settings', label: 'Réglages' },
    { k: 'zones', title: 'Zone et prix de livraison', why: 'Bamako à prix unique : sans zone, personne ne peut commander.', done: st.zones, go: 'zones', label: 'Zones' },
    { k: 'product', title: 'Un produit en ligne avec au moins 3 photos', why: 'Vos photos ou des photos améliorées par l’IA (bouton ' + I.sparkles + ' dans la fiche).', done: st.product, go: 'products', label: 'Produits' },
    { k: 'driver', title: 'Livreur-closeur connecté', why: 'Il reçoit les commandes, appelle et livre.', done: st.driver, go: 'team', label: 'Équipe' },
    { k: 'contract', title: 'Contrat signé par l’équipe', why: 'Signé automatiquement à sa première connexion.', done: st.contract, go: 'team', label: 'Équipe' },
    { k: 'push', title: 'Alertes de commande sur ce téléphone', why: 'Une alerte à chaque commande, même application fermée.', done: st.push, label: 'Activer', act: async () => { const r = await enablePush().catch(() => 'off'); toast(r === 'on' ? 'Alertes activées' : r === 'ios-install' ? 'Sur iPhone : installez d’abord l’app (Partager → Sur l’écran d’accueil).' : r === 'denied' ? 'Alertes bloquées : autorisez les notifications pour ce site dans le navigateur.' : r === 'no-key' ? 'Le propriétaire doit d’abord créer la clé d’alertes (Propriétaire).' : 'Alertes non activées'); load(); } },
    { k: 'meta', title: 'Pixel Meta', why: 'Sans lui, Facebook ne sait pas qui achète et vos pubs coûtent plus cher.', done: st.meta, go: 'settings', label: 'Réglages' },
    { k: 'tiktok', title: 'Pixel TikTok', why: 'Seulement si vous faites de la pub TikTok.', done: st.tiktok, go: 'settings', label: 'Réglages', optional: true },
    { k: 'ai', title: 'Clé IA (OpenRouter)', why: 'Veille, textes, page produit en un clic, photos pro.', done: st.ai, go: 'veille', label: 'Veille' },
    { k: 'google', title: 'Google (Serper) pour la veille', why: 'Vraies photos et annonces locales avec les prix.', done: st.google, go: 'veille', label: 'Veille', optional: true },
    { k: 'cutoff', title: 'Heure limite de commande', why: '« Commandez avant 17 h, livré aujourd’hui » : rassure et pousse à commander.', done: st.cutoff, go: 'settings', label: 'Réglages', optional: true },
    { k: 'order', title: 'Commande test de bout en bout', why: 'Commandez vous-même, faites-la livrer : tout le circuit est vérifié.', done: st.order, label: 'Ouvrir la boutique', act: () => window.open(shopBase(shop.slug) || '/', '_blank') },
    { k: 'review', title: 'Premier avis client', why: 'Demandez-le après chaque livraison (encadré « Avis à demander »).', done: st.review, optional: true },
    { k: 'installed', title: 'App installée sur ce téléphone', why: 'Plus rapide, et les alertes marchent mieux.', done: st.installed, optional: true },
  ];
  const must = steps.filter((s) => !s.optional); const doneN = must.filter((s) => s.done).length; const pct = Math.round((doneN / must.length) * 100);
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('zv-launch', v ? 'open' : 'closed'); } catch { /* rien */ } };
  return (
    <section className={'lpd-pad' + (pct === 100 ? ' all' : '')} aria-label="Mise en route">
      <button type="button" className="lpd-pad-h" onClick={toggle} aria-expanded={open}>
        <span className="lpd-ring" style={{ ['--p' as any]: pct }}><b>{pct}%</b></span>
        <span><b>{pct === 100 ? (I.rocket + ' Prêt pour le lancement') : 'Mise en route du lancement'}</b><small>{doneN} étape{doneN > 1 ? 's' : ''} sur {must.length} indispensables </small></span>
        <i>{open ? '−' : '+'}</i>
      </button>
      {open && <ol className="lpd-steps">{[...steps.filter((x) => !x.done && !x.optional), ...steps.filter((x) => !x.done && x.optional), ...steps.filter((x) => x.done)].slice(0, all ? 99 : 1).map((s) => <li key={s.k} className={s.done ? 'ok' : ''}>
        <span className="lpd-ck">{s.done ? '✓' : ''}</span>
        <div><b>{s.title}{s.optional && <em>facultatif</em>}</b><small>{s.why}</small></div>
        {!s.done && (s.go || s.act) && <button type="button" className="btn sm" onClick={() => (s.act ? s.act() : onGo(s.go!))}>{s.label || 'Faire'} →</button>}
      </li>)}</ol>}
      {open && <button type="button" className="lpd-more" onClick={() => setAll(!all)}>{all ? 'Voir seulement la prochaine étape' : 'Voir les ' + steps.length + ' étapes'}</button>}
    </section>
  );
}

// Clients livrés à qui demander un avis : un message WhatsApp prêt, un toucher par client.
export function ReviewQueue({ shop, toast }: { shop: any; toast: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null); const [all, setAll] = useState(false);
  const load = useCallback(async () => { const { data, error } = await sb().rpc('review_queue', { p_shop: shop.id }); setList(error ? [] : data || []); }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  if (!list || !list.length) return null;
  const todo = list.filter((x) => !x.asked_at); const show = (all ? list : todo).slice(0, all ? 100 : 5);
  const days = (t: string) => Math.max(0, Math.floor((Date.now() - +new Date(t)) / 864e5));
  const msg = (x: any) => {
    const first = String(x.customer_name || '').split(' ')[0];
    const url = location.origin + shopBase(shop.slug) + '/avis/' + x.review_token;
    return `Bonjour ${first} 👋, ici ${shop.name}. Merci encore pour votre commande${x.product ? ' (' + x.product + ')' : ''} ! 🙏\nVous en êtes content(e) ? Votre avis nous aide énormément : notez-nous en 30 secondes ici 👉 ${url}\nUne photo du produit chez vous serait le top ⭐`;
  };
  async function sent(x: any) { await sb().rpc('review_asked', { p_order: x.id }); setList((l) => (l || []).map((y) => (y.id === x.id ? { ...y, asked_at: new Date().toISOString() } : y))); }
  return (
    <section className="rq" aria-label="Avis à demander">
      <div className="rq-h"><b>Avis à demander</b><span>{todo.length} client{todo.length > 1 ? 's' : ''} livré{todo.length > 1 ? 's' : ''} sans demande · le meilleur moment : 1 à 3 jours après la livraison</span>
        {list.length > todo.length && <button type="button" className="btn sm" onClick={() => setAll((x) => !x)}>{all ? 'Seulement à faire' : 'Tout voir (' + list.length + ')'}</button>}</div>
      {show.length ? <ul className="rq-l">{show.map((x) => <li key={x.id}>
        <div><b>{x.customer_name}</b><small>#{x.number}{x.product ? ' · ' + x.product : ''} · livré {x.delivered_at ? (days(x.delivered_at) === 0 ? 'aujourd’hui' : 'il y a ' + days(x.delivered_at) + ' j') : ''}{x.asked_at ? ' · déjà demandé' : ''}</small></div>
        {waLink(x.customer_phone, '') ? <a className={'btn sm' + (x.asked_at ? '' : ' primary')} href={waLink(x.customer_phone, msg(x))} target="_blank" rel="noopener" onClick={() => sent(x)}>{x.asked_at ? 'Relancer' : 'Envoyer sur WhatsApp'}</a>
          : <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(msg(x)).then(() => toast('Message copié'), () => toast('Copie impossible')); sent(x); }}>Copier le message</button>}
      </li>)}</ul> : <p className="muted" style={{ margin: 0 }}>Toutes les demandes sont faites. Bravo !</p>}
    </section>
  );
}
