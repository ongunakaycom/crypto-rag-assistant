# Crypto RAG Assistant

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Backend: Flask](https://img.shields.io/badge/Backend-Flask-blue?logo=flask)](https://flask.palletsprojects.com/)
[![Frontend: React](https://img.shields.io/badge/Frontend-React-61DAFB?logo=react)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite)](https://vitejs.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Required-4EA94B?logo=mongodb)](https://www.mongodb.com/)
[![CoinGecko](https://img.shields.io/badge/CoinGecko%20%2F%20Kraken-Live%20Data-34495E?logo=coingecko)](https://www.coingecko.com/)

🔗 **Live Demo:** [frontend-5vw5.vercel.app](https://frontend-5vw5.vercel.app) · **API:** [crypto-rag-assistant-backend.onrender.com](https://crypto-rag-assistant-backend.onrender.com)

An AI-powered **crypto research terminal** — ask up to **3 questions per day** (free tier) and get answers grounded in live **multi-cryptocurrency** market data (BTC, ETH, SOL, AVAX, XRP…), with retrievable RAG source nodes and a **Crypto Matrix** terminal UI. Access is **strictly gated behind MongoDB-authenticated accounts** — anonymous users receive `HTTP 401`.

> ⚠ Not financial advice. Answers are AI-generated from live market indicators.

---

## Features

- **RAG-grounded multi-crypto chat** — detects all cryptocurrencies in your query (BTC, ETH, SOL, AVAX, XRP, ADA, DOGE, DOT…) and injects live market data + computed technical indicators (RSI, volatility, support/resistance) per coin into every prompt before the LLM answers. Market data comes from **CoinGecko** when an API key is set, and automatically falls back to **Kraken** then **Coinbase** (keyless) when CoinGecko rate-limits cloud IPs.
- **Verified MongoDB Auth Gate** — anonymous users receive `HTTP 401`; unverified accounts receive `HTTP 403` and cannot access quota or chat. Signup validates address syntax, blocks common disposable domains, checks mail routing, and sends a 24-hour single-use verification link through the Gmail API.
- **Daily 3-question quota (free tier)** — enforced *server-side* before any LLM provider call. `HTTP 429` when exhausted, with a live `RESET IN HH:MM:SS` countdown in the UI. Quota resets daily at **00:00 UTC**, persisted durably in MongoDB.
- **Crypto Matrix UI** — phosphor-green terminal interface with an animated cryptographic matrix rain, quota energy cells `[ QUOTA: 3/3 BLOCKS ]`, expandable `[SRC_01 // DOC_REF]` citation nodes, and a streaming status line.
- **Auth-gated chat** — Login / Register wall blocks all chat until a verified MongoDB account authenticates. Logout returns to the auth gate.

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["frontend/ — Vite + React (Vercel)"]
        UI[Matrix Terminal UI]
    end

    subgraph Backend["backend/ — Flask (Render)"]
        AUTH[AuthService<br/>MongoDB sessions]
        Q[QuotaService<br/>3 questions / day]
        CS[CryptoService<br/>market data + indicators]
        AI[LLM provider<br/>Google Gemini]
        DB[(MongoDB<br/>required)]
    end

    CG[CoinGecko API]
    KR[Kraken / Coinbase<br/>keyless fallback]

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

## Monorepo layout

```text
crypto-rag-assistant/
├── backend/                  # Flask API (Render)
│   ├── app.py                # API + CryptoService + QuotaService + AuthService
│   ├── requirements.txt
│   ├── Procfile              # gunicorn entry for Render
│   └── .env.example
└── frontend/                 # Vite + React SPA (Vercel)
    ├── src/
    │   ├── App.jsx           # terminal shell, quota state
    │   ├── components/       # MatrixRain, ChatWindow, Message, ChatInput
    │   ├── lib/              # api client, constants
    │   └── styles/theme.css  # Crypto Matrix design tokens
    ├── index.html
    └── .env.example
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
- The public repo contains **no** hardcoded API keys or tokens.
- Rate limiting protects the paid LLM provider from abuse on the free tier.
- Signup is limited to five attempts per IP per ten minutes; verification links expire after 24 hours and can be resent once per minute.
- Successful verification sends an administrator notification. Notification delivery failures are logged and do not undo verification.

## License

See [LICENSE](LICENSE).
