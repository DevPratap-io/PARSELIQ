"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { auth, onSignedOut } from "@/lib/api";
import { disconnectSocket } from "@/lib/socket";
import type { User } from "@/lib/types";

interface AuthValue {
  user: User;
  setUser: (user: User) => void;
  signOut: (opts?: { everywhere?: boolean }) => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthGate>");
  return value;
}

export const useUser = () => useAuth().user;

// The access token lives 15 minutes; renew comfortably before that.
const REFRESH_INTERVAL_MS = 11 * 60 * 1000;

/**
 * Restores the session from the refresh cookie, keeps the in-memory access
 * token fresh, and sends signed-out visitors to /login.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);

  const toLogin = useCallback(() => {
    const next = typeof window === "undefined" ? "" : window.location.pathname + window.location.search;
    router.replace(next && next !== "/dashboard" ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }, [router]);

  useEffect(() => {
    let active = true;
    auth
      .restore()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        toLogin();
      });
    return () => {
      active = false;
    };
  }, [toLogin]);

  // A 401 anywhere that cannot be refreshed means the session is really gone.
  useEffect(() => {
    const unsubscribe = onSignedOut(toLogin);
    return () => {
      unsubscribe();
    };
  }, [toLogin]);

  useEffect(() => {
    if (!user) return;
    const id = setInterval(() => {
      void auth.restore().then(setUser).catch(toLogin);
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [user, toLogin]);

  const signOut = useCallback(
    async ({ everywhere = false } = {}) => {
      disconnectSocket();
      if (everywhere) await auth.logoutEverywhere();
      else await auth.logout();
      router.replace("/login");
    },
    [router],
  );

  const value = useMemo<AuthValue | null>(
    () => (user ? { user, setUser, signOut } : null),
    [user, signOut],
  );

  if (!value) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        {failed ? (
          <p className="text-sm text-ink-muted">Redirecting to sign in…</p>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <span
              aria-hidden
              className="size-6 animate-spin rounded-full border-2 border-line border-t-brand"
            />
            <p className="text-sm text-ink-muted">Opening your workspace…</p>
          </div>
        )}
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
