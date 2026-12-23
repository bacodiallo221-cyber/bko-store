'use client';
import { sb } from '@/lib/supabase';

// Abonne ce téléphone aux alertes « Nouvelle commande », même app fermée.
// Android (Chrome) : fonctionne directement. iPhone : seulement depuis l'app installée sur l'écran d'accueil (iOS 16.4+).
export type PushState = 'unsupported' | 'ios-install' | 'off' | 'denied' | 'on' | 'no-key';

const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (!('PushManager' in window)) return isIOS() && !standalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch { return 'off'; }
}

export async function enablePush(): Promise<PushState> {
  const st = await pushState(); if (st === 'unsupported' || st === 'ios-install' || st === 'denied') return st;
  const { data: key } = await sb().rpc('vapid_public');
  if (!key) return 'no-key';
  const perm = await Notification.requestPermission(); if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' }); await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const want = b64(String(key));
  // Clé changée par le propriétaire : on refait l'abonnement.
  const cur = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey as ArrayBuffer) : null;
  if (sub && cur && (cur.length !== want.length || cur.some((v, i) => v !== want[i]))) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  const j: any = sub.toJSON();
  const { error } = await sb().rpc('push_save', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh || null, p_auth: j.keys?.auth || null });
  if (error) throw error;
  return 'on';
}

// Garde l'abonnement à jour à chaque ouverture (sans rien demander si la permission n'est pas déjà donnée).
export async function refreshPush() {
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') await enablePush(); } catch { /* facultatif */ }
}

export function pushHelp(st: PushState) {
  return st === 'ios-install' ? 'Sur iPhone, installez d’abord l’app (Partager → Sur l’écran d’accueil), ouvrez-la depuis son icône, puis revenez ici.'
    : st === 'denied' ? 'Les notifications sont bloquées : Réglages du téléphone → Notifications → Chrome (ou Zelvo) → Autoriser, puis réessayez.'
    : st === 'unsupported' ? 'Ce navigateur ne reçoit pas les notifications. Utilisez Chrome sur Android, ou l’app installée sur iPhone.'
    : st === 'no-key' ? 'Les notifications ne sont pas encore activées par le propriétaire de la plateforme.'
    : '';
}
