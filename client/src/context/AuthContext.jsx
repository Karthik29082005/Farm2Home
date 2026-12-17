import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getCurrentUser,
  login,
  logout,
  refreshSession,
  register,
  updateProfile,
} from "../services/authService.js";

const AuthContext = createContext(null);

function isUnauthorized(error) {
  return error.response?.status === 401;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ status: "loading", user: null, error: null });
  const restoreStarted = useRef(false);

  const restoreSession = useCallback(async () => {
    setSession({ status: "loading", user: null, error: null });
    try {
      const user = await getCurrentUser();
      setSession({ status: "authenticated", user, error: null });
      return;
    } catch (error) {
      if (!isUnauthorized(error)) {
        setSession({ status: "error", user: null, error });
        return;
      }
    }

    try {
      const user = await refreshSession();
      setSession({ status: "authenticated", user, error: null });
    } catch (error) {
      if (isUnauthorized(error)) {
        setSession({ status: "anonymous", user: null, error: null });
      } else {
        setSession({ status: "error", user: null, error });
      }
    }
  }, []);

  useEffect(() => {
    if (restoreStarted.current) return;
    restoreStarted.current = true;
    void restoreSession();
  }, [restoreSession]);

  const signIn = useCallback(async (credentials) => {
    const user = await login(credentials);
    setSession({ status: "authenticated", user, error: null });
    return user;
  }, []);

  const signUp = useCallback(async (fields) => {
    const user = await register(fields);
    setSession({ status: "authenticated", user, error: null });
    return user;
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    setSession({ status: "anonymous", user: null, error: null });
  }, []);

  const saveProfile = useCallback(async (fields) => {
    const user = await updateProfile(fields);
    setSession({ status: "authenticated", user, error: null });
    return user;
  }, []);

  const value = useMemo(
    () => ({
      ...session,
      isAuthenticated: session.status === "authenticated",
      restoreSession,
      signIn,
      signUp,
      signOut,
      saveProfile,
    }),
    [restoreSession, saveProfile, session, signIn, signOut, signUp],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
