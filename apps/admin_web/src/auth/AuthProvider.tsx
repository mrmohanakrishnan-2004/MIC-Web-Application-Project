import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { AuthContextValue, EmployeeProfile } from '../types/auth';
import { isEmailIdentifier } from './loginIdentifier';
import { signInEmployeeWithMobile } from './employeeMobileLogin';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
async function getEmployee(userId: string): Promise<EmployeeProfile | null> {
  const { data, error } = await supabase
    .from('employees')
    .select('id,auth_user_id,employee_code,employee_name,email,role,branch_id,is_active')
    .eq('auth_user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as EmployeeProfile;
  let branchName: string | null = null;

  if (row.branch_id) {
    const { data: branchData } = await supabase
      .from('branches')
      .select('branch_name')
      .eq('id', row.branch_id)
      .maybeSingle();

    branchName = branchData?.branch_name ?? null;
  }

  return { ...row, branch_name: branchName };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [employee, setEmployee] = useState<EmployeeProfile | null>(null);
  const [isLoading, setLoading] = useState(true);
  const activeUserIdRef = useRef<string | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const profileRequestIdRef = useRef(0);

  const load = useCallback(async (userId: string) => {
    const requestId = ++profileRequestIdRef.current;
    const profile = await getEmployee(userId);
    if (profileRequestIdRef.current !== requestId || activeUserIdRef.current !== userId) return;
    setEmployee(profile);
    loadedUserIdRef.current = profile?.auth_user_id ?? null;
    setLoading(false);
  }, []);

  const syncSession = useCallback(
    (nextSession: Session | null) => {
      const nextUserId = nextSession?.user?.id ?? null;
      activeUserIdRef.current = nextUserId;
      setSession(nextSession);

      if (!nextUserId) {
        profileRequestIdRef.current += 1;
        loadedUserIdRef.current = null;
        setEmployee(null);
        setLoading(false);
        return;
      }

      // Auth events can be replayed after the browser resumes. The subscription
      // intentionally outlives individual renders, so `employee` here can be
      // stale; the ref records the profile currently loaded for this user.
      if (loadedUserIdRef.current === nextUserId) {
        setLoading(false);
        return;
      }

      profileRequestIdRef.current += 1;
      loadedUserIdRef.current = null;
      setEmployee(null);
      setLoading(true);
      void load(nextUserId);
    },
    [load],
  );

  useEffect(() => {
    let mounted = true;

    if (import.meta.env.DEV) {
      console.debug('[auth] supabase hostname', {
        hostname: (() => {
          try {
            return new URL(import.meta.env.VITE_SUPABASE_URL).hostname;
          } catch {
            return 'invalid-supabase-url';
          }
        })(),
      });
    }

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (import.meta.env.DEV) {
        console.debug('[auth] session bootstrap', {
          userId: data.session?.user?.id ?? null,
          userEmail: data.session?.user?.email ?? null,
        });
      }
      syncSession(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, next) => {
      if (import.meta.env.DEV) {
        console.debug('[auth] auth state change', {
          userId: next?.user?.id ?? null,
          userEmail: next?.user?.email ?? null,
          event: _event,
        });
      }
      if (_event === 'TOKEN_REFRESHED' && next?.user?.id === activeUserIdRef.current) {
        setSession(next);
        return;
      }
      syncSession(next);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [load]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      employee,
      isAuthenticated: Boolean(session && employee?.is_active),
      isLoading,
      signIn: async (identifier, password) => {
        const trimmedIdentifier = identifier.trim();
        if (!trimmedIdentifier) {
          throw new Error('Please enter your email address or mobile number.');
        }

        if (isEmailIdentifier(trimmedIdentifier)) {
          const { error } = await supabase.auth.signInWithPassword({
            email: trimmedIdentifier.toLowerCase(),
            password,
          });
          if (error) throw error;
          return;
        }

        await signInEmployeeWithMobile(trimmedIdentifier, password);
      },
      signOut: async () => {
        await supabase.auth.signOut();
        activeUserIdRef.current = null;
        loadedUserIdRef.current = null;
        profileRequestIdRef.current += 1;
        setSession(null);
        setEmployee(null);
        setLoading(false);
      },
      refreshEmployeeProfile: async () => {
        const currentUserId = activeUserIdRef.current;
        if (!currentUserId) return;
        loadedUserIdRef.current = null;
        setLoading(true);
        await load(currentUserId);
      },
    }),
    [session, employee, isLoading, load],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const value=useContext(AuthContext);if(!value)throw new Error('useAuth must be used within AuthProvider');return value;}
