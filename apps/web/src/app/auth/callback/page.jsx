'use client';

// OAuth / magic-link landing page: Supabase finishes the PKCE exchange and then
// we bounce the user back to wherever they were heading.
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabaseClient';
import { SparkLogo } from '@/components/ui/SparkLogo';

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackShell message="Preparing sign-in…" />}>
      <CallbackRunner />
    </Suspense>
  );
}

function CallbackShell({ message }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5">
      <SparkLogo size={52} withWordmark={false} />
      <div className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-spark" />
        {message}
      </div>
    </div>
  );
}

function CallbackRunner() {
  const router = useRouter();
  const params = useSearchParams();
  const [message, setMessage] = useState('Completing sign-in…');

  useEffect(() => {
    const next = params.get('next') || '/dashboard';

    (async () => {
      const supabase = getSupabase();
      if (!supabase || !isSupabaseConfigured) {
        router.replace(next);
        return;
      }
      // PKCE flow: the code lands in the query string.
      const code = params.get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setMessage(error.message);
          setTimeout(() => router.replace('/?auth=error'), 2200);
          return;
        }
      }
      router.replace(next);
    })();
  }, [params, router]);

  return <CallbackShell message={message} />;
}
