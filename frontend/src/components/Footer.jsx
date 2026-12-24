import BrandLogo from "./BrandLogo.jsx";

const TELEGRAM_URL = "https://t.me/BitcoinSignalsChannel";
const TRADINGVIEW_URL = "https://tradingview.com/u/CryptoSignalsChannel/";
const YOUTUBE_URL = "https://youtube.com/@CryptoSignalsChannel";
const INSTAGRAM_URL = "https://instagram.com/cryptocurrency_signals_channel";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-bar">
        <div className="footer-row">
          <div className="footer-brand-row">
            <BrandLogo size={20} />
            <span className="brand-title">CRYPTO SIGNALS</span>
          </div>
          <ul className="footer-links">
            <li>
              <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
                Telegram Channel
              </a>
            </li>
            <li>
              <a href={TRADINGVIEW_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
                TradingView
              </a>
            </li>
            <li>
              <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
                YouTube
              </a>
            </li>
            <li>
              <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
                Instagram
              </a>
            </li>
          </ul>
        </div>
        <hr className="footer-divider" aria-hidden="true" />
        <p className="footer-disclaimer">
          DYOR — Not financial advice.
        </p>
      </div>
    </footer>
  );
}
