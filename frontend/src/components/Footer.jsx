import BrandLogo from "./BrandLogo.jsx";

const TELEGRAM_URL = "https://t.me/BitcoinSignalsChannel";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        {/* Column 1 — Brand Identity */}
        <div className="footer-col footer-brand">
          <div className="brand-row">
            <BrandLogo size={38} className="brand-logo" />
            <div className="brand-text">
              <span className="brand-title">CRYPTO SIGNALS</span>
              <span className="brand-sub">ML SIGNAL VALIDATOR</span>
            </div>
          </div>
          <p className="footer-description">
            Real-time market telemetry, 5-gate order-flow filtering, and ML-validated trade setups — built to cut out the noise.
          </p>
        </div>

        {/* Column 2 — Official Channels */}
        <div className="footer-col footer-channels">
          <h4 className="footer-heading">OFFICIAL CHANNELS</h4>
          <ul className="footer-links">
            <li>
              <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
                <svg className="footer-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.75 20.25L5.25 15.29a2.26 2.26 0 01-1.06-3.02l.74-1.72-1.72-.74a2.26 2.26 0 01-3.02-1.06L19.46 3.45a2.26 2.26 0 013.02 1.06l-1.72 1.72.74-1.72a2.26 2.26 0 011.06 3.02L17.25 22.5a2.26 2.26 0 01-3.02-1.06z" />
                </svg>
                Telegram Channel
              </a>
            </li>
            <li>
              <a href="https://tradingview.com/u/CryptoSignalsChannel/" target="_blank" rel="noopener noreferrer" className="footer-link">
                <svg className="footer-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12h20l-5-5-3 3-4-4H2z" />
                </svg>
                TradingView
              </a>
            </li>
            <li>
              <a href="https://youtube.com/@CryptoSignalsChannel" target="_blank" rel="noopener noreferrer" className="footer-link">
                <svg className="footer-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="12" x="2" y="6" rx="2" ry="2" />
                  <path d="M8 5.5v11l7-5.5z" />
                </svg>
                YouTube
              </a>
            </li>
            <li>
              <a href="https://instagram.com/cryptocurrency_signals_channel" target="_blank" rel="noopener noreferrer" className="footer-link">
                <svg className="footer-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="16.5" cy="16.5" r="1" />
                </svg>
                Instagram
              </a>
            </li>
          </ul>
        </div>

        {/* Column 3 — Community & Access */}
        <div className="footer-col footer-community">
          <h4 className="footer-heading">COMMUNITY &amp; ACCESS</h4>
          <p className="footer-description">
            All live market setups, announcements, and channel updates are published directly on our official Telegram channel.
          </p>
          <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="footer-cta">
            <svg className="footer-svg-icon footer-svg-icon--cta" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13.75 20.25L5.25 15.29a2.26 2.26 0 01-1.06-3.02l.74-1.72-1.72-.74a2.26 2.26 0 01-3.02-1.06L19.46 3.45a2.26 2.26 0 013.02 1.06l-1.72 1.72.74-1.72a2.26 2.26 0 011.06 3.02L17.25 22.5a2.26 2.26 0 01-3.02-1.06z" />
            </svg>
            JOIN @BITCOINSIGNALSCHANNEL
          </a>
          <p className="footer-founder">
            Web Terminal · <a href="https://msv-signal-validator.pages.dev" target="_blank" rel="noopener noreferrer" className="footer-link">msv-signal-validator.pages.dev</a>
          </p>
        </div>

        {/* Bottom bar — constrained inside the 1120px container */}
        <div className="footer-bottom">
          <span>© Crypto Signals Channel · Market Intelligence &amp; Telemetry</span>
          <span>Security notice: We never DM you first asking for funds · DYOR — Not financial advice.</span>
        </div>
      </div>
    </footer>
  );
}
