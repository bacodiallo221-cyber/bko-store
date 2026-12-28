'use client';
// Mise à jour automatique : au retour dans l'app après une minute ou plus, elle se recharge si une nouvelle version est en ligne.
// Jamais pendant une saisie ou quand une fenêtre est ouverte : elle attend le retour suivant.
const read = () => fetch('/api/version', { cache: 'no-store' }).then((r) => r.json()).then((d) => String(d.v || '')).catch(() => '');
const busy = () => !!document.querySelector('[role=dialog],[role=alertdialog]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || Array.from(document.querySelectorAll('textarea')).some((t) => t.value !== t.defaultValue);
const MINE = process.env.ZV_BUILD || '';
let on = false;
export function autoUpdate(pause = 60000) {
  if (on || typeof document === 'undefined') return; on = true;
  // Une seule recharge par version : si le réseau rend encore l'ancienne page, on n'insiste pas.
  const go = (v: string) => { try { if (sessionStorage.getItem('zv-maj') === v) return; sessionStorage.setItem('zv-maj', v); } catch { return; } location.reload(); };
  const look = async () => { const v = await read(); if (v && MINE && v !== MINE && !busy() && document.visibilityState === 'visible') go(v); };
  setTimeout(look, 2500); let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { left = Date.now(); return; }
    if (left && Date.now() - left >= pause) look();
  });
}
