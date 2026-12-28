'use client';
// Logo carré : le symbole, puis le nom de la boutique en texte net. Logo large (il contient déjà le nom) : l'image seule.
import { useEffect, useRef, useState } from 'react';
export default function ShopLogo({ src, name }: { src: string; name: string }) {
  const [wide, setWide] = useState(false); const r = useRef<HTMLImageElement>(null);
  const f = () => { const i = r.current; if (i?.naturalWidth) setWide(i.naturalWidth / i.naturalHeight > 1.6); };
  useEffect(f, [src]);
  const k = name.search(/[\s-]/); const a = k > 0 ? name.slice(0, k) : name, b = k > 0 ? name.slice(k) : '';
  return <><img ref={r} onLoad={f} className={'shoplogo' + (wide ? '' : ' sq')} src={src} alt={wide ? name : ''} />{!wide && name && <span className="shopname"><b>{a}</b>{b}</span>}</>;
}
