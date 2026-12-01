// Envoi du reçu de paiement au closeur par e-mail (Brevo). Appelé par la boutique avec sa propre session :
// la clé Brevo n'est lisible que par la boutique et ne quitte jamais le serveur.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const err = (code: string, status = 400) => NextResponse.json({ error: code }, { status });
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
const num = (n: number) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const LABEL: Record<string, string> = { orange: 'Orange Money', wave: 'Wave', moov: 'Moov Money', especes: 'Espèces à la boutique', banque: 'Virement bancaire' };

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return err('AUTH_REQUIRED', 401);
  const b = await req.json().catch(() => ({}));
  const id = String(b.payout || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return err('BAD_REQUEST');
  const db = createClient(URL_, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const { data: d, error } = await db.rpc('closer_payout_receipt', { p_id: id });
  if (error || !d) return err('NOT_FOUND', 404);
  const p = d.payout; const s = d.shop;
  if (!p.email) return err('NO_EMAIL');
  // Seule la boutique peut lire la clé : un closeur qui appellerait cette route n'obtient rien.
  const { data: integ } = await db.from('shop_integrations').select('brevo_key,mail_from').eq('shop_id', p.shop_id).maybeSingle();
  if (!integ?.brevo_key || !integ?.mail_from) return err('NO_MAIL_KEY');
  const day = new Date(p.paid_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Bamako' });
  const base = new URL(req.url).origin;
  const rows = (d.lines || []).map((l: any) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">n° ${esc(l.number)} · ${esc(l.customer)}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right">${num(l.amount)} F</td></tr>`).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f1;font-family:Arial,Helvetica,sans-serif;color:#141416">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border:1px solid #e2dfd6;padding:24px">
${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="${esc(s.name)}" style="height:48px">` : `<b style="font-size:20px">${esc(s.name)}</b>`}
<h1 style="font-size:20px;margin:18px 0 4px">Reçu de paiement ${esc(p.number || '')}</h1>
<p style="margin:0 0 16px;color:#5d5c63">Bonjour ${esc(String(d.closer.name).split(' ')[0])}, ${esc(s.name)} vous a payé le ${esc(day)}.</p>
<div style="background:#e1f3e8;padding:16px;margin-bottom:16px"><div style="font-size:13px;color:#5d5c63">Montant payé</div><div style="font-size:28px;font-weight:bold;color:#127a45">${num(p.amount)} FCFA</div>
<div style="font-size:13px;color:#5d5c63">${p.orders} commande${p.orders > 1 ? 's' : ''} · ${esc(LABEL[p.method] || p.method || '')}${p.account ? ' ' + esc(p.account) : ''}${p.reference ? ' · réf. ' + esc(p.reference) : ''}</div></div>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
<p style="margin:18px 0 0"><a href="${esc(base)}/livreur/recu/${esc(p.id)}" style="display:inline-block;background:#127a45;color:#fff;padding:12px 18px;text-decoration:none;font-weight:bold">Voir et télécharger le reçu</a></p>
<p style="margin:18px 0 0;font-size:12px;color:#5d5c63">Votre compteur « à recevoir » repart de zéro. Tous vos paiements restent dans votre historique, dans l’espace closeur.</p>
</div></div></body></html>`;
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': integ.brevo_key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: s.name, email: integ.mail_from }, to: [{ email: p.email, name: d.closer.name }],
      subject: `Reçu de paiement ${p.number || ''} · ${num(p.amount)} FCFA · ${s.name}`, htmlContent: html }),
  }).catch(() => null);
  if (!r || !r.ok) { const t = r ? await r.text().catch(() => '') : ''; return NextResponse.json({ error: 'SEND_FAILED', detail: t.slice(0, 200) }, { status: 502 }); }
  await db.rpc('closer_payout_emailed', { p_id: id });
  return NextResponse.json({ ok: true, to: p.email });
}
