// ==========================================================
// API client — Crypto Signals Channel backend
// Base URL comes from the unified API_BASE_URL module
// (VITE_API_BASE_URL || VITE_API_URL), never hardcoded.
// ==========================================================
import { API_URL } from './apiBaseUrl.js';

export const getApiUrl = () => API_URL;

// Token + session identity: persisted per browser, sent with every request so the
// backend can attribute (and rate-limit) questions without auth.
const TOKEN_KEY = 'crypto_rag_token';
const SESSION_KEY = 'crypto_rag_session_id';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export const getSessionId = () => {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    const rand =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(36)).join('')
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

export const clearAuth = () => {
  clearToken();
  localStorage.removeItem(SESSION_KEY);
};

// ----------------------------------------------------------
// Auth headers
// ----------------------------------------------------------
export const authHeaders = () => {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
};

// ----------------------------------------------------------
// GET /api/quota  ->  { remaining, used, limit, reset_at, bypass? }
// ----------------------------------------------------------
export const fetchQuota = async () => {
  // Strictly auth-only: never call the backend (and never generate a
  // crypto_rag_session_id) when there is no auth token.
  if (!getToken()) return null;
  try {
    const res = await fetch(
      `${API_URL}/api/quota?session_id=${encodeURIComponent(getSessionId())}`,
      { headers: authHeaders() }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

// Cold-start timeout for auth endpoints (Render free tier can take 30-50s to wake).
const AUTH_TIMEOUT_MS = 65000;

// POST with a generous cold-start timeout and a normalized { ok, status, ...data } shape.
const postWithTimeout = async (url, body) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, ...data };
  } catch {
    clearTimeout(timeoutId);
    return { ok: false, status: 'error', error: 'Connection error. Check your network.' };
  }
};

// ----------------------------------------------------------
// POST /auth/signup  ->  { success, token, user }
// ----------------------------------------------------------
export const signup = async (email, password, name = '') => {
  return postWithTimeout(`${API_URL}/auth/signup`, { email, password, name });
};

// ----------------------------------------------------------
// POST /auth/login  ->  { success, token, user }
// ----------------------------------------------------------
export const login = async (email, password) => {
  return postWithTimeout(`${API_URL}/auth/login`, { email, password });
};

// ----------------------------------------------------------
// POST /auth/google  ->  { success, token, user }
// Google Identity Services ID token credential.
// ----------------------------------------------------------
export const googleLogin = async (credential) => {
  try {
    return await postWithTimeout(`${API_URL}/auth/google`, { credential });
  } catch {
    return { ok: false, status: 'error', error: 'Connection error. Check your network.' };
  }
};

export const resendVerification = async (email) => {
  try {
    const res = await fetch(`${API_URL}/auth/resend-verification`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return { ...(await res.json().catch(() => ({}))), status: res.status };
  } catch { return { success: false, error: 'Connection error. Check your network.' }; }
};

export const verifyEmail = async (token) => {
  try {
    const res = await fetch(`${API_URL}/auth/verify-email`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return { ...(await res.json().catch(() => ({}))), status: res.status };
  } catch { return { success: false, error: 'Connection error. Check your network.' }; }
};

// ----------------------------------------------------------
// GET /auth/me  ->  { success, user }  (requires Bearer token)
// ----------------------------------------------------------
export const getMe = async () => {
  const res = await fetch(`${API_URL}/auth/me`, { headers: authHeaders() });
  return await res.json();
};

// ----------------------------------------------------------
// POST /auth/logout  ->  { success }
// ----------------------------------------------------------
export const logout = async () => {
  const res = await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: getToken() }),
  });
  clearAuth();
  return await res.json();
};

// ----------------------------------------------------------
// POST /api/chat  ->  { success, reply, sources[], quota{...} }
//                 401 { success:false, error }  -> auth required
//                 429 { success:false, error, quota{...} }
// The backend enforces the daily limit and refuses to call the
// LLM once the quota is exhausted.
// ----------------------------------------------------------
export const sendChatMessage = async (message, { onTimeout } = {}) => {
  if (!message || !message.trim()) {
    return { ok: false, status: 'error', error: 'Message cannot be empty.' };
  }
  // Strictly auth-only: never call the backend (and never generate a
  // crypto_rag_session_id) when there is no auth token.
  if (!getToken()) {
    return { ok: false, status: 'auth', error: 'Authentication required. Please log in or register.' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ message: message.trim(), session_id: getSessionId() }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      return {
        ok: false,
        status: 'auth',
        error: data.error || 'Authentication required. Please log in or register.',
        quota: data.quota || null,
      };
    }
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
