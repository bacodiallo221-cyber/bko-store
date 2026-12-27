'use client';
// « Son Zelvo, téléphone verrouillé » : relie ce compte au robot Telegram. Ne s'affiche que si le robot est réglé.
import { useCallback, useEffect, useRef, useState } from 'react';
import { I } from '@/lib/icons';
import { sb } from '@/lib/supabase';
import { SOUNDS, getPref } from '@/lib/sounds';
import { TG as PRE, pairTelegram, unpairTelegram } from '@/lib/push';
export default function TelegramSound({ cls = 'btn sm', son, fois }: { cls?: string; son?: string; fois?: number }) {
  const k = son || getPref('snd', 'tching'), n = (fois || getPref<number>('times', 2)) === 1 ? 1 : 2; const nom = (SOUNDS[k] || SOUNDS.tching).label.replace(' ! (Zelvo)', '');
  const [bot, setBot] = useState(''); const [mine, setMine] = useState<string[]>([]); const [m, setM] = useState(''); const [busy, setBusy] = useState(false); const code = useRef('');
  const read = useCallback(async () => { const { data } = await sb().rpc('my_push_targets'); setMine(((data as any[]) || []).map((x) => x.endpoint).filter((x) => x.startsWith(PRE))); }, []);
  useEffect(() => { fetch('/api/telegram').then((r) => r.json()).then((d) => { if (d.on) { setBot(d.bot); read(); } }).catch(() => {}); try { code.current = sessionStorage.getItem('zv-tg') || ''; } catch { /* stockage bloqué */ } if (!code.current) { code.current = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); try { sessionStorage.setItem('zv-tg', code.current); } catch { /* stockage bloqué */ } } }, [read]);
  async function check() {
    setBusy(true); setM('');
    try { const { data: { session } } = await sb().auth.getSession(); const r = await fetch('/api/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify({ code: code.current, son: k, fois: n }) }).then((x) => x.json());
      if (r.endpoint) { const { error } = await sb().rpc('push_save', { p_endpoint: r.endpoint, p_p256dh: null as any, p_auth: null as any }); if (error) throw error; await pairTelegram(true); await read(); setM('Relié. Choisissez maintenant le son reçu dans Telegram.'); }
      else setM(r.wait ? 'Pas encore reçu : ouvrez Telegram, touchez « Démarrer », puis revenez vérifier.' : 'La liaison n’a pas marché. Rechargez la page et recommencez.');
    } catch { setM('Connexion impossible. Réessayez.'); } setBusy(false);
  }
  async function another() {
    setBusy(true); setM('');
    try { const { data: { session } } = await sb().auth.getSession(); const r = await fetch('/api/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify({ envoyer: true, son: k, fois: n }) }).then((x) => x.json()); setM(r.sent ? `« ${nom}, ${n} fois » est dans Telegram. Choisissez-le pour remplacer l’ancien.` : 'Le son n’est pas parti. Réessayez.'); } catch { setM('Connexion impossible. Réessayez.'); }
    setBusy(false);
  }
  async function off() { setBusy(true); for (const e of mine) await sb().rpc('push_forget', { p_endpoint: e }); unpairTelegram(); await read(); setM('C’est de nouveau Zelvo qui vous alerte.'); setBusy(false); }
  const lier = <><a className={cls} href={`https://t.me/${bot}?start=${code.current}`} target="_blank" rel="noopener noreferrer">1. Ouvrir Telegram</a><button type="button" className={cls} disabled={busy} onClick={check}>{busy ? 'Vérification…' : '2. J’ai touché Démarrer'}</button></>;
  const fichier = '/sons/' + (SOUNDS[k] ? k : 'tching') + '-' + n + '.mp3'; const android = /android/i.test(navigator.userAgent);
  if (android && !mine.length) return <div className="tgs"><b>{I.bell} Votre son, téléphone verrouillé</b><p>Votre téléphone peut donner ce son aux alertes Zelvo.</p><a className={cls} href={fichier} download={'Zelvo ' + nom + ' ' + n + ' fois.mp3'}>Télécharger « {nom}, {n} fois »</a>
    <details><summary>Le mettre sur les alertes Zelvo</summary><ol><li>Attendez une alerte Zelvo, ou touchez « Tester l’alerte ».</li><li>Appuyez longuement sur l’alerte, puis sur la roue ou « Paramètres ».</li><li>Ouvrez la catégorie de Zelvo, touchez « Son », puis choisissez le fichier téléchargé.</li></ol></details>
    {bot && <details><summary>Le téléphone ne propose pas « Son » ?</summary><p>Passez par Telegram.</p>{lier}</details>}{m && <small role="status">{m}</small>}</div>;
  if (!bot) return null;
  return <div className="tgs"><b>{I.bell} Votre son, téléphone verrouillé</b>
    {mine.length ? <><p>Vous voyez l’alerte Zelvo. Telegram joue seulement le son, puis efface son message.</p><button type="button" className={cls} disabled={busy} onClick={another}>Recevoir « {nom}, {n} fois »</button>
      <details><summary>1. Choisir le son</summary><ol><li>Dans la discussion avec le robot, touchez longuement le son reçu et enregistrez-le pour les notifications.</li><li>Touchez le nom du robot en haut, puis Muet, Personnaliser, Son (iPhone) ou Notifications, Son (Android).</li></ol></details>
      <details><summary>2. Cacher Telegram sur iPhone</summary><ol><li>Réglages de l’iPhone, Notifications, Telegram : gardez « Autoriser » et « Sons ». Décochez Écran verrouillé, Centre de notifications et Bannières.</li><li>Réglages, Notifications, Zelvo : gardez l’affichage. Si « Sons » est proposé, coupez-le.</li><li>Touchez « Tester l’alerte » et verrouillez. Aucun son ? Recochez seulement « Centre de notifications » pour Telegram.</li></ol><p>Ce réglage cache aussi vos autres messages Telegram.</p></details>
      <button type="button" className={cls} disabled={busy} onClick={off}>Arrêter Telegram</button></>
      : <><p>Vous verrez l’alerte Zelvo, et Telegram jouera votre son sans rester à l’écran.</p>{lier}</>}
    {m && <small role="status">{m}</small>}</div>;
}
