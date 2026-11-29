import './globals.css';
import { AppProviders } from '@/context/AppProviders';
import { AmbientBackground } from '@/components/AmbientBackground';

export const metadata = {
  title: {
    default: 'SparkPad — Collaborative interview & live coding',
    template: '%s · SparkPad',
  },
  description:
    'SparkPad is a real-time technical interview platform: multiplayer Monaco IDE, WebRTC audio/video, interviewer rubrics, sandboxed multi-language execution and a premium Spark Paid interface.',
  applicationName: 'SparkPad',
  keywords: [
    'technical interview',
    'live coding',
    'pair programming',
    'collaborative editor',
    'webrtc interview',
    'code interview platform',
  ],
  authors: [{ name: 'SparkPad' }],
  openGraph: {
    title: 'SparkPad — Collaborative interview & live coding',
    description:
      'Run technical interviews with a real-time multiplayer IDE, crystal-clear WebRTC audio and interviewer-only evaluation tools.',
    type: 'website',
    siteName: 'SparkPad',
  },
  twitter: { card: 'summary_large_image', title: 'SparkPad', description: 'Collaborative technical interviews.' },
  icons: {
    // app/icon.png is picked up automatically by Next and is the same artwork
    // as the in-app mark, so the tab, the install prompt and the header agree.
    icon: '/brand/sparkpad-mark-32.png',
    shortcut: '/brand/sparkpad-mark-32.png',
    apple: '/brand/icon-256.png',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#050811',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="obsidian" suppressHydrationWarning>
      <head>
        {/* Apply the stored theme before paint to avoid a flash of the wrong theme. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('sparkpad:theme');if(t!=='spark'&&t!=='obsidian')t='obsidian';document.documentElement.dataset.theme=t;var p=localStorage.getItem('sparkpad:prefs');if(p){var o=JSON.parse(p);if(o&&o.reduceMotion)document.documentElement.dataset.reduceMotion='true';}}catch(e){}})();`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
      </head>
      <body className="min-h-dvh antialiased">
        <AppProviders>
          <AmbientBackground />
          <div className="relative z-10 flex min-h-dvh flex-col">{children}</div>
        </AppProviders>
      </body>
    </html>
  );
}
