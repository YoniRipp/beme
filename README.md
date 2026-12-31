# TrackVibe

A mobile-first fitness tracker for food and calories, workouts, sleep, weight, water and cycle. **Voice is the main way in**: say "two eggs and a coffee" and both are logged with real nutrition.

This is an npm-workspaces monorepo:

| Folder | What it is |
|---|---|
| `frontend/` | Web app and PWA: React 19, Vite, TypeScript, Tailwind |
| `mobile/` | **The native iOS and Android client**: Expo SDK 57, React Native 0.86 |
| `backend/` | API: Node, Express, TypeScript, PostgreSQL |
| `packages/shared/` | Types, schemas, design tokens and domain logic used by both clients |
| `backend/mcp-server/` | MCP server for Claude. Ships separately and is not a workspace |
| `twa/` | Notes for packaging the PWA as an Android app |

The Capacitor shell inside `frontend/` is retired. Native work goes in `mobile/`.

**Contents:** [Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [Commands](#commands) · [Environment variables](#environment-variables) · [Voice and AI](#voice-and-ai) · [Food lookup](#food-lookup) · [Data](#data) · [Deployment](#deployment) · [Known gaps](#known-gaps) · [Documentation](#documentation)

---

## Features

| Area | What it does | Where |
|---|---|---|
| **Food** | Calories and macros per meal, food search | Web + native |
| | Recent foods, "look up with AI", bulk entry, copy a day, barcode scanning | Web |
| **Workouts** | Strength, cardio, flexibility and sports, with a catalog of 870+ exercises | Web + native |
| | Per-set reps and weight, rest timer, saved and starter routines | Web |
| | Push/Pull/Legs A/B split: offers the next day, fills in last time's weights, and offers +2.5 kg or one more rep | Web |
| **Sleep, weight, water, cycle** | Daily logging | Web + native |
| **Goals** | Calories, workouts or sleep; daily, weekly, monthly or yearly | Web + native |
| **Streaks** | Activity streaks and milestones | Web + native |
| **Insights** | Charts, AI summary, today's recommendations, AI coach chat | Web + native |
| **Voice** | Add, edit and delete food, workouts, sleep, goals, weight, water and cycle | Web + native |
| **Account** | Email and password, Google sign-in, password reset, delete my account | Web + native |
| **Admin** | Users, activity, foods, images, system health | Web |

TrackVibe is free, with no paid tier. Each user gets a monthly allowance of AI calls (`AI_MONTHLY_LIMIT`, default 10).

---

## Architecture

```mermaid
flowchart LR
  Web[Web / PWA] -->|REST + JWT| API
  Web -->|WebSocket: live voice| API
  Native[Expo app] -->|REST + JWT| API
  MCP[MCP server] -->|REST| API
  Web -->|direct upload| S3[(AWS S3)]

  subgraph backend [Backend process]
    API[Express API]
    VW[Voice worker]
    EW[Events worker]
    CW[Daily compaction]
  end

  API <--> PG[(PostgreSQL<br/>pgvector + pg_trgm)]
  API <--> Redis[(Redis, optional)]
  Redis --> VW & EW & CW
  API & VW --> Gemini[Google Gemini]
  EW --> PG
```

Production runs on **Railway** (frontend, backend, Redis) with **Supabase** PostgreSQL. One backend process runs the API and all the workers.

**Redis is optional.** This is what changes without it:

| Feature | With Redis | Without |
|---|---|---|
| Recorded-audio voice jobs | Queued in BullMQ | Unavailable (503); live and text voice still work |
| Domain events | BullMQ, 3 attempts, then a dead-letter queue | Handled in memory |
| Rate limits, logout blocklist | Shared across instances | Per process |
| Food search cache | 1 hour | None |
| Data compaction | Daily job | Run `npm run compact` yourself |

**Splitting it up.** Set `SEPARATE_WORKERS=true` to run workers as their own processes (`start:voice`, `start:consumer`). Set `BODY_SERVICE_URL`, `ENERGY_SERVICE_URL` or `GOALS_SERVICE_URL` to send those routes to a standalone service (`start:body`, `start:energy`, `start:goals`). Production uses neither.

**Events.** Changes to workouts, food, check-ins and goals publish an event. Four consumers react: daily stats, activity log, push notifications and streaks. See [docs/event-schema.md](docs/event-schema.md).

---

## Quick start

You need **Node 22.23.4 or later in the 22 line** (`.nvmrc`; `backend/package.json` also lists the accepted 24 and 26 versions) and **PostgreSQL with `pgvector` and `pg_trgm`**.

**1. Install, once, from the repo root.** There is a single `package-lock.json`, so don't install inside each package.

```bash
npm ci
```

**2. Start a database.** This one has both extensions; its credentials are in the compose file.

```bash
docker compose -f backend/docker-compose.yml up -d postgres
```

**3. Configure the backend.**

```bash
cp backend/.env.example backend/.env.development
```

Set `PORT=3000`, `DATABASE_URL` and `JWT_SECRET`. Add `DB_SSL=false` for a local database, because SSL is on by default. Add `GEMINI_API_KEY` for voice and AI. Use `.env.development` rather than `.env`: the seed scripts read only that file.

**4. Create the tables, add foods, start the API.**

```bash
cd backend
npm run migrate:up
npm run seed:foods
npm run dev
```

**5. Start the web app** in another terminal. It opens on http://localhost:5173 and finds the API on port 3000 by itself.

```bash
npm run dev
```

**Native app:** voice and Google sign-in use native modules, so you need a development build, not Expo Go. See [mobile/README.md](mobile/README.md).

---

## Commands

From the repo root:

| Command | Does |
|---|---|
| `npm run dev` / `npm run dev:backend` | Start the web app / the API with reload |
| `npm run build` | Build the web app |
| `npm run lint` / `npm run lint:backend` | Typecheck frontend / backend |
| `npm run test:all` | Backend and frontend unit tests, single run |
| `npm run test:backend` | Backend unit tests |
| `npm run sync:agents` | Regenerate `AGENTS.md` from `CLAUDE.md` |

From a package folder:

| Folder | Command | Does |
|---|---|---|
| `backend/` | `npm run migrate:create <name>` | New migration |
| `backend/` | `npm run import:foundation-foods` | Import the USDA dataset in the repo root |
| `backend/` | `npm run compact` | Run data compaction once |
| `frontend/` | `npm run test -- --run` | Unit tests, single run |
| `frontend/` | `npm run test:e2e` | Playwright. Local only; CI does not run it |
| `mobile/` | `npm start`, `npm test`, `npx tsc --noEmit` | Dev server, tests, typecheck |
| `packages/shared/` | `npm test` | Shared logic tests |
| `backend/mcp-server/` | `npm ci && npm test` | Install and smoke-test the MCP server |

CI runs on every push and PR to `main`: tests for every package, typechecks for backend, frontend and mobile, both Docker builds, and migrations against a real database.

---

## Environment variables

### Backend

Validated at startup in [`backend/src/config/index.ts`](backend/src/config/index.ts). A bad value stops the process.

| Variable | Needed | Notes |
|---|---|---|
| `PORT` | **Always** | No default |
| `DATABASE_URL` | **Always** | Without it only the health routes respond |
| `JWT_SECRET` | **Production** | A development default is used otherwise |
| `CORS_ORIGIN` | **Production** | One origin, or several separated by commas |
| `FRONTEND_ORIGIN` | With several origins | Used to build OAuth, reset and checkout links. Defaults to the first `CORS_ORIGIN` |
| `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED` | Local databases | SSL is on unless `DB_SSL=false` |
| `GEMINI_API_KEY` | Voice and all AI | |
| `GEMINI_MODEL` | No | Default `gemini-2.5-flash`; see [Known gaps](#known-gaps) |
| `GEMINI_LIVE_MODEL` | No | Default `gemini-2.0-flash-live-001`; see [Known gaps](#known-gaps) |
| `AI_MONTHLY_LIMIT` | No | AI calls per user per month, default 10 |
| `VOICE_STREAMING`, `VOICE_EXECUTE_ON_SERVER` | No | On unless `false` |
| `SESSION_TTL_DAYS` | No | Default 365, renewed as the app is used |
| `REDIS_URL` | No | See [Architecture](#architecture) |
| `GOOGLE_CLIENT_ID` | Google sign-in | |
| `RESEND_API_KEY`, `RESEND_FROM` | Password reset emails | Set **both**. With only the key, mail reaches just your own Resend address |
| `AWS_REGION`, `AWS_S3_BUCKET` | Uploads | Plus AWS credentials |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push | |
| `API_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` | No | Per IP per 15 minutes, default 200 and 10 |
| `COMPACTION_*` | No | See [Data](#data) |
| `EVENT_TRANSPORT`, `EVENT_QUEUE_URL`, `VOICE_QUEUE_URL` | AWS only | SQS in place of Redis queues |

### Web (read at build time)

| Variable | Notes |
|---|---|
| `VITE_API_URL` | Backend URL. In development it defaults to port 3000 on the same host |
| `VITE_GOOGLE_CLIENT_ID` | Same value as the backend's `GOOGLE_CLIENT_ID` |
| `VITE_FF_PWA_ENABLED` | Service worker and install prompt. Off by default |
| `VITE_FF_PWA_OFFLINE_SYNC` | Queue changes while offline. Off by default |
| `VITE_FF_PWA_PUSH`, `VITE_VAPID_PUBLIC_KEY` | Push notifications. Off by default |

### Native

`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID_WEB`. See [mobile/README.md](mobile/README.md) for emulator and device URLs.

---

## Voice and AI

Everything AI goes through Google Gemini.

| Client | How speech becomes an action |
|---|---|
| **Web, live** | Audio streams over `/ws/voice-stream` to Gemini Live |
| **Web, fallback** | Recording is sent to `POST /api/voice/understand`, queued, and polled at `/api/jobs/:jobId`. Needs Redis |
| **Native** | The phone turns speech into text; only the text is sent to `POST /api/voice/understand` |

Gemini picks from **22 functions** in [`backend/voice/tools.js`](backend/voice/tools.js), covering workouts, food, sleep, goals, weight, water, cycle and profile. The server then carries them out. The AI coach chat has the same 22 plus 7 that read data or copy a day ([`agentTools.js`](backend/voice/agentTools.js)).

**If Gemini fails on text that looks like food**, the entry is saved under what the user said, with zero nutrition to fill in later. Anything else comes back as "not understood".

**What uses the monthly allowance:** voice, chat, AI insights and AI food lookup. A live voice session is only charged once it produces a result.

---

## Food lookup

1. **Local database.** Matches whole words and close misspellings.
2. **Gemini.** If nothing matches, Gemini returns nutrition per 100 g or 100 ml. The values are range-checked and saved to `foods`, so the next lookup is local. If the food Gemini names is already there, under its name or an alias, that row is used instead.
3. **Zero-nutrition entry.** If both fail, the user can still log it and edit later.

**The rule that causes bugs when missed:** `foods` stores nutrition **per 100 g or 100 ml**. `food_entries` stores values **already scaled to the portion eaten**.

---

## Data

PostgreSQL, queried with plain SQL through `pg`. The files in `backend/prisma/` are historical and not used.

**Changing the schema means editing two places:** add a migration in `backend/migrations/` (production) and update `backend/src/db/schema.ts` (development startup). CI fails if they disagree.

| Group | Tables |
|---|---|
| Account | `users`, `user_profiles`, `push_subscriptions` |
| Logged by the user | `food_entries`, `workouts`, `daily_check_ins`, `weight_entries`, `water_entries`, `cycle_entries`, `goals` |
| Shared catalogs | `foods`, `exercises` (exercises users add are visible to everyone) |
| Derived | `streaks`, `user_daily_stats`, `user_activity_log` |
| AI | `user_embeddings`, `chat_messages`, `chat_summaries`, `ai_insights` |

**Compaction** keeps AI data small. Once it is older than 3 months, or a user passes 10 MB, embeddings are rolled up by month and old chats are summarised. What users logged themselves is never touched.

**Uploads** go straight from the browser to S3 using a signed link that lasts 5 minutes.

**Conventions**

- Dates are local calendar days, `YYYY-MM-DD`. Never build one from a UTC timestamp.
- Weeks run Sunday to Saturday.
- Weights are kilograms, unless a `weight_entries` row carries its own `unit`.
- Lists must be bounded: never read a user's whole history in a request.

---

## Deployment

**Railway.** Each service has its own config file: `backend/railway.json` and `frontend/railway.json`. Set each service's Root Directory to `/`, because the Docker builds need the root lockfile. Migrations run before each backend deploy. Full steps: [docs/RUNNING-RAILWAY.md](docs/RUNNING-RAILWAY.md).

**Docker.** Build from the repo root:

```bash
docker build -f backend/Dockerfile -t trackvibe-backend .
```

```bash
docker build -f frontend/Dockerfile --build-arg VITE_API_URL=http://localhost:3000 -t trackvibe-frontend .
```

**Health checks:** `GET /health` says the process is up. `GET /ready` also checks the database, and Redis if configured.

**Native builds** go through EAS (`mobile/eas.json`). **AWS** is a documented target, not what runs today: [docs/architecture-target-aws.md](docs/architecture-target-aws.md).

---

## Known gaps

- **The default Gemini models are retired.** [Google's list](https://aistudio.google.com/docs/deprecations) shows all three past their shutdown dates:
  - **Semantic search** uses `text-embedding-004`, shut down on 14 January 2026. Failed embedding writes are only logged as warnings.
  - **Live voice** defaults to `gemini-2.0-flash-live-001`, shut down on 9 December 2025. The web app falls back to recording and uploading. A newer model alone won't fix it: the [Live API](https://aistudio.google.com/docs/live-api/capabilities) takes raw PCM audio, and the web app streams webm.
  - **Everything else** defaults to `gemini-2.5-flash`, shut down on 1 December 2026. Google sends those requests to `gemini-3.5-flash-lite`.
- **Compaction never rolls up search vectors.** `compactEmbeddings` in `backend/src/services/compaction.ts` fails on a date format every time, so old rows in `user_embeddings` are kept.
- **The root `docker-compose.yml` doesn't build.** It uses `./backend` and `./frontend` as build contexts, but both Dockerfiles need the repo root. Use the commands under [Deployment](#deployment).
- **The barcode endpoint only knows local foods.** The web app falls back to calling Open Food Facts itself. The native app has no scanner.
- **There is no payment provider.** The Lemon Squeezy code is still there but switched off.

Open pull requests and owner tasks are tracked in [docs/HANDOFF.md](docs/HANDOFF.md).

---

## Documentation

| Document | Covers |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Project rules, and which standard to read for which task |
| [agent-os/standards/](agent-os/standards/) | Engineering standards |
| [docs/README.md](docs/README.md) | Index of everything in `docs/` |
| [docs/RUNNING.md](docs/RUNNING.md) | Running locally, on Railway, on AWS |
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | Branches, tags and promotion |
| [docs/bounded-contexts.md](docs/bounded-contexts.md) | Domain boundaries and event types |
| [backend/README.md](backend/README.md) | Backend in depth |
| [frontend/README.md](frontend/README.md) | Web client in depth |
| [mobile/README.md](mobile/README.md) | Native client setup and builds |
| [backend/mcp-server/README.md](backend/mcp-server/README.md) | MCP server |

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
