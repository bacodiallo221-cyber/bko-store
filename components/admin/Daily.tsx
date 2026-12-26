'use client';
// Bilan du jour en un message, et messages WhatsApp prêts pour chaque moment d'une commande.
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText, num, fmt } from '@/lib/format';
import { waLink } from '@/lib/phone';
import { shopBase } from '@/lib/supabase';
import { I } from '@/lib/icons';
import { Sheet } from './ui';

export function DayReport({ shop, profit, cash, toast, onClose }: { shop: any; profit: (d: any) => number; cash: number; toast: (m: string) => void; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { const t = new Date().toLocaleDateString('en-CA'); sb().rpc('dashboard', { p_shop: shop.id, p_from: t, p_to: t }).then(({ data, error }: any) => (error ? toast(errText(error)) : setD(data))); }, [shop.id, toast]);
  const L: [string, string][] = d ? [['Commandes reçues', String(d.orders)], ['Confirmées', String(d.confirmed)], ['Livrées', String(d.delivered)], ['Refusées', String(d.refused)], ['Argent encaissé', num(d.revenue) + ' F'], ['Pub', num(d.ads) + ' F'], ['Bénéfice net', num(profit(d)) + ' F'], ['Chez les livreurs', num(cash) + ' F'], ['Encore à appeler', String(d.pending)]] : [];
  const text = 'Bilan ' + shop.name + ', ' + new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '\n' + L.map(([a, b]) => a + ' : ' + b).join('\n');
  return <Sheet title="Bilan du jour" onClose={onClose}>{!d ? <p className="muted">Calcul…</p> : <><dl className="sum">{L.map(([a, b]) => <div key={a} className={a === 'Bénéfice net' ? 'tot' : ''}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
    <div className="cs-acts"><a className="btn wa" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noopener">Envoyer</a><button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Bilan copié'), () => toast('Copie impossible'))}>{I.copy} Copier</button></div></>}</Sheet>;
}

export function QuickMsgs({ o, shop, total, onClose }: { o: any; shop: any; total: number; onClose: () => void }) {
  const f = String(o.customer_name || '').split(' ')[0]; const who = ', ici ' + shop.name + '. '; const n = 'commande n° ' + o.number; const pay = fmt(total, o.currency);
  const track = (typeof location !== 'undefined' ? location.origin : '') + shopBase(shop.slug) + '/suivi';
  const M: [string, string][] = [
    ['Je n’arrive pas à vous joindre', 'Bonjour ' + f + who + 'Nous avons essayé de vous appeler pour votre ' + n + '. À quelle heure pouvons-nous vous rappeler ?'],
    ['Le livreur arrive', 'Bonjour ' + f + who + 'Le livreur est en route avec votre ' + n + '. Gardez votre téléphone allumé et préparez ' + pay + '.'],
    ['La livraison a du retard', 'Bonjour ' + f + who + 'Votre ' + n + ' aura un peu de retard, désolé pour l’attente. Préférez-vous être livré plus tard aujourd’hui ou demain ?'],
    ['Envoyez-moi votre position', 'Bonjour ' + f + who + 'Pour livrer votre ' + n + ' sans vous déranger, envoyez-nous votre position ici sur WhatsApp (trombone, puis Localisation).'],
    ['Suivre la commande', 'Bonjour ' + f + who + 'Suivez votre ' + n + ' ici : ' + track + ' (numéro ' + o.number + ' et votre téléphone).'],
    ['Merci après livraison', 'Bonjour ' + f + who + 'Merci pour votre confiance. Tout fonctionne bien ? Si vous avez la moindre question, écrivez-nous ici.'],
  ];
  return <Sheet title={'Message à ' + f} onClose={onClose}><ul className="qm">{M.map(([t, x]) => <li key={t}><a href={waLink(o.customer_phone, x) || '#'} target="_blank" rel="noopener" onClick={onClose}><b>{t}</b><span>{x}</span></a></li>)}</ul></Sheet>;
}
