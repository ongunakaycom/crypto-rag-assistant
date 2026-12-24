# Crypto Signals Channel

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Backend: Flask](https://img.shields.io/badge/Backend-Flask-blue?logo=flask)](https://flask.palletsprojects.com/)
[![Frontend: React](https://img.shields.io/badge/Frontend-React-61DAFB?logo=react)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite)](https://vitejs.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Required-4EA94B?logo=mongodb)](https://www.mongodb.com/)
[![CI](https://img.shields.io/badge/CI-Build%20%2B%20Syntax-00A4E4?logo=githubactions)](.github/workflows/ci.yml)
[![Security](https://img.shields.io/badge/Security-CodeQL%20%2B%20Audits-2EA44F?logo=githubactions)](.github/workflows/security.yml)
[![CoinGecko](https://img.shields.io/badge/CoinGecko%20%2F%20Kraken-Live%20Data-34495E?logo=coingecko)](https://www.coingecko.com/)
[![Contributing: PR-only](https://img.shields.io/badge/Contributing-PR--only%20%C2%B7%20main%20protected-00E5FF)](.github/CONTRIBUTING.md)

🔗 **Live Demo:** [frontend-5vw5.vercel.app](https://frontend-5vw5.vercel.app) · **API:** [crypto-rag-assistant-backend.onrender.com](https://crypto-rag-assistant-backend.onrender.com)

Real-time crypto market telemetry, **5-gate order-flow filtering**, institutional liquidity sweep context, and source-linked AI market research for BTC, ETH, SOL and major pairs. Built as an institutional-style terminal UI with no signup wall and no forced redirects.

> ⚠ Not financial advice. Answers are AI-generated from live market indicators.

## Official channels

- **Telegram:** https://t.me/BitcoinSignalsChannel
- **TradingView:** https://tradingview.com/u/CryptoSignalsChannel/
- **YouTube:** https://youtube.com/@CryptoSignalsChannel
- **Instagram:** https://instagram.com/cryptocurrency_signals_channel

No VIP pricing or sales copy is used in the app or documentation.

## Contributing

`main` is protected by the `protect-main-integrity` ruleset — **direct pushes to `main` are blocked**. Every change must go through a Pull Request. Full rule: [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md).

1. **Create a feature branch** from up-to-date `main` (e.g. `feat/...`, `fix/...`, `docs/...`, `chore/...`).
2. **Commit clearly** — small, focused commits with imperative messages.
3. **Open a Pull Request** against `main`.
4. **Pass CI and CodeQL checks** — `backend-check`, `frontend-build`, dependency audits, and the security scan must all be green.
5. **Squash-merge** the PR, then **delete the branch**.

- **Do not loosen exact dependency pins** (e.g. `Flask==3.1.3`, `Werkzeug==3.1.9`) without a documented justification.
- **Never commit secrets, API keys, or `.env` files** — only `.env.example` belongs in the repo.

---

## Visitor journey (Zero-Flash, Auth-Only Terminal)

```text
Land on PublicPreview ──► explore static showcase, zero /api/* calls,
                          zero crypto_rag_session_id before login
        │
        ├─ clicks LOGIN / REGISTER ──► Matrix-styled auth modal (on demand,
        │                               dismissible, never forced)
        │
        ├─ Google one-click ──► GIS ID-token verified at POST /auth/google
        │                      → auto-provisioned & verified immediately
        │
        ├─ email + password ──► POST /auth/signup → 24h single-use
        │                      verification link (Gmail API) → POST /auth/login
        │
        └─ signed in ──► Terminal composer (ChatInput) + /api/quota + /api/chat
                         unlocked: 3 questions/day, RAG sources, live market context
```

### PublicPreview (unauthenticated)

Visitors land instantly on a FOUC-free static `PublicPreview` showcase:
- `position: relative` layout, zero blocking overlays.
- Zero `/api/*` calls are made before login.
- No `crypto_rag_session_id` is generated before authentication.
- A silent background `/health` pre-warm wakes cold Render instances behind the scenes while the preview renders.
- The preview shows an example research session and a locked-access CTA bar (Login / Register / Telegram). There is **no** guest composer and **no** `TRANSMIT` / `ACCESS RESTRICTED` flow.

### Authenticated terminal

After signing in, the full terminal mounts:
- `ChatInput` composer becomes available.
- `/api/quota` and `/api/chat` are strictly gated behind a valid Bearer token.
- Unauthenticated callers receive `HTTP 401`; unverified accounts receive `HTTP 403`.

---

## Dual authentication

### One-click Google Sign-In (Google Identity Services)

The frontend loads the Google Identity Services (GIS) client on demand (`https://accounts.google.com/gsi/client`) when the auth modal opens and a client ID is configured.

1. `Continue with Google` renders via `google.accounts.id.renderButton`.
2. The GIS callback extracts `CredentialResponse.credential` (the ID-token JWT) — never the whole response object — and POSTs it to `POST /auth/google`.
3. The backend verifies the ID token against `GOOGLE_CLIENT_ID` (signature, expiry, audience, issuer, `email_verified`) via `google.oauth2.id_token.verify_oauth2_token`.
4. On success the user is auto-provisioned / upgraded to verified and issued a session token.

Required config:
- `VITE_GOOGLE_CLIENT_ID` on **Vercel** (frontend) — must equal the backend `GOOGLE_CLIENT_ID`.
- `GOOGLE_CLIENT_ID` on **Render** (backend) — set via Render Dashboard.
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` and `Cross-Origin-Embedder-Policy: unsafe-none` in `frontend/vercel.json` so the GIS popup `postMessage` from `accounts.google.com` is not blocked.

### Email & Password + Gmail API verification

- `POST /auth/signup` — validates email syntax, blocks disposable domains, enforces ≥6 character password, rate-limits to 5 attempts/IP/10min.
- Gmail API (`gmail.send` scope, **no SMTP**) sends a 24-hour single-use verification link.
- `POST /auth/verify-email` — consumes the one-use token.
- `POST /auth/resend-verification` — resend link (60-second cooldown).
- `POST /auth/login` — email/password; unverified users get `EMAIL_NOT_VERIFIED` (403).
- `GET /auth/me` — resolve Bearer token to user (403 if unverified, 401 if invalid).
- `POST /auth/logout` — clear session.

---

## Features

- **Public landing, zero signup wall** — the app opens straight onto the Crypto Signals Channel preview with real Login / Register actions in the top bar. Auth is a *choice*, not a roadblock.
- **Auth-only terminal** — the composer, quota, and chat endpoints mount only after authentication; guests never reach `/api/*`.
- **RAG-grounded multi-crypto chat** — detects cryptocurrencies in your query (BTC, ETH, SOL, AVAX, XRP, ADA, DOGE, DOT…) and injects live market data + computed technical indicators (RSI, volatility, support/resistance) per coin before the LLM answers. Market data comes from **CoinGecko** when an API key is set, and falls back to **Kraken** then **Coinbase** (keyless).
- **Daily 3-question quota (free tier)** — enforced *server-side* before any LLM provider call for authenticated users. `HTTP 429` when exhausted. Quota resets daily at **00:00 UTC**, persisted durably in MongoDB.
- **Crypto Matrix UI** — cyan/blue AI-bot telemetry terminal with animated matrix rain, quota energy cells, expandable `[SRC_01 // DOC_REF]` citation nodes, and a streaming status line.
- **Brand:** `GMAIL_FROM_NAME=Crypto Signals Channel` for all transactional email.

---

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["frontend/ — Vite + React (Vercel)"]
        PP[PublicPreview<br/>static showcase, zero API calls]
        UI[Matrix Terminal UI<br/>auth-only composer + chat]
        AM[Auth Modal<br/>Google GIS + email/password]
    end

    subgraph Backend["backend/ — Flask (Render)"]
        AUTH[AuthService<br/>MongoDB users + tokens]
        MAIL[Gmail API<br/>verification links]
        Q[QuotaService<br/>3 questions / day / UTC reset]
        CS[CryptoService<br/>market data + indicators]
        AI[LLM provider<br/>Google Gemini]
        DB[(MongoDB<br/>required)]
    end

    CG[CoinGecko API]
    KR[Kraken / Coinbase<br/>keyless fallback]

    PP -- "silent /health pre-warm" --> Backend
    AM -- "POST /auth/google (GIS JWT)" --> AUTH
    AM -- "POST /auth/signup /login" --> AUTH
    AUTH -- "24h verification link" --> MAIL
    UI -- "POST /api/chat" --> AUTH
    UI -- "GET /api/quota" --> Q
    AUTH -. "HTTP 401 if anonymous" .-> UI
    AUTH -- "verified user" --> Q
    Q -- "quota ok" --> CS
    Q -- "HTTP 429 when 0 left" --> UI
    CS -- "OHLCV + indicators" --> AI
    CS <--> CG
    CS <-. "fallback" .-> KR
    Q <-. "durable counters" .-> DB
    AUTH <-. "users + sessions" .-> DB
```

### Request flow

`frontend` → `POST /api/chat {message, session_id}` → **auth gate** (`HTTP 401` for anonymous / `HTTP 403` for unverified) → **quota check** (never calls the LLM when exhausted) → market data fetch (CoinGecko → Kraken → Coinbase) → indicator computation → LLM completion → response with `sources[]` for citation nodes → `quota{remaining, limit, reset_at}` returned to update the UI cells.

---

## Monorepo layout

```text
crypto-rag-assistant/
├── .github/
│   ├── CONTRIBUTING.md        # branch + PR policy (main protected)
│   ├── dependabot.yml
│   └── workflows/
│       ├── ci.yml             # backend-check + frontend-build on push/PR
│       └── security.yml       # pip-audit, npm audit, secret scan, CodeQL
├── backend/                   # Flask API (Render)
│   ├── app.py                 # API + CryptoService + QuotaService + AuthService
│   ├── tests/                 # pytest suite (email verification + Google auth)
│   ├── requirements.txt       # exact pins (Flask==3.1.3, Werkzeug==3.1.9, …)
│   ├── Procfile               # gunicorn entry for Render
│   └── .env.example           # backend env var documentation
├── frontend/                  # Vite + React SPA (Vercel)
│   ├── public/
│   │   ├── _headers           # COOP/COEP headers for GIS popup postMessage
│   │   ├── logo.jpg
│   │   └── og-logo.png
│   ├── src/
│   │   ├── App.jsx            # PublicPreview, auth modal, terminal shell
│   │   ├── main.jsx           # React entry
│   │   ├── components/
│   │   │   ├── BrandLogo.jsx      # circular cyan/blue AI-bot telemetry mark
│   │   │   ├── BackendWakeOverlay.jsx # inline wake status bar
│   │   │   ├── ChatInput.jsx      # authenticated composer only
│   │   │   ├── ChatWindow.jsx     # message list + empty state
│   │   │   ├── Footer.jsx         # slim brand bar + disclaimer
│   │   │   ├── MatrixRain.jsx     # animated cryptographic matrix rain
│   │   │   └── Message.jsx        # individual chat message
│   │   ├── hooks/
│   │   │   └── useBackendWake.ts  # silent /health pre-warm + wake bar
│   │   ├── lib/
│   │   │   ├── apiBaseUrl.js      # VITE_API_BASE_URL / VITE_API_URL resolver
│   │   │   ├── api.js             # fetch client (auth + chat + quota)
│   │   │   └── constants.js
│   │   ├── styles/
│   │   │   └── theme.css          # design tokens + terminal header layout
│   │   └── img/
│   │       ├── favicon.svg
│   │       ├── logo.svg
│   │       ├── logo.jpg
│   │       └── og-logo.svg
│   ├── index.html             # metadata, canonical, og tags, JSON-LD
│   ├── vercel.json            # rewrites + COOP/COEP headers
│   ├── .env.example           # frontend env var documentation
│   ├── package.json
│   └── vite.config.js
```

---

## The quota system

| Aspect | Behavior |
|---|---|
| Limit | `DAILY_QUESTION_LIMIT` env var (default **3**) |
| Identity | Authenticated user id (strictly authenticated users only) |
| Reset | Daily at **00:00 UTC** |
| Enforcement | Server-side, **before** the LLM provider is called |
| Exhausted | `HTTP 429` with `{ remaining: 0, limit, reset_at }` |
| Inspection | `GET /api/quota` → `{ remaining, used, limit, reset_at }` |
| Persistence | MongoDB `quotas` collection; in-memory fallback without DB |
| Admin bypass | `X-Admin-Key: $ADMIN_BYPASS_KEY` header (optional, testing only) |

---

## API reference

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Health check (status, model, keys present, data freshness) |
| `GET` | `/health` | Health check alias used by the frontend wake pre-warm |
| `GET` | `/api/quota` | Current authenticated user's remaining daily questions |
| `POST` | `/api/chat` | Ask a question — quota-gated, returns `reply` + `sources` + `quota` |
| `POST` | `/chat` | Backward-compatible alias for `/api/chat` |
| `GET` | `/chat/history` | Chat history for a session (MongoDB) |
| `GET` | `/metrics` | Latest computed indicators for a coin (`?coin=bitcoin`) |
| `GET` | `/metrics/all` | Latest computed indicators for all loaded coins |
| `POST` | `/reset` | Clear conversation history for a session |
| `POST` | `/auth/signup` | Register (email validation + 24h single-use Gmail verification link) |
| `POST` | `/auth/login` | Email/password login (403 if email not verified) |
| `POST` | `/auth/logout` | Clear session |
| `POST` | `/auth/google` | Verify a Google Identity Services ID-token JWT; auto-provisions/verifies the user |
| `GET` | `/auth/me` | Resolve Bearer token to user profile (403 if unverified) |
| `POST` | `/auth/verify-email` | Consume a one-use email verification token |
| `POST` | `/auth/resend-verification` | Resend a verification link (60-second cooldown) |
| `PUT` | `/auth/profile` | Update authenticated user name / photoURL |

---

## CI/CD & security pipeline

Two GitHub Actions workflows run on every push and pull request to `main`, plus a **weekly scheduled sweep** (Mondays 06:00 UTC). The security pipeline is **fully self-contained** — it uses only open-source tooling and a scanner written in-house, with **no GitHub Advanced Security, no third-party actions, and no paid add-ons**:

| Workflow | Job | What it does |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | `backend-check` | Installs `requirements.txt` and byte-compiles the whole backend (`compileall`) |
| | `frontend-build` | Installs npm dependencies and runs the Vite production build |
| [`security.yml`](.github/workflows/security.yml) | `backend-dependency-audit` | [`pip-audit`](https://pypa.github.io/pip-audit/) against `requirements.txt` — fails on known CVEs |
| | `frontend-dependency-audit` | `npm audit --audit-level=high` — fails on high/critical npm vulnerabilities |
| | `security-scan` | **Custom in-repo general scanner** (pure bash + grep) — fails on any finding |

### The custom general security scanner

The `security-scan` job is a self-contained bash script embedded directly in the workflow — no external dependencies, nothing to trust but `grep`. It sweeps the entire tracked tree for problem classes including:

1. **Sensitive files in the repo** — tracked `.env`, `.pem`, `.key`, `.p12`, `.pfx`, keystore or `id_rsa` files.
2. **Hardcoded credentials** — Google API keys (`AIza…`), AWS access keys (`AKIA…`), GitHub tokens (`ghp_`/`gho_`/…), AI-provider keys (`sk-…`), Google OAuth client secrets (`GOCSPX-…`), PEM / OpenSSH / PGP private key blocks, Slack tokens, MongoDB URIs with embedded credentials.
3. **Risky Python patterns** — `eval` / `exec`, unsafe deserialization (`pickle.loads`, `yaml.load`), `subprocess` with `shell=True`, requests with `verify=False` (TLS disabled), Flask `debug=True` in production code.
4. **Risky JavaScript/React patterns** — `eval`, XSS sinks (`dangerouslySetInnerHTML`, `innerHTML` assignment), `document.write`.

Any finding fails the build with an inline `::error` annotation pointing at the offending file and reason.

Both workflows run with least-privilege `permissions: contents: read`.

---

## Local development

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                # fill in your keys
python app.py                                       # http://localhost:8080
```

Required backend env vars (documented in `backend/.env.example`):
- `GOOGLE_CLIENT_ID` — Google OAuth2 / GIS client ID (set on Render as an env var; local dev falls back to the gitignored `backend/client_secret_*.json`).
- `MONGO_URI` / `DB_NAME` — required for auth and quota persistence.
- `DAILY_QUESTION_LIMIT=3` — default free-tier daily limit.
- `GOOGLE_API_KEY` / `MODEL_ID` — Gemini provider.
- `COINGECKO_API` — optional CoinGecko demo key.
- `FRONTEND_URL` — CORS allow-list for the Vercel frontend.
- `GMAIL_SENDER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM_NAME=Crypto Signals Channel`, `ADMIN_NOTIFY_EMAIL` — Gmail API verification email.
- `ADMIN_BYPASS_KEY` — optional quota bypass header (testing only).

### Frontend

```bash
cd frontend
npm install
cp .env.example .env                                # VITE_API_URL=http://localhost:8080
npm run dev                                         # http://localhost:5173
```

Required frontend env vars (documented in `frontend/.env.example`):
- `VITE_API_URL` — backend base URL, no trailing slash (e.g. `http://localhost:8080`).
- `VITE_BACKEND_URL` — optional wake URL used by `useBackendWake`; defaults to `VITE_API_URL`.
- `VITE_GOOGLE_CLIENT_ID` — Google GIS client ID (public, not a secret; must match backend `GOOGLE_CLIENT_ID`).

---

## Deployment

### Backend → Render

1. Create a **Web Service** from this repo, root directory `backend`.
2. Environment: **Python 3**, build command `pip install -r requirements.txt`,
   start command `gunicorn app:app --bind 0.0.0.0:$PORT` (see `Procfile`).
3. Add environment variables: `GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY`, `COINGECKO_API` (optional),
   `MONGO_URI` / `DB_NAME` (required for auth), `FRONTEND_URL=https://<your-app>.vercel.app`,
   `DAILY_QUESTION_LIMIT=3`, and the Gmail API vars (`GMAIL_SENDER`, `GMAIL_CLIENT_ID`,
   `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM_NAME=Crypto Signals Channel`,
   `ADMIN_NOTIFY_EMAIL`).
4. **Google OAuth:** Render CLI does not support service env var management — set `GOOGLE_CLIENT_ID`
   via the Render Dashboard. Add your frontend URL to the Google Cloud Console
   **Authorized JavaScript Origins** for the OAuth client.
5. Enable the Gmail API in a Google Cloud project and configure the OAuth audience for your Workspace
   organization. Create a **Web application** OAuth client with `http://localhost:8765/oauth2callback`
   as its authorized redirect URI for the one-time refresh-token setup. Authorize the Workspace sender
   with only the `https://www.googleapis.com/auth/gmail.send` scope. No SMTP connection is used.
6. Render injects `$PORT` automatically — the app binds to it dynamically.

### Frontend → Vercel

1. Create a project from this repo, root directory `frontend`
   (Vite is auto-detected; output dir `dist`).
2. Add environment variables: `VITE_API_URL=https://<your-backend>.onrender.com` and
   `VITE_GOOGLE_CLIENT_ID=139402313513-vd2ad8e4m2umup2ri5gp7s40072h6jam.apps.googleusercontent.com`.
3. Deploy. CORS on the backend allow-lists `localhost:*` and `FRONTEND_URL`.

---

## Security

- All secrets are read from environment variables (`os.getenv` / `import.meta.env`).
- `.env` files are git-ignored; `.env.example` documents every variable.
- `backend/client_secret_*.json` and `frontend/.env` / `.env.local` / `.env.production` are strictly
  git-ignored and enforced by CI secret scanning. Never commit them.
- The public repo contains **no** hardcoded API keys or tokens, and CI enforces it with a custom
  in-repo secret scanner on every push.
- Dependency supply chain is audited continuously: `pip-audit` for the backend, `npm audit` for the frontend.
- Anonymous users cannot reach the chat backend — the terminal composer and `/api/*` endpoints mount
  only after authentication, and the API independently returns `HTTP 401`.
- Rate limiting protects the paid LLM provider from abuse on the free tier.
- Signup is limited to five attempts per IP per ten minutes; verification links expire after 24 hours
  and can be resent once per minute.
- Successful verification sends an administrator notification. Notification delivery failures are logged
  and do not undo verification.

---

## License

See [LICENSE](LICENSE).
