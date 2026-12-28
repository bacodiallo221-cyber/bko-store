'use client';
import { productPath } from '@/lib/seo';
// Recherche dans la boutique : tolère les accents et les fautes de frappe simples, tout se passe sur le téléphone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { fmt } from '@/lib/format';
import { I } from '@/lib/icons';

const N = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export type SP = { id: string; name: string; link?: string; price: number; cur?: string; img?: string; cat?: string; out?: boolean };
export default function Search({ items, base }: { items: SP[]; base: string }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) return; inp.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, [open]);
  const list = useMemo(() => {
    const w = N(q).split(/\s+/).filter(Boolean); if (!w.length) return items.slice(0, 6);
    return items.map((p) => { const t = N(p.name + ' ' + (p.cat || '')); return { p, s: w.reduce((a, x) => a + (t.includes(x) ? 2 : x.length > 4 && t.includes(x.slice(0, -2)) ? 1 : -9), 0) }; }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.p);
  }, [q, items]);
  if (items.length < 2) return null;
  return <><button type="button" className="theme-btn sr-b" aria-label="Chercher un produit" onClick={() => setOpen(true)}>{I.search}</button>
    {open && createPortal(<div className="srch" role="dialog" aria-modal="true" aria-label="Recherche">
      <div className="sr-in"><label>{I.search}<input ref={inp} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Que cherchez-vous ?" aria-label="Chercher un produit" enterKeyHint="search" /></label><button type="button" onClick={() => setOpen(false)}>Fermer</button></div>
      <ul>{list.map((p) => <li key={p.id}><Link href={base + productPath(p)} onClick={() => setOpen(false)}>{p.img ? <img src={p.img} alt="" loading="lazy" /> : <i>{p.name.slice(0, 2).toUpperCase()}</i>}<span><b>{p.name}</b>{p.out ? 'Épuisé' : fmt(p.price, p.cur)}</span></Link></li>)}</ul>
      {!list.length && <p>Aucun produit pour « {q} ». Essayez un autre mot, ou écrivez-nous sur WhatsApp.</p>}
    </div>, document.body)}</>;
}
