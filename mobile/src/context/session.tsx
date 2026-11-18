import { createContext, type PropsWithChildren, use, useEffect, useMemo, useState } from 'react';
import { refreshTokenStore } from '@/lib/token-store';
import type { ClientUser } from '@/types';

type Session = { accessToken: string; usuario: ClientUser };
type SessionContextValue = {
  session: Session | null;
  loading: boolean;
  hasStoredCredential: boolean;
  completeAuthentication: (session: Session, refreshToken: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);

  useEffect(() => {
    refreshTokenStore.read()
      .then((token) => setHasStoredCredential(Boolean(token)))
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<SessionContextValue>(() => ({
    session, loading, hasStoredCredential,
    completeAuthentication: async (authenticated, refreshToken) => {
      await refreshTokenStore.save(refreshToken);
      setHasStoredCredential(true);
      setSession(authenticated);
    },
    signOut: async () => {
      await refreshTokenStore.clear();
      setHasStoredCredential(false);
      setSession(null);
    },
  }), [session, loading, hasStoredCredential]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const context = use(SessionContext);
  if (!context) throw new Error('useSession debe utilizarse dentro de SessionProvider.');
  return context;
}
