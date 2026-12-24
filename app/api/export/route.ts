// Export du fichier clients pour Google Sheets (formule IMPORTDATA ou script) et autres tableurs.
// Accès en lecture seule par lien secret (?t=…), régénérable dans l'admin. Aucune donnée sans lien valide.
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
import { periodRange } from '@/lib/period';

// Un texte tapé par un client qui commence par = + @ (ou - suivi d'autre chose qu'un chiffre) serait lu comme une formule par le tableur : on le neutralise.
const cell = (v: any) => { let s = v === null || v === undefined ? '' : String(v); if (typeof v === 'string' && /^([=+@\t\r]|-(?!\d))/.test(s)) s = "'" + s; return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const two = (n: number) => String(n).padStart(2, '0');

export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = u.searchParams.get('t') || '';
  const [from, to] = periodRange(u.searchParams.get('p') || 'week', u.searchParams.get('from'), u.searchParams.get('to'));
  const db = createClient(URL_, KEY, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('export_rows', { p_token: token, p_from: from, p_to: to });
  if (error) return new Response(/BAD_TOKEN/.test(error.message) ? 'Lien invalide ou régénéré : copiez le nouveau lien dans Zelvo.' : 'Erreur', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const rows = (data || []).map((r: any) => {
    const d = new Date(r.created_at); const loc = new Date(d.getTime()); // Bamako = UTC
    return {
      'N°': r.number ?? '', 'Date': two(loc.getUTCDate()) + '/' + two(loc.getUTCMonth() + 1) + '/' + loc.getUTCFullYear(), 'Jour': JOURS[loc.getUTCDay()],
      'Heure': two(loc.getUTCHours()) + ':' + two(loc.getUTCMinutes()), 'Client': r.customer_name, 'Téléphone': r.phone, 'Ville': r.city ?? '', 'Quartier / gare': r.place ?? '',
      'Produits': r.products ?? '', 'Quantité': r.quantity ?? '', 'Total (F)': r.total ?? 0, 'Livraison (F)': r.shipping ?? 0, 'Réduction (F)': r.discount ?? 0,
      'Source': r.source ?? '', 'Livreur': r.driver ?? '', 'Statut': r.label, 'Programmé le': r.scheduled_for ? new Date(r.scheduled_for).toISOString().slice(0, 16).replace('T', ' ') : '',
      'Appels': r.call_attempts ?? 0, 'Note': r.outcome_note ?? '',
    };
  });
  if ((u.searchParams.get('f') || 'csv') === 'json') return Response.json({ from, to, rows }, { headers: { 'cache-control': 'no-store' } });
  const head = Object.keys(rows[0] || { 'N°': '', 'Date': '', 'Jour': '', 'Heure': '', 'Client': '', 'Téléphone': '', 'Ville': '', 'Quartier / gare': '', 'Produits': '', 'Quantité': '', 'Total (F)': '', 'Livraison (F)': '', 'Réduction (F)': '', 'Source': '', 'Livreur': '', 'Statut': '', 'Programmé le': '', 'Appels': '', 'Note': '' });
  const csv = [head.map(cell).join(','), ...rows.map((r: any) => head.map((h) => cell(r[h])).join(','))].join('\n');
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store' } });
}
