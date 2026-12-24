# Crypto RAG Assistant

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

An AI-powered **crypto research terminal**. Visitors land on a public, explorable **research terminal preview** — no signup wall, no forced redirects. They can browse the interface, read an example research session, and even type into the live composer. The moment a guest tries to **transmit** a question, the terminal explains that chat is **reserved for authenticated users** and offers one-click Login / Register.

Signed-in users get answers grounded in live **multi-cryptocurrency** market data (BTC, ETH, SOL, AVAX, XRP…) with retrievable RAG source nodes and a **Crypto Matrix** terminal UI — up to **3 questions per day** on the free tier, with accounts **verified by email** through the Gmail API.

> ⚠ Not financial advice. Answers are AI-generated from live market indicators.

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

## The visitor journey

```text
Land on the public preview  ──►  explore the terminal, type into the composer
        │
        ├─ guest hits TRANSMIT ──►  ⚠ "ACCESS RESTRICTED — chat is available to
        │                            authenticated users only" + Login / Register
        │
        ├─ clicks LOGIN / REGISTER ──►  Matrix-styled auth modal (on demand,
        │                               dismissible, never forced)
        │
        ├─ registers ──►  24-hour single-use verification link (Gmail API)
        │                 └─ verified ──►  sign in
        │
        └─ signed in ──►  full research terminal: 3 questions/day, RAG sources,
                          quota cells, live market context
```

## Features

- **Public landing, zero signup wall** — the app opens straight onto the Crypto Matrix preview with real Login / Register actions in the top bar. Auth is a *choice*, not a roadblock: the auth modal is dismissible and only appears on demand.
- **Interactive guest preview with a soft auth gate** — guests can type into the actual composer. Submitting shows an amber `ACCESS RESTRICTED` warning (with Login / Register shortcuts) instead of an API call; anonymous traffic can never reach the chat backend.
- **RAG-grounded multi-crypto chat** — detects all cryptocurrencies in your query (BTC, ETH, SOL, AVAX, XRP, ADA, DOGE, DOT…) and injects live market data + computed technical indicators (RSI, volatility, support/resistance) per coin into every prompt before the LLM answers. Market data comes from **CoinGecko** when an API key is set, and automatically falls back to **Kraken** then **Coinbase** (keyless) when CoinGecko rate-limits cloud IPs.
- **Verified MongoDB Auth** — anonymous chat requests receive `HTTP 401`; unverified accounts receive `HTTP 403` and cannot access quota or chat. Signup validates address syntax, blocks common disposable domains, checks mail routing, and sends a 24-hour single-use verification link through the **Gmail API**.
- **Daily 3-question quota (free tier)** — enforced *server-side* before any LLM provider call. `HTTP 429` when exhausted, with a live `RESET IN HH:MM:SS` countdown in the UI. Quota resets daily at **00:00 UTC**, persisted durably in MongoDB.
- **Crypto Matrix UI** — phosphor-green terminal interface with an animated cryptographic matrix rain, quota energy cells `[ QUOTA: 3/3 BLOCKS ]`, expandable `[SRC_01 // DOC_REF]` citation nodes, and a streaming status line.

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["frontend/ — Vite + React (Vercel)"]
        LP[Public Landing<br/>guest preview + warning]
        UI[Matrix Terminal UI]
    end

    subgraph Backend["backend/ — Flask (Render)"]
        AUTH[AuthService<br/>MongoDB sessions]
        MAIL[Gmail API<br/>verification links]
        Q[QuotaService<br/>3 questions / day]
        CS[CryptoService<br/>market data + indicators]
        AI[LLM provider<br/>Google Gemini]
        DB[(MongoDB<br/>required)]
    end

    CG[CoinGecko API]
    KR[Kraken / Coinbase<br/>keyless fallback]

    LP -- "guest TRANSMIT blocked in UI" --> LP
    LP -- "POST /auth/signup" --> AUTH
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
    AI --> CS --> Q --> UI
```

### Request flow

`frontend` → `POST /api/chat {message, session_id}` → **auth gate** (`HTTP 401` for anonymous) → **quota check** (never calls the LLM when exhausted) → market data fetch (CoinGecko → Kraken → Coinbase) → indicator computation → LLM completion → response with `sources[]` for citation nodes → `quota{remaining, limit, reset_at}` returned to update the UI cells.

Guests never reach this flow: the frontend intercepts their transmissions and shows the access warning locally.

## Monorepo layout

```text
crypto-rag-assistant/
├── .github/
│   └── workflows/
│       ├── ci.yml           # build + syntax checks on every push/PR
│       └── security.yml     # CodeQL, dependency audits, secret scan, review
├── backend/                 # Flask API (Render)
│   ├── app.py               # API + CryptoService + QuotaService + AuthService
│   ├── tests/               # pytest suite (email verification)
│   ├── requirements.txt
│   ├── Procfile             # gunicorn entry for Render
│   └── .env.example
└── frontend/                # Vite + React SPA (Vercel)
    ├── src/
    │   ├── App.jsx          # public landing, auth modal, terminal shell, quota state
    │   ├── components/      # MatrixRain, ChatWindow, Message, ChatInput
    │   ├── lib/             # api client, constants
    │   └── styles/theme.css # Crypto Matrix design tokens
    ├── index.html
    └── vercel.json
```

## The quota system

| Aspect | Behavior |
|---|---|
| Limit | `DAILY_QUESTION_LIMIT` env var (default **3**) |
| Identity | Authenticated user id, else `session_id` + IP + user-agent fingerprint |
| Reset | Daily at **00:00 UTC** |
| Enforcement | Server-side, **before** the LLM provider is called |
| Exhausted | `HTTP 429` with `{ remaining: 0, limit, reset_at }` |
| Inspection | `GET /api/quota` → `{ remaining, limit, reset_at }` |
| Persistence | MongoDB `quotas` collection when configured; in-memory fallback |
| Demo bypass | `X-Admin-Key: $ADMIN_BYPASS_KEY` header (optional, testing only) |

## API reference

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Health check (model, keys present, data freshness) |
| `GET` | `/api/quota` | Current client's remaining daily questions |
| `POST` | `/api/chat` | Ask a question — quota-gated, returns `reply` + `sources` + `quota` |
| `GET` | `/metrics` | Latest computed BTC indicators |
| `POST` | `/auth/signup` `/auth/login` `/auth/logout` | MongoDB auth; signup requires email verification |
| `POST` | `/auth/verify-email` | Consume a one-use email verification token |
| `POST` | `/auth/resend-verification` | Resend a verification link (60-second cooldown) |
| `GET` | `/chat/history` | Chat history for a session (MongoDB) |

## CI/CD & security pipeline

Two GitHub Actions workflows run on every push and pull request to `main`, plus a **weekly scheduled sweep** (Mondays 06:00 UTC). The security pipeline is **fully self-contained** — it uses only open-source tooling and a scanner written in-house, with **no GitHub Advanced Security, no third-party actions, and no paid add-ons**:

| Workflow | Job | What it does |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | `backend-check` | Installs `requirements.txt` and byte-compiles the whole backend (`compileall`) |
| | `frontend-build` | Installs npm dependencies and runs the Vite production build |
| [`security.yml`](.github/workflows/security.yml) | `backend-dependency-audit` | [`pip-audit`](https://pypa.github.io/pip-audit/) against `requirements.txt` — fails on known CVEs |
| | `frontend-dependency-audit` | `npm audit --audit-level=high` — fails on high/critical npm vulnerabilities |
| | `security-scan` | **Custom in-repo general scanner** (pure bash + grep, see below) — fails on any finding |

### The custom general security scanner

The `security-scan` job is a self-contained bash script embedded directly in the workflow — no external dependencies, nothing to trust but `grep`. It sweeps the entire tracked tree for four problem classes:

1. **Sensitive files in the repo** — tracked `.env`, `.pem`, `.key`, `.p12`, `.pfx`, keystore or `id_rsa` files.
2. **Hardcoded credentials** — Google API keys (`AIza…`), AWS access keys (`AKIA…`), GitHub tokens (`ghp_`/`gho_`/…), AI-provider keys (`sk-…`), Google OAuth client secrets (`GOCSPX-…`), PEM / OpenSSH / PGP private key blocks, Slack tokens, MongoDB URIs with embedded credentials.
3. **Risky Python patterns** — `eval` / `exec`, unsafe deserialization (`pickle.loads`, `yaml.load`), `subprocess` with `shell=True`, requests with `verify=False` (TLS disabled), Flask `debug=True` in production code.
4. **Risky JavaScript/React patterns** — `eval`, XSS sinks (`dangerouslySetInnerHTML`, `innerHTML` assignment), `document.write`.

Any finding fails the build with an inline `::error` annotation pointing at the offending file and reason.

Both workflows run with least-privilege `permissions: contents: read`.

## Local development

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                # fill in your keys
python app.py                                       # http://localhost:8080
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env                                # VITE_API_URL=http://localhost:8080
npm run dev                                         # http://localhost:5173
```

## Deployment

### Backend → Render

1. Create a **Web Service** from this repo, root directory `backend`.
2. Environment: **Python 3**, build command `pip install -r requirements.txt`,
   start command `gunicorn app:app --bind 0.0.0.0:$PORT` (see `Procfile`).
3. Add environment variables: `GOOGLE_API_KEY`, `COINGECKO_API` (optional),
   `MONGO_URI` / `DB_NAME` (required for auth), `FRONTEND_URL=https://<your-app>.vercel.app`,
   `DAILY_QUESTION_LIMIT=3`.
4. Enable the Gmail API in a Google Cloud project and configure the OAuth audience for your Workspace organization. Create a **Web application** OAuth client with `http://localhost:8765/oauth2callback` as its authorized redirect URI for the one-time refresh-token setup. Authorize the Workspace sender with only the `https://www.googleapis.com/auth/gmail.send` scope. In Render, set `GMAIL_SENDER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM_NAME=Crypto RAG Assistant`, and `ADMIN_NOTIFY_EMAIL=info@ongunakay.com`. Store OAuth secrets only in Render environment settings or local ignored `.env` files. No SMTP connection is used.
5. Render injects `$PORT` automatically — the app binds to it dynamically.

### Frontend → Vercel

1. Create a project from this repo, root directory `frontend`
   (Vite is auto-detected; output dir `dist`).
2. Add environment variable `VITE_API_URL=https://<your-backend>.onrender.com`.
3. Deploy. CORS on the backend allow-lists `localhost:*` and `FRONTEND_URL`.

## Security

- All secrets are read from environment variables (`os.getenv` / `import.meta.env`).
- `.env` files are git-ignored; `.env.example` documents every variable.
- The public repo contains **no** hardcoded API keys or tokens, and CI enforces it with a custom in-repo secret scanner on every push.
- Dependency supply chain is audited continuously: `pip-audit` for the backend, `npm audit` for the frontend.
- Anonymous users cannot reach the chat backend — guest transmissions are blocked in the UI, and the API independently returns `HTTP 401`.
- Rate limiting protects the paid LLM provider from abuse on the free tier.
- Signup is limited to five attempts per IP per ten minutes; verification links expire after 24 hours and can be resent once per minute.
- Successful verification sends an administrator notification. Notification delivery failures are logged and do not undo verification.

## License

See [LICENSE](LICENSE).
