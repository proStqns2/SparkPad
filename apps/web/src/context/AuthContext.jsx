'use client';

// ─────────────────────────────────────────────────────────────────────────────
// AuthContext — Supabase session + profile, with a graceful demo mode when
// Supabase is not configured (the platform still works locally).
// ─────────────────────────────────────────────────────────────────────────────
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  fetchProfile,
  getSession,
  isSupabaseConfigured,
  onAuthStateChange,
  saveThemePreference,
  signIn as sbSignIn,
  signInWithOAuth as sbSignInWithOAuth,
  signOut as sbSignOut,
  signUp as sbSignUp,
} from '@/lib/supabaseClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const hydrateProfile = useCallback(async (user) => {
    if (!user) {
      setProfile(null);
      return null;
    }
    const { profile: row } = await fetchProfile(user.id);
    const merged =
      row ||
      {
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Engineer',
        role: user.user_metadata?.role || 'candidate',
        theme_preference: 'obsidian',
      };
    setProfile(merged);
    return merged;
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { session: current } = await getSession();
      if (cancelled) return;
      setSession(current);
      if (current?.user) await hydrateProfile(current.user);
      setLoading(false);
    })();

    const { unsubscribe } = onAuthStateChange(async (_event, next) => {
      setSession(next);
      if (next?.user) await hydrateProfile(next.user);
      else setProfile(null);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [hydrateProfile]);

  const signIn = useCallback(async (credentials) => {
    setAuthError(null);
    const { data, error } = await sbSignIn(credentials);
    if (error) {
      setAuthError(error.message);
      throw error;
    }
    if (data?.user) {
      setSession({ user: data.user, local: data.mode === 'local' });
      await hydrateProfile(data.user);
    }
    return data;
  }, [hydrateProfile]);

  const signUp = useCallback(
    async (payload) => {
      setAuthError(null);
      const { data, error } = await sbSignUp(payload);
      if (error) {
        setAuthError(error.message);
        throw error;
      }
      if (data?.user) {
        setSession({ user: data.user, local: data.mode === 'local' });
        await hydrateProfile(data.user);
      }
      return data;
    },
    [hydrateProfile],
  );

  const signInWithOAuth = useCallback(async (provider) => {
    setAuthError(null);
    const { error } = await sbSignInWithOAuth(provider);
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    await sbSignOut();
    setSession(null);
    setProfile(null);
  }, []);

  const persistTheme = useCallback(
    async (theme) => {
      if (!session?.user?.id || session.local) return;
      await saveThemePreference(session.user.id, theme);
      setProfile((prev) => (prev ? { ...prev, theme_preference: theme } : prev));
    },
    [session],
  );

  const value = useMemo(
    () => ({
      session,
      user: session?.user || null,
      profile,
      role: profile?.role || 'candidate',
      isAuthenticated: Boolean(session?.user),
      isDemoMode: !isSupabaseConfigured,
      loading,
      authError,
      setAuthError,
      setProfile,
      signIn,
      signUp,
      signInWithOAuth,
      signOut,
      persistTheme,
    }),
    [session, profile, loading, authError, signIn, signUp, signInWithOAuth, signOut, persistTheme],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export default AuthContext;
