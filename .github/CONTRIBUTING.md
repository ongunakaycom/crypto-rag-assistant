# Contributing

`main` is protected by the `protect-main-integrity` ruleset. **Direct pushes to `main` are blocked — all changes must go through a Pull Request.**

## Workflow

1. **Create a feature branch** from up-to-date `main`:
   - `feat/<short-description>` — new features
   - `fix/<short-description>` — bug fixes
   - `docs/<short-description>` — documentation and README updates
   - `chore/<short-description>` — maintenance, dependencies, CI
2. **Commit clearly** — small, focused commits with imperative messages.
3. **Open a Pull Request** against `main` and describe what changed and why.
4. **Pass required checks** before merging:
   - `ci.yml`: `backend-check` (byte-compile) and `frontend-build` (Vite production build)
   - `security.yml`: `pip-audit`, `npm audit --audit-level=high`, and the in-repo security scan
   - CodeQL must remain at 0 open alerts
5. **Squash-merge** the Pull Request.
6. **Delete the feature branch** after merge.

## Rules

- **Do not loosen exact dependency pins** (e.g. `Flask==3.1.3`, `Werkzeug==3.1.9`) without a documented justification and passing audits.
- **Never commit secrets, API keys, or `.env` files** — only `.env.example` belongs in the repository. Keep credentials in environment variables or local ignored `.env` files.
- Validate untrusted input in linear time; avoid ambiguous or nested regex quantifiers (`py/polynomial-redos`).
- Run backend tests (`pytest`) and the frontend production build locally before opening a PR.
- Never dismiss security alerts without a commit reference and justification.
