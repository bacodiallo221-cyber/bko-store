'use client';
// Sauvegarde complète de la boutique : un fichier .sql à garder hors de Zelvo (Google Drive, ordinateur).
import { useEffect, useState } from 'react';
import { I } from '@/lib/icons';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
const K = 'zv-sauve-'; const DAY = 864e5;
const last = (id: string) => { try { return Number(localStorage.getItem(K + id) || 0); } catch { return 0; } };
export default function Backup({ shop, toast, compact }: { shop: any; toast: (m: string) => void; compact?: boolean }) {
  const [at, setAt] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { setAt(last(shop.id)); }, [shop.id]);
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
  if (at === null) return null; const days = at ? Math.floor((Date.now() - at) / DAY) : null;
  if (compact && days !== null && days < 7) return null;
  const btn = <button type="button" className={'btn sm' + (compact ? '' : ' primary')} disabled={busy} onClick={go}>{busy ? 'Préparation…' : 'Sauvegarder maintenant'}</button>;
  if (compact) return <div className="bk-n"><span><b>{I.package} {days === null ? 'Mettez vos données à l’abri' : 'Dernière sauvegarde : il y a ' + days + ' jours'}</b><small>{err || 'Un geste par semaine, et vous ne perdez jamais vos commandes.'}</small></span>{btn}</div>;
  return <><h2 style={{ fontSize: 16, marginTop: 22 }}>Sauvegarde</h2><div className="panel" style={{ marginTop: 10, display: 'grid', gap: 10 }}>
    <p style={{ margin: 0 }}>Clients, commandes, produits, stock, paies et réglages dans un seul fichier. En cas de problème, toute la boutique se reconstruit avec.</p>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>{days === null ? 'Pas encore de sauvegarde depuis cet appareil.' : days === 0 ? 'Sauvegardé aujourd’hui depuis cet appareil.' : 'Dernière sauvegarde depuis cet appareil : il y a ' + days + ' jour' + (days > 1 ? 's' : '') + '.'} Fichier privé : il contient vos clients, ne l’envoyez à personne. Vos clés secrètes et les photos ajoutées dans Zelvo n’y sont pas.</p>
    {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}<div>{btn}</div></div></>;
}
