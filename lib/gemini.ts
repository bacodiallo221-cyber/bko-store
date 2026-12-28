// Retirés (28/12/2026) : gemini-2.5-flash (redirigé vers 3.5 Flash-Lite depuis le 1/12/2026) et gemini-2.5-flash-image (arrêt le 15/03/2027).
// Prix : 3.6 Flash et 3.8 Flash doublent le 1/01/2027 ; 3.5 Flash-Lite (1er choix) ne change pas.
// Appel à Gemini avec choix automatique du modèle.
// Google retire régulièrement des modèles (« no longer available to new users ») : on essaie la liste dans l'ordre
// et on retient le premier qui répond, pour ne plus jamais casser la veille ou le Studio quand un modèle disparaît.
// Depuis Gemini 3.5/3.6, temperature, top_p et top_k ne doivent plus être envoyés.
// Offre gratuite : la recherche Google n'est pas incluse pour les modèles 3.x (erreur de quota) ; 2.5 Flash-Lite la garde avec un petit quota.
const BASE = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta/models/';
const list = (env: string | undefined, def: string[]) => Array.from(new Set([...(env || '').split(',').map((x) => x.trim()).filter(Boolean), ...def]));
export const TEXT_MODELS = list(process.env.GEMINI_TEXT_MODEL, ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite']);
export const IMAGE_MODELS = list(process.env.GEMINI_IMAGE_MODEL, ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image']);
const good: Record<string, string> = {}; // dernier modèle qui a marché, par famille

// Erreur qui veut dire « ce modèle n'existe pas / plus pour vous » : on passe au suivant.
export const gone = (status: number, msg: string) => status === 404 || /no longer available|not found|is not supported for|does not exist|deprecated|has been (retired|discontinued)|unknown model|not available for new users|not a valid model|no endpoints found|no allowed providers/i.test(msg);

// ---------------------------------------------------------------------------------------------
// OpenRouter : même modèles Gemini, payés par crédits prépayés (aucune facture surprise).
// Une clé qui commence par « sk-or- » passe par OpenRouter ; on traduit la requête et la réponse
// pour que la veille et le Studio n'y voient aucune différence (texte, images, sources web citées).
// ---------------------------------------------------------------------------------------------
const OR_URL = process.env.OPENROUTER_BASE || 'https://openrouter.ai/api/v1/chat/completions';
export const OR_TEXT_MODELS = list(process.env.OR_TEXT_MODEL, ['google/gemini-3.5-flash-lite', 'google/gemini-3.6-flash', 'google/gemini-2.5-flash-lite']);
export const OR_IMAGE_MODELS = list(process.env.OR_IMAGE_MODEL, ['google/gemini-3.1-flash-lite-image', 'google/gemini-3.1-flash-image', 'google/gemini-3.1-flash-image-preview']);
// Photo en 2K (2 048 px) : le modèle « lite » s'arrête à 1K, il passe donc en dernier et sans demande de taille.
const wants2K = (b: any) => !!b?.generationConfig?.imageConfig?.imageSize; const lite = (m: string) => /lite/.test(m);
const sorted = (l: string[], big: boolean) => (big ? [...l.filter((m) => !lite(m)), ...l.filter(lite)] : l);
export const isOpenRouter = (key: string) => /^sk-or-/.test(String(key || '').trim());

export function toOpenRouter(kind: 'text' | 'image', body: any) {
  const parts: any[] = body?.contents?.[0]?.parts || [];
  const content = parts.map((p: any) => {
    if (typeof p?.text === 'string') return { type: 'text', text: p.text };
    const d = p?.inline_data || p?.inlineData;
    if (d?.data) return { type: 'image_url', image_url: { url: 'data:' + (d.mime_type || d.mimeType || 'image/jpeg') + ';base64,' + d.data } };
    return null;
  }).filter(Boolean);
  const req: any = { messages: [{ role: 'user', content }] };
  const tools: any[] = body?.tools || [];
  // Recherche web (équivalent de la recherche Google) : sources renvoyées comme « url_citation ».
  if (tools.some((t) => t?.google_search || t?.googleSearch)) req.tools = [{ type: 'openrouter:web_search', parameters: { max_results: 8 } }];
  const cfg = body?.generationConfig || {};
  if (kind === 'image') { req.modalities = ['image', 'text']; if (cfg.imageConfig?.aspectRatio) req.image_config = { aspect_ratio: cfg.imageConfig.aspectRatio, ...(cfg.imageConfig.imageSize ? { image_size: cfg.imageConfig.imageSize } : {}) }; }
  else if (cfg.responseMimeType === 'application/json' && !req.tools) req.response_format = { type: 'json_object' };
  return req;
}

export function fromOpenRouter(j: any) {
  const ch = j?.choices?.[0] || {}; const msg = ch.message || {};
  const parts: any[] = [];
  const text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((c: any) => c?.text || '').join('') : '';
  if (text) parts.push({ text });
  for (const im of msg.images || []) {
    const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(String(im?.image_url?.url || im?.url || ''));
    if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
  }
  const chunks = (msg.annotations || []).filter((a: any) => a?.type === 'url_citation')
    .map((a: any) => ({ web: { uri: String(a.url_citation?.url || a.url || ''), title: String(a.url_citation?.title || a.title || '') } }))
    .filter((c: any) => /^https?:\/\//.test(c.web.uri));
  return { candidates: [{ content: { parts }, finishReason: ch.finish_reason || ch.native_finish_reason, groundingMetadata: { groundingChunks: chunks } }] };
}

// Traduit les erreurs OpenRouter en messages que l'app reconnaît déjà (clé, crédit, quota, surcharge).
export function openRouterError(status: number, j: any) {
  const raw = String(j?.error?.message || j?.message || 'Erreur OpenRouter ' + status);
  if (status === 401 || status === 403) return 'API key not valid (OpenRouter) : ' + raw;
  if (status === 402) return 'Crédit OpenRouter épuisé : rechargez sur openrouter.ai/settings/credits (billing) : ' + raw;
  if (status === 429) return 'Rate limit OpenRouter (too many requests) : ' + raw;
  if (status >= 500 || status === 408) return 'OpenRouter unavailable (' + status + ') : ' + raw;
  return raw;
}

async function openRouterCall(kind: 'text' | 'image', key: string, body: any, signal?: AbortSignal): Promise<{ json: any; model: string }> {
  const big = wants2K(body); const models = kind === 'text' ? OR_TEXT_MODELS : sorted(OR_IMAGE_MODELS, big); const g = 'or-' + kind + (big ? '2K' : '');
  const order = good[g] ? [good[g], ...models.filter((m) => m !== good[g])] : models;
  const req = toOpenRouter(kind, body);
  let last = ''; let firstQuota = '';
  for (const m of order) {
    const r = await fetch(OR_URL, { method: 'POST', cache: 'no-store', signal, body: JSON.stringify({ ...req, ...(big && lite(m) ? { image_config: { aspect_ratio: req.image_config.aspect_ratio } } : {}), model: m }),
      headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key.trim(), 'HTTP-Referer': 'https://zelvo-afrique.vercel.app', 'X-Title': 'Zelvo' } });
    const j = await r.json().catch(() => ({}));
    if (r.ok && !j?.error) { good[g] = m; return { json: fromOpenRouter(j), model: m }; }
    const status = r.ok ? Number(j?.error?.code) || 500 : r.status;
    last = openRouterError(status, j);
    if (status === 429) { firstQuota = firstQuota || last; continue; }
    if (!gone(status, last) && !(status === 400 && /model/i.test(last))) throw new Error(last); // clé, crédit… : remonté tel quel
  }
  throw new Error(firstQuota || last || 'Aucun modèle disponible sur OpenRouter');
}

export async function geminiCall(kind: 'text' | 'image', key: string, body: any, signal?: AbortSignal): Promise<{ json: any; model: string }> {
  if (isOpenRouter(key)) return openRouterCall(kind, key, body, signal);
  const big = wants2K(body); const models = kind === 'text' ? TEXT_MODELS : sorted(IMAGE_MODELS, big); const g = kind + (big ? '2K' : '');
  const order = good[g] ? [good[g], ...models.filter((m) => m !== good[g])] : models;
  const small = big ? { ...body, generationConfig: { ...body.generationConfig, imageConfig: { aspectRatio: body.generationConfig.imageConfig.aspectRatio } } } : body;
  let last = ''; let firstQuota = '';
  for (const m of order) {
    const r = await fetch(BASE + m + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, cache: 'no-store', body: JSON.stringify(lite(m) && big ? small : body), signal });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { good[g] = m; return { json: j, model: m }; }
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
