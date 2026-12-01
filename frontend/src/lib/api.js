// ==========================================================
// API client — Crypto RAG Assistant backend
// Base URL comes from the environment (VITE_API_URL), never hardcoded.
// ==========================================================
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export const getApiUrl = () => API_URL;

// Session identity: persisted per browser, sent with every request so the
// backend can attribute (and rate-limit) questions without auth.
const SESSION_KEY = 'crypto_rag_session_id';

export const getSessionId = () => {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    const rand =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? Array.from(crypto.getRandomValues(new Uint8Array(8)))
            .map((b) => b.toString(36))
            .join('')
        : Math.random().toString(36).slice(2);
    id = `sess-${Date.now().toString(36)}-${rand}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
};

export const resetSessionId = () => {
  localStorage.removeItem(SESSION_KEY);
  return getSessionId();
};

// ----------------------------------------------------------
// GET /api/quota  ->  { remaining, used, limit, reset_at, bypass? }
// ----------------------------------------------------------
export const fetchQuota = async () => {
  try {
    const res = await fetch(
      `${API_URL}/api/quota?session_id=${encodeURIComponent(getSessionId())}`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

// ----------------------------------------------------------
// POST /api/chat  ->  { success, reply, sources[], quota{...} }
//                 429 { success:false, error, quota{...} }
// The backend enforces the daily limit and refuses to call the
// LLM once the quota is exhausted.
// ----------------------------------------------------------
export const sendChatMessage = async (message, { onTimeout } = {}) => {
  if (!message || !message.trim()) {
    return { ok: false, status: 'error', error: 'Message cannot be empty.' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ message: message.trim(), session_id: getSessionId() }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => ({}));

    if (response.status === 429) {
      return {
        ok: false,
        status: 'quota',
        error: data.error || 'Daily question limit reached.',
        quota: data.quota || null,
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        status: 'error',
        error:
          response.status >= 500
            ? 'Server is not responding right now. Please try again in a few minutes.'
            : `Service error (${response.status}). Please try again.`,
        quota: data.quota || null,
      };
    }
    if (data.reply) {
      return {
        ok: true,
        status: 'ok',
        reply: data.reply,
        sources: Array.isArray(data.sources) ? data.sources : [],
        quota: data.quota || null,
      };
    }
    return { ok: false, status: 'error', error: 'Received an empty response.' };
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      return {
        ok: false,
        status: 'error',
        error: 'Timeout. The service is not responding, please try again.',
      };
    }
    return { ok: false, status: 'error', error: 'Connection error. Check your network.' };
  }
};
