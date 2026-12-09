import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { notificationDestination } from '@/lib/notification-routing';
import { isPushForUser } from '@/lib/notification-identity';
import { useSession } from '@/context/session';
import { isCurrentNotificationUser } from '@/lib/notifications';

// Se monta dentro del grupo autenticado para no perder el destino durante el inicio de sesión.
export function useNotificationNavigation() {
  const { session } = useSession();
  useEffect(() => {
    function openNotification(response: Notifications.NotificationResponse) {
      if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const data = response.notification.request.content.data ?? {};
      const user = session?.usuario;
      const destination = user && isCurrentNotificationUser(user) && isPushForUser(data, user)
        ? notificationDestination(data) : null;
      if (destination) router.push(destination);
      Notifications.clearLastNotificationResponse();
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(openNotification);
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) openNotification(lastResponse);
    return () => subscription.remove();
  }, [session?.usuario]);
}
