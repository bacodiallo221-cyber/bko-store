import AppIcon from '@/components/AppIcon';
import './globals.css';
import './luxe.css';
import type { Metadata, Viewport } from 'next';
import { ShopProvider } from '@/lib/shopctx';
import { SB_URL } from '@/lib/env';
import { currentSlug, getStore, siteUrl } from '@/lib/store';

// Titre, description et aperçu de lien (WhatsApp, Facebook) au nom de la boutique ouverte.
export async function generateMetadata(): Promise<Metadata> {
  const st: any = await getStore().catch(() => null);
  const name = st?.shop?.name || 'Zelvo';
  const desc = 'Commandez en ligne, payez à la livraison. ' + (st?.shop?.announcement || '');
  let mb: URL | undefined; try { mb = new URL(await siteUrl()); } catch {}
  return {
    metadataBase: mb,
    title: { default: st?.shop ? name + ' : achat en ligne à ' + (st.shop.city_label || 'Bamako') + ', paiement à la livraison' : name, template: '%s · ' + name },
    description: desc.trim(),
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: 'Zelvo', statusBarStyle: 'default' },
    icons: { icon: '/icon-192.png' },
    openGraph: { type: 'website', locale: 'fr_FR', siteName: name, title: name, description: desc.trim(), images: st?.shop?.logo_url ? [st.shop.logo_url] : ['/icon-512.png'] },
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#F5F7F4' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href={SB_URL} crossOrigin="" /><link rel="preconnect" href={SB_URL} />
        <link rel="preload" href="/icones.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/titre.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/texte.woff2" as="font" type="font/woff2" crossOrigin="" />
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('zelvo-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}" }} />
      </head>
      <body><AppIcon /><ShopProvider slug={await currentSlug()}>{children}</ShopProvider></body>
    </html>
  );
}
