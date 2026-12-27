import type { NextConfig } from "next";

/** Sicherheits-Header für alle Antworten (Schutz vor Clickjacking, MIME-Sniffing, Leaks). */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(self), interest-cohort=()",
  },
  // Erzwingt HTTPS im Browser (greift nur über HTTPS; lokal/HTTP unschädlich).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  transpilePackages: ['@remotion/web-renderer', '@remotion/media', 'mediabunny'],
  serverExternalPackages: [
    'jsdom',
    'playwright',
    'pdf-parse',
    '@remotion/lambda',
    '@remotion/lambda-client',
    '@remotion/bundler',
    '@remotion/renderer',
  ],
  outputFileTracingIncludes: {
    '/api/youtube/render': [
      'node_modules/@remotion/lambda-client/dist/esm/**/*',
      'node_modules/@remotion/lambda-client/package.json',
      '.next/node_modules/@remotion/lambda-client-*',
    ],
    '/api/youtube/*/render': [
      'node_modules/@remotion/lambda-client/dist/esm/**/*',
      'node_modules/@remotion/lambda-client/package.json',
      '.next/node_modules/@remotion/lambda-client-*',
    ],
    '/api/youtube/agent': [
      'node_modules/@remotion/lambda-client/dist/esm/**/*',
      'node_modules/@remotion/lambda-client/package.json',
      '.next/node_modules/@remotion/lambda-client-*',
    ],
    '/api/youtube/agent/cron': [
      'node_modules/@remotion/lambda-client/dist/esm/**/*',
      'node_modules/@remotion/lambda-client/package.json',
      '.next/node_modules/@remotion/lambda-client-*',
    ],
    '/api/inngest': [
      'node_modules/@remotion/lambda-client/dist/esm/**/*',
      'node_modules/@remotion/lambda-client/package.json',
      '.next/node_modules/@remotion/lambda-client-*',
    ],
  },
  outputFileTracingExcludes: {
    '/*': [
      'node_modules/playwright/**',
      'node_modules/playwright-core/**',
      'node_modules/@remotion/compositor-*/**',
      'node_modules/@remotion/bundler/**',
      'node_modules/@remotion/renderer/**',
      'node_modules/@remotion/google-fonts/**',
      'node_modules/@remotion/studio/**',
      'node_modules/@remotion/studio-server/**',
      'node_modules/@remotion/studio-shared/**',
      'node_modules/@remotion/codemods/**',
      'node_modules/@remotion/cli/**',
      'node_modules/@remotion/lambda/**',
      'node_modules/@remotion/player/**',
      'node_modules/@remotion/sdk/**',
      'node_modules/@remotion/paths/**',
      'node_modules/@remotion/web-renderer/**',
      'node_modules/@remotion/media/**',
      'node_modules/@remotion/noise/**',
      'node_modules/@remotion/motion-blur/**',
      'node_modules/@remotion/sfx/**',
      'node_modules/esbuild/**',
      'node_modules/pdf-parse/lib/pdf.js/v1.9.426/**',
      'node_modules/pdf-parse/lib/pdf.js/v1.10.88/**',
      'node_modules/pdf-parse/lib/pdf.js/v2.0.550/**',
      'out/**',
      '.cache/**',
      '.git/**',
      'android/**',
      'apps/**',
      'whoop-app/**',
      'scripts/**',
      'remotion/**',
      'public/youtube-music/**',
      'public/youtube-logos/**',
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
