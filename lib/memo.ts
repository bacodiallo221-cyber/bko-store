// Dernière lecture gardée en mémoire tant que l'app est ouverte : un écran déjà vu se réaffiche tout de suite, puis se met à jour.
const m = new Map<string, any>();
export const seen = <T,>(k: string): T | undefined => m.get(k);
export const keep = <T,>(k: string, v: T): T => { if (m.size > 40) m.delete(m.keys().next().value as string); m.set(k, v); return v; };
