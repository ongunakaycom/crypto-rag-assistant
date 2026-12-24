# AGENTS.md — Crypto Signals / ML Signal Validator

## Project Overview
Real-time crypto market telemetry and ML-assisted trading signal validator.
- **Frontend:** Static/React SPA hosted on Cloudflare Pages (`https://msv-signal-validator.pages.dev`)
- **Backend:** Python/Flask API hosted on Render (`backend/app.py`, `backend/requirements.txt`)
- **Auth/Billing:** 5-gate order-flow filter, ML analysis, VIP access via `@cryptosignaladminbot`

## Branch & Merge Policy (CRITICAL)
- `main` is protected by `protect-main-integrity` ruleset.
- **Direct pushes to `main` are forbidden.**
- All changes MUST go through a Pull Request (PR).
- Squash merges are standard. Delete feature branches after merge.
- Verify branch status before local merges (`git fetch && git status`).

## Security & Dependency Rules
- Do NOT loosen exact dependency pins (e.g., `Werkzeug==3.1.9` paired with `Flask==3.1.3`).
- Never commit secrets, API keys, or `.env` files.
- CodeQL (`py/polynomial-redos`) and Dependabot must remain at 0 open alerts.
- Validate untrusted input in linear time; avoid ambiguous/nested regex quantifiers.

## Architecture & Key Files
- `backend/app.py` — Flask API, email validation, signal endpoints, ML funnel
- `backend/requirements.txt` — Python dependencies (exact pins)
- `frontend/` — UI, brand assets, SEO/GEO metadata, terminal dashboard
- `.github/workflows/` — CI: `backend-check`, `frontend-build`, dependency audits, CodeQL

## Render Backend Cold-Start UX
- Backend runs on Render free/starter tier and may sleep.
- Frontend MUST handle cold starts gracefully:
  - Show status: **"Checking backend — server is waking up..."**
  - Display progress bar / `1–99%` wake status indicator while polling `/health`.
  - Retry with exponential backoff; never fail silently.

## Brand Guidelines
- Logo: Circular cyan/blue AI-bot telemetry mark (dark navy `#050B14`, cyan `#00E5FF`, electric blue `#0066FF`).
- Tone: Technical, concise, institutional order-flow/telemetry style.
- Official links and non-financial-advice disclaimer must appear in the footer.

## Testing
- Backend: `pytest` (all tests must pass).
- Frontend: production build must succeed.
- Never dismiss security alerts without a commit reference and justification.
