import './globals.css';
import type { Metadata, Viewport } from 'next';
import { ShopProvider } from '@/lib/shopctx';
import { currentSlug, getStore, siteUrl } from '@/lib/store';

// Titre, description et aperçu de lien (WhatsApp, Facebook) au nom de la boutique ouverte.
export async function generateMetadata(): Promise<Metadata> {
  const st: any = await getStore().catch(() => null);
  const name = st?.shop?.name || 'Zelvo';
  const desc = 'Commandez en ligne, payez à la livraison. ' + (st?.shop?.announcement || '');
  let mb: URL | undefined; try { mb = new URL(await siteUrl()); } catch {}
  return {
    metadataBase: mb,
    title: { default: name, template: '%s · ' + name },
    description: desc.trim(),
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: 'Zelvo', statusBarStyle: 'default' },
    icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
    openGraph: { type: 'website', locale: 'fr_FR', siteName: name, title: name, description: desc.trim(), images: st?.shop?.logo_url ? [st.shop.logo_url] : ['/icon-512.png'] },
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#F4F2EC' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" />
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('zelvo-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}" }} />
      </head>
      <body><ShopProvider slug={await currentSlug()}>{children}</ShopProvider></body>
    </html>
  );
}
