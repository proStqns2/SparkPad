'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Navbar — sticky glass header with the animated logo, Spark Paid switch and
// animated Sign In / Sign Up modals wired to Supabase Auth (email + OAuth).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  ArrowRight,
  Check,
  Github,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { SparkLogo } from '@/components/ui/SparkLogo';
import { SparkThemeToggle } from '@/components/ui/SparkThemeToggle';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { label: 'Product', href: '/#product' },
  { label: 'IDE', href: '/#ide' },
  { label: 'Audio & video', href: '/#av' },
  { label: 'Interviewer tools', href: '/#interviewer' },
  { label: 'AI agents', href: '/#agents' },
  { label: 'Speech', href: '/speech' },
  { label: 'Pricing', href: '/#pricing' },
];

function GoogleIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.86-.08-1.68-.22-2.47H12v4.67h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.76-2.1-6.71-4.93H1.28v3.09A12 12 0 0 0 12 24Z"
      />
      <path fill="#FBBC05" d="M5.29 14.31a7.2 7.2 0 0 1 0-4.62V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.09Z" />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.6l4.01 3.09C6.24 6.85 8.88 4.75 12 4.75Z"
      />
    </svg>
  );
}

// ── Auth modal ──────────────────────────────────────────────────────────────
function AuthModal({ open, mode, onModeChange, onClose }) {
  const { signIn, signUp, signInWithOAuth, isDemoMode } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', role: 'candidate' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!open) {
      setError('');
      setBusy('');
    }
  }, [open]);

  const isSignUp = mode === 'signup';

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy('email');
    try {
      if (isSignUp) {
        if (form.password.length < 8) throw new Error('Password must be at least 8 characters.');
        await signUp(form);
        toast.success('Welcome to SparkPad', isDemoMode ? 'Demo identity created locally.' : 'Check your inbox to confirm your email.');
      } else {
        await signIn({ email: form.email, password: form.password });
        toast.success('Signed in', 'Your interview workspace is ready.');
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy('');
    }
  };

  const oauth = async (provider) => {
    setError('');
    setBusy(provider);
    try {
      await signInWithOAuth(provider);
    } catch (err) {
      setError(err.message || `Could not continue with ${provider}.`);
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={isSignUp ? 'Create your SparkPad account' : 'Welcome back'}
      description={
        isSignUp
          ? 'Interviewers get rubrics, problem bank and session history. Candidates get a distraction-free workspace.'
          : 'Sign in to reopen your interview history and saved workspaces.'
      }
    >
      <div className="space-y-4">
        {isDemoMode ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[11px] leading-relaxed text-amber">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Supabase isn&apos;t configured, so accounts are stored locally in this browser. Add
              <code className="mx-1 rounded bg-black/30 px-1">NEXT_PUBLIC_SUPABASE_URL</code>
              and
              <code className="mx-1 rounded bg-black/30 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
              to enable real auth, OAuth and history.
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost h-10" onClick={() => oauth('github')} disabled={Boolean(busy)}>
            {busy === 'github' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Github className="h-4 w-4" />}
            GitHub
          </button>
          <button type="button" className="btn-ghost h-10" onClick={() => oauth('google')} disabled={Boolean(busy)}>
            {busy === 'google' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon className="h-4 w-4" />}
            Google
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-hairline" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">or email</span>
          <span className="h-px flex-1 bg-hairline" />
        </div>

        <form onSubmit={submit} className="space-y-3">
          {isSignUp ? (
            <>
              <Field label="Full name" icon={UserRound}>
                <input
                  className="input pl-9"
                  placeholder="Ada Lovelace"
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  autoComplete="name"
                  required
                />
              </Field>
              <div>
                <span className="mb-1.5 block text-[11px] font-medium text-muted">I&apos;m joining as</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'candidate', label: 'Candidate', hint: 'Solve problems' },
                    { id: 'interviewer', label: 'Interviewer', hint: 'Run interviews' },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, role: option.id }))}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left transition',
                        form.role === option.id
                          ? 'border-[rgb(var(--accent)/0.6)] bg-[rgb(var(--accent)/0.1)]'
                          : 'border-hairline bg-[rgb(var(--bg-base)/0.5)] hover:border-[rgb(var(--accent)/0.35)]',
                      )}
                    >
                      <span className="flex items-center justify-between text-xs font-semibold text-ink">
                        {option.label}
                        {form.role === option.id ? <Check className="h-3.5 w-3.5 text-spark" /> : null}
                      </span>
                      <span className="text-[10px] text-muted">{option.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          <Field label="Email" icon={Mail}>
            <input
              type="email"
              className="input pl-9"
              placeholder="you@company.com"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              autoComplete="email"
              required
            />
          </Field>

          <Field label="Password" icon={ShieldCheck}>
            <input
              type={showPassword ? 'text' : 'password'}
              className="input pl-9 pr-16"
              placeholder="At least 8 characters"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              minLength={8}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted hover:text-ink"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </Field>

          <AnimatePresence>
            {error ? (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger"
              >
                {error}
              </motion.p>
            ) : null}
          </AnimatePresence>

          <button type="submit" className="btn-primary h-10 w-full" disabled={Boolean(busy)}>
            {busy === 'email' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            {isSignUp ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="text-center text-[11px] text-muted">
          {isSignUp ? 'Already have an account?' : 'New to SparkPad?'}{' '}
          <button
            type="button"
            onClick={() => onModeChange(isSignUp ? 'signin' : 'signup')}
            className="font-semibold text-spark underline-offset-2 hover:underline"
          >
            {isSignUp ? 'Sign in' : 'Create one'}
          </button>
        </p>
      </div>
    </Modal>
  );
}

function Field({ label, icon: Icon, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium text-muted">{label}</span>
      <span className="relative block">
        {Icon ? (
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        ) : null}
        {children}
      </span>
    </label>
  );
}

// ── Navbar ──────────────────────────────────────────────────────────────────
export function Navbar({ variant = 'marketing' }) {
  const { isAuthenticated, profile, user, signOut, loading } = useAuth();
  const { isSpark, mounted: themeReady } = useTheme();
  const toast = useToast();
  const [authMode, setAuthMode] = useState(null); // 'signin' | 'signup' | null
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    setUserMenu(false);
    toast.info('Signed out', 'You can sign back in any time.');
  };

  const name = profile?.full_name || user?.email?.split('@')[0] || 'Engineer';

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-[100] w-full transition-all duration-500',
          scrolled
            ? 'border-b border-hairline/70 bg-[rgb(var(--bg-base)/0.78)] backdrop-blur-xl'
            : 'border-b border-transparent bg-transparent',
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between gap-4 px-5 lg:px-8">
          <Link href="/" className="group flex items-center" aria-label="SparkPad home">
            <SparkLogo />
          </Link>

          {variant === 'marketing' ? (
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition hover:bg-white/5 hover:text-ink"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ) : (
            <div className="hidden items-center gap-2 lg:flex">
              <span className="chip-muted">
                <span className="pulse-dot" /> Live session
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <SparkThemeToggle compact={false} className="hidden sm:inline-flex" />

            {loading ? (
              <div className="h-9 w-24 animate-pulse rounded-xl bg-elevated" />
            ) : isAuthenticated ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenu((v) => !v)}
                  className="flex items-center gap-2 rounded-xl border border-hairline bg-[rgb(var(--bg-elevated)/0.6)] py-1 pl-1 pr-3 transition hover:border-[rgb(var(--accent)/0.4)]"
                  aria-haspopup="menu"
                  aria-expanded={userMenu}
                >
                  <Avatar name={name} src={profile?.avatar_url} size={28} />
                  <span className="hidden max-w-[110px] truncate text-xs font-semibold text-ink sm:inline">{name}</span>
                </button>

                <AnimatePresence>
                  {userMenu ? (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setUserMenu(false)} aria-hidden />
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        role="menu"
                        className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-hairline bg-[rgb(var(--bg-panel)/0.98)] p-1.5 shadow-panel backdrop-blur-xl"
                      >
                        <div className="border-b border-hairline/70 px-2.5 pb-2.5 pt-1.5">
                          <p className="truncate text-xs font-semibold text-ink">{name}</p>
                          <p className="truncate text-[10px] text-muted">{user?.email}</p>
                          <span className="chip mt-1.5">{profile?.role || 'candidate'}</span>
                        </div>
                        <Link
                          href="/dashboard"
                          onClick={() => setUserMenu(false)}
                          className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-muted transition hover:bg-white/5 hover:text-ink"
                          role="menuitem"
                        >
                          <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
                        </Link>
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-danger transition hover:bg-danger/10"
                          role="menuitem"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Sign out
                        </button>
                      </motion.div>
                    </>
                  ) : null}
                </AnimatePresence>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className="rounded-xl px-3 py-2 text-[13px] font-medium text-muted transition hover:bg-white/5 hover:text-ink"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className="btn-primary h-9 px-3.5 text-[13px]"
                >
                  Sign Up
                </button>
              </div>
            )}

            <button
              type="button"
              className="rounded-lg p-2 text-muted transition hover:bg-white/5 hover:text-ink lg:hidden"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-hairline/60 bg-[rgb(var(--bg-panel)/0.96)] backdrop-blur-xl lg:hidden"
            >
              <div className="space-y-1 px-5 py-3">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-2 py-2 text-sm text-muted hover:bg-white/5 hover:text-ink"
                  >
                    {link.label}
                  </Link>
                ))}
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-muted">Spark Paid theme</span>
                  <SparkThemeToggle compact />
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Spark-mode bottom hairline. Gated on `mounted` because the theme is
            read from localStorage after hydration — rendering it during the
            server pass would mismatch on every page. */}
        {themeReady && isSpark ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--accent)/0.55), rgb(var(--accent-3)/0.45), transparent)' }}
          />
        ) : null}
      </header>

      <AuthModal
        open={Boolean(authMode)}
        mode={authMode || 'signin'}
        onModeChange={(next) => setAuthMode(next)}
        onClose={() => setAuthMode(null)}
      />
    </>
  );
}

export default Navbar;
