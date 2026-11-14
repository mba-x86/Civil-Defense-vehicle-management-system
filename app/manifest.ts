import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'إدارة صيانة مركبات الدفاع المدني',
    short_name: 'صيانة المركبات',
    description: 'نظام إدارة صيانة مركبات الدفاع المدني الفلسطيني',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    lang: 'ar',
    dir: 'rtl',
    background_color: '#F3F5F8',
    theme_color: '#0F1B2D',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'إرسال مركبة للصيانة', url: '/maintenance/new' },
      { name: 'الصيانة الجارية', url: '/maintenance' },
    ],
  };
}
