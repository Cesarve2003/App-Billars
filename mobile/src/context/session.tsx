import { AppState } from 'react-native';
import { createContext, type PropsWithChildren, use, useEffect, useMemo, useRef, useState } from 'react';
import { refreshTokenStore } from '@/lib/token-store';
import { logoutClientSession, refreshClientSession } from '@/lib/api';
import { signOutIdentityProviders } from '@/lib/client-auth';
import {
  clearSessionNotifications, setNotificationUser, startPushDeviceSession,
} from '@/lib/notifications';
import type { ClientSessionResponse, ClientUser } from '@/types';
import type { PushRegistrationStatus } from '@/lib/push-registration';

type Session = { accessToken: string; usuario: ClientUser };
type SessionContextValue = {
  session: Session | null;
  loading: boolean;
  hasStoredCredential: boolean;
  pushStatus: PushRegistrationStatus | null;
  retryPushRegistration: () => Promise<void>;
  completeAuthentication: (response: ClientSessionResponse) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);
  const pushSession = useRef<ReturnType<typeof startPushDeviceSession> | null>(null);
  const signingOut = useRef(false);
  const [pushStatus, setPushStatus] = useState<PushRegistrationStatus | null>(null);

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
        if (!active) return;
        setNotificationUser(response.usuario);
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
    const push = startPushDeviceSession(session.accessToken, setPushStatus);
    pushSession.current = push;
    const synchronize = () => { void push.synchronize().catch(() => undefined); };
    synchronize();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') synchronize(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') synchronize(); }, 60_000);
    return () => { push.stop(); subscription.remove(); clearInterval(timer); };
  }, [session?.accessToken]);

  const value = useMemo<SessionContextValue>(() => ({
    session, loading, hasStoredCredential, pushStatus,
    retryPushRegistration: async () => { await pushSession.current?.synchronize(true); },
    completeAuthentication: async (response) => {
      await refreshTokenStore.save(response.refresh_token);
      setNotificationUser(response.usuario);
      setPushStatus(null);
      setHasStoredCredential(true);
      setSession({ accessToken: response.access_token, usuario: response.usuario });
    },
    signOut: async () => {
      if (signingOut.current) return;
      signingOut.current = true;
      setLoading(true);
      setNotificationUser(null);
      setPushStatus(null);
      const push = pushSession.current;
      pushSession.current = null;
      push?.stop();
      setSession(null);
      try {
        const refreshToken = await refreshTokenStore.read().catch(() => null);
        // No se habilita otro inicio hasta limpiar la identidad y los avisos de la cuenta anterior.
        await Promise.allSettled([
          push ? push.close(refreshToken ?? undefined)
            : refreshToken ? logoutClientSession(refreshToken) : Promise.resolve(),
          refreshTokenStore.clear(), clearSessionNotifications(), signOutIdentityProviders(),
        ]);
      } finally {
        setHasStoredCredential(false);
        signingOut.current = false;
        setLoading(false);
      }
    },
  }), [session, loading, hasStoredCredential, pushStatus]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const context = use(SessionContext);
  if (!context) throw new Error('useSession debe utilizarse dentro de SessionProvider.');
  return context;
}
