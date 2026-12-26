'use client';
// Ambiance de saison et pause des commandes.
import { useState } from 'react';
import { sb } from '@/lib/supabase';
import { errText } from '@/lib/format';
import { AMBIANCES } from '@/lib/ambiances';

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const endOf = (e?: string) => { if (!e) return day(30); const y = new Date().getFullYear(); const d = y + '-' + e; return d >= day(0) ? d : y + 1 + '-' + e; };
export default function Occasion({ shop, toast, onSaved }: { shop: any; toast: (m: string) => void; onSaved: () => void }) {
  const on = shop.occasion && (!shop.occasion_until || shop.occasion_until >= day(0)) ? shop.occasion : null;
  const paused = shop.paused_until && new Date(shop.paused_until) > new Date();
  const [until, setUntil] = useState(day(3)); const [note, setNote] = useState(shop.pause_note || '');
  async function up(row: any, m: string) { const { error } = await sb().from('shops').update(row).eq('id', shop.id); if (error) return toast(errText(error)); toast(m); onSaved(); }
  return <>
    <h2 style={{ fontSize: 16, marginTop: 22 }}>Ambiance de la boutique</h2>
    <p className="muted">Couleurs, accueil et bandeau changent d’un clic. Tout s’arrête seul à la date choisie.</p>
    <div className="amb">{AMBIANCES.map((a) => <button key={a.id} type="button" className={on === a.id ? 'on' : ''} aria-pressed={on === a.id} style={{ background: `radial-gradient(90% 90% at 100% 0,${a.night2},transparent),${a.night}`, ['--g' as any]: a.gold }}
      onClick={() => (on === a.id ? up({ occasion: null, occasion_until: null }, 'Ambiance retirée') : up({ occasion: a.id, occasion_until: endOf(a.end) }, 'Ambiance « ' + a.name + ' » en ligne'))}><b>{a.name}</b><span>{on === a.id ? 'En ligne' : a.when}</span></button>)}</div>
    {on && <div className="field"><label htmlFor="amb-d">Jusqu’au</label><input id="amb-d" type="date" min={day(0)} defaultValue={shop.occasion_until || ''} onChange={(e) => e.target.value && up({ occasion_until: e.target.value }, 'Date enregistrée')} /></div>}
    <h2 style={{ fontSize: 16, marginTop: 22 }}>Pause des commandes</h2>
    <div className="panel" style={{ marginTop: 10, display: 'grid', gap: 12 }}>
      {paused ? <><p style={{ margin: 0 }}><b>En pause</b> jusqu’au {new Date(shop.paused_until).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}. Les clients voient la boutique sans pouvoir commander.</p><button type="button" className="btn primary" onClick={() => up({ paused_until: null }, 'Les commandes sont rouvertes')}>Rouvrir maintenant</button></>
        : <><p className="muted" style={{ margin: 0 }}>Fête, voyage ou rupture : les clients voient la date de reprise.</p>
          <div className="two"><div className="field" style={{ margin: 0 }}><label htmlFor="pz-d">Reprise le</label><input id="pz-d" type="date" min={day(1)} value={until} onChange={(e) => setUntil(e.target.value)} /></div><div className="field" style={{ margin: 0 }}><label htmlFor="pz-n">Message (facultatif)</label><input id="pz-n" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bonne fête à tous !" /></div></div>
          <button type="button" className="btn" disabled={!until} onClick={() => up({ paused_until: new Date(until + 'T07:00:00').toISOString(), pause_note: note.trim() || null }, 'Commandes en pause')}>Mettre en pause</button></>}
    </div></>;
}
