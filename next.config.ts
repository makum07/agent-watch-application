import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',

  // Playwright points this elsewhere so end-to-end runs can sit beside a running dev server.
  distDir: process.env.NEXT_DIST_DIR || '.next',

  images: {
    unoptimized: true,
  },

  serverExternalPackages: ['better-sqlite3'],

  turbopack: {},

  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
};

export default nextConfig;
