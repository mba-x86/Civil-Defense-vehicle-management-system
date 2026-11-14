import type { Metadata, Viewport } from 'next';
import { SwRegister } from '@/components/SwRegister';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'إدارة صيانة مركبات الدفاع المدني', template: '%s · صيانة المركبات' },
  description: 'نظام إدارة صيانة مركبات الدفاع المدني الفلسطيني',
  applicationName: 'صيانة المركبات',
  appleWebApp: { capable: true, title: 'صيانة المركبات', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0F1B2D',
};

// Restores the sidebar state before first paint so the layout never flashes.
const NAV_INIT = `try{if(localStorage.getItem('nav')==='collapsed')document.documentElement.dataset.nav='collapsed'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NAV_INIT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
