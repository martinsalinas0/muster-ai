import type { MetadataRoute } from 'next';

/** Lets people put Muster on the home screen of their phone, where it opens like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Muster',
    short_name: 'Muster',
    description: 'Jobs, customers, and crews for home service companies.',
    id: '/',
    start_url: '/',
    display: 'standalone',
    background_color: '#22262a',
    theme_color: '#22262a',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
