// ==========================================================
// Unified backend base URL — single source of truth.
//
// Resolved once at module load from Vite env:
//   VITE_API_BASE_URL  (preferred, explicit)
//   VITE_API_URL       (fallback, documented in .env.example)
//
// There is NO hardcoded placeholder fallback (no
// "https://your-backend.onrender.com", no "http://localhost:8080").
// If neither env var is set, the base URL is the empty string and
// callers degrade gracefully instead of hitting a fake URL.
// ==========================================================
const API_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_API_BASE_URL ||
      import.meta.env.VITE_API_URL ||
      ''
    : '') || '';

export { API_BASE_URL };
export const getApiBaseUrl = () => API_BASE_URL;
export const API_URL = API_BASE_URL;

export const isConfigured = () => API_BASE_URL.length > 0;
