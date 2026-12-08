import { useEffect, useState } from 'react';

// "RESET IN XX:XX:XX" — live countdown to the UTC quota reset.
const useCountdown = (resetAt) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!resetAt) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resetAt]);

  if (!resetAt) return null;
  const diff = Math.max(0, new Date(resetAt).getTime() - now);
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

const ChatInput = ({ quota, locked, isSending, guest, inputText, setInputText, onSubmit }) => {
  const countdown = useCountdown(quota?.reset_at);
  const remaining = quota ? quota.remaining : null;
  const limit = quota ? quota.limit : 3;
  const bypass = quota?.bypass === true;

  const disabled = locked || isSending;

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && inputText.trim()) onSubmit(e);
    }
  };

  return (
    <div className="dock">
      {/* Live quota cells — [ QUOTA: n/3 BLOCKS ] (guests get a status line instead) */}
      <div className="quota-strip">
        {guest ? (
          <>
            <div className="quota-cells" aria-label="Guest session — sign in to ask questions">
              <span>[ GUEST SESSION ]</span>
            </div>
            <span className="quota-guest-note">AUTH REQUIRED TO TRANSMIT</span>
          </>
        ) : (
          <>
            <div className="quota-cells" aria-label={`Quota: ${remaining ?? limit} of ${limit} blocks remaining`}>
              <span>
                [ QUOTA:{' '}
                {bypass
                  ? 'ADMIN BYPASS'
                  : remaining === null
                    ? `${limit}/${limit}`
                    : `${remaining}/${limit}`}{' '}
                BLOCKS ]
              </span>
              {!bypass &&
                Array.from({ length: limit }).map((_, i) => (
                  <span
                    key={i}
                    className={`quota-cell${remaining !== null && i < remaining ? '' : ' empty'}`}
                  />
                ))}
            </div>
            <span>{bypass ? '// UNLIMITED' : `RESET: ${quota?.reset_at ? quota.reset_at.slice(0, 10) : '00:00 UTC'}`}</span>
          </>
        )}
      </div>

      {/* Composer */}
      <form
        className={`composer${locked ? ' locked' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled && inputText.trim()) onSubmit(e);
        }}
      >
        <textarea
          rows={1}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={
            locked
              ? 'Daily quota exhausted — resets at 00:00 UTC'
              : isSending
                ? 'Decrypting response...'
                : guest
                  ? 'Try the terminal — sign in to transmit...'
                  : 'Ask anything about crypto markets...'
          }
        />
        <button type="submit" className="send-btn" disabled={disabled || !inputText.trim()}>
          {isSending ? '···' : 'TRANSMIT'}
        </button>
      </form>

      {/* Quota exhausted — amber countdown panel */}
      {locked && (
        <div className="quota-alert" role="alert">
          <span className="alert-icon">⚠</span>
          <span className="alert-text">
            BLOCK LIMIT REACHED. Your 3 daily questions are used up.
            <br />
            The node stays read-only until the counter resets.
          </span>
          <span className="countdown">
            <span className="countdown-label">RESET IN</span>
            {countdown ?? '--:--:--'}
          </span>
        </div>
      )}

      <div className="hint">
        {guest
          ? 'ENTER TO TRANSMIT // CHAT IS RESERVED FOR AUTHENTICATED USERS — LOG IN OR REGISTER TO ASK QUESTIONS'
          : 'ENTER TO TRANSMIT // SHIFT+ENTER FOR NEWLINE // ANSWERS GROUNDED IN LIVE MARKET DATA (BTC, ETH, SOL, AVAX, XRP...) — NOT FINANCIAL ADVICE'}
      </div>
    </div>
  );
};

export default ChatInput;
