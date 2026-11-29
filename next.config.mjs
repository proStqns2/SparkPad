import MonacoWebpackPlugin from 'monaco-editor-webpack-plugin';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // `npm run dev` uses .next-dev so a production build in .next never
  // invalidates the running dev server (and vice versa).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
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
