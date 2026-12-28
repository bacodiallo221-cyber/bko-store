// Empreinte de ce que le client voit (prix, offres, stock, photos, numéros). Sert à vérifier qu'une page gardée en mémoire est à jour.
export function signature(raw: any): string {
  const s = raw?.shop || {};
  const t = JSON.stringify([s.name, s.logo_url, s.whatsapp, s.phone2, s.phone3, s.theme, s.announcement, s.cutoff_hour, s.pay_orange, s.pay_wave, s.pixel_meta, s.pixel_tiktok,
    (raw?.products || []).map((p: any) => [p.id, p.name, p.price, p.compare_price, p.promo_ends_at, Math.min(Number(p.stock) || 0, 10), p.offers, p.images, p.description, p.tagline, p.blocks, p.options, p.free_delivery, p.client_fees, p.bump, (p.reviews || []).length]).sort((a: any, b: any) => String(a[0]).localeCompare(String(b[0]))),
    (raw?.zones || []).map((z: any) => [z.id, z.fee, z.label, z.city, z.mode, z.carrier])]);
  let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
