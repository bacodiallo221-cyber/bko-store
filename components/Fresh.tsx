'use client';
import { useEffect } from 'react';
import { pub } from '@/lib/env';
import { signature } from '@/lib/fresh';

// La page s'ouvre tout de suite depuis la mémoire du réseau ; ici on vérifie en arrière-plan que le prix et le stock sont les bons.
// Si le vendeur vient de changer quelque chose, la page se recharge une seule fois avec les vraies valeurs, jamais pendant une saisie.
export default function Fresh({ slug, sig }: { slug: string; sig: string }) {
  useEffect(() => {
    let on = true;
    pub('store_get', { p_slug: slug }).then(({ data }) => {
      if (!on || !data?.shop) return; const now = signature(data); if (now === sig) return;
      const key = 'zv-frais-' + now; try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { return; }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      const u = new URL(location.href); u.searchParams.set('maj', now); location.replace(u.toString());
    });
    return () => { on = false; };
  }, [slug, sig]);
  return null;
}
