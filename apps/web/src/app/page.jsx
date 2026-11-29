import Link from 'next/link';
import { ArrowRight, Github, Heart } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Hero } from '@/components/landing/Hero';
import { FeatureGrid } from '@/components/landing/FeatureGrid';
import { ShowcaseSections } from '@/components/landing/ShowcaseSections';
import { AiSection } from '@/components/landing/AiSection';
import { SparkLogo } from '@/components/ui/SparkLogo';

export default function LandingPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1">
        <Hero />
        <FeatureGrid />
        <ShowcaseSections />
        <AiSection />

        {/* Closing CTA */}
        <section className="relative px-5 pb-24 lg:px-8">
          <div className="hud-corners relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-hairline/80 bg-[rgb(var(--bg-surface)/0.72)] px-6 py-14 text-center shadow-panel backdrop-blur-xl">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(60% 80% at 50% 0%, rgb(var(--accent) / 0.16) 0%, transparent 65%), radial-gradient(50% 60% at 80% 100%, rgb(var(--accent-3) / 0.14) 0%, transparent 70%)',
              }}
            />
            <div className="relative">
              <div className="mb-6 flex justify-center">
                <SparkLogo size={46} withWordmark={false} />
              </div>
              <h2
                className="text-balance text-4xl font-extrabold tracking-[-0.03em] md:text-5xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Your next interview deserves <span className="gradient-text">better tooling</span>
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted">
                Spin up a room in three seconds. Share one link. Code, talk, draw and evaluate — all in the same tab.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link href="/dashboard?create=1" className="btn-primary h-11 px-6">
                  Create a room <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/room/DEMO123?demo=1" className="btn-ghost h-11 px-6">
                  Explore the demo room
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline/60 px-5 py-8 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-3">
            <SparkLogo size={24} withWordmark={false} animated={false} />
            <p className="text-[11px] text-muted">
              SparkPad · Next.js · Express · Socket.io · Supabase · Monaco · WebRTC
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-muted">
            <Link href="/dashboard" className="hover:text-ink">
              Dashboard
            </Link>
            <a href="https://github.com" className="inline-flex items-center gap-1 hover:text-ink" rel="noreferrer" target="_blank">
              <Github className="h-3 w-3" /> Source
            </a>
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3 text-spark" /> Built for engineers
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
