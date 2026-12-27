'use client';
// Sauvegarde complète de la boutique : un fichier .sql à garder hors de Zelvo (Google Drive, ordinateur).
import { useEffect, useState } from 'react';
import { I } from '@/lib/icons';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { DOSSIER, driveScript } from '@/lib/driveScript';
const K = 'zv-sauve-'; const DAY = 864e5;
const last = (id: string) => { try { return Number(localStorage.getItem(K + id) || 0); } catch { return 0; } };
export default function Backup({ shop, toast, compact }: { shop: any; toast: (m: string) => void; compact?: boolean }) {
  const [at, setAt] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [au, setAu] = useState<any>(null);
  const state = async () => { const { data } = await sb().rpc('backup_key_state', { p_shop: shop.id }); setAu(data || { on: false }); return data; };
  useEffect(() => { setAt(last(shop.id)); state().catch(() => setAu({ on: false })); }, [shop.id]);
  async function go() {
    setBusy(true); setErr('');
    try {
      const { data, error } = await sb().rpc('shop_backup', { p_shop: shop.id }); if (error) throw error;
      const d = new Date(), z = (n: number) => String(n).padStart(2, '0'); const name = 'sauvegarde-zelvo-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '.txt';
      const file = new File([data as string], name, { type: 'text/plain' }); const phone = /iphone|ipad|android/i.test(navigator.userAgent);
      if (phone && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
      else { const u = window.URL.createObjectURL(file); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => window.URL.revokeObjectURL(u), 30000); }
      const n = Date.now(); try { localStorage.setItem(K + shop.id, String(n)); } catch { /* stockage bloqué */ } setAt(n); toast('Sauvegarde prête. Gardez-la dans Google Drive.');
    } catch (e: any) {
      if (e?.name !== 'AbortError') setErr(e?.code === 'PGRST202' ? 'Lancez d’abord le dernier script Supabase.' : String(e?.message || '').includes('FORBIDDEN') ? 'Seul le propriétaire peut sauvegarder.' : errText(e));
    }
    setBusy(false);
  }
  if (at === null) return null; const auH = au?.last_at ? (Date.now() - new Date(au.last_at).getTime()) / 36e5 : null;
  if (compact && (!au || (auH !== null && auH < 48))) return null; // Google Drive s'en occupe
  if (compact && auH !== null) return <div className="bk-n"><span><b>{I.package} La sauvegarde Google Drive s’est arrêtée</b><small>Dernière : il y a {Math.floor(auH / 24)} jours. Réglages, Sauvegarde : refaites le code.</small></span></div>;
  const days = at ? Math.floor((Date.now() - at) / DAY) : null;
  if (compact && days !== null && days < 7) return null;
  const btn = <button type="button" className={'btn sm' + (compact ? '' : ' primary')} disabled={busy} onClick={go}>{busy ? 'Préparation…' : 'Sauvegarder maintenant'}</button>;
  if (compact) return <div className="bk-n"><span><b>{I.package} {days === null ? 'Mettez vos données à l’abri' : 'Dernière sauvegarde : il y a ' + days + ' jours'}</b><small>{err || 'Un geste par semaine, et vous ne perdez jamais vos commandes.'}</small></span>{btn}</div>;
  return <><h2 style={{ fontSize: 16, marginTop: 22 }}>Sauvegarde</h2><div className="panel" style={{ marginTop: 10, display: 'grid', gap: 10 }}>
    <p style={{ margin: 0 }}>Clients, commandes, produits, stock, paies et réglages dans un seul fichier. En cas de problème, toute la boutique se reconstruit avec.</p>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>{days === null ? 'Pas encore de sauvegarde depuis cet appareil.' : days === 0 ? 'Sauvegardé aujourd’hui depuis cet appareil.' : 'Dernière sauvegarde depuis cet appareil : il y a ' + days + ' jour' + (days > 1 ? 's' : '') + '.'} Fichier privé : il contient vos clients, ne l’envoyez à personne. Vos clés secrètes et les photos ajoutées dans Zelvo n’y sont pas.</p>
    {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}<div>{btn}</div></div><Drive shop={shop} au={au} reload={state} toast={toast} /></>;
}
// Le vendeur colle une seule fois un petit programme dans son Google : ses sauvegardes arrivent ensuite toutes seules.
function Drive({ shop, au, reload, toast }: { shop: any; au: any; reload: () => Promise<any>; toast: (m: string) => void }) {
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false); const [err, setErr] = useState('');
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); } catch (e: any) { setErr(e?.code === 'PGRST202' ? 'Lancez d’abord le dernier script Supabase.' : String(e?.message || '').includes('FORBIDDEN') ? 'Seul le propriétaire peut faire ce réglage.' : errText(e)); } setBusy(false); };
  const make = () => run(async () => { if (au?.on && !sure && !code) { setSure(true); return; } const { data, error } = await sb().rpc('backup_key_create', { p_shop: shop.id }); if (error) throw error; setCode(driveScript(data as string)); setSure(false); await reload(); });
  const stop = () => run(async () => { const { error } = await sb().rpc('backup_key_stop', { p_shop: shop.id }); if (error) throw error; setCode(''); setSure(false); await reload(); toast('Sauvegarde automatique arrêtée.'); });
  const check = () => run(async () => { const d = await reload(); if (d?.last_at) { setCode(''); toast('Ça marche : la sauvegarde est dans votre Drive.'); } else setErr('Rien reçu pour l’instant. Dans Google, choisissez « installer », puis touchez « Exécuter ».'); });
  const copy = async () => { try { await navigator.clipboard.writeText(code); toast('Code copié'); } catch { toast('Copie impossible : sélectionnez le texte'); } };
  if (!au) return null; const quand = au.last_at ? new Date(au.last_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  return <div className="panel bk-d"><b>Automatique, dans Google Drive</b>
    {au.last_at && !code ? <p>{I.package} Dernière sauvegarde : {quand}. Elles sont dans le dossier « {DOSSIER} » de votre Drive.</p> : <p>Deux fois par jour, sans rien toucher, dans un seul dossier. Réglage à faire une fois, sur ordinateur.</p>}
    {code && <><ol><li>Copiez le code. <button type="button" className="btn sm primary" onClick={copy}>Copier le code</button></li><li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">Ouvrez Google Apps Script</a> avec votre compte Google. Effacez ce qui est écrit, collez le code, puis enregistrez (Ctrl + S).</li><li>En haut, choisissez <b>installer</b>, puis touchez <b>Exécuter</b>.</li><li>Google demande votre accord. S’il affiche « Google n’a pas validé cette application », touchez « Paramètres avancés », puis « Accéder ». C’est normal : c’est votre propre code.</li><li>Attendez « C’est installé », puis revenez ici. <button type="button" className="btn sm" disabled={busy} onClick={check}>{busy ? 'Vérification…' : 'Vérifier'}</button></li></ol><textarea readOnly rows={5} value={code} aria-label="Code à coller dans Google Apps Script" onFocus={(e) => e.currentTarget.select()} /><p className="muted">Ne montrez ce code à personne : il ouvre les données de votre boutique.</p></>}
    {err && <p className="err" role="alert">{err}</p>}
    {!code && <div className="bk-r"><button type="button" className="btn sm" disabled={busy} onClick={make}>{sure ? 'Confirmer : l’ancien code ne marchera plus' : au.on ? 'Refaire le code' : 'Activer'}</button>{au.on && <button type="button" className="btn sm" disabled={busy} onClick={stop}>Arrêter</button>}</div>}</div>;
}
