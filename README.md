# SparkPad

A collaborative technical-interview platform: a multiplayer Monaco IDE, an
in-browser audio/video call, a shared whiteboard, a synced interviewer rubric,
sandboxed multi-language execution — and a four-agent AI layer with its own
speech workspace.

**Vercel Preview:** [Open the current branch preview](https://sparkpad-git-arena-46c8b6ad-sparkpad-ryadyazidi040-8146.vercel.app)
for `arena/46c8b6ad-sparkpad`.

Everything runs from a single `npm run dev`. No Docker, no external services
required. Supabase and an AI provider are optional upgrades, and the app stays
functional without either.

```
  local / docker-compose                    Vercel
┌──────────── one origin ────────────┐   ┌──────────────────┐
│  apps/web (Next 14)   ⇄  apps/api  │   │  apps/web only   │
│  Monaco · WebRTC       ⇄  OT engine│   │  root = apps/web │
└────────────────────────────────────┘   └──────────────────┘
```

Locally the engine owns the port and proxies Next, so the browser sees one
origin.

**On Vercel only `apps/web` is deployed, and that is a supported configuration.**
Every endpoint the UI needs also exists as a Next route handler, on top of the
same `@sparkpad/ai` package the engine uses:

| Route | Works with no engine | What it does |
| --- | --- | --- |
| `POST /api/rooms` | yes | mints a room code + an owner token (the room *is* a signed claim) |
| `POST /api/rooms/:code/join` | yes | validates the code, mints a scoped token |
| `GET /api/rooms/:code` | yes | echoes the caller's claims |
| `GET /api/capabilities` | yes | tells the dashboard what this deployment can do |
| `GET /api/health` | yes | liveness |
| `/api/ai/*` | yes | agents, static analysis, TTS, STT |

What a Next-only deployment cannot do is **hold shared state**: realtime
collaboration, presence, the shared timer and hosted execution need the
long-lived engine. The dashboard asks `/api/capabilities` first and says so,
instead of promising collaboration and failing a request later. To turn
collaboration on, host `apps/api` (see `infra/devops`) and set
`NEXT_PUBLIC_SOCKET_URL` + `NEXT_PUBLIC_SERVER_URL` to it — with the **same**
`ENGINE_SECRET` on both tiers.

### Calls work without the engine

Sockets are one way to signal a WebRTC call; they are not the only one. When
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set, the room
falls back to **Supabase Realtime** for signalling and presence
(`apps/web/src/lib/realtimeSignaling.js`). The interviewer and the candidate
each see the other's camera tile, and the editor stays local to each browser
because there is no shared document server.

| What | Engine topology | Next-only + Supabase | Next-only, no Supabase |
| --- | --- | --- | --- |
| Video/audio call | yes | **yes** | no |
| Presence in the room | yes | yes (Realtime) | — |
| Shared code editing | yes (OT, server doc) | **yes** (peer-to-peer) | no |
| Chat | yes | yes (Realtime) | no |
| Shared timer, rubric, hosted execution | yes | no (local each) | no |

Without an engine, the editor is not merely local: `apps/web/src/lib/peerCollab.js`
merges concurrent edits on the two browsers, using Lamport-stamped lines and a
three-way merge. Independent edits both survive, and when two people rewrite the
same line the newer one wins and the other is kept as an extra line rather than
dropped. It is not a full CRDT — two keystrokes landing on the same line at the
same instant can lose one — which is why the engine remains the topology for a
document that matters.

**Realtime must be authorised.** Broadcast and presence are checked against
`realtime.messages`, and on a project where that table has RLS enabled and no
policies, the channel still reports `SUBSCRIBED` while dropping every message —
the exact "I joined but nobody appears" symptom. Migration
`packages/database/migrations/0004_realtime_broadcast_rls.sql` adds the two
policies for the `sparkpad:room:*` topics. Run it before expecting calls to work.

The transport is chosen at runtime: if the Socket.io engine answers, it wins;
Supabase Realtime is the fallback. `MeshManager` is transport-agnostic, so both
paths run the same perfect-negotiation code.

**A TURN relay is still required for some networks.** STUN alone connects two
browsers only when their NATs allow a direct path. Two participants on different
mobile carriers usually need `NEXT_PUBLIC_TURN_URL` (+ `_USERNAME`,
`_CREDENTIAL`); without it the call panel says the media path failed rather than
silently showing an empty tile.

---

## Quick start

```bash
npm install
npm run setup        # writes .env.local, checks keys + toolchains
npm run dev          # app on http://localhost:3000
```

`npm run dev` starts two processes:

| Process | Port | Serves |
| --- | --- | --- |
| engine | `3000` (public) | `/api/*`, `/socket.io`, static, proxies everything else |
| next | `3001` (internal) | the React app |

Both are launched by `scripts/dev.mjs`, which keeps them in one terminal with
prefixed logs and shuts both down together. Because the engine proxies Next,
the browser only ever talks to one origin — no CORS, no cookie/host mismatch,
and the sandbox preview proxy works unchanged.

```bash
npm run build && npm start   # production: engine serves apps/web/.next
npm test                     # OT property tests + collaboration protocol
npm run lint
```

### Environment

`npm run setup` copies `.env.example` → `.env.local` and reports what is
missing. Only these matter for a full local experience:

```ini
# Required for the app to run at all
ENGINE_SECRET=any-long-random-string

# Optional: auth, history, durable snapshots, RLS-scoped reads
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service role key>   # server only

# Optional: AI agents + speech
OPENROUTER_API_KEY=sk-or-v1-...

# Optional: better reachability for WebRTC across NATs
NEXT_PUBLIC_TURN_URL=turn:...
```

**Every optional block degrades cleanly.**

| Missing | Behaviour |
| --- | --- |
| Supabase | Rooms live in memory; history and profiles are unavailable; the dashboard says "local mode". |
| `OPENROUTER_API_KEY` | Agents answer from the built-in static analyser; speech uses the system voice and the Web Speech API. |
| Judge0 / Piston | The local subprocess runner executes Python, JS, TS, Bash, C and C++. Java/Go/Rust need a sandbox provider. |
| TURN | Calls work on the same network; ~10–15 % of NAT pairs will fail to connect. |

---

## What's in the box

### Editor and collaboration

- **Monaco**, bundled locally through `monaco-editor-webpack-plugin` — no CDN,
  no CSP surprises, workers emitted as `static/[name].worker.js`. Two themes:
  `sparkpad-obsidian` and `sparkpad-spark`, swapped with the app theme.
- **Operational transform.** Every file is an OT document with a monotonic
  revision. Ops are full-length part arrays over a shared base, inserts are
  ordered by author `sid`, and `shared/ot.mjs` is the *only* implementation —
  the server and the browser import the same module, so they cannot disagree.
  `shared/ot.mjs` + `server/rebase.js` + `src/lib/collabClient.js`, verified by
  `scripts/test-ot.mjs` (property tests) and `scripts/test-collab.mjs`
  (800 randomised three-way merges).
- **Files, tabs, language switching.** New rooms ship `solution.*`,
  `test_cases.*` and `notes.md`. Renaming a file re-detects its language.
- **Remote cursors** with name badges and selection highlighting.
- **Command palette** (`⌘⇧P`), formatter, font-size control, Vim/Emacs toggle,
  `.zip` export with a generated `README` and `execution-log.md`.
- **Terminal** with stdin, stdout, stderr, exit code, wall time, peak memory and
  which engine ran it.

### Execution

`Judge0 → Piston → local subprocess`, in that order, with per-run timeouts and
memory caps. The response always states which engine answered
(`engine: "judge0" | "piston" | "local"`), so a "works for me" moment is never
ambiguous. 13 languages configured; 6 run with zero setup locally.

### Call and whiteboard

- Native WebRTC mesh with perfect-negotiation-style politeness
  (`String(localId) > String(peerId)`), ICE restart backoff
  (`min(8s, 600·2^n)`, 6 attempts after a 6 s grace), and a live RTT indicator.
- `echoCancellation`, `noiseSuppression`, `autoGainControl` on; device pickers
  for microphone, camera and speaker (`setSinkId`); mic level meter with
  speaking detection; screen share with picture-in-picture preview and
  auto-stop on `ended`.
- **Whiteboard** syncs vector strokes, not pixels: pen/eraser, palette, stroke
  width, grid, undo, clear, PNG export. Replays instantly for late joiners.

### Interview mechanics

- Role-scoped rooms. The engine strips `scratchpad` and `evaluation` from
  every candidate payload — it is not a UI-only restriction.
- Countdown timer with server-authoritative state, private rubric (3 dimensions
  + signals + recommendation + notes, autosaved to Supabase), and a problem bank
  (8 problems) that pushes straight into the candidate's workspace with the
  right language boilerplate.
- Chat with typing indicator and quick replies.

### AI agents

Four specialists, streaming over SSE, all cancellable mid-answer:

| Agent | Job | Guard rail |
| --- | --- | --- |
| **Interviewer** | Next question, never the answer | Capped at 3 lines of code; 4 hint levels |
| **Code Auditor** | Bugs + complexity with line numbers | Only findings attached to a line |
| **Debug Coach** | One 30-second experiment | One change at a time, no rewrites |
| **Complexity & Systems** | Exact bounds, then the 10× bottleneck | Must state the assumption behind a bound |

The auditor and architect are primed with `server/ai/analyze.js`, a real static
analyser (nested loops, mutation-while-iterating, mutable default args, loose
equality, swallowed exceptions, integer overflow, unbounded recursion, linear
membership in a loop, unfinished markers). That analyser *is* the offline mode,
which is why the AI tab is useful before you add a key.

Safety and cost controls live in `server/ai/routes.js`: per-room sliding-window
budget (400/hour, configurable), 24 k character input cap, room-token auth, and
an audit row per turn (`ai_conversations`).

### Speech — its own tab

- **Narrate:** OpenRouter TTS (`heygen/heygen-voice-1-turbo:free`, voice
  `nadine`) returns raw PCM; the server wraps it in a WAV container so `<audio>`
  can play it. Long text is chunked on sentence boundaries and generated ahead
  of playback, so a 5-minute passage starts in under a second. Falls back to
  `speechSynthesis`. Clips are downloadable.
- **Dictate:** live partials via the Web Speech API, or record +
  Whisper (`/api/ai/transcribe`) when live dictation is unavailable. Audio is
  streamed to the provider and discarded — only the transcript is stored.
- Available both inside a room (Speech tab) and standalone at `/speech`.

### Theme

The "Spark Paid" toggle swaps CSS custom properties under
`[data-theme='obsidian' | 'spark']` — a pure variable transition with no React
re-render and no flash (a pre-paint script in `layout.jsx` sets the attribute
before first paint). Obsidian is midnight + cyan; Spark Paid adds the violet
circuit grid, aurora gradients, HUD corners and neon glow via the same
`bg-*`/`border-*` Tailwind tokens.

Motion is handled by `src/lib/motion.jsx`, a ~200-line Web Animations wrapper
that supports the `initial/animate/whileHover/whileTap` surface this app uses.
Animations run on the compositor, the room bundle is ~55 kB smaller than with a
motion library, and there is no layout-measurement pass on mount.

### Icon set

The pictogram set in `public/icons` is framed through
`src/components/ui/TangoIcon.jsx` so the artwork inherits the theme's hairline,
elevation and tone instead of floating on top of it. Used for file types in the
explorer, the AI agent cards and the speech surfaces.

---

## Layout

A two-app, two-package npm workspace. Nothing shared is copied; everything is
imported.

```
apps/
  web/                        the Next 14 app (deployed to Vercel)
    src/app/                  page.jsx landing, dashboard/, room/[roomId]/,
                              speech/, auth/callback/, globals.css
    src/components/           CollaborativeIDE, VideoCallPanel, Whiteboard,
                              ide/, interview/, ai/, room/SplitPane
    src/hooks/                useRoomSession, useMediaDevices, useMicLevel
    src/lib/                  api, collabClient, webrtc, ai, speech, motion
    public/icons/             the 11 agent + file PNGs, used as-is
    next.config.mjs           Monaco bundling, headers, monorepo tracing root
  api/                        the engine (rendered separately, see infra/)
    server/index.js           Express + Socket.io + Next proxy (one origin)
    server/config.js          env → config, one place
    server/tokens.js          HMAC room tokens (role, owner, expiry)
    server/roomStore.js       authoritative room state, files, presence, timer
    server/rebase.js          server-side OT integration (the truth)
    server/executor.js        Judge0 → Piston → local, one result shape
    server/scaffolds.js       starter / test_cases / notes per language
    server/ai/                provider, agents, prompts, analyze, persistence, routes
    scripts/                  test-ot, test-collab, test-e2e-live, hydrate check
packages/
  shared-types/               sparkpad-shared: ot.mjs, languages.mjs, problems.mjs
  database/                   migrations, seed, typed client, migration runner
infra/devops/
  docker-compose.yml          api + web + nginx, health-gated
  docker/                     web.Dockerfile, api.Dockerfile
  nginx/                      the reverse proxy in front of both
  env/.env.example            every variable, grouped and commented
scripts/
  dev.mjs                     runs both apps with prefixed logs
  check-env.mjs               writes .env.local, reports what is missing
.github/workflows/
  ci.yml                      shared / api / web / docker
  deploy-vercel.yml           manual, `vercel build --prebuilt` + deploy
```

`packages/shared-types` is imported as `sparkpad-shared` from both apps, so the
OT implementation the server applies and the one the browser optimistically
applies are literally the same file. That is what makes convergence testable.

### Socket protocol

```
room:state
code:op / code:ack / code:resync
presence:joined / presence:left / presence:media
cursor:update
file:create|rename|delete|activate  (+ created|renamed|deleted|activated)
chat:send / chat:message / chat:typing
whiteboard:stroke / removed / clear / undo
timer:control / request / state
problem:push (+ problem:pushed)
scratchpad:update          interviewer only
evaluation:update / ack    interviewer only
room:ended / room:locked
execute:result
webrtc:offer|answer|ice|renegotiate|hangup / webrtc:latency (+ :ack)
```

### REST

```
GET  /api/health
GET  /api/languages | /api/problems | /api/problems/:id
POST /api/rooms                          create + interviewer token
POST /api/rooms/:code/join               join + role-scoped token
GET  /api/rooms/:code                    snapshot (role-filtered)
POST /api/rooms/:code/end | /lock        interviewer
POST /api/execute                        Judge0 → Piston → local
POST /api/token/verify
GET  /api/ai/status | /api/ai/agents
POST /api/ai/analyze                     static analysis, no key needed
POST /api/ai/chat                        SSE stream
POST /api/ai/complete                    single turn
POST /api/ai/tts                         WAV (or raw PCM)
POST /api/ai/transcribe                  audio → text
POST /api/ai/feedback | /api/ai/transcript
```

---

## Database

```bash
npm run db:status       # what is applied, what is pending
npm run db:push         # apply pending migrations, in order
npm run db:seed         # + deterministic demo rows (local/staging only)
npm run test:db         # 33 assertions, no database required
```

Migrations live in `packages/database/migrations/` and are applied in filename
order; each applied file is recorded in `public.schema_migrations` with a
SHA-256 of its contents. **Editing a file that already ran is refused** — the
runner reports drift and stops, because silently re-running half a migration is
how a schema quietly diverges between staging and production. Add a new
numbered file.

Without `DATABASE_URL` the runner prints the plan and exits zero, so it is safe
to call from a container that has no secrets. You can always paste the files
into the Supabase SQL editor by hand; they are idempotent.

The schema creates eleven tables with indexes, an auto-profile trigger on
`auth.users`, and RLS policies that match the engine's rules:

- A room's host reads everything, including evaluations.
- Participants read their own AI turns and transcripts.
- `room_by_code()` and `my_room_history()` are `security definer` RPCs so
  history works without exposing the rooms table.
- Both views are `security_invoker`, so a view can never widen access.

The engine writes with the service role (bypassing RLS) and debounces room
snapshots by 4 s, so a crash loses at most a few seconds of typing.

---

## Testing

```bash
npm test                          # OT properties + 800 randomised merges
npm run test:e2e                  # 15 checks against a running engine
npm run test:db                   # schema/constant parity, no DB needed
npm run dev:web / dev:api         # in isolation, if you are chasing one tier
```

Each suite runs against the layout as written, not a fixture:

| Suite | What it actually proves |
| --- | --- |
| `test-ot` | 9 categories of randomised op fuzz; a failing case prints the exact op sequence |
| `test-collab` | 60/60 handshake, 1979/1979 concurrent-edit convergence, 800/800 merge |
| `test-e2e-live` | presence, role scoping, OT convergence over the wire, chat, whiteboard, timer, problem push, scratchpad privacy, execution |
| `test:db` | every table/view/function constant exists in the SQL, enums match CHECK constraints, the room-code alphabet/regex/seed agree, views are `security_invoker` |

`apps/api/scripts/dev-hydrate-check.mjs` mounts a real page in jsdom and reports
hydration errors, whether Monaco loaded from the local bundle (not a CDN), and
the rendered line content:

```bash
URL=http://localhost:3000/room/ABC1234 node apps/api/scripts/dev-hydrate-check.mjs
```

It is how the duplicate-video-panel and `Math.random()` hydration bugs were
found.

---

## Design notes

**Why one origin.** Split-origin dev setups constantly break WebSocket
upgrades, `SameSite` cookies and the preview proxy. The engine owning the port
and proxying Next sidesteps all of it, and production is the same shape.

**Why OT and not CRDTs.** Interviews are 2–4 people in one file for under an
hour. OT with a central server is simpler to reason about, and a shared,
tested implementation on both sides makes convergence checkable rather than
hopeful. 800 randomised three-way merges pass without divergence.

**Why the analyser is the offline mode.** An AI tab that says "add an API key"
is a dead tab. The static analyser already produces real, line-anchored
findings, so the agents have something true to say before a key exists — and
the model gets those findings as structured context, not as a substitute for
looking at the code.

**Why two Monaco paths.** `monaco-editor-webpack-plugin` bundles the runtime
(the reliable path). Nothing else is needed at runtime; the plugin's output is
the only Monaco the browser ever loads.
