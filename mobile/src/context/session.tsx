import { createContext, type PropsWithChildren, use, useEffect, useMemo, useState } from 'react';
import { refreshTokenStore } from '@/lib/token-store';
import { logoutClientSession, refreshClientSession } from '@/lib/api';
import { signOutIdentityProviders } from '@/lib/client-auth';
import {
  deactivateCurrentPushDevice, listenForPushTokenChanges, synchronizePushDevice,
} from '@/lib/notifications';
import type { ClientSessionResponse, ClientUser } from '@/types';

type Session = { accessToken: string; usuario: ClientUser };
type SessionContextValue = {
  session: Session | null;
  loading: boolean;
  hasStoredCredential: boolean;
  completeAuthentication: (response: ClientSessionResponse) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);

  useEffect(() => {
    let active = true;
    refreshTokenStore.read().then(async (token) => {
      if (!active) return;
      setHasStoredCredential(Boolean(token));
      if (!token) return;
      try {
        const response = await refreshClientSession(token);
        if (!active) return;
        await refreshTokenStore.save(response.refresh_token);
        setSession({ accessToken: response.access_token, usuario: response.usuario });
      } catch {
        await refreshTokenStore.clear();
        if (active) setHasStoredCredential(false);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session?.accessToken) return undefined;
    void synchronizePushDevice(session.accessToken).catch(() => undefined);
    const subscription = listenForPushTokenChanges(session.accessToken);
    return () => subscription.remove();
  }, [session?.accessToken]);

  const value = useMemo<SessionContextValue>(() => ({
    session, loading, hasStoredCredential,
    completeAuthentication: async (response) => {
      await refreshTokenStore.save(response.refresh_token);
      setHasStoredCredential(true);
      setSession({ accessToken: response.access_token, usuario: response.usuario });
    },
    signOut: async () => {
      const refreshToken = await refreshTokenStore.read();
      const accessToken = session?.accessToken;
      await refreshTokenStore.clear();
      setHasStoredCredential(false);
      setSession(null);
      await Promise.allSettled([
        accessToken ? deactivateCurrentPushDevice(accessToken) : Promise.resolve(),
        refreshToken ? logoutClientSession(refreshToken) : Promise.resolve(),
        signOutIdentityProviders(),
      ]);
    },
  }), [session, loading, hasStoredCredential]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const context = use(SessionContext);
  if (!context) throw new Error('useSession debe utilizarse dentro de SessionProvider.');
  return context;
}
