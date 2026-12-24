import { useEffect, useState } from "react";
import { API_BASE_URL, isConfigured } from "../lib/apiBaseUrl.js";
import { getToken } from "../lib/api.js";

// Backend URL used to poll /health during Render cold starts.
// Single source of truth: VITE_API_BASE_URL || VITE_API_URL.
// No hardcoded placeholder fallback — if nothing is configured we
// degrade gracefully instead of hitting a fake Render URL.
const BACKEND_URL = API_BASE_URL;

export type WakeStatus = "checking" | "waking" | "ready" | "error";

// Module-level ready cache so the overlay never re-shows within the same app
// session once /health has returned 200 (even if a route remounts/re-creates
// this hook).
let backendReadyCache = false;

export function useBackendWake() {
  const token = getToken();
  const isVerifyRoute = window.location.pathname.endsWith("/verify-email");
  // Only wake/poll the backend when there is an auth token (authenticated user)
  // or we are on the email-verify route (token may not exist yet). Logged-out
  // visitors must render PublicPreview immediately with ZERO backend requests
  // (/health, /auth/me, /api/quota).
  const shouldWake = Boolean(token) || isVerifyRoute;

  const [status, setStatus] = useState<WakeStatus>(() => (backendReadyCache ? "ready" : shouldWake ? "checking" : "ready"));
  const [progress, setProgress] = useState(() => (backendReadyCache ? 100 : shouldWake ? 1 : 100));
  // Grace delay: do not paint the overlay UI for the first 250ms so a warm
  // backend never flashes the spinner/progress bar on frame 1. The page
  // background stays solid #050b14 during this window.
  const [overlayVisible, setOverlayVisible] = useState(false);

  useEffect(() => {
    // Never re-poll once /health succeeded in this session.
    if (backendReadyCache) {
      setStatus("ready");
      setProgress(100);
      setOverlayVisible(true);
      return undefined;
    }

    // No token and not on verify route: skip polling entirely. Mark ready
    // immediately so the app mounts without any backend request. Do NOT cache
    // as ready — if a token appears later (login), we must actually poll.
    if (!shouldWake) {
      setStatus("ready");
      setProgress(100);
      setOverlayVisible(true);
      return undefined;
    }

    // If no backend URL is configured, skip polling entirely and mark ready
    // immediately so the app still mounts without a fake URL.
    if (!isConfigured()) {
      setStatus("ready");
      setProgress(100);
      backendReadyCache = true;
      setOverlayVisible(true);
      return undefined;
    }

    let cancelled = false;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    let checkTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 3000;
    let failedOnce = false;

    // Slowly advance the bar (1–99) while we wait so the UX feels alive.
    const advance = () => {
      setProgress((p) => (p < 95 ? Math.min(95, p + Math.floor(Math.random() * 4) + 1) : p));
    };

    const check = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/health`, { cache: "no-store" });
        if (!res.ok) throw new Error(`health ${res.status}`);
        if (cancelled) return;
        setProgress(100);
        setStatus("ready");
        backendReadyCache = true; // cache success at module scope
        setOverlayVisible(true);
        if (tickTimer) clearInterval(tickTimer);
        if (checkTimer) clearInterval(checkTimer);
        return;
      } catch {
        // Backend asleep or unreachable — keep retrying with exponential backoff.
        if (cancelled) return;
        // Stay in "checking" during the first probe; switch to "waking" only
        // after the first failure so a warm backend never flashes "waking".
        if (!failedOnce) {
          failedOnce = true;
          setStatus("waking");
        }
        if (checkTimer) clearInterval(checkTimer);
        backoffMs = Math.min(backoffMs * 2, 30000);
        checkTimer = setInterval(check, backoffMs);
      }
    };

    // Paint the overlay only after the grace delay has elapsed.
    const graceTimer = setTimeout(() => {
      if (!cancelled) setOverlayVisible(true);
    }, 250);

    setStatus("checking");
    setProgress(1);
    tickTimer = setInterval(advance, 1000);
    check(); // immediate first probe
    checkTimer = setInterval(check, backoffMs);

    return () => {
      cancelled = true;
      clearTimeout(graceTimer);
      if (tickTimer) clearInterval(tickTimer);
      if (checkTimer) clearInterval(checkTimer);
    };
  }, [shouldWake]);

  return { status, progress, overlayVisible };
}
