'use client';
// Améliorer une photo produit avec l'IA (même produit, photo plus nette et plus pro), puis l'enregistrer dans la boutique.
import { sb } from '@/lib/supabase';
import { uploadFile, shrink } from '@/components/admin/ui';

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });

export async function enhancePhoto(shopId: string, url: string, style: 'hd' | 'packshot' | 'scene' | 'lifestyle' = 'hd', notes = ''): Promise<string> {
  const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('Photo illisible : réessayez ou envoyez-la depuis votre téléphone.');
  const blob = await r.blob(); if (!/^image\//.test(blob.type)) throw new Error('Ce fichier n’est pas une photo.');
  const small = await shrink(new File([blob], 'photo', { type: blob.type }));
  const image = await toDataUrl(small);
  const { data } = await sb().auth.getSession();
  const res = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') }, body: JSON.stringify({ action: 'image', shop: shopId, image, style, ratio: '1:1', product: { notes } }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.image) throw new Error(j.error === 'NO_GEMINI_KEY' ? 'Branchez d’abord la clé IA (Veille produits ou Studio IA).' : j.error === 'OR_CREDIT' ? 'Crédit IA épuisé : rechargez OpenRouter.' : 'L’IA n’a pas pu améliorer cette photo. Réessayez.');
  const out = await (await fetch(j.image)).blob();
  return uploadFile(sb(), shopId, new File([out], 'photo-ia.' + (out.type.split('/')[1] || 'png'), { type: out.type }), 'produits');
}
