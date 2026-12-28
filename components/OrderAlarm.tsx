'use client';
// Sonnerie de nouvelle commande : une ou deux fois, puis la carte reste à l'écran jusqu'à ce qu'on la touche. Pour le vendeur, le livreur et le closeur.
import { I } from '@/lib/icons';
import { useEffect, useRef, useState } from 'react';
import { armSound, getPref, startAlarm, stopAlarm } from '@/lib/sounds';
import { sb } from '@/lib/supabase';
import { autoUpdate } from '@/lib/update';
import { enablePush, pairTelegram, pushHelp, pushState, tgHere } from '@/lib/push';

export type NewOrder = { n?: number | null; title?: string; body?: string; test?: boolean; push?: boolean };
export const orderAlarm = (d: NewOrder) => window.dispatchEvent(new CustomEvent('zelvo-order', { detail: d }));
// Une commande saisie par le vendeur lui-même ne le fait pas sonner.
export const muteAlarm = (ms = 10000) => { (window as any).__zvMute = Date.now() + ms; };

export default function OrderAlarm({ onOpen, onNew }: { onOpen?: () => void; onNew?: () => void }) {
  const [o, setO] = useState<NewOrder | null>(null); const [count, setCount] = useState(0); const seen = useRef<Map<number, number>>(new Map()); const quiet = useRef<Set<number>>(new Set()); const fn = useRef({ onOpen, onNew }); fn.current = { onOpen, onNew };
  useEffect(() => {
    armSound(); pairTelegram(); autoUpdate(); navigator.serviceWorker?.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    try { (navigator as any).clearAppBadge?.(); } catch { /* facultatif */ }
    const sound = () => { if (getPref('sndOn', true)) startAlarm(getPref('snd', 'tching'), getPref<number>('times', 2) === 1 ? 1 : 2); };
    const ring = (d: NewOrder) => {
      if (Date.now() < ((window as any).__zvMute || 0)) return;
      // La même commande arrive par deux chemins (temps réel et alerte) : une seule sonnerie.
      if (d.n) { const t = seen.current.get(d.n); if (t && Date.now() - t < 10 * 60000) { if (d.push && quiet.current.delete(d.n)) sound(); return; } seen.current.set(d.n, Date.now()); }
      setO(d); setCount((c) => c + 1); fn.current.onNew?.();
      // Telegram relié sur ce téléphone : c'est lui qui sonne, la carte s'affiche sans doubler le son. Si l'alerte Zelvo arrive, Telegram a échoué : on sonne.
      if (tgHere() && !d.push) { if (d.n) quiet.current.add(d.n); } else sound();
      try { navigator.vibrate?.([300, 120, 300]); } catch { /* facultatif */ }
    };
    const onEv = (e: any) => ring(e.detail || {});
    const onSw = (e: MessageEvent) => { if (e.data?.zelvo === 'order') ring({ push: !e.data.muet, n: e.data.order, title: e.data.title, body: e.data.body, test: e.data.test }); if (e.data?.zelvo === 'open') { stop(); fn.current.onOpen?.(); } };
    window.addEventListener('zelvo-order', onEv); navigator.serviceWorker?.addEventListener('message', onSw);
    return () => { window.removeEventListener('zelvo-order', onEv); navigator.serviceWorker?.removeEventListener('message', onSw); stopAlarm(); };
  }, []);
  function stop() { stopAlarm(); setO(null); setCount(0); try { navigator.vibrate?.(0); (navigator as any).clearAppBadge?.(); navigator.serviceWorker?.getRegistration('/').then((r) => r?.getNotifications().then((l) => l.forEach((x) => x.close()))); } catch { /* facultatif */ } }
  if (!o) return null;
  return <div className="oa" role="alertdialog" aria-label="Nouvelle commande">
    <i className="oa-logo" aria-hidden="true"><img src="/icon-192.png" alt="" /></i>
    <div className="oa-tx"><b>{count > 1 ? count + ' nouvelles commandes' : o.test ? 'Alertes activées' : o.n ? 'Commande n° ' + o.n : 'Nouvelle commande'}</b><span>{o.body || 'Appelez le client pour confirmer.'}</span></div>
    <button type="button" className="oa-go" autoFocus onClick={() => { stop(); if (!o.test) onOpen?.(); }}>{o.test ? 'OK' : 'Voir'}</button>
    {!o.test && <button type="button" className="oa-no" aria-label="Plus tard" onClick={stop}>✕</button>}
  </div>;
}

// Vérifie toute la chaîne : le serveur envoie une vraie alerte à ce téléphone.
export function TestAlert({ className = 'btn sm' }: { className?: string }) {
  const [m, setM] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setM('');
    try {
      let st = await pushState(); if (st === 'off') st = await enablePush();
      if (st !== 'on') { setM(pushHelp(st) || 'Activez d’abord les notifications.'); setBusy(false); return; }
      const { data: { session } } = await sb().auth.getSession();
      setM('Verrouillez le téléphone : l’alerte arrive dans 6 secondes.');
      const r = await fetch('/api/push-order', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify({ test: true }) }).then((x) => x.json());
      setM(r.sent ? 'Alerte envoyée. Rien entendu ? Vérifiez le volume et le mode silencieux.' : r.reason === 'NO_PRIVATE_KEY' || r.reason === 'no-key' ? 'Alertes pas encore réglées : Propriétaire → Notifications.' : 'L’alerte n’est pas partie. Désactivez puis réactivez les notifications sur ce téléphone.');
    } catch { setM('Connexion impossible. Réessayez.'); }
    setBusy(false);
  }
  return <span className="oa-test"><button type="button" className={className} disabled={busy} onClick={go}>{busy ? 'Envoi…' : (I.bell + ' Tester l’alerte')}</button>{m && <small role="status">{m}</small>}</span>;
}
