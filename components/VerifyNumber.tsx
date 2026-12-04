'use client';
import { useState } from 'react';
import { sb } from '@/lib/supabase';
import { anyPhoneInput } from '@/lib/phone';
import { useShop } from '@/lib/shopctx';

export default function VerifyNumber() {
  const { slug: SLUG } = useShop();
  const [v, setV] = useState(''); const [r, setR] = useState<any>(null); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); const d = anyPhoneInput(v); if (!d) return setR({ err: 'Entrez le numéro : 8 chiffres au Mali, ou avec l’indicatif (+221…) dans un autre pays.' });
    setBusy(true); const { data, error } = await sb().rpc('verify_number', { p_slug: SLUG, p_phone: d }); setBusy(false);
    setR(error ? { err: 'Vérification impossible pour le moment. Réessayez.' } : data);
  }
  return (
    <form className="vf-form" onSubmit={go}>
      <label htmlFor="vf-n" className="sr">Numéro qui vous a appelé</label>
      <div className="vf-in"><em>+223</em><input id="vf-n" inputMode="tel" placeholder="76 45 12 30" value={v} onChange={(e) => { setV(e.target.value); setR(null); }} /></div>
      <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Vérification…' : 'Vérifier'}</button>
      {r && (r.err ? <p className="vf-r bad">{r.err}</p> : r.official
        ? <p className="vf-r ok">✓ Numéro officiel : {r.who === 'boutique' ? 'c’est la boutique ' + r.name + '.' : r.who === 'paiement' ? 'numéro ' + r.wallet + ' de la boutique ' + r.name + ' : vous pouvez y faire votre dépôt.' : r.who === 'pays' ? 'numéro officiel de ' + r.name + ' dans votre pays.' : r.who === 'agence' ? 'c’est ' + r.name + ', agence partenaire de la boutique.' : 'c’est ' + r.name + (r.who === 'closeur' ? ', conseiller' : ', livreur') + ' de la boutique.'}</p>
        : <p className="vf-r bad">✕ Ce numéro n’est pas un numéro de la boutique ni d’un de nos livreurs. Ne payez rien et prévenez-nous sur WhatsApp.</p>)}
    </form>
  );
}
