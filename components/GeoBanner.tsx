'use client';
import { I } from '@/lib/icons';
import { useEffect, useState } from 'react';
import { country, curLabel } from '@/lib/countries';

// Pays détecté automatiquement (connexion du visiteur) : on le dit simplement et on propose les pays disponibles.
export default function GeoBanner({ shop }: { shop: any }) {
  const g = shop?.geo; const choices: any[] = shop?.choices || [];
  const [hide, setHide] = useState(true);
  const key = 'zg-' + (g?.country || '') + '-' + (shop?.country || '');
  useEffect(() => { try { setHide(localStorage.getItem(key) === '1'); } catch { setHide(false); } }, [key]);
  if (!g?.country || hide || choices.length < 1) return null;
  // Pays hors d'Afrique (ex. France) : nom et drapeau calculés, pas pris dans la liste africaine.
  const any = (c: string) => { let name = c; try { name = new Intl.DisplayNames(['fr'], { type: 'region' }).of(c) || c; } catch {}
    return { code: c, name, flag: String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt(0))), cur: country(c).code === c ? country(c).cur : '' }; };
  const here = any(g.country); const shown = country(shop.country);
  const close = () => { try { localStorage.setItem(key, '1'); } catch {} setHide(true); };
  const links = (list: any[]) => <span className="geo-l">{list.map((m) => <a key={m.country} href={'?pays=' + m.country}>{country(m.country).flag} {country(m.country).name}</a>)}</span>;
  let body: React.ReactNode = null;
  if (!g.served) {
    body = <><b>{I.mapPin} Pays détecté : {here.flag} {here.name}.</b> <span>Nous ne livrons pas encore dans ce pays. Pays disponibles :</span> {links(choices)}</>;
  } else if (g.country !== shop.country) {
    body = <><b>{I.mapPin} Vous semblez être en {here.flag} {here.name}.</b> <span>Vous voyez la boutique {shown.flag} {shown.name}.</span> {links(choices.filter((m) => m.country === g.country))}</>;
  } else if (g.auto && choices.length > 1) {
    body = <><b>{I.mapPin} {here.flag} {here.name}</b> <span>· prix en {curLabel(shop.cur || here.cur || 'XOF')} · livraison à {shop.city_label}{g.city && g.city !== shop.city_label ? ' (vous : ' + g.city + ')' : ''}.</span>
      <a className="geo-c" href="#" onClick={(e) => { e.preventDefault(); (document.querySelector('.mk-pick') as HTMLDetailsElement | null)?.setAttribute('open', ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Changer de pays</a></>;
  } else return null;
  return <div className="geo" role="status"><p>{body}</p><button type="button" aria-label="Fermer" onClick={close}>×</button></div>;
}
