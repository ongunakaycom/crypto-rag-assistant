import { useCallback, useEffect, useState } from 'react';
import MatrixRain from './components/MatrixRain.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import ChatInput from './components/ChatInput.jsx';
import { fetchQuota, sendChatMessage } from './lib/api.js';

let msgCounter = 0;
const nextId = () => `m-${Date.now()}-${msgCounter++}`;

export default function App() {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [quota, setQuota] = useState(null);
  const [backendOnline, setBackendOnline] = useState(null); // null = unknown

  const locked = quota ? quota.remaining <= 0 && !quota.bypass : false;

  // Initial quota handshake (also tells us the backend is reachable)
  useEffect(() => {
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
    return () => {
      active = false;
    };
  }, []);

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
  }, [inputText, isSending, locked]);

  const headerChip = locked
    ? 'QUOTA LOCKED'
    : backendOnline === false
      ? 'NODE OFFLINE'
      : 'NODE ONLINE';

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
            <span className="sub">MATRIX TERMINAL v1.0</span>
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
