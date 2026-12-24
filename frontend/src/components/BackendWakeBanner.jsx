import { useBackendWake } from "../hooks/useBackendWake.ts";

export default function BackendWakeBanner(props) {
  const { status, progress } = props || {};
  const wakeStatus = status || "checking";
  const wakeProgress = progress || 1;

  if (wakeStatus === "ready") return null;

  // Clamp to 1–99 until /health returns 200; snap to 100% only when ready (banner hidden then).
  const barWidth = Math.min(Math.max(wakeProgress, 1), 99);

  return (
    <div className="wake-banner" role="status" aria-live="polite">
      <div className="wake-banner-inner">
        <div className="wake-row">
          <span className="wake-label">Checking backend — server is waking up!</span>
          <span className="wake-pct" aria-hidden="true">
            {barWidth}%
          </span>
        </div>
        <div className="wake-track" aria-hidden="true">
          <div
            className="wake-bar"
            role="progressbar"
            aria-valuenow={barWidth}
            aria-valuemin={1}
            aria-valuemax={99}
            style={{ width: barWidth }}
          />
        </div>
      </div>
    </div>
  );
}
