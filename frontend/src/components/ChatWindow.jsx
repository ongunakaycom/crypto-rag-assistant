import { useEffect, useRef } from 'react';
import Message from './Message.jsx';
import { EXAMPLE_PROMPTS, STATUS_STEPS } from '../lib/constants.js';

const ChatWindow = ({ messages, isSending, onExamplePrompt }) => {
  const endRef = useRef(null);
  const stepRef = useRef(0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  // Cycle the terminal status lines while a response streams in
  useEffect(() => {
    if (!isSending) return undefined;
    const el = endRef.current?.parentElement?.querySelector('.status-line-text');
    const timer = setInterval(() => {
      stepRef.current = (stepRef.current + 1) % STATUS_STEPS.length;
      if (el) el.textContent = STATUS_STEPS[stepRef.current];
    }, 1600);
    return () => clearInterval(timer);
  }, [isSending]);

  const isEmpty = messages.length === 0 && !isSending;

  return (
    <div className="stream">
      {isEmpty && (
        <div className="empty-state">
          <div className="boot-line">
            <span className="ok">[OK]</span> NODE LINKED // MARKET DATA: COINGECKO / KRAKEN / COINBASE // MODEL: GEMINI
          </div>
          <h1>
            Crypto <span className="glow">RAG</span> Assistant
          </h1>
          <p className="tagline">
            An AI research terminal for crypto markets. Ask up to 3 questions per day —
            every answer is grounded in live market data (BTC, ETH, SOL, AVAX, XRP…) with retrievable sources.
          </p>
          <div className="prompt-grid">
            {EXAMPLE_PROMPTS.map((p) => (
              <button
                key={p.tag}
                type="button"
                className="prompt-card"
                onClick={() => onExamplePrompt(p.text)}
              >
                <span className="prompt-tag">[{p.tag}]</span>
                {p.text}
              </button>
            ))}
          </div>
        </div>
      )}

      {messages.map((m) => (
        <Message key={m.id} message={m} />
      ))}

      {isSending && (
        <div className="status-line">
          <span className="spinner" />
          <span className="status-line-text">{STATUS_STEPS[0]}</span>
          <span className="progress-track">
            <span className="progress-bar" />
          </span>
        </div>
      )}

      <div ref={endRef} />
    </div>
  );
};

export default ChatWindow;
