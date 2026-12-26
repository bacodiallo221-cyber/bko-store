'use client';
import { I } from '@/lib/icons';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { num } from '@/lib/format';
import { waLink, smsLink } from '@/lib/phone';
import { Paper } from './admin/InvoiceDoc';

// Facture prégénérée pour l'équipe (livreur ou closeur) : seulement pour une commande confirmée.
// Le client la voit à l'écran, la reçoit sur WhatsApp ou SMS, ou en PDF.
const ERR: Record<string, string> = {
  NOT_CONFIRMED: 'La facture est disponible seulement pour une commande confirmée.',
  NOT_YOUR_ORDER: 'Cette commande ne vous est pas confiée.',
};

export default function StaffInvoice({ orderId }: { orderId: string }) {
  const [d, setD] = useState<any>(undefined); const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const { data, error } = await sb().rpc('staff_invoice', { p_order: orderId });
    if (error) { const k = Object.keys(ERR).find((x) => String(error.message).includes(x)); setErr(k ? ERR[k] : 'Facture indisponible. Réessayez.'); setD(null); return; }
    setD(data); document.title = data.invoice.number + ' · ' + data.shop.name;
  })(); }, [orderId]);
  const back = () => { if (history.length > 1) history.back(); else location.href = '/livreur'; };
  if (d === undefined) return <main className="docpage"><p className="muted" style={{ marginTop: 40 }}>Préparation de la facture…</p></main>;
  if (!d) return <main className="docpage"><div className="sti-err"><b>{I.receiptText} Facture</b><p>{err}</p><button type="button" className="btn" onClick={back}>← Retour</button></div></main>;
  const inv = d.invoice; const ph = String(inv.client_phone || '').replace(/\D/g, '').slice(-8);
  const text = 'Bonjour ' + String(inv.client_name).split(' ')[0] + ', voici votre facture ' + inv.number + ' de ' + d.shop.name + ' : ' + num(inv.total) + ' FCFA.\n' +
    inv.items.map((l: any) => '• ' + l.qty + ' × ' + l.label + ' — ' + num(l.qty * l.price) + ' FCFA').join('\n') +
    (inv.shipping ? '\n• Livraison — ' + num(inv.shipping) + ' FCFA' : '') + (inv.discount ? '\n• Réduction — −' + num(inv.discount) + ' FCFA' : '') + '\nMerci pour votre confiance.';
  return (
    <main className="docpage">
      <div className="doc-tools noprint">
        <button type="button" className="btn sm" onClick={back}>← Retour</button>
        <div className="right" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {ph && <a className="btn sm wa" href={waLink(ph, text) || '#'} target="_blank" rel="noopener">WhatsApp</a>}
          {ph && <a className="btn sm" href={smsLink(ph, text) || '#'}>SMS</a>}
          <button type="button" className="btn sm primary" onClick={() => window.print()}>PDF / Imprimer</button>
        </div>
      </div>
      <p className="muted noprint" style={{ margin: '0 0 12px' }}>Montrez-la au client, ou envoyez-la. Pour un PDF : « PDF / Imprimer », puis « Enregistrer en PDF ».</p>
      <Paper inv={inv} shop={d.shop} />
    </main>
  );
}
