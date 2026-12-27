'use client';
import { productPath } from '@/lib/seo';
// Produits déjà vus (gardés sur le téléphone du client seulement) et bouton « Partager ».
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fmt } from '@/lib/format';
import { I } from '@/lib/icons';

const K = 'zv-vus';
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(K) || '[]'); } catch { return []; } };
export function MarkSeen({ id }: { id: string }) { useEffect(() => { try { localStorage.setItem(K, JSON.stringify([id, ...read().filter((x) => x !== id)].slice(0, 12))); } catch { /* stockage bloqué */ } }, [id]); return null; }
export function Seen({ products, base }: { products: any[]; base: string }) {
  const [ids, setIds] = useState<string[]>([]); useEffect(() => setIds(read()), []);
  const list = ids.map((i) => products.find((p) => p.id === i)).filter((p) => p && p.stock > 0).slice(0, 8);
  if (!list.length) return null;
  return <section className="homeblock"><div className="section-h"><h2>Vous avez regardé</h2></div>
    <div className="seen">{list.map((p: any) => <Link key={p.id} href={base + productPath(p)}>{p.images?.[0] ? <img src={p.images[0]} alt="" loading="lazy" /> : <i>{p.name.slice(0, 2).toUpperCase()}</i>}<b>{p.name}</b><span>{fmt(p.price, p.cur)}</span></Link>)}</div></section>;
}
export function Share({ name, price }: { name: string; price: string }) {
  const [m, setM] = useState('');
  async function go() {
    const url = location.origin + location.pathname; const text = name + ' · ' + price + ', paiement à la livraison';
    try { if (navigator.share) return void (await navigator.share({ title: name, text, url })); await navigator.clipboard.writeText(text + ' ' + url); setM('Lien copié'); } catch (e: any) { if (e?.name !== 'AbortError') window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener'); }
    setTimeout(() => setM(''), 2000);
  }
  return <button type="button" className="shr" onClick={go}>{I.link} {m || 'Envoyer à un proche'}</button>;
}
