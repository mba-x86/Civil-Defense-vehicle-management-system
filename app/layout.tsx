// Font served by the app itself (no Google Fonts request), so it renders on a network with no internet.
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import type { Metadata, Viewport } from 'next';
import { SwRegister } from '@/components/SwRegister';
import { BRAND } from '@/lib/brand';
import './globals.css';

export const metadata: Metadata = {
  title: { default: `${BRAND.title} · ${BRAND.subtitle}`, template: `%s · ${BRAND.short}` },
  description: BRAND.subtitle,
  applicationName: BRAND.short,
  appleWebApp: { capable: true, title: BRAND.short, statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#13202F',
};

// Restores the sidebar state before first paint so the layout never flashes.
const NAV_INIT = `try{if(localStorage.getItem('nav')==='collapsed')document.documentElement.dataset.nav='collapsed'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NAV_INIT }} />
      </head>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
