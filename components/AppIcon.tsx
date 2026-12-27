'use client';
import { useEffect, useState } from 'react';
// L'iPhone copie une seule image au moment de « Sur l'écran d'accueil » : la verte en mode clair, la sombre en mode sombre.
export default function AppIcon() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)'); const q = new URLSearchParams(window.location.search).get('icone'); // ?icone=jour ou ?icone=nuit : choix forcé
    const set = () => setDark(q === 'nuit' ? true : q === 'jour' ? false : m.matches);
    set(); m.addEventListener?.('change', set);
    return () => m.removeEventListener?.('change', set);
  }, []);
  return <link rel="apple-touch-icon" href={dark ? '/apple-touch-icon-nuit.png' : '/apple-touch-icon-jour.png'} />;
}
