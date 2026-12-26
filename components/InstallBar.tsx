'use client';
import { I } from '@/lib/icons';
import { useEffect, useState } from 'react';

// Bandeau « installer l'app » partagé : vendeur (/admin) et équipe (/equipe, /livreur).
// Android : vrai bouton d'installation. iPhone : 2 gestes guidés. Navigateur intégré (Facebook, TikTok…) : ouvrir dans le vrai navigateur.
export type OS = 'ios' | 'android' | 'pc';
export function detectOS(): OS {
  if (typeof navigator === 'undefined') return 'pc';
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && (navigator as any).maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'pc';
}
export function inAppBrowser() {
  return typeof navigator !== 'undefined' && /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance|Snapchat|Line\//i.test(navigator.userAgent);
}
export function isInstalled() {
  try { return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; }
}

let deferred: any = null;
if (typeof window !== 'undefined') window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; window.dispatchEvent(new Event('zelvo-installable')); });

export function useInstall() {
  const [can, setCan] = useState(false);
  useEffect(() => {
    setCan(!!deferred);
    const on = () => setCan(true); window.addEventListener('zelvo-installable', on);
    const done = () => { deferred = null; setCan(false); }; window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('zelvo-installable', on); window.removeEventListener('appinstalled', done); };
  }, []);
  async function install() { if (!deferred) return false; deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; setCan(false); return r?.outcome === 'accepted'; }
  return { can, install };
}

export const ShareIcon = () => <svg className="ib-ico" viewBox="0 0 24 24" width="18" height="18" aria-label="Partager" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>;
export const DotsIcon = () => <b className="ib-dots" aria-label="menu">⋮</b>;

export default function InstallBar({ app, storeKey }: { app: string; storeKey: string }) {
  const [os, setOs] = useState<OS>('pc'); const [show, setShow] = useState(false); const [iab, setIab] = useState(false); const [copied, setCopied] = useState(false);
  const { can, install } = useInstall();
  useEffect(() => {
    const o = detectOS(); setOs(o); setIab(inAppBrowser());
    let hid = false; try { hid = localStorage.getItem(storeKey) === 'non'; } catch {}
    setShow(o !== 'pc' && !isInstalled() && !hid);
  }, [storeKey]);
  if (!show) return null;
  const later = () => { try { localStorage.setItem(storeKey, 'non'); } catch {} setShow(false); };
  async function copy() { try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { setCopied(false); } }
  return <div className="ib" role="region" aria-label="Installer l’application">
    <b>{I.smartphone} Installez {app} sur votre téléphone</b>
    {iab ? <>
      <span>Cette page est ouverte dans Facebook ou TikTok : on ne peut pas installer d’ici. Touchez <DotsIcon /> en haut, puis « Ouvrir dans {os === 'ios' ? 'Safari' : 'Chrome'} ».</span>
      <div className="ib-row"><button type="button" className="btn sm" onClick={copy}>{copied ? 'Lien copié ✓' : 'Copier le lien'}</button></div>
    </> : os === 'android' ? <>
      {can ? <span>Un seul bouton : l’icône arrive sur votre écran d’accueil.</span> : <span>Dans Chrome : touchez <DotsIcon /> en haut à droite, puis « Installer l’application » (ou « Ajouter à l’écran d’accueil »).</span>}
      <div className="ib-row">{can && <button type="button" className="btn sm primary" onClick={install}>Installer maintenant</button>}<button type="button" className="btn sm" onClick={later}>Plus tard</button></div>
    </> : <>
      <ol className="ib-steps"><li>En bas de Safari, touchez <ShareIcon /> <i>Partager</i></li><li>Descendez et touchez <i>Sur l’écran d’accueil</i></li><li>Touchez <i>Ajouter</i> en haut à droite</li></ol>
      <div className="ib-row"><button type="button" className="btn sm" onClick={later}>Plus tard</button></div>
    </>}
  </div>;
}
