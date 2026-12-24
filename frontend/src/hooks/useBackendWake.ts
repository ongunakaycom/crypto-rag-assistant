import { useEffect, useState } from "react";
import { API_BASE_URL, isConfigured } from "../lib/apiBaseUrl.js";
import { getToken } from "../lib/api.js";

// Backend URL used to poll /health during Render cold starts.
// Single source of truth: VITE_API_BASE_URL || VITE_API_URL.
const BACKEND_URL = API_BASE_URL;

export type WakeStatus = "checking" | "waking" | "ready" | "error";

export interface WakeState {
  status: WakeStatus;
  progress: number; // 1-99 while waking, 100 when ready
}

export interface WakeApi {
  state: WakeState;
  status: WakeState["status"];
  progress: number;
  overlayVisible: boolean;
  /** True once /health has returned 200 OK. */
  isReady: boolean;
  /** Start a silent, non-blocking background /health pre-warm (no UI, no flash). */
  prewarmBackend: () => void;
  /** Immediate /health re-ping (called when the auth modal opens or submits). */
  wakeNow: () => void;
}

// -----------------------------------------------------------------------------
// Module-level shared store so every hook instance sees the same wake state
// (e.g. App overlay + AuthModal inline status) without duplicate /health polls.
// -----------------------------------------------------------------------------
let storeState: WakeState = { status: "ready", progress: 100 };
const listeners = new Set<(state: WakeState) => void>();

let backendReadyCache = false; // /health succeeded this session
let prewarming = false;        // a prewarm probe is already in flight
let backoffMs = 2000;
let checkTimer: ReturnType<typeof setInterval> | null = null;
let cancelled = false;
let failedOnce = false;

const notify = () => {
  const snapshot = storeState;
  listeners.forEach((fn) => fn(snapshot));
};

const setState = (partial: Partial<WakeState>) => {
  storeState = { ...storeState, ...partial };
  notify();
};

const clearPoll = () => {
  if (checkTimer) {
    clearInterval(checkTimer);
    checkTimer = null;
  }
};

// Single /health probe. On 200 -> ready and stop polling. Otherwise retry with
// exponential backoff, staying in "waking" until the backend responds.
const probe = async () => {
  try {
    const res = await fetch(`${BACKEND_URL}/health`, { cache: "no-store" });
    if (!res.ok) throw new Error(`health ${res.status}`);
    if (cancelled) return;
    backendReadyCache = true;
    clearPoll();
    setState({ status: "ready", progress: 100 });
    return;
  } catch {
    if (cancelled) return;
    if (!failedOnce) {
      failedOnce = true;
      setState({ status: "waking" });
    }
    backoffMs = Math.min(backoffMs * 2, 30000);
    clearPoll();
    checkTimer = setInterval(probe, backoffMs);
  }
};

/** Kick off the silent background pre-warm. Safe to call multiple times. */
export const prewarmBackend = () => {
  if (backendReadyCache) {
    setState({ status: "ready", progress: 100 });
    return;
  }
  if (!isConfigured()) {
    setState({ status: "ready", progress: 100 });
    backendReadyCache = true;
    return;
  }
  if (prewarming) return;
  prewarming = true;
  cancelled = false;
  failedOnce = false;
  backoffMs = 2000;
  setState({ status: "checking", progress: 1 });
  void probe();
};

/** Immediate re-ping (modal open / submit). Resets backoff. */
export const wakeNow = () => {
  if (backendReadyCache) return;
  failedOnce = false;
  backoffMs = 2000;
  setState({ status: "checking", progress: 1 });
  void probe();
};

export function useBackendWake(): WakeApi {
  const token = getToken();
  const isVerifyRoute = typeof window !== "undefined" && window.location.pathname.endsWith("/verify-email");
  // Only keep polling/waking for authenticated users (or the verify route).
  // Logged-out visitors still get a silent one-shot prewarm via the hook mount
  // effect below, but never an overlay and never block PublicPreview.
  const shouldWake = Boolean(token) || isVerifyRoute;

  // Re-render whenever the shared wake state changes so the overlay (App) and
  // the inline status bar (AuthModal) stay in sync without duplicate polls.
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    // Silent background pre-warm on mount for every visitor (zero UI, zero flash).
    prewarmBackend();

    const onChange = () => forceUpdate((n) => n + 1);
    listeners.add(onChange);
    onChange();

    return () => {
      listeners.delete(onChange);
    };
  }, []);

  // Derived overlay visibility:
  // - Authenticated users (or verify route): show overlay while waking, after a
  //   250ms grace so warm refreshes never flash.
  // - Logged-out visitors: NEVER show the overlay; PublicPreview mounts frame 1.
  const [overlayVisible, setOverlayVisible] = useState(false);
  useEffect(() => {
    if (!shouldWake) {
      setOverlayVisible(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setOverlayVisible(storeState.status !== "ready");
    }, 250);
    return () => clearTimeout(timer);
  }, [shouldWake, storeState.status]);

  const isReady = storeState.status === "ready";

  return {
    state: storeState,
    status: storeState.status,
    progress: storeState.progress,
    overlayVisible,
    isReady,
    prewarmBackend,
    wakeNow,
  };
}
