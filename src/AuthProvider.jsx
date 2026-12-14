import { useCallback, useEffect, useMemo, useState } from "react";
import { TOKEN_KEY, api, getToken, setToken } from "./api";
import { AuthContext } from "./auth-context";

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  // Restore the session if a token is already stored.
  useEffect(() => {
    if (!getToken()) return;
    api
      .get("/me")
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  // Every tab shares one stored login. When another tab logs in as someone else or logs out,
  // switch this tab too, so it never shows one person's notifications under another person's name.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== null && e.key !== TOKEN_KEY) return;
      if (!getToken()) {
        setUser(null);
        return;
      }
      api
        .get("/me")
        .then(setUser)
        .catch(() => setUser(null));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.post("/auth/login", { email, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async ({ name, studentId, email, password }) => {
    const data = await api.post("/auth/register", { name, studentId, email, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  // Re-read the account after something on the server changed it.
  const refresh = useCallback(async () => {
    setUser(await api.get("/me"));
  }, []);

  // Use an account the server just sent back, and a new token when it gave one.
  const updateAccount = useCallback((account, token) => {
    if (token) setToken(token);
    setUser(account);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, refresh, updateAccount, logout }),
    [user, loading, login, register, refresh, updateAccount, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
