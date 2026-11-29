'use client';

import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';

/**
 * Inner bridge: ThemeProvider needs to persist the theme to the signed-in
 * profile, and AuthProvider owns that session, so we wire them here rather than
 * coupling the two contexts directly.
 */
function ThemeBridge({ children }) {
  const { persistTheme } = useAuth();
  return (
    <ThemeProvider persistTheme={persistTheme}>
      <ToastProvider>{children}</ToastProvider>
    </ThemeProvider>
  );
}

export function AppProviders({ children }) {
  return (
    <AuthProvider>
      <ThemeBridge>{children}</ThemeBridge>
    </AuthProvider>
  );
}

export default AppProviders;
