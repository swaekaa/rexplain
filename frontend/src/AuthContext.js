/**
 * AuthContext.js
 * --------------
 * Manages authentication state for the entire app.
 *
 * Token strategy: in-memory only (NOT localStorage).
 * - Token is stored in React state (survives re-renders, lost on full page refresh).
 * - On mount, reads token from URL (?token=...) if Google just redirected back.
 * - On mount (and token change), calls /auth/me to validate and load user.
 * - Provides: user, loading, isAuthenticated, token, login(), logout()
 */
import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";

const API_URL =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL)
    ? import.meta.env.VITE_API_URL
    : (process.env.REACT_APP_API_URL || "http://127.0.0.1:8000");

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState(null);
  const initializedRef = useRef(false);

  const fetchMe = useCallback(async (jwt) => {
    if (!jwt) return null;
    try {
      const res = await axios.get(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${jwt}` },
        timeout: 30000,
      });
      return res.data;
    } catch (err) {
      console.warn("[auth] /auth/me failed:", err?.response?.status || err?.message);
      return null;
    }
  }, []);

  // On mount: check URL for token (Google OAuth redirect) or restore from sessionStorage
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    (async () => {
      setLoading(true);

      // 1. Check URL for token from Google OAuth redirect
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get("token");
      const authError = params.get("auth_error");

      // Clean the URL regardless
      if (urlToken || authError) {
        const clean = window.location.pathname;
        window.history.replaceState({}, "", clean);
      }

      if (authError) {
        console.warn("[auth] OAuth error:", authError);
        const friendlyMap = {
          db_error: "Sign in failed: backend database is unavailable (check DATABASE_URL on Render).",
          token_exchange_failed: "Sign in failed while exchanging Google authorization code (check GOOGLE_REDIRECT_URI).",
          access_denied: "Google sign-in was cancelled.",
        };
        setAuthError(friendlyMap[authError] || `Sign in error: ${authError}`);
        setLoading(false);
        return;
      }

      // 2. Use URL token if present, otherwise try sessionStorage fallback
      let jwt = urlToken;
      if (!jwt) {
        try { jwt = sessionStorage.getItem("rexplain_token"); } catch { }
      }

      if (jwt) {
        const me = await fetchMe(jwt);
        if (me) {
          setToken(jwt);
          setUser(me);
          // Persist in sessionStorage so refresh works within same browser tab/session
          try { sessionStorage.setItem("rexplain_token", jwt); } catch { }
        } else {
          // Token invalid or /auth/me blocked (e.g. CORS / backend down)
          if (urlToken) {
            setAuthError("Signed in with Google, but failed to load profile from backend (/auth/me).");
          }
          try { sessionStorage.removeItem("rexplain_token"); } catch { }
        }
      }

      // Proactively warm backend (e.g. Render free tier) while user browses page
      axios.get(`${API_URL}/health`, { timeout: 45000 }).catch(() => {});

      setLoading(false);
    })();
  }, [fetchMe]);

  const login = useCallback(async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      // Wait for sleeping backend to wake via AJAX before top-level navigation
      // so Render doesn't show its black "SERVICE WAKING UP" screen.
      await axios.get(`${API_URL}/health`, { timeout: 65000 });
    } catch {
      // Proceed to OAuth redirect even if ping errors
    }
    window.location.href = `${API_URL}/auth/google`;
  }, [signingIn]);

  const logout = useCallback(async () => {
    try {
      if (token) {
        await axios.post(`${API_URL}/auth/logout`, {}, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch { }
    setToken(null);
    setUser(null);
    try { sessionStorage.removeItem("rexplain_token"); } catch { }
  }, [token]);

  const value = {
    user,
    token,
    loading,
    signingIn,
    authError,
    clearAuthError: () => setAuthError(null),
    isAuthenticated: !!user,
    login,
    logout,
    apiUrl: API_URL,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

// Helper: axios instance with auth header injected
export function useAuthAxios() {
  const { token } = useAuth();
  return useCallback((config = {}) => {
    return axios({
      ...config,
      headers: {
        ...(config.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  }, [token]);
}
