/**
 * Full-page backend cold-start overlay.
 *
 * Mounted once at App root (outside route switches) with inline styles only,
 * so Tailwind purge/CSS-build issues can't break it and route remounts can't
 * flicker or reset progress.
 */
export default function BackendWakeOverlay(props) {
  const { status, progress, overlayVisible } = props || {};
  const wakeStatus = status || "checking";
  const wakeProgress = progress || 1;

  // Grace delay: paint nothing during the first 250ms so a warm backend
  // never flashes the spinner/progress bar. The page stays solid #050b14.
  if (!overlayVisible) return null;
  if (wakeStatus === "ready") return null;

  // Clamp to 1–99 until /health returns 200; snap to 100% only when ready
  // (overlay hidden then).
  const barWidth = Math.min(Math.max(wakeProgress, 1), 99);

  const overlayStyle = {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    padding: "24px 16px",
    background: "#050B14",
    color: "#E6F7FF",
    fontFamily:
      '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    textAlign: "center",
  };

  const spinnerStyle = { width: 56, height: 56, flexShrink: 0 };

  const labelStyle = {
    color: "#00E5FF",
    fontSize: "0.88rem",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    lineHeight: 1.4,
    margin: 0,
  };

  const pctStyle = {
    color: "#7dd3fc",
    fontVariantNumeric: "tabular-nums",
    margin: 0,
  };

  const trackStyle = {
    width: "min(400px, 86vw)",
    height: 8,
    borderRadius: "999px",
    background: "rgba(0, 229, 255, 0.10)",
    border: "1px solid rgba(0, 229, 255, 0.35)",
    overflow: "hidden",
    boxShadow: "inset 0 0 12px rgba(0, 229, 255, 0.08)",
  };

  const barStyle = {
    width: `${barWidth}%`,
    height: "100%",
    borderRadius: "999px",
    background: "linear-gradient(90deg, #0066FF, #00E5FF)",
    boxShadow: "0 0 16px rgba(0, 229, 255, 0.65)",
    transition: "width 0.6s ease",
  };

  return (
    <div style={overlayStyle} role="status" aria-live="polite" data-wake-status={wakeStatus}>
      <svg style={spinnerStyle} viewBox="0 0 56 56" role="img" aria-label="Loading">
        <circle cx={28} cy={28} r={22} fill="none" stroke="rgba(0, 229, 255, 0.18)" strokeWidth={4} />
        <circle
          cx={28}
          cy={28}
          r={22}
          fill="none"
          stroke="#00E5FF"
          strokeWidth={4}
          strokeLinecap="round"
          strokeDasharray="34 104"
          style={{ transform: "rotate(-90deg)", transformOrigin: "28px 28px" }}
        >
          <animateTransform
            attributeName="transform"
            attributeType="XML"
            type="rotate"
            from="0 28 28"
            to="360 28 28"
            dur="0.9s"
            repeatCount="indefinite"
          />
        </circle>
      </svg>
      <p style={labelStyle}>Checking backend — server is waking up!</p>
      <span style={pctStyle}>{barWidth}%</span>
      <div style={trackStyle} aria-hidden="true">
        <div
          style={barStyle}
          role="progressbar"
          aria-valuenow={barWidth}
          aria-valuemin={1}
          aria-valuemax={99}
        />
      </div>
    </div>
  );
}
