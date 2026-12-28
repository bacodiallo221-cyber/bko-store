// Une seule source pour la promesse de livraison. Avec une heure limite (Réglages) : commandé avant = livré le jour même, après = le lendemain.
export type Promesse = { titre: string; note: string; phrase: string };
export function promesse(shop: any): Promesse {
  const ville = shop?.city_label || 'Bamako'; const h = shop?.cutoff_hour;
  if (h != null) return { titre: 'Livré le jour même', note: 'à ' + ville + ', si vous commandez avant ' + h + ' h', phrase: 'Commandez avant ' + h + ' h : vous êtes livré le jour même à ' + ville + '. Après ' + h + ' h, vous êtes livré le lendemain avant ' + h + ' h.' };
  const d = shop?.delivery_promise || 'moins de 24 h';
  return { titre: 'Livré en ' + d, note: 'à ' + ville, phrase: 'À ' + ville + ', vous êtes livré en ' + d + '.' };
}
