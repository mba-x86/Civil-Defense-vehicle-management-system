import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Self-contained server bundle for the Docker image (node server.js).
  output: 'standalone',
  // Reuse visited pages for 30s on back/forward navigation; server actions still invalidate via revalidatePath.
  experimental: { staleTimes: { dynamic: 30 } },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default config;
