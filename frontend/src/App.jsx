import { useCallback, useEffect, useRef, useState } from 'react';
import MatrixRain from './components/MatrixRain.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import ChatInput from './components/ChatInput.jsx';
import BackendWakeOverlay from './components/BackendWakeOverlay.jsx';
import Footer from './components/Footer.jsx';
import BrandLogo from './components/BrandLogo.jsx';
import { useBackendWake, wakeNow } from './hooks/useBackendWake.ts';
import { fetchQuota, sendChatMessage, getToken, setToken, clearAuth, getMe, signup, login, logout, resendVerification, verifyEmail, googleLogin } from './lib/api.js';

let msgCounter = 0;
const nextId = () => `m-${Date.now()}-${msgCounter++}`;

const PublicPreview = ({ onLogin, onRegister }) => (
  <div className="public-preview">
    <header className="preview-topbar">
      <BrandLogo className="matrix-logo" size={30} />
      <span className="preview-topbar-label">CRYPTO SIGNALS CHANNEL</span>
      <div className="preview-topbar-actions">
        <span className="preview-live"><i /> LIVE MARKET CONTEXT</span>
        <button type="button" className="preview-cta ghost" onClick={onLogin}>LOGIN</button>
        <button type="button" className="preview-cta" onClick={onRegister}>REGISTER</button>
      </div>
    </header>

    <main className="preview-layout">
      <section className="preview-copy">
        <div className="preview-kicker"><i /> MARKET INTELLIGENCE, MADE CLEAR</div>
        <h1>Understand the market.<br /><span>See the context.</span></h1>
        <p>Real-time market telemetry, 5-gate order-flow filtering, and ML-validated trade setups — built to cut out the noise. Ask about BTC, ETH, SOL, and other crypto markets with live indicators and source-linked AI breakdowns.</p>
        <div className="preview-highlights">
          <span>5-Gate Order-Flow Filtering</span>
          <span>Whale &amp; Sweep Detection</span>
          <span>Real-Time Entry / TP / SL</span>
          <span>ML-Validated Setups</span>
        </div>

        {/* Live channel & telemetry card (no pricing, no sales) */}
        <div className="preview-vip-card">
          <div className="preview-vip-row">
            <div className="preview-vip-badge">LIVE CHANNEL &amp; TELEMETRY</div>
          </div>
          <h3 className="preview-vip-title">Instant Ticker &amp; Setup Breakdown</h3>
          <p className="preview-vip-desc">Track historical setups, RSI/volatility regimes, 5-gate order-flow sweeps, and full technical context for BTC, ETH, SOL, and major pairs.</p>
          <ul className="preview-vip-list">
            <li><span className="preview-vip-tick">▸</span> Live Whale &amp; Institutional Liquidity Sweep Detection</li>
            <li><span className="preview-vip-tick">▸</span> Real-Time Market Structure, Momentum &amp; Key Levels</li>
            <li><span className="preview-vip-tick">▸</span> Source-Linked AI Research &amp; Order-Flow Context</li>
          </ul>
          <div className="preview-vip-sub">
            <a href="https://t.me/BitcoinSignalsChannel" target="_blank" rel="noopener noreferrer" className="preview-vip-link">Join Official Telegram Channel →</a>
          </div>
        </div>
      </section>

      <section className="preview-terminal" aria-label="Example conversation">
        <div className="preview-terminal-head"><span>RESEARCH SESSION</span><span>EXAMPLE</span></div>
        <div className="preview-question">What should I watch when researching Bitcoin?</div>
        <div className="preview-answer">
          <span className="preview-answer-label">CRYPTO SIGNALS // MARKET BRIEF</span>
          <p>BTC structure holds above key intraday support while 5-gate order-flow telemetry tracks institutional liquidity sweeps and momentum divergence. Combine RSI regime, realized volatility, and nearby invalidation levels (Entry / TP / SL) before executing any setup.</p>
          <div className="preview-answer-tags"><span>BTC · ETH · SOL</span><span>5-GATE ORDER FLOW</span><span>WHALE SWEEPS</span><span>ML VALIDATOR</span><span>SOURCES</span></div>
        </div>
        {/* Locked-access CTA bar — replaces the removed guest composer */}
        <div className="preview-cta-bar">
          <div className="preview-cta-kicker">AUTHENTICATED TERMINAL ACCESS</div>
          <div className="preview-cta-actions">
            <button type="button" className="preview-cta ghost" onClick={onLogin}>LOGIN</button>
            <button type="button" className="preview-cta" onClick={onRegister}>REGISTER</button>
            <a href="https://t.me/BitcoinSignalsChannel" target="_blank" rel="noopener noreferrer" className="preview-cta-link">TELEGRAM CHANNEL ↗</a>
          </div>
        </div>
      </section>
    </main>
  </div>
);

// ---------------------------------------------------------------------------
// Auth form — Matrix themed Login / Register gate
// ---------------------------------------------------------------------------
const AuthForm = ({ mode, onAuth, onModeChange, onPending, onClose }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [gisReady, setGISReady] = useState(false);
  const googleButtonRef = useRef(null);
  const googleConfigured = Boolean(
    import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
  );

  // Shared wake state — shows an inline status bar while the backend is
  // cold-starting, without blocking the modal or PublicPreview.
  const { status: wakeStatus, progress: wakeProgress } = useBackendWake();
  const waking = wakeStatus === 'checking' || wakeStatus === 'waking';

  const handleGoogleCredential = async (credential) => {
    setError(null);
    setLoading(true);
    try {
      // Guard: never POST an empty/missing credential to the backend.
      if (!credential || typeof credential !== 'string' || !credential.trim()) {
        setError('Google kimlik jetarı alınamadı. Lütfen tekrar deneyin.');
        return;
      }
      wakeNow();
      const data = await googleLogin(credential.trim());
      if (data.success && data.token) {
        setToken(data.token);
        onAuth(data.user);
      } else {
        setError(data.error || 'Google sign-in failed.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Load Google Identity Services on demand (only when the auth modal opens
  // and a Google client ID is configured).
  useEffect(() => {
    if (!googleConfigured) return;
    if (gisReady || document.getElementById('google-gis-script')) return;
    const script = document.createElement('script');
    script.id = 'google-gis-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      setGISReady(!!(window.google && window.google.accounts && window.google.accounts.id));
    };
    script.onerror = () => {
      setError('Google Identity Services could not be loaded — use email credentials instead.');
    };
    document.head.appendChild(script);
  }, [gisReady, googleConfigured]);

  // Render the native Google button once GIS is ready and configured.
  useEffect(() => {
    if (!googleConfigured || !gisReady || !googleButtonRef.current) return;
    google.accounts.id.initialize({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      callback: (response) => {
        // GIS passes a CredentialResponse object; extract the ID token JWT
        // before calling the backend. Never POST an empty/missing credential.
        const credential =
          response && typeof response === 'object' ? response.credential : response;
        handleGoogleCredential(credential);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      context: 'signin',
    });
    const container = googleButtonRef.current;
    // GIS renderButton ignores CSS width: '100%' and only accepts a numeric
    // pixel width (200–400), so measure the container and clamp it before
    // rendering. Clearing innerHTML first prevents duplicate stacked iframes
    // when switching between Login and Register modes.
    const btnWidth = Math.min(Math.max(container.offsetWidth || 360, 240), 400);
    container.replaceChildren();
    google.accounts.id.renderButton(container, {
      theme: 'filled_black',
      size: 'large',
      shape: 'rectangular',
      text: 'continue_with',
      width: btnWidth,
      logo_alignment: 'left',
    });
    return () => {
      container.replaceChildren();
    };
  }, [gisReady, googleConfigured]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      wakeNow();
      if (mode === 'login') {
        const data = await login(email, password);
        if (data.error === 'EMAIL_NOT_VERIFIED') {
          onPending(email);
        } else if (data.success && data.token) {
          setToken(data.token);
          onAuth(data.user);
        } else {
          setError(data.error || 'Login failed.');
        }
      } else {
        const data = await signup(email, password, name);
        if (data.success) {
          onPending(data.email || email);
        } else {
          setError(data.error || 'Registration failed.');
        }
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <div
      className="auth-overlay"
      aria-hidden="false"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      onClick={(e) => { if (onClose && e.target === e.currentTarget) onClose(); }}
    >
      <div className="auth-card">
        {onClose && <button type="button" className="auth-close" aria-label="Close" onClick={onClose}>✕</button>}
        <div className="auth-header">
          <BrandLogo className="matrix-logo" size={30} />
          <h2 id="auth-title">{isRegister ? 'TERMINAL REGISTER' : 'TERMINAL LOGIN'}</h2>
          <p className="auth-sub">{isRegister ? 'Create your verified account to access the research terminal.' : 'Sign in to continue to the crypto research terminal.'}</p>
        </div>

        <div className="auth-access-note">
          <span>ACCOUNT REQUIRED</span>
          Sign in or create an account to ask questions. No personal API key is needed.
        </div>

        {/* Inline wake status bar — visible only while backend is cold-starting. */}
        {waking && (
          <div className="auth-wake-bar" role="status" aria-live="polite">
            <span className="auth-wake-label">Checking backend — server is waking up…</span>
            <div className="auth-wake-track">
              <div
                className="auth-wake-fill"
                style={{ width: `${Math.min(Math.max(wakeProgress, 1), 99)}%` }}
              />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {/* Continue with Google — native GIS button (filled_black, large, rectangular). */}
          {googleConfigured ? (
            <div className="auth-google-section" ref={googleButtonRef} />
          ) : (
            <div className="auth-google-disabled">
              Google sign-in not configured — please use email credentials below.
            </div>
          )}
          <div className="auth-divider">// OR EMAIL CREDENTIALS //</div>

          {isRegister && (
            <div className="auth-field">
              <label>USER ID (NAME)</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Satoshi_Nakamoto"
                autoComplete="name"
                required
              />
            </div>
          )}
          <div className="auth-field">
            <label>EMAIL</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@matrix.io"
              autoComplete="email"
              required
            />
          </div>
          <div className="auth-field">
            <label>PASSWORD</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="auth-btn" disabled={loading}>
            {loading ? 'VERIFYING…' : isRegister ? 'REGISTER & SEND LINK' : 'LOGIN & ACCESS'}
          </button>

          <div className="auth-toggle">
            {isRegister ? 'Already have credentials? ' : 'No account yet? '}
            <button
              type="button"
              className="auth-link"
              onClick={() => onModeChange(isRegister ? 'login' : 'register')}
            >
              {isRegister ? 'LOGIN' : 'REGISTER'}
            </button>
          </div>
        </form>

        <div className="auth-footer">
          ANONYMOUS ACCESS DENIED // 401 // VERIFIED ACCOUNTS ONLY
        </div>
      </div>
    </div>
  );
};

function AppContent({
  user,
  authMode,
  pendingEmail,
  resendSeconds,
  resendMessage,
  handleAuth,
  handleLogout,
  startPending,
  handleResend,
  onLogin,
  onRegister,
  setPendingEmail,
  setAuthMode,
  setUser,
}) {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [quota, setQuota] = useState(null);
  const [backendOnline, setBackendOnline] = useState(null); // null = unknown
  const isVerifyRoute = window.location.pathname.endsWith('/verify-email');
  const [verifyState, setVerifyState] = useState(() => isVerifyRoute ? { status: 'loading' } : null);
  const verificationToken = useRef(new URLSearchParams(window.location.search).get('token'));
  const verificationRequest = useRef(null);

  const runVerification = useCallback((token) => {
    if (!token) {
      setVerifyState({ status: 'error', message: 'This link is incomplete. Open the full verification link from your email.' });
      window.history.replaceState({}, '', '/verify-email');
      return;
    }

    setVerifyState({ status: 'loading' });
    const request = verificationRequest.current || (verificationRequest.current = verifyEmail(token));
    request.then((result) => {
      const retryable = !result.status || result.status >= 500 || result.error?.toLowerCase().includes('connection');
      setVerifyState(result.success
        ? { status: 'success' }
        : retryable
          ? { status: 'error', retryable: true, message: 'We could not reach the verification service. Check your connection and try again.' }
          : { status: 'error', retryable: false, message: 'This link is invalid or has expired. Request a new verification email and open the new link.' });
      window.history.replaceState({}, '', '/verify-email');
    }).catch(() => {
      setVerifyState({ status: 'error', retryable: true, message: 'We could not reach the verification service. Check your connection and try again.' });
      window.history.replaceState({}, '', '/verify-email');
    });
  }, []);

  useEffect(() => {
    if (isVerifyRoute) runVerification(verificationToken.current);
  }, [isVerifyRoute, runVerification]);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => setResendSeconds((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const locked = quota ? quota.remaining <= 0 && !quota.bypass : false;

  // -------------------------------------------------------------------------
  // Initial quota handshake (also tells us the backend is reachable)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchQuota().then((q) => {
      if (!active) return;
      if (q) {
        setQuota(q);
        setBackendOnline(true);
      } else {
        setBackendOnline(false);
      }
    });
    return () => { active = false; };
  }, [user]);

  // -------------------------------------------------------------------------
  const handleSubmit = useCallback(async () => {
    const text = inputText.trim();
    if (!text || isSending || locked) return;

    setInputText('');
    setMessages((prev) => [...prev, { id: nextId(), sender: 'user', text, timestamp: Date.now() }]);
    setIsSending(true);

    try {
      const result = await sendChatMessage(text);
      if (result.ok) {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), sender: 'bot', text: result.reply, sources: result.sources, timestamp: Date.now() },
        ]);
        setBackendOnline(true);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), sender: 'bot', text: `⚠ ${result.error}`, sources: [], timestamp: Date.now() },
        ]);
        if (result.status === 'quota') setBackendOnline(true);
        if (result.status === 'auth') {
          setUser(null);
          setAuthMode('login');
        }
      }
      if (result.quota) setQuota(result.quota);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), sender: 'bot', text: '⚠ Unexpected error. Please try again.', sources: [], timestamp: Date.now() },
      ]);
    } finally {
      setIsSending(false);
    }
  }, [inputText, isSending, locked, user, setUser, setAuthMode]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const headerChip = locked
    ? 'QUOTA LOCKED'
    : backendOnline === true
      ? 'NODE ONLINE'
      : 'NODE OFFLINE';

  if (isVerifyRoute) {
    const isSuccess = verifyState?.status === 'success';
    const isLoading = !verifyState || verifyState.status === 'loading';
    return (
      <>
        <MatrixRain />
        <div className="matrix-grid" aria-hidden="true" />
        <div className="auth-overlay">
          <section className="auth-card verification-card" role="status" aria-live="polite">
            <div className={`verification-icon${isLoading ? ' is-loading' : isSuccess ? ' is-success' : ' is-error'}`} aria-hidden="true">{isLoading ? '…' : isSuccess ? '✓' : '!'}</div>
            <div className="auth-header">
              <BrandLogo className="matrix-logo" size={30} />
              <h1>{isLoading ? 'Verifying your email' : isSuccess ? 'Email verified' : 'We could not verify your email'}</h1>
              <p className="auth-sub">
                {isLoading
                  ? 'Please wait while we confirm your email address. This usually takes a few seconds.'
                  : isSuccess
                    ? 'Your email address is confirmed. You can now sign in with your email and password.'
                    : verifyState?.message || 'Something went wrong while confirming your email.'}
              </p>
            </div>
            {isLoading
              ? <div className="verification-progress" aria-label="Verification in progress"><span /></div>
              : <>
                  {!isSuccess && verifyState?.retryable && <button className="auth-btn secondary-auth-btn" onClick={() => { verificationRequest.current = null; runVerification(verificationToken.current); }}>TRY AGAIN</button>}
                  <button className="auth-btn" onClick={() => { window.history.replaceState({}, '', '/'); setVerifyState(null); setAuthMode('login'); }}>
                    {isSuccess ? 'CONTINUE TO SIGN IN' : 'GO TO SIGN IN'}
                  </button>
                </>}
          </section>
        </div>
      </>
    );
  }

  // Not signed in — public landing with expanded marketing copy and locked-access CTA.
  if (!user) {
    return (
      <>
        <MatrixRain />
        <div className="matrix-grid" aria-hidden="true" />
        <PublicPreview
          onLogin={onLogin}
          onRegister={onRegister}
        />
        {pendingEmail && (
          <div className="auth-overlay">
            <div className="auth-card">
              <div className="auth-header">
                <BrandLogo className="matrix-logo" size={30} />
                <h2>CHECK YOUR INBOX TO VERIFY IDENTITY</h2>
                <p className="auth-sub">Verification link sent to {pendingEmail}</p>
              </div>
              {resendMessage && <div className="auth-sub">{resendMessage}</div>}
              <button className="auth-btn" disabled={resendSeconds > 0} onClick={handleResend}>
                RESEND VERIFICATION LINK{resendSeconds > 0 ? ` (${resendSeconds}s)` : ''}
              </button>
              <div className="auth-toggle">
                <button className="auth-link" onClick={() => { setPendingEmail(''); setAuthMode('login'); }}>
                  BACK TO LOGIN
                </button>
              </div>
            </div>
          </div>
        )}
        {authMode && (
          <AuthForm
            mode={authMode}
            onAuth={handleAuth}
            onModeChange={setAuthMode}
            onPending={startPending}
            onClose={() => setAuthMode(null)}
          />
        )}
        <Footer />
      </>
    );
  }

  // Authenticated — main terminal
  return (
    <>
      <MatrixRain />
      <div className="matrix-grid" aria-hidden="true" />

      <div className="terminal" style={{ position: 'relative', zIndex: 1 }}>
        <header className="terminal-header">
          <div className="brand">
            <BrandLogo className="title" size={28} />
            <span className="sub">CRYPTO SIGNALS CHANNEL</span>
          </div>
          <div className="auth-info">
            <span className="user-badge" title={user?.email}>
              {user?.name || user?.email}
            </span>
            <button className="logout-btn" onClick={handleLogout}>LOGOUT</button>
          </div>
          <span className={`status-chip${locked || backendOnline === false ? ' warn' : ''}`}>
            {headerChip}
          </span>
        </header>

        <ChatWindow
          messages={messages}
          isSending={isSending}
          onExamplePrompt={(text) => setInputText(text)}
        />

        <ChatInput
          quota={quota}
          locked={locked}
          isSending={isSending}
          inputText={inputText}
          setInputText={setInputText}
          onSubmit={handleSubmit}
        />
      </div>
      <Footer />
    </>
  );
}

export default function App() {
  const { status: wakeStatus, progress: wakeProgress, overlayVisible, wakeNow } = useBackendWake();
  const wakeReady = wakeStatus === 'ready';

  // Auth session + user, resolved once at boot.
  const [user, setUser] = useState(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [authMode, setAuthMode] = useState(null); // 'login' | 'register' | null
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  // -------------------------------------------------------------------------
  // Boot: check for existing token and verify with backend.
  // Runs IN PARALLEL with the backend wake check — not after it — so there is
  // only a single visual transition from blank/boot to the final screen.
  // -------------------------------------------------------------------------
  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const token = getToken();
      if (!token) {
        // No token — no boot splash, resolve immediately so PublicPreview
        // paints on the very first mount frame after wake is ready.
        if (active) setAuthResolved(true);
        return;
      }

      try {
        const data = await getMe();
        if (active && data.success && data.user) {
          setUser(data.user);
        } else {
          if (active && data.error === 'EMAIL_NOT_VERIFIED') {
            setPendingEmail(data.email || '');
            setResendSeconds(0);
          }
          clearAuth();
        }
      } catch {
        clearAuth();
      } finally {
        if (active) setAuthResolved(true);
      }
    };

    bootstrap();
    return () => { active = false; };
  }, []);

  // Re-ping backend wake the moment the auth modal opens so a cold-starting
  // backend never blocks email or Google sign-in (inline wake bar shows state).
  useEffect(() => {
    if (authMode) wakeNow();
  }, [authMode, wakeNow]);

  const handleAuth = useCallback((userData) => {
    if (!userData) return;
    setUser(userData);
    setAuthMode(null);
  }, []);

  const handleLogout = useCallback(async () => {
    await logout();
    setUser(null);
    setAuthMode(null);
  }, [logout]);

  const startPending = useCallback((email) => {
    clearAuth();
    setUser(null);
    setPendingEmail(email);
    setResendSeconds(60);
    setResendMessage('');
  }, [clearAuth]);

  const handleResend = useCallback(async () => {
    if (!pendingEmail || resendSeconds > 0) return;
    try {
      const result = await resendVerification(pendingEmail);
      setResendMessage(result.success ? 'Verification link sent. Check your inbox.' : (result.error || 'Could not send link.'));
      if (result.success) setResendSeconds(60);
    } catch { setResendMessage('Network error. Please try again.'); }
  }, [pendingEmail, resendSeconds, resendVerification]);

  // Single gate: backend wake AND auth session must both be ready before any
  // route content mounts. No display: none, no mounted-but-hidden subtree.
  const appReady = wakeReady && authResolved;

  return (
    <>
      <BackendWakeOverlay status={wakeStatus} progress={wakeProgress} overlayVisible={overlayVisible} />
      {appReady ? (
        <AppContent
          user={user}
          authMode={authMode}
          pendingEmail={pendingEmail}
          resendSeconds={resendSeconds}
          resendMessage={resendMessage}
          handleAuth={handleAuth}
          handleLogout={handleLogout}
          startPending={startPending}
          handleResend={handleResend}
          onLogin={() => setAuthMode('login')}
          onRegister={() => setAuthMode('register')}
          setPendingEmail={setPendingEmail}
          setAuthMode={setAuthMode}
          setUser={setUser}
        />
      ) : null}
    </>
  );
}
