import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

export type AppRole = "boss" | "owner" | "manager" | "repair_master";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  rolesLoading: boolean;
  hasRole: (r: AppRole) => boolean;
  isOwner: boolean;
  isBoss: boolean;
  isManager: boolean;
  isMaster: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | undefined>(undefined);

const AUTH_TIMEOUT_MS = 3000;
const ROLES_TIMEOUT_MS = 3000;
const SESSION_TIMEOUT = Symbol("session-timeout");

function hasAuthCallbackParams(): boolean {
  if (typeof window === "undefined") return false;
  const value = `${window.location.search}${window.location.hash}`;
  return /(?:[?&#](?:code|access_token|refresh_token)=)/.test(value);
}

function hasStoredSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith("sb-") && key.endsWith("-auth-token")) return true;
    }
  } catch (e) {
    console.warn("[auth] local session storage is unavailable", e);
  }
  return false;
}

function clearStoredSessionHints(): void {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith("sb-") && key.endsWith("-auth-token")) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch (e) {
    console.warn("[auth] failed to clear stale local session", e);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(() => hasStoredSessionHint() || hasAuthCallbackParams());
  const [rolesLoading, setRolesLoading] = useState(false);
  const lastSessionIdRef = useRef<string | null>(null);

  const loadRoles = async (uid: string | undefined): Promise<AppRole[]> => {
    if (!uid) return [];
    const rolesTimeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), ROLES_TIMEOUT_MS),
    );
    try {
      const rolesRequest = supabase.from("user_roles").select("role").eq("user_id", uid);
      const result = await Promise.race([rolesRequest, rolesTimeout]);
      if (result === null) {
        console.warn("[auth] roles load timed out");
        return [];
      }
      const { data, error } = result;
      if (error) {
        console.warn("[auth] roles load failed", { code: error.code, message: error.message });
        return [];
      }
      const list = (data ?? []).map((r) => r.role as AppRole);
      if (list.includes("boss") && !list.includes("owner")) list.push("owner");
      return list;
    } catch (e) {
      console.warn("[auth] roles load threw", e);
      return [];
    }
  };

  useEffect(() => {
    let active = true;
    let sub: { subscription: { unsubscribe: () => void } } | undefined;

    const applySession = (sess: Session | null) => {
      if (!active) return;
      clearTimeout(hardTimeout);
      lastSessionIdRef.current = sess?.user?.id ?? null;
      setSession(sess);
      setUser(sess?.user ?? null);
      if (!sess?.user?.id) setRolesLoading(false);
      setLoading(false);
    };

    const refreshRoles = async (uid: string | undefined) => {
      if (!uid) {
        if (active) {
          setRoles([]);
          setRolesLoading(false);
        }
        return;
      }
      if (active) {
        setRoles([]);
        setRolesLoading(true);
      }
      const nextRoles = await loadRoles(uid);
      if (!active || lastSessionIdRef.current !== uid) return;
      setRoles(nextRoles);
      setRolesLoading(false);
    };

    const hardTimeout = setTimeout(() => {
      if (!active) return;
      console.warn("[auth] session timeout — releasing loading state without session");
      clearStoredSessionHints();
      lastSessionIdRef.current = null;
      setSession(null);
      setUser(null);
      setRoles([]);
      setRolesLoading(false);
      setLoading(false);
    }, AUTH_TIMEOUT_MS);

    const initAuth = async () => {
      if (!hasStoredSessionHint() && !hasAuthCallbackParams()) {
        applySession(null);
        return;
      }
      try {
        const sessionRequest = supabase.auth.getSession().then(
          ({ data, error }) => {
            if (error) {
              console.warn("[auth] session init failed", error);
              clearStoredSessionHints();
              return null;
            }
            return data.session;
          },
          (error) => {
            console.warn("[auth] session init threw", error);
            clearStoredSessionHints();
            return null;
          },
        );
        const sessionTimeout = new Promise<typeof SESSION_TIMEOUT>((resolve) =>
          setTimeout(() => resolve(SESSION_TIMEOUT), AUTH_TIMEOUT_MS),
        );
        const result = await Promise.race([sessionRequest, sessionTimeout]);
        const sess = result === SESSION_TIMEOUT ? null : result;
        if (result === SESSION_TIMEOUT) {
          console.warn("[auth] session init timed out");
          clearStoredSessionHints();
        }
        applySession(sess);
        void refreshRoles(sess?.user?.id);
      } catch (error) {
        console.warn("[auth] session init failed", error);
        if (active) {
          applySession(null);
          setRoles([]);
        }
      }
    };

    try {
      const res = supabase.auth.onAuthStateChange((event, sess) => {
        const nextSessionId = sess?.user?.id ?? null;
        if (event === "INITIAL_SESSION" && !nextSessionId) return;
        if (nextSessionId === lastSessionIdRef.current) return;
        applySession(sess);
        void refreshRoles(sess?.user?.id);
      });
      sub = res.data;
    } catch (e) {
      console.warn("[auth] onAuthStateChange threw", e);
    }

    void initAuth();

    return () => {
      active = false;
      clearTimeout(hardTimeout);
      sub?.subscription.unsubscribe();
    };
  }, []);

  const hasRole = (r: AppRole) => roles.includes(r);

  return (
    <Ctx.Provider
      value={{
        user,
        session,
        roles,
        loading,
        rolesLoading,
        hasRole,
        isOwner: hasRole("owner"),
        isBoss: hasRole("boss"),
        isManager: hasRole("manager"),
        isMaster: hasRole("repair_master"),
        signOut: async () => {
          await supabase.auth.signOut();
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}
