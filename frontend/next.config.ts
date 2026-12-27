import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // This repo's rules live in the root CLAUDE.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Keeps the development badge off the side menu's Log out button.
  devIndicators: { position: 'bottom-right' },
  turbopack: { root: import.meta.dirname },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        // No other site may show Muster inside a frame.
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ],
};

export default config;
