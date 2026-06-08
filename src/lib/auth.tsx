import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

export type AppRole = "owner" | "manager" | "repair_master";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  hasRole: (r: AppRole) => boolean;
  isOwner: boolean;
  isManager: boolean;
  isMaster: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);
  const initializedRef = useRef(false);

  const loadRoles = async (uid: string | undefined): Promise<AppRole[]> => {
    if (!uid) return [];
    const rolesTimeout = new Promise<{ data: null; error: null }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: null }), 3500),
    );
    try {
      const rolesRequest = supabase.from("user_roles").select("role").eq("user_id", uid);
      const { data, error } = await Promise.race([rolesRequest, rolesTimeout]);
      if (error) {
        console.warn("[auth] roles load failed", { code: error.code, message: error.message });
        return [];
      }
      return (data ?? []).map((r) => r.role as AppRole);
    } catch (e) {
      console.warn("[auth] roles load threw", e);
      return [];
    }
  };

  useEffect(() => {
    let active = true;
    const finishAuth = async (sess: Session | null) => {
      const nextRoles = await loadRoles(sess?.user?.id);
      if (!active) return;
      setSession(sess);
      setUser(sess?.user ?? null);
      setRoles(nextRoles);
      initializedRef.current = true;
      setLoading(false);
    };

    // Hard fallback: if Supabase is unreachable (e.g. blocked by ISP),
    // never leave the user staring at the loading screen forever.
    const hardTimeout = setTimeout(() => {
      if (!active || initializedRef.current) return;
      console.warn("[auth] hard timeout — releasing loading state without session");
      initializedRef.current = true;
      setSession(null);
      setUser(null);
      setRoles([]);
      setLoading(false);
    }, 4000);

    let sub: { subscription: { unsubscribe: () => void } } | undefined;
    try {
      const res = supabase.auth.onAuthStateChange((_e, sess) => {
        if (!initializedRef.current) setLoading(true);
        setTimeout(() => { void finishAuth(sess); }, 0);
      });
      sub = res.data;
    } catch (e) {
      console.warn("[auth] onAuthStateChange threw", e);
    }

    const timeout = new Promise<{ data: { session: Session | null } }>((resolve) =>
      setTimeout(() => resolve({ data: { session: null } }), 3000),
    );

    try {
      Promise.race([supabase.auth.getSession(), timeout])
        .then(({ data }) => finishAuth(data.session))
        .catch((error) => {
          console.warn("[auth] session init failed", error);
          return finishAuth(null);
        });
    } catch (e) {
      console.warn("[auth] getSession threw synchronously", e);
      void finishAuth(null);
    }

    return () => {
      active = false;
      clearTimeout(hardTimeout);
      sub?.subscription.unsubscribe();
    };
  }, []);

  const hasRole = (r: AppRole) => roles.includes(r);

  return (
    <Ctx.Provider value={{
      user, session, roles, loading, hasRole,
      isOwner: hasRole("owner"),
      isManager: hasRole("manager"),
      isMaster: hasRole("repair_master"),
      signOut: async () => { await supabase.auth.signOut(); },
    }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}
