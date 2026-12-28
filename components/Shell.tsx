import ShopLogo from './ShopLogo';
import GeoBanner from './GeoBanner';
import { country } from '@/lib/countries';
import { base } from '@/lib/store';
import Link from 'next/link';
import { waLink, fmtPhone, showPhone } from '@/lib/phone';
import { ThemeButton, ShopTheme } from './Brand';
import CatMenu from './CatMenu';
import Search from './Search';
import { getStore } from '@/lib/store';
import { shopAmbiance } from '@/lib/ambiances';

const ph = (p?: string | null) => String(p || '').replace(/\D/g, '').slice(-8);
export const phones = (shop: any) => [shop?.whatsapp, shop?.phone2, shop?.phone3].map(ph).filter((x) => x.length === 8);

// Logo officiel WhatsApp (fourni par le vendeur, fond transparent).
export const WaIcon = ({ size = 20 }: { size?: number }) => <img className="z-wai" src="/whatsapp-96.png" width={size} height={size} alt="" aria-hidden="true" />;

export async function Header({ shop, categories = [], active = '' }: { shop: any; categories?: any[]; active?: string }) {
  const B = await base();
  const wa = waLink(shop?.whatsapp, 'Bonjour, j’ai une question.');
  const st: any = await getStore(); const am = shopAmbiance(shop); const cats = new Map((st?.categories || []).map((c: any) => [c.id, c.name]));
  const items = (st?.products || []).map((p: any) => ({ id: p.id, name: p.name, link: p.link, price: p.price, cur: p.cur, img: p.images?.[0], cat: cats.get(p.category_id) as string, out: p.stock <= 0 }));
  const band = [am?.banner, shop?.announcement].filter(Boolean);
  return (
    <>
      {am && <style>{`:root:root{--night:${am.night};--night-2:${am.night2};--gold:${am.gold}}`}</style>}
      {shop?.pause && <div className="pz-top" role="status">Commandes en pause, reprise le {new Date(shop.pause.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.</div>}
      {band.length > 0 && <div className="annonce" aria-label="Annonce"><div className="annonce-track">{[0, 1, 2, 3].flatMap((i) => band.map((b: any) => <span key={i + b} aria-hidden={i > 0}>{b}</span>))}</div></div>}
      <header className="bar2">
        <ShopTheme theme={shop?.theme} color={shop?.accent} />
        <div className="bar2-top">
          <Link href={B || '/'} className="brand" aria-label={(shop?.name || 'Boutique') + ' — accueil'}>
            {shop?.logo_url ? <ShopLogo src={shop.logo_url} name={shop?.name || ''} /> : <><span className="mark" aria-hidden="true" />{shop?.name || 'Boutique'}</>}
          </Link>
          <div className="right">
            {shop?.choices?.length > 1 && <details className="mk-pick"><summary aria-label="Choisir votre pays">{country(shop.country).flag}<span>{country(shop.country).code}</span></summary>
              <div className="mk-list">{shop.choices.map((m: any) => <a key={m.country} href={'?pays=' + m.country} className={m.country === shop.country ? 'on' : ''}>{country(m.country).flag} {country(m.country).name}</a>)}</div></details>}
            <Search items={items} base={B} />
            {wa && <a className="bar2-wa" href={wa} target="_blank" rel="noopener" aria-label="WhatsApp"><WaIcon /><span>WhatsApp</span></a>}
            {(!shop?.theme || shop.theme === 'classique') && <ThemeButton />}
          </div>
        </div>
        <nav className="hnav" aria-label="Menu">
          <Link href={B || '/'} className={active === 'home' ? 'on' : ''}>Accueil</Link>
          <Link href={B + '/produits'} className={active === 'all' ? 'on' : ''}>Produits</Link>
          <CatMenu categories={categories} active={active === 'cat' || active.startsWith('c:')} />
          <Link href={B + '/suivi'} className={active === 'suivi' ? 'on' : ''}>Suivre ma commande</Link>
          <Link href={B + '/aide'} className={active === 'aide' ? 'on' : ''}>Aide</Link>
          <Link href={B + '/contact'} className={active === 'contact' ? 'on' : ''}>Contact</Link>
        </nav>
      </header>
      <GeoBanner shop={shop} />
    </>
  );
}

export async function Footer({ shop }: { shop: any }) {
  const B = await base();
  const ps = phones(shop);
  return (
    <footer className="foot2">
      <div className="fcol">
        {shop?.logo_url ? <span className="brand"><ShopLogo src={shop.logo_url} name={shop?.name || ''} /></span> : <strong>{shop?.name}</strong>}
        <p>Commandez en ligne, payez à la livraison. Satisfait ou remboursé sous {shop?.refund_days || 2} jours.</p>
      </div>
      <div className="fcol"><b>Boutique</b><Link href={B + '/produits'}>Tous les produits</Link><Link href={B + '/catalogue'}>Catalogue</Link><Link href={B + '/suivi'}>Suivre ma commande</Link><Link href={B + '/aide#livraison'}>Tarifs de livraison</Link></div>
      <div className="fcol"><b>Aide</b><Link href={B + '/aide'}>Questions fréquentes</Link><Link href={B + '/aide#retours'}>Retours et remboursement</Link><Link href={B + '/contact'}>Nous contacter</Link><Link href={B + '/verifier'}>Vérifier un numéro</Link></div>
      <div className="fcol"><b>Contact</b>{ps.map((p, i) => <span key={p} className="mono">{showPhone(p)}{i === 0 ? ' · WhatsApp' : ''}</span>)}{shop?.address && <span>{shop.address}</span>}</div>
      <div className="fbottom">
        <span>© {new Date().getFullYear()} {shop?.name}</span>
        <Link href={B + '/mentions'}>Mentions légales</Link><Link href={B + '/conditions'}>Conditions de vente</Link><Link href={B + '/confidentialite'}>Confidentialité</Link>
        <span className="poweredby">Propulsé par <b>Zelvo</b></span>
      </div>
    </footer>
  );
}

export function FloatWa({ shop, text }: { shop: any; text: string }) {
  const href = waLink(shop?.whatsapp, text);
  if (!href) return null;
  // Bouton WhatsApp animé : rond vert, halo qui pulse, bulle « Une question ? » qui apparaît puis se range.
  return <a className="float-wa fwa" href={href} target="_blank" rel="noopener" aria-label="Écrire sur WhatsApp">
    <span className="fwa-tip" aria-hidden="true">Une question ? <b>Écrivez-nous</b></span>
    <span className="fwa-btn"><img src="/whatsapp-192.png" width={60} height={60} alt="WhatsApp" /></span>
  </a>;
}

export function NotReady() {
  return (
    <main className="wrap">
      <section className="hero"><h1>Boutique en préparation</h1>
        <p>La boutique n’est pas encore créée. Si vous êtes le vendeur, ouvrez <Link href="/admin">l’espace vendeur</Link> pour la créer.</p>
      </section>
    </main>
  );
}
