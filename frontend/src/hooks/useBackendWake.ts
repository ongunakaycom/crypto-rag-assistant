import { useEffect, useState } from "react";

// Backend URL used to poll /health during Render cold starts.
// Prefers VITE_BACKEND_URL, falls back to VITE_API_URL, then the Render default.
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  import.meta.env.VITE_API_URL ||
  "https://your-backend.onrender.com";

export type WakeStatus = "checking" | "waking" | "ready" | "error";

export function useBackendWake() {
  const [status, setStatus] = useState<WakeStatus>("checking");
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    let cancelled = false;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    let checkTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 3000;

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
        if (tickTimer) clearInterval(tickTimer);
        if (checkTimer) clearInterval(checkTimer);
        return;
      } catch {
        // Backend asleep or unreachable — keep retrying with exponential backoff.
        if (cancelled) return;
        setStatus("waking");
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
