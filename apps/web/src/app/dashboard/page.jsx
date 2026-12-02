'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Code2,
  Copy,
  DoorOpen,
  FileCode2,
  History,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { SparkLogo } from '@/components/ui/SparkLogo';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, storeToken } from '@/lib/api';
import { fetchRoomHistory, isSupabaseConfigured } from '@/lib/supabaseClient';
import { LANGUAGES } from 'sparkpad-shared/languages';
import { copyToClipboard, formatDuration, generateRoomCode, timeAgo } from '@/lib/utils';

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard: create / join rooms, browse history.
// ─────────────────────────────────────────────────────────────────────────────
function DashboardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { profile, user, isAuthenticated, isDemoMode } = useAuth();

  const [tab, setTab] = useState('create'); // create | join | history
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [problemBank, setProblemBank] = useState([]);
  const [problemBankLoading, setProblemBankLoading] = useState(true);
  const [created, setCreated] = useState(null);
  /**
   * What this deployment can actually do. A Vercel deployment is the Next app
   * alone: rooms and AI work, realtime collaboration does not. Asking the server
   * (rather than guessing from the hostname) keeps local dev, Docker and Vercel
   * on one code path.
   */
  const [caps, setCaps] = useState(null);
  const [copied, setCopied] = useState('');

  const [form, setForm] = useState({
    title: 'Frontend engineer · live coding',
    language: 'python',
    problemId: '',
    durationMinutes: 45,
  });
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState(profile?.full_name || '');
  const [search, setSearch] = useState('');
  const [problemSearch, setProblemSearch] = useState('');
  const [problemDifficulty, setProblemDifficulty] = useState('all');

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Interviewer';

  useEffect(() => {
    if (params.get('create')) setTab('create');
    if (params.get('join')) setTab('join');
    const code = params.get('code');
    if (code) {
      setJoinCode(code.toUpperCase());
      setTab('join');
    }
  }, [params]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const { rooms } = await fetchRoomHistory();
      setHistory(rooms || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    let cancelled = false;
    api
      .capabilities()
      .then((data) => {
        if (!cancelled) setCaps(data);
      })
      .catch(() => {
        // An old engine has no /api/capabilities; assume it is a full engine,
        // which is what it is.
        if (!cancelled) setCaps({ realtime: true, collaboration: true, history: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .problems()
      .then((payload) => {
        const items = Array.isArray(payload) ? payload : payload?.items;
        if (!cancelled) setProblemBank(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setProblemBank([]);
      })
      .finally(() => {
        if (!cancelled) setProblemBankLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const createRoom = async (event) => {
    event?.preventDefault?.();
    setCreating(true);
    try {
      const data = await api.createRoom({
        title: form.title.trim() || 'Untitled interview',
        language: form.language,
        problemId: form.problemId || null,
        userId: user?.id || null,
        name: displayName,
      });
      storeToken(data.token);
      setCreated({
        ...data,
        durationMinutes: form.durationMinutes,
        role: 'interviewer',
        name: displayName,
      });
      const live = data.capabilities?.realtime !== false;
      toast.success(
        'Room created',
        live
          ? `Share code ${data.roomCode} with your candidate.`
          : `Code ${data.roomCode} is ready. This deployment has no realtime engine, so the room opens in local sandbox mode.`,
      );
      loadHistory();
    } catch (error) {
      toast.error('Could not create the room', error.message);
    } finally {
      setCreating(false);
    }
  };

  const joinRoom = async (event) => {
    event?.preventDefault?.();
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      toast.error('Invalid room code', 'Room codes are at least 4 characters.');
      return;
    }
    setJoining(true);
    try {
      const name = joinName.trim() || 'Candidate';
      const data = await api.joinRoom(code, { role: 'candidate', userId: user?.id || null, name });
      storeToken(data.token);
      toast.success('Joining room', data.room?.title || code);
      router.push(`/room/${code}?role=${data.role}`);
    } catch (error) {
      toast.error('Could not join', error.message);
    } finally {
      setJoining(false);
    }
  };

  const copy = async (value, key) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(key);
      setTimeout(() => setCopied(''), 1800);
    } else {
      toast.error('Copy failed', 'Select the text and copy manually.');
    }
  };

  const inviteUrl = useMemo(() => {
    if (!created) return '';
    if (typeof window === 'undefined') return created.inviteUrl;
    return `${window.location.origin}${created.inviteUrl}`;
  }, [created]);

  const filteredHistory = useMemo(() => {
    if (!search.trim()) return history;
    const term = search.toLowerCase();
    return history.filter(
      (room) =>
        room.title?.toLowerCase().includes(term) ||
        room.room_code?.toLowerCase().includes(term) ||
        room.language?.toLowerCase().includes(term),
    );
  }, [history, search]);

  const filteredProblems = useMemo(() => {
    const term = problemSearch.trim().toLowerCase();
    return problemBank.filter((problem) => {
      const matchesDifficulty = problemDifficulty === 'all' || problem.difficulty === problemDifficulty;
      const matchesSearch = !term ||
        [problem.title, problem.difficulty, ...(problem.tags || [])].join(' ').toLowerCase().includes(term);
      return matchesDifficulty && matchesSearch;
    }).slice(0, 8);
  }, [problemBank, problemSearch, problemDifficulty]);

  const difficultyTint = { Easy: 'text-success', Medium: 'text-amber', Hard: 'text-danger' };

  return (
    <>
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 lg:px-8">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">Dashboard</p>
            <h1
              className="mt-1.5 text-3xl font-extrabold tracking-[-0.02em] md:text-4xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isAuthenticated ? (
                <>
                  Welcome back, <span className="gradient-text">{displayName.split(' ')[0]}</span>
                </>
              ) : (
                <>
                  Your interview <span className="gradient-text">command center</span>
                </>
              )}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted">
              Create a room and share one link, or join with a code. Everything else — IDE, audio, rubric — is
              already inside.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`chip ${isDemoMode ? 'chip-muted' : ''}`}>
              <span className="pulse-dot" /> {isDemoMode ? 'local mode' : 'supabase connected'}
            </span>
          </div>
        </header>

        {/* Tabs */}
        <div className="mt-8 flex w-full max-w-md items-center gap-1 rounded-xl border border-hairline/80 bg-[rgb(var(--bg-base)/0.5)] p-1">
          {[
            { id: 'create', label: 'Create', icon: Plus },
            { id: 'join', label: 'Join', icon: DoorOpen },
            { id: 'history', label: 'History', icon: History },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                tab === item.id ? 'text-[#04140f]' : 'text-muted hover:text-ink'
              }`}
            >
              {tab === item.id ? (
                <motion.span
                  layoutId="dash-tab"
                  className="absolute inset-0 rounded-lg"
                  style={{ background: 'rgb(var(--accent))' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              ) : null}
              <item.icon className="relative h-3.5 w-3.5" />
              <span className="relative">{item.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <section className="relative">
            <AnimatePresence mode="wait">
              {tab === 'create' ? (
                <motion.form
                  key="create"
                  onSubmit={createRoom}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="panel p-5"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-ink">New interview room</h2>
                    <span className="chip-muted">UUID + share code</span>
                  </div>

                  <div className="mt-4 space-y-3.5">
                    <label className="block">
                      <span className="mb-1.5 block text-[11px] font-medium text-muted">Session title</span>
                      <input
                        className="input"
                        value={form.title}
                        onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                        placeholder="Senior backend · system design"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1.5 block text-[11px] font-medium text-muted">Primary language</span>
                        <select
                          className="input"
                          value={form.language}
                          onChange={(e) => setForm((f) => ({ ...f, language: e.target.value }))}
                        >
                          {LANGUAGES.map((language) => (
                            <option key={language.id} value={language.id}>
                              {language.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-1.5 block text-[11px] font-medium text-muted">Duration (minutes)</span>
                        <input
                          type="number"
                          min={10}
                          max={180}
                          step={5}
                          className="input"
                          value={form.durationMinutes}
                          onChange={(e) => setForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="mb-1.5 block text-[11px] font-medium text-muted">
                        Start from a problem <span className="text-muted/70">(optional)</span>
                      </span>
                      <select
                        className="input"
                        value={form.problemId}
                        onChange={(e) => setForm((f) => ({ ...f, problemId: e.target.value }))}
                      >
                        <option value="">Blank workspace</option>
                        {problemBank.map((problem) => (
                          <option key={problem.id} value={problem.id}>
                            {problem.title} · {problem.difficulty}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="rounded-xl border border-hairline/70 bg-[rgb(var(--bg-base)/0.45)] p-3">
                      <p className="flex items-center gap-1.5 text-[10.5px] text-muted">
                        <Sparkles className="h-3 w-3 text-spark" />
                        The room gets a unique UUID, a short share code and an invite link with the candidate role baked in.
                      </p>
                    </div>

                    <button type="submit" className="btn-primary h-11 w-full" disabled={creating}>
                      {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                      {creating ? 'Provisioning room…' : 'Create interview room'}
                    </button>
                  </div>
                </motion.form>
              ) : null}

              {tab === 'join' ? (
                <motion.form
                  key="join"
                  onSubmit={joinRoom}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="panel p-5"
                >
                  <h2 className="text-sm font-semibold text-ink">Join an interview</h2>
                  <p className="mt-1 text-[11.5px] text-muted">
                    Enter the code your interviewer shared. You will join as a candidate.
                  </p>

                  <div className="mt-5 space-y-3.5">
                    <label className="block">
                      <span className="mb-1.5 block text-[11px] font-medium text-muted">Room code</span>
                      <input
                        className="input text-center font-mono text-lg uppercase tracking-[0.35em]"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                        placeholder="SPARK7Q"
                        autoFocus
                        required
                        minLength={4}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-[11px] font-medium text-muted">Display name</span>
                      <input
                        className="input"
                        value={joinName}
                        onChange={(e) => setJoinName(e.target.value)}
                        placeholder="Grace Hopper"
                      />
                    </label>

                    <button type="submit" className="btn-primary h-11 w-full" disabled={joining}>
                      {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <DoorOpen className="h-4 w-4" />}
                      {joining ? 'Joining…' : 'Enter workspace'}
                    </button>

                    <button
                      type="button"
                      className="btn-ghost h-10 w-full"
                      onClick={() => router.push(`/room/${generateRoomCode()}?sandbox=1`)}
                    >
                      <Code2 className="h-4 w-4" /> Open a local sandbox instead
                    </button>
                  </div>
                </motion.form>
              ) : null}

              {tab === 'history' ? (
                <motion.div
                  key="history"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="panel p-5"
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <h2 className="text-sm font-semibold text-ink">Past interviews</h2>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                      <input
                        className="input h-8 py-0 pl-8 text-[11px]"
                        placeholder="Filter by title, code…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    {historyLoading ? (
                      <div className="space-y-2">
                        {[0, 1, 2].map((i) => (
                          <div key={i} className="h-16 animate-pulse rounded-xl bg-elevated/60" />
                        ))}
                      </div>
                    ) : filteredHistory.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-hairline px-4 py-10 text-center">
                        <History className="mx-auto h-6 w-6 text-muted" />
                        <p className="mt-2 text-xs font-medium text-ink">No sessions yet</p>
                        <p className="mt-1 text-[11px] text-muted">
                          {isSupabaseConfigured
                            ? 'Rooms you create will appear here with code snapshots and run history.'
                            : 'History needs Supabase. Created rooms are stored in this browser meanwhile.'}
                        </p>
                      </div>
                    ) : (
                      filteredHistory.map((room) => (
                        <div
                          key={room.id || room.room_code}
                          className="group flex items-center gap-3 rounded-xl border border-hairline/70 bg-[rgb(var(--bg-base)/0.4)] p-3 transition hover:border-[rgb(var(--accent)/0.35)]"
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-[rgb(var(--bg-elevated)/0.7)]">
                            <FileCode2 className="h-4 w-4 text-spark" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-ink">{room.title}</p>
                            <p className="mt-0.5 flex items-center gap-2 text-[10px] text-muted">
                              <span className="font-mono">{room.room_code}</span>
                              <span>·</span>
                              <span>{room.language}</span>
                              <span>·</span>
                              <span>{timeAgo(room.created_at)}</span>
                              {room.run_count ? (
                                <>
                                  <span>·</span>
                                  <span>{room.run_count} runs</span>
                                </>
                              ) : null}
                            </p>
                          </div>
                          <span
                            className={`chip ${
                              room.status === 'completed' ? 'chip-muted' : ''
                            }`}
                          >
                            {room.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => router.push(`/room/${room.room_code}?role=interviewer`)}
                            className="rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-ink"
                            aria-label={`Open room ${room.room_code}`}
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Created room card */}
            <AnimatePresence>
              {created ? (
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="hud-corners relative mt-4 overflow-hidden rounded-2xl border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.06)] p-5 shadow-glow"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-spark">Room ready</p>
                      <h3 className="mt-1 text-lg font-bold tracking-tight text-ink">{created.room?.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreated(null)}
                      className="rounded-lg p-1 text-muted hover:text-ink"
                      aria-label="Dismiss"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copy(created.roomCode, 'code')}
                      className="group inline-flex items-center gap-2 rounded-xl border border-hairline bg-[rgb(var(--bg-base)/0.7)] px-3 py-2 font-mono text-lg tracking-[0.3em] text-ink transition hover:border-[rgb(var(--accent)/0.5)]"
                    >
                      {created.roomCode}
                      {copied === 'code' ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4 text-muted" />}
                    </button>
                    <span className="chip-muted">
                      <KeyRound className="h-3 w-3" /> {created.role}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex items-center gap-2 rounded-lg border border-hairline/70 bg-[rgb(var(--bg-base)/0.5)] px-2.5 py-2">
                      <span className="truncate font-mono text-[10.5px] text-muted">{inviteUrl}</span>
                      <button
                        type="button"
                        onClick={() => copy(inviteUrl, 'link')}
                        className="ml-auto shrink-0 rounded p-1 text-muted hover:text-ink"
                        aria-label="Copy invite link"
                      >
                        {copied === 'link' ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn-primary h-10 flex-1"
                        onClick={() => router.push(`/room/${created.roomCode}?role=interviewer`)}
                      >
                        <Users className="h-4 w-4" /> Enter as interviewer
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-10"
                        onClick={() => {
                          setTab('join');
                          setJoinCode(created.roomCode);
                        }}
                      >
                        Preview as candidate
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 flex items-center gap-3 text-[10px] text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {formatDuration(created.durationMinutes * 60)} budget
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> {new Date().toLocaleDateString()}
                    </span>
                  </p>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </section>

          {/* Right rail: problem bank */}
          <aside className="space-y-4">
            <div className="panel p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Problem bank</h3>
                <span className="chip-muted">{problemBankLoading ? '…' : problemBank.length}</span>
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                  <input
                    className="input h-8 py-0 pl-8 text-[10px]"
                    placeholder="Search title or tag…"
                    value={problemSearch}
                    onChange={(event) => setProblemSearch(event.target.value)}
                    aria-label="Search problems"
                  />
                </label>
                <select
                  className="input h-8 w-[96px] py-0 text-[10px]"
                  value={problemDifficulty}
                  onChange={(event) => setProblemDifficulty(event.target.value)}
                  aria-label="Filter by difficulty"
                >
                  <option value="all">All levels</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
              <div className="mt-3 space-y-1.5">
                {filteredProblems.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-hairline p-4 text-center text-[10px] text-muted">
                    No problems match these filters.
                  </p>
                ) : filteredProblems.map((problem) => (
                  <button
                    key={problem.id}
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, problemId: problem.id, title: problem.title }));
                      setTab('create');
                      toast.info('Problem selected', problem.title);
                    }}
                    className="w-full rounded-lg border border-hairline/60 bg-[rgb(var(--bg-base)/0.35)] p-2.5 text-left transition hover:border-[rgb(var(--accent)/0.35)]"
                  >
                    <p className="flex items-center justify-between text-[11.5px] font-medium text-ink">
                      {problem.title}
                      <span className={`text-[9.5px] font-semibold uppercase tracking-wide ${difficultyTint[problem.difficulty]}`}>
                        {problem.difficulty}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-muted">{problem.tags.join(' · ')}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-hairline/70 bg-[rgb(var(--bg-surface)/0.6)] p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                <Sparkles className="h-3 w-3 text-spark" /> Tips
              </h3>
              <ul className="mt-2.5 space-y-2 text-[11px] leading-relaxed text-muted">
                <li className="flex gap-1.5">
                  <span className="text-spark">→</span> Press <span className="kbd">⌘/Ctrl</span> +{' '}
                  <span className="kbd">Enter</span> to run code without leaving the editor.
                </li>
                <li className="flex gap-1.5">
                  <span className="text-spark">→</span> The interviewer rubric tab is hidden from candidates by
                  the server and by RLS.
                </li>
                <li className="flex gap-1.5">
                  <span className="text-spark">→</span> Whiteboard strokes are vector data, so they stay crisp
                  when the pane is resized.
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center gap-3 text-sm text-muted">
          <SparkLogo size={34} withWordmark={false} />
          <Loader2 className="h-4 w-4 animate-spin" /> Loading dashboard…
        </div>
      }
    >
      <DashboardInner />
    </Suspense>
  );
}
