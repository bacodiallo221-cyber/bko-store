// Une seule source pour la promesse de livraison. Avec une heure limite (Réglages) : commandé avant = livré le jour même, après = le lendemain.
// Le dimanche, personne ne livre. Prochain jour de livraison, à l'heure de Bamako (GMT) : 0 = aujourd'hui.
export function prochaineLivraison(t: number, cutoff: number) {
  const d = new Date(t); let days = d.getUTCDay() !== 0 && d.getUTCHours() < cutoff ? 0 : 1;
  d.setUTCDate(d.getUTCDate() + days); if (d.getUTCDay() === 0) { days++; d.setUTCDate(d.getUTCDate() + 1); }
  return { days, date: d, quand: days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : d.toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' }) };
}
export type Promesse = { titre: string; note: string; phrase: string };
export function promesse(shop: any): Promesse {
  const ville = shop?.city_label || 'Bamako'; const h = shop?.cutoff_hour;
  if (h != null) return { titre: 'Livré le jour même', note: 'à ' + ville + ', si vous commandez avant ' + h + ' h', phrase: 'Commandez avant ' + h + ' h : vous êtes livré le jour même à ' + ville + '. Après ' + h + ' h, vous êtes livré le lendemain avant ' + h + ' h. Pas de livraison le dimanche : vous êtes livré le lundi.' };
  const d = shop?.delivery_promise || 'moins de 24 h';
  return { titre: 'Livré en ' + d, note: 'à ' + ville, phrase: 'À ' + ville + ', vous êtes livré en ' + d + '.' };
}
