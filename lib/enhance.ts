'use client';
// Améliorer une photo produit avec l'IA (même produit, photo plus nette et plus pro), puis l'enregistrer dans la boutique.
import { sb } from '@/lib/supabase';
import { uploadFile, shrink } from '@/components/admin/ui';

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });

export async function enhancePhoto(shopId: string, url: string, style: 'hd' | 'packshot' | 'scene' | 'lifestyle' = 'hd', notes = ''): Promise<string> {
  const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('Photo illisible : réessayez ou envoyez-la depuis votre téléphone.');
  const blob = await r.blob(); if (!/^image\//.test(blob.type)) throw new Error('Ce fichier n’est pas une photo.');
  const image = await toDataUrl(await shrink(new File([blob], 'photo.jpg', { type: blob.type }), 2048, 2_500_000));
  const { data } = await sb().auth.getSession();
  const ask = (size: string) => fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') }, body: JSON.stringify({ action: 'image', raw: true, size, shop: shopId, image, style, ratio: '1:1', product: { notes } }) });
  const isImg = (x: Response) => x.ok && /^image\//.test(x.headers.get('content-type') || '');
  let res = await ask('2K'); let j: any = isImg(res) ? {} : await res.json().catch(() => ({}));
  if (!isImg(res) && (!j.error || /TIMEOUT|BUSY|NO_IMAGE/.test(j.error))) { res = await ask('1K'); j = isImg(res) ? {} : await res.json().catch(() => ({})); } // la très grande taille a échoué : taille normale
  if (!isImg(res)) throw new Error(j.error === 'NO_GEMINI_KEY' ? 'Ajoutez d’abord la clé IA OpenRouter (Studio IA → Clés).' : j.error === 'OR_CREDIT' ? 'Crédit IA épuisé : rechargez OpenRouter.' : 'L’IA n’a pas pu améliorer cette photo. Réessayez.');
  const out = await res.blob();
  return uploadFile(sb(), shopId, new File([out], 'photo-ia.' + (out.type.split('/')[1] || 'png'), { type: out.type }), 'produits');
}
