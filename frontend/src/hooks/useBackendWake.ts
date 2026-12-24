import { useEffect, useState } from "react";

// Backend URL used to poll /health during Render cold starts.
// Prefers VITE_BACKEND_URL, falls back to VITE_API_URL, then the Render default.
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  import.meta.env.VITE_API_URL ||
  "https://your-backend.onrender.com";

export type WakeStatus = "checking" | "waking" | "ready" | "error";

// Module-level ready cache so the overlay never re-shows within the same app
// session once /health has returned 200 (even if a route remounts/re-creates
// this hook).
let backendReadyCache = false;

export function useBackendWake() {
  const [status, setStatus] = useState<WakeStatus>(() => (backendReadyCache ? "ready" : "checking"));
  const [progress, setProgress] = useState(() => (backendReadyCache ? 100 : 1));

  useEffect(() => {
    // Never re-poll once /health succeeded in this session.
    if (backendReadyCache) {
      setStatus("ready");
      setProgress(100);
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

    setStatus("checking");
    setProgress(1);
    tickTimer = setInterval(advance, 1000);
    check(); // immediate first probe
    checkTimer = setInterval(check, backoffMs);

    return () => {
      cancelled = true;
      if (tickTimer) clearInterval(tickTimer);
      if (checkTimer) clearInterval(checkTimer);
    };
  }, []);

  return { status, progress };
}
