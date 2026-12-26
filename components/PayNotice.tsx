import { I } from '@/lib/icons';
import { fmtPhone } from '@/lib/phone';

// Consignes de paiement : espèces à la livraison, ou dépôt UNIQUEMENT sur les numéros officiels de la boutique.
export type Pay = { orange?: string[] | null; wave?: string[] | null; boss?: string[] | null };
const list = (a?: string[] | null) => (a || []).filter(Boolean).map((p) => fmtPhone(p)).join(' · ');
export function payText(p: Pay) {
  const o = list(p.orange), w = list(p.wave), b = list(p.boss);
  return [
    'Paiement en espèces à la livraison' + (o || w ? ', ou par dépôt uniquement sur nos numéros officiels' + (o ? ' — Orange Money : ' + o : '') + (w ? ' — Wave : ' + w : '') : '') + '.',
    'Ne déposez jamais d’argent sur un autre numéro, même celui d’un livreur.',
    b ? 'Un problème ? Appelez le responsable : ' + b + '.' : '',
  ].filter(Boolean).join(' ');
}
export default function PayNotice({ p, compact }: { p: Pay; compact?: boolean }) {
  const o = p.orange || [], w = p.wave || [], b = p.boss || [];
  if (!o.length && !w.length && !b.length) return null;
  return (
    <div className={'paybox' + (compact ? ' sm' : '')} role="note">
      <b>{I.creditCard} Paiement sécurisé</b>
      <span>En espèces à la livraison{o.length || w.length ? ', ou par dépôt sur nos numéros officiels uniquement :' : '.'}</span>
      {(o.length > 0 || w.length > 0) && <div className="paybox-n">
        {o.map((n) => <span key={'o' + n} className="pb-o"><em>Orange Money</em>{fmtPhone(n)}</span>)}
        {w.map((n) => <span key={'w' + n} className="pb-w"><em>Wave</em>{fmtPhone(n)}</span>)}
      </div>}
      <span className="pb-warn">{I.triangleAlert} Ne déposez jamais sur un autre numéro, même celui d’un livreur.</span>
      {b.length > 0 && <span>Un problème ? Appelez le responsable : {b.map((n, i) => <span key={n}>{i ? ' ou ' : ''}<b className="pb-nw">{fmtPhone(n)}</b></span>)}</span>}
    </div>
  );
}
