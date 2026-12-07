import { useCallback, useEffect, useRef, useState } from 'react';
import MatrixRain from './components/MatrixRain.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import ChatInput from './components/ChatInput.jsx';
import { fetchQuota, sendChatMessage, getToken, setToken, clearAuth, getMe, signup, login, logout, resendVerification, verifyEmail } from './lib/api.js';

let msgCounter = 0;
const nextId = () => `m-${Date.now()}-${msgCounter++}`;

// ---------------------------------------------------------------------------
// Auth form — Matrix themed Login / Register gate
// ---------------------------------------------------------------------------
const AuthForm = ({ mode, onAuth, onModeChange, onPending }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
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
    <div className="auth-overlay" aria-hidden="false" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <div className="auth-card">
        <div className="auth-header">
          <div className="matrix-logo">CRYPTO_RAG<span className="caret">_</span></div>
          <h2 id="auth-title">{isRegister ? 'TERMINAL REGISTER' : 'TERMINAL LOGIN'}</h2>
          <p className="auth-sub">{isRegister ? 'Create your verified account to access the node.' : 'Access denied. Authenticate to proceed.'}</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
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

export default function App() {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [quota, setQuota] = useState(null);
  const [backendOnline, setBackendOnline] = useState(null); // null = unknown
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState(null); // 'login' | 'register' | null
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [resendMessage, setResendMessage] = useState('');
  const [verifyState, setVerifyState] = useState(null);
  const verificationStarted = useRef(false);

  useEffect(() => {
    if (!window.location.pathname.endsWith('/verify-email')) return;
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setVerifyState('Verification token is missing. Open the complete link from your email.');
      return;
    }
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    let active = true;
    verifyEmail(token).then((result) => {
      if (!active) return;
      setVerifyState(result.success ? 'success' : (result.error || 'Verification link is invalid or expired.'));
      window.history.replaceState({}, '', '/verify-email');
    }).catch(() => active && setVerifyState('Unable to verify right now. Please try again.'));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => setResendSeconds((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const startPending = useCallback((email) => {
    clearAuth();
    setUser(null);
    setPendingEmail(email);
    setResendSeconds(60);
    setResendMessage('');
  }, []);

  const handleResend = useCallback(async () => {
    if (!pendingEmail || resendSeconds > 0) return;
    try {
      const result = await resendVerification(pendingEmail);
      setResendMessage(result.success ? 'Verification link sent. Check your inbox.' : (result.error || 'Could not send link.'));
      if (result.success) setResendSeconds(60);
    } catch { setResendMessage('Network error. Please try again.'); }
  }, [pendingEmail, resendSeconds]);

  if (verifyState) {
    return <><MatrixRain /><div className="matrix-grid" aria-hidden="true" /><div className="auth-overlay"><div className="auth-card"><div className="auth-header"><div className="matrix-logo">CRYPTO_RAG<span className="caret">_</span></div><h2>{verifyState === 'success' ? '[ IDENTITY VERIFIED // ACCESS GRANTED ]' : 'VERIFICATION FAILED'}</h2><p className="auth-sub">{verifyState === 'success' ? 'Your identity is verified. You can now sign in.' : verifyState}</p></div><button className="auth-btn" onClick={() => { window.history.replaceState({}, '', '/'); setVerifyState(null); setAuthMode('login'); }}>GO TO LOGIN</button></div></div></>;
  }

  const locked = quota ? quota.remaining <= 0 && !quota.bypass : false;

  // -------------------------------------------------------------------------
  // Boot: check for existing token and verify with backend
  // -------------------------------------------------------------------------
  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const token = getToken();
      if (!token) {
        setAuthLoading(false);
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
        if (active) setAuthLoading(false);
      }

      // Also fetch quota to know backend is reachable
      try {
        const q = await fetchQuota();
        if (active && q) {
          setQuota(q);
          setBackendOnline(true);
        } else if (active) {
          setBackendOnline(false);
        }
      } catch {
        if (active) setBackendOnline(false);
      }
    };

    bootstrap();
    return () => { active = false; };
  }, []);

  // -------------------------------------------------------------------------
  // Handle successful login / register
  // -------------------------------------------------------------------------
  const handleAuth = useCallback((userData) => {
    if (!userData) return;
    setUser(userData);
    setAuthMode(null);
  }, []);

  const handleLogout = useCallback(async () => {
    await logout();
    setUser(null);
    setMessages([]);
    setInputText('');
    setQuota(null);
    setAuthMode('login');
  }, []);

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
  }, [inputText, isSending, locked, user]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const headerChip = locked
    ? 'QUOTA LOCKED'
    : backendOnline === false
      ? 'NODE OFFLINE'
      : 'NODE ONLINE';

  // Not authenticated yet — show Matrix login/register gate
  if (!user && authLoading === false) {
    return (
      <>
        <MatrixRain />
        <div className="matrix-grid" aria-hidden="true" />
        {pendingEmail ? <><div className="auth-overlay"><div className="auth-card"><div className="auth-header"><div className="matrix-logo">CRYPTO_RAG<span className="caret">_</span></div><h2>CHECK YOUR INBOX TO VERIFY IDENTITY</h2><p className="auth-sub">Verification link sent to {pendingEmail}</p></div>{resendMessage && <div className="auth-sub">{resendMessage}</div>}<button className="auth-btn" disabled={resendSeconds > 0} onClick={handleResend}>RESEND VERIFICATION LINK{resendSeconds > 0 ? ` (${resendSeconds}s)` : ''}</button><div className="auth-toggle"><button className="auth-link" onClick={() => { setPendingEmail(''); setAuthMode('login'); }}>BACK TO LOGIN</button></div></div></div></> : <AuthForm mode={authMode || 'login'} onAuth={handleAuth} onModeChange={setAuthMode} onPending={startPending} />}
      </>
    );
  }

  // Still booting — show minimal Matrix splash
  if (authLoading) {
    return (
      <>
        <MatrixRain />
        <div className="matrix-grid" aria-hidden="true" />
        <div className="auth-overlay">
          <div className="auth-card">
            <div className="auth-header">
              <div className="matrix-logo">CRYPTO_RAG<span className="caret">_</span></div>
              <h2>BOOTING NODE…</h2>
              <p className="auth-sub">Verifying credentials, establishing Matrix link.</p>
            </div>
            <div className="auth-field"><label>STATUS</label><div className="auth-spinner">/// INIT ///</div></div>
          </div>
        </div>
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
            <span className="title">
              CRYPTO_RAG<span className="caret">_</span>
            </span>
            <span className="sub">MATRIX TERMINAL v2.0 — AUTH GATED</span>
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
    </>
  );
}
