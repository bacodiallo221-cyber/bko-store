// Appel à Gemini avec choix automatique du modèle.
// Google retire régulièrement des modèles (« no longer available to new users ») : on essaie la liste dans l'ordre
// et on retient le premier qui répond, pour ne plus jamais casser la veille ou le Studio quand un modèle disparaît.
// Depuis Gemini 3.5/3.6, temperature, top_p et top_k ne doivent plus être envoyés.
// Offre gratuite : la recherche Google n'est pas incluse pour les modèles 3.x (erreur de quota) ; 2.5 Flash-Lite la garde avec un petit quota.
const BASE = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta/models/';
const list = (env: string | undefined, def: string[]) => Array.from(new Set([...(env || '').split(',').map((x) => x.trim()).filter(Boolean), ...def]));
export const TEXT_MODELS = list(process.env.GEMINI_TEXT_MODEL, ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']);
export const IMAGE_MODELS = list(process.env.GEMINI_IMAGE_MODEL, ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image']);
const good: Record<string, string> = {}; // dernier modèle qui a marché, par famille

// Erreur qui veut dire « ce modèle n'existe pas / plus pour vous » : on passe au suivant.
export const gone = (status: number, msg: string) => status === 404 || /no longer available|not found|is not supported for|does not exist|deprecated|has been (retired|discontinued)|unknown model|not available for new users/i.test(msg);

export async function geminiCall(kind: 'text' | 'image', key: string, body: any, signal?: AbortSignal): Promise<{ json: any; model: string }> {
  const models = kind === 'text' ? TEXT_MODELS : IMAGE_MODELS;
  const order = good[kind] ? [good[kind], ...models.filter((m) => m !== good[kind])] : models;
  let last = ''; let firstQuota = '';
  for (const m of order) {
    const r = await fetch(BASE + m + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, cache: 'no-store', body: JSON.stringify(body), signal });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { good[kind] = m; return { json: j, model: m }; }
    last = j?.error?.message || 'Erreur Gemini ' + r.status;
    // Modèle retiré, ou quota épuisé sur ce modèle (chaque modèle a son propre quota gratuit) : on essaie le suivant.
    const quota = r.status === 429 || /resource_exhausted|quota/i.test(last);
    if (quota) { firstQuota = firstQuota || last; continue; }
    if (!gone(r.status, last)) throw new Error(last); // vraie erreur (clé refusée, surcharge…) : remontée telle quelle
  }
  throw new Error(firstQuota || last || 'Aucun modèle Gemini disponible');
}
// Texte de la réponse, sans les parties « pensée » des modèles qui réfléchissent.
export const textOf = (j: any) => (j?.candidates?.[0]?.content?.parts || []).filter((x: any) => !x.thought).map((x: any) => x.text || '').join('');
