import { AppState } from 'react-native';
import { createContext, type PropsWithChildren, use, useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, getCurrentTable } from '@/lib/api';
import { paymentSuccessNotice, type PaymentSuccessNotice } from '@/lib/client-events';
import { isPaymentForUser } from '@/lib/notification-identity';
import { paymentNoticeCard } from '@/lib/notification-presentation';
import { isCurrentNotificationUser, presentForegroundNotice } from '@/lib/notifications';
import { useSession } from './session';
import type { CurrentTable } from '@/types';

type ClientDataValue = {
  current: CurrentTable | null;
  loading: boolean;
  error: string | null;
  connected: boolean;
  feedRevision: number;
  chatRevision: number;
  paymentNotice: PaymentSuccessNotice | null;
  dismissPaymentNotice: () => void;
  refresh: () => Promise<void>;
};

const ClientDataContext = createContext<ClientDataValue | null>(null);

export function ClientDataProvider({ children }: PropsWithChildren) {
  const { session } = useSession();
  const [current, setCurrent] = useState<CurrentTable | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<PaymentSuccessNotice | null>(null);
  const [feedRevision, setFeedRevision] = useState(0);
  const [chatRevision, setChatRevision] = useState(0);

  const refresh = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      setCurrent(await getCurrentTable(session.accessToken));
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar la mesa.');
    } finally { setLoading(false); }
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;
    const controller = new AbortController();
    getCurrentTable(session.accessToken, controller.signal)
      .then((result) => {
        setCurrent(result);
        setError(null);
      })
      .catch((requestError) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar la mesa.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [session]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);
  useEffect(() => {
    if (!session || !API_URL) return undefined;
    let active = true;
    const socket = io(API_URL, { path: '/socket.io', auth: { token: session.accessToken } });
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('sesiones:sincronizar');
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('mesas:actualizadas', () => {
      socket.emit('sesiones:sincronizar');
      refresh();
    });
    socket.on('cuenta:actualizada', refresh);
    socket.on('pago:exitoso', (payload: unknown) => {
      if (!active || !isCurrentNotificationUser(session.usuario) || !isPaymentForUser(payload, session.usuario)) return;
      const notice = paymentSuccessNotice(payload);
      if (notice && AppState.currentState === 'active' && !presentForegroundNotice(paymentNoticeCard(notice))) {
        setPaymentNotice(notice);
      }
      void refresh();
    });
    socket.on('feed:actualizado', () => setFeedRevision((current) => current + 1));
    socket.on('chat:actualizado', () => setChatRevision((current) => current + 1));
    return () => { active = false; socket.removeAllListeners(); socket.disconnect(); setConnected(false); };
  }, [session, refresh]);

  const dismissPaymentNotice = useCallback(() => setPaymentNotice(null), []);
  const value = useMemo(() => ({
    current, loading, error, connected, feedRevision, chatRevision,
    paymentNotice, dismissPaymentNotice, refresh,
  }), [current, loading, error, connected, feedRevision, chatRevision,
    paymentNotice, dismissPaymentNotice, refresh]);
  return <ClientDataContext value={value}>{children}</ClientDataContext>;
}

export function useClientData() {
  const context = use(ClientDataContext);
  if (!context) throw new Error('useClientData debe utilizarse dentro de ClientDataProvider.');
  return context;
}
