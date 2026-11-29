import MonacoWebpackPlugin from 'monaco-editor-webpack-plugin';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The monorepo keeps one `.env.local` at the root, which the engine reads
 * (`apps/api/server/config.js`). Next only looks in its own directory, so
 * without this the web app silently ran with no Supabase URL — auth and, more
 * recently, call signalling were dead in dev while the engine was fine.
 *
 * No dotenv here on purpose: next.config.mjs is evaluated before Next's own
 * dependency graph is guaranteed to be installed from this workspace, and
 * importing a package that only the root declares breaks `vercel build`.
 * The format we read is the one we write, so a few lines cover it.
 *
 * Precedence mirrors the engine: a value already in `process.env` (Vercel,
 * Docker, the shell) wins, then the root file, then apps/web's own file.
 */
function parseEnvFile(contents) {
  const out = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    // Strip a trailing comment only when the value is not quoted.
    const quote = value[0];
    if (quote === '"' || quote === "'") {
      const end = value.indexOf(quote, 1);
      value = end === -1 ? value.slice(1) : value.slice(1, end);
    } else {
      const hash = value.indexOf(' #');
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

function loadRootEnv() {
  const candidates = [
    path.resolve(process.cwd(), '../../.env.local'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const [key, value] of Object.entries(parseEnvFile(fs.readFileSync(file, 'utf8')))) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}
loadRootEnv();

/** @type {import('next').NextConfig} */
const nextConfig = {
  // `npm run dev` uses .next-dev so a production build in .next never
  // invalidates the running dev server (and vice versa).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Container images (infra/devops) build a self-contained server bundle so the
  // runtime layer can be a few dozen MB instead of the whole node_modules tree.
  // Vercel manages its own output format, so this stays opt-in via env.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  reactStrictMode: true,
  poweredByHeader: false,
  // Every image here is a local PNG under /public/icons, rendered with a plain
  // <img> so it can carry an onError fallback. The optimizer is therefore never
  // invoked, and leaving it reachable only exposes the /_next/image attack
  // surface (remote-pattern SSRF, cache exhaustion) for zero benefit.
  images: { unoptimized: true },
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
    // Monorepo: `next build` must trace files from the repo root, not just this
    // workspace, or the standalone bundle misses the hoisted node_modules.
    // Lives under `experimental` until Next 15 promotes it to top level —
    // at the top level Next 14 silently ignores it AND warns on every boot.
    outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // WebRTC + microphone need a secure context; the preview proxy
          // terminates TLS upstream, so advertise the permissions explicitly.
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self)' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };

      // Bundle the Monaco workers locally — no CDN, no CORS surprises, works
      // fully offline and behind strict CSPs.
      config.plugins.push(
        new MonacoWebpackPlugin({
          languages: ['python', 'cpp', 'c', 'java', 'javascript', 'typescript', 'go', 'rust', 'sql', 'html', 'css', 'shell', 'markdown', 'json'],
          filename: 'static/[name].worker.js',
          publicPath: '/_next/',
          features: [
            'bracketMatching',
            'clipboard',
            'codeAction',
            'codelens',
            'colorPicker',
            'comment',
            'contextmenu',
            'coreCommands',
            'cursorUndo',
            'find',
            'folding',
            'format',
            'gotoLine',
            'hover',
            'inPlaceReplace',
            'indentation',
            'inlineCompletions',
            'links',
            'multicursor',
            'quickCommand',
            'quickOutline',
            'rename',
            'smartSelect',
            'snippet',
            'suggest',
            'wordHighlighter',
            'wordOperations',
          ],
        }),
      );
    }
    return config;
  },
};

export default nextConfig;
