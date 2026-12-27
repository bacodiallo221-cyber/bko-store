'use client';
// Mise à jour automatique : au retour dans l'app après une minute ou plus, elle se recharge si une nouvelle version est en ligne.
// Jamais pendant une saisie ou quand une fenêtre est ouverte : elle attend le retour suivant.
const read = () => fetch('/api/version', { cache: 'no-store' }).then((r) => r.json()).then((d) => String(d.v || '')).catch(() => '');
const busy = () => !!document.querySelector('[role=dialog],[role=alertdialog]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || Array.from(document.querySelectorAll('textarea')).some((t) => t.value !== t.defaultValue);
let on = false;
export function autoUpdate(pause = 60000) {
  if (on || typeof document === 'undefined') return; on = true;
  let mine = '', left = 0; read().then((v) => { mine = v; });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { left = Date.now(); return; }
    if (!left || Date.now() - left < pause) return;
    const v = await read(); if (!v) return; if (!mine) { mine = v; return; }
    if (v !== mine && !busy() && document.visibilityState === 'visible') location.reload();
  });
}
