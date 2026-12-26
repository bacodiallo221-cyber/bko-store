'use client';
// Appels à /api/veille (radar, dossiers, analyse de prix, conseils) avec des messages d'erreur clairs.
import { sb } from '@/lib/supabase';

const ERR: Record<string, string> = { NO_GOAL: 'Fixez d’abord un objectif : le plan est construit dessus.', BAD_COUNTRY: 'Choisissez un pays.', NO_SERPER_KEY: 'Branchez Google (Veille produits → « Brancher Google », gratuit) pour voir les vrais prix des concurrents.', NEED_SQL: 'Lancez d’abord le dernier script Supabase : il ajoute la place pour l’analyse de prix.', SERPER_KEY: 'Serper refuse votre clé Google : recopiez-la depuis serper.dev (menu « API Key »).', SERPER_CREDIT: 'Vos recherches Google gratuites (Serper) sont épuisées : rechargez sur serper.dev ou retirez la clé.', SERPER_DOWN: 'La recherche Google (Serper) ne répond pas : réessayez dans un instant.', ALREADY_LAUNCHED: 'Une page a déjà été créée à partir de ce produit.', NO_GEMINI_KEY: 'Ajoutez votre clé Gemini pour lancer la veille.', NOT_CONNECTED: 'Ajoutez votre clé Gemini pour lancer la veille.', AI_ERROR: 'L’IA ne répond pas pour le moment. Réessayez dans un instant.', NO_PRODUCT: 'Donnez au moins un nom, un lien ou une photo.', BAD_URL: 'Collez un lien Alibaba, 1688, AliExpress, Made-in-China, Global Sources ou DHgate.', DB_ERROR: 'Enregistrement impossible. Lancez le script Supabase à jour.', BAD_PRICE: 'Indiquez votre prix de vente.', COST_TOO_HIGH: 'Le prix d’achat doit être plus petit que le prix de vente.', NOT_FOUND: 'Fiche introuvable, rechargez la page.', NO_QUESTION: 'Écrivez une question un peu plus précise.',
  OR_KEY_INVALID: 'OpenRouter refuse votre clé. Recréez-la sur openrouter.ai/settings/keys (« Create key ») et recollez-la ici.',
  OR_CREDIT: 'Votre crédit OpenRouter est épuisé. Rechargez sur openrouter.ai/settings/credits (5 $ suffisent pour longtemps), puis réessayez.',
  GEMINI_KEY_INVALID: 'Google refuse votre clé Gemini. Recréez-la sur aistudio.google.com/apikey (« Create API key ») et recollez-la ici.',
  GEMINI_QUOTA_MIN: 'Trop de demandes à Gemini en une minute (limite gratuite). Attendez 1 à 2 minutes puis réessayez.',
  GEMINI_NO_FREE: 'Votre compte Google gratuit n’a pas accès à cette fonction de Gemini (quota gratuit à 0). Activez la facturation sur aistudio.google.com → « Get API key » → « Set up billing ». Les premiers usages restent très peu chers.',
  GEMINI_QUOTA: 'Quota gratuit de Gemini atteint. Réessayez dans une heure ou demain, ou activez la facturation sur aistudio.google.com.',
  GEMINI_BILLING: 'Votre compte Google n’a pas accès à cette fonction de Gemini. Sur aistudio.google.com, ouvrez « Billing » et activez la facturation (le gratuit reste gratuit tant que vous restez sous les limites).',
  GEMINI_BUSY: 'Gemini est surchargé en ce moment. Réessayez dans quelques minutes.',
  AI_TIMEOUT: 'La recherche a pris trop de temps. Réessayez en choisissant une catégorie précise (plus rapide).',
  TIMEOUT: 'Le serveur a mis trop de temps à répondre. Réessayez en choisissant une catégorie précise.' };

export async function api(body: any, path = '/api/veille') {
  const { data } = await sb().auth.getSession();
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: r.status === 504 || r.status === 408 ? 'TIMEOUT' : 'AI_ERROR', detail: 'Réponse du serveur : ' + r.status }));
  if (!r.ok || j.error) {
    // Pour une erreur inconnue, on montre le vrai message de Google : il dit quoi faire.
    if (j.error === 'AI_ERROR' && j.detail) throw new Error('IA : ' + j.detail);
    throw new Error((ERR[j.error] || j.detail || 'Erreur') + (/^GEMINI_(QUOTA|NO_FREE|BILLING)/.test(j.error || '') && j.detail ? ' — Google : « ' + String(j.detail).slice(0, 160) + ' »' : ''));
  }
  return j;
}
