import BrandLogo from "./BrandLogo.jsx";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-col footer-brand">
          <div className="brand-row">
            <BrandLogo size={26} className="brand-logo" />
            <span className="footer-site-name">Crypto Signals</span>
          </div>
          <p className="footer-tagline">
            Real-time market telemetry, 5-gate order-flow filtering, and ML-validated trade setups.
          </p>
        </div>
        <div className="footer-col">
          <h4 className="footer-heading">Official Links</h4>
          <ul className="footer-links">
            <li>
              <a className="footer-link" href="https://msv-signal-validator.pages.dev" target="_blank" rel="noopener noreferrer">Web Terminal</a>
            </li>
            <li>
              <a className="footer-link" href="https://tradingview.com/u/CryptoSignalsChannel/" target="_blank" rel="noopener noreferrer">TradingView</a>
            </li>
            <li>
              <a className="footer-link" href="https://youtube.com/@CryptoSignalsChannel" target="_blank" rel="noopener noreferrer">YouTube</a>
            </li>
            <li>
              <a className="footer-link" href="https://instagram.com/cryptocurrency_signals_channel" target="_blank" rel="noopener noreferrer">Instagram</a>
            </li>
          </ul>
        </div>
        <div className="footer-col footer-contact">
          <h4 className="footer-heading">VIP &amp; Support</h4>
          <p className="footer-line">Founder: <span className="footer-handle">@jackmichel</span></p>
          <p className="footer-line">
            VIP Bot: <a className="footer-link" href="https://t.me/cryptosignaladminbot" target="_blank" rel="noopener noreferrer">@cryptosignaladminbot</a>
          </p>
          <p className="footer-line">VIP Access: $50/mo</p>
        </div>
      </div>
      <div className="footer-note">
        ⚠️ Official reminder: we never DM you first asking for funds. All VIP subscriptions and
        web access codes are handled exclusively through @cryptosignaladminbot. DYOR — not
        financial advice. Trade at your own risk.
      </div>
    </footer>
  );
}
