import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

// Notification reçue application ouverte : bannière visible.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const KNOWN = [/^\/$/, /^\/notifications$/, /^\/market\/[\w-]+$/, /^\/order\/[\w-]+$/, /^\/chat\/[\w-]+$/, /^\/invite$/, /^\/boost$/, /^\/pro-edit$/, /^\/orders$/, /^\/seller$/];

/** Ouvre l'écran lié à la notification touchée (accueil si inconnu). */
function openRoute(data: unknown) {
  const route = typeof (data as { route?: unknown })?.route === 'string' ? (data as { route: string }).route : '/';
  const safe = KNOWN.some((r) => r.test(route)) ? route : '/';
  setTimeout(() => router.push(safe as never), 300);
}

/** Canaux Android : messages, activité (commandes, compte), promos et nouveautés. */
async function channels() {
  if (Platform.OS !== 'android') return;
  await Promise.all([
    Notifications.setNotificationChannelAsync('messages', { name: 'Messages', importance: AndroidImportance.HIGH, lightColor: '#FF6A00' }),
    Notifications.setNotificationChannelAsync('activity', { name: 'Commandes et compte', importance: AndroidImportance.HIGH, lightColor: '#FF6A00' }),
    Notifications.setNotificationChannelAsync('promos', { name: 'Promos et nouveautés', importance: AndroidImportance.DEFAULT, lightColor: '#FF6A00' }),
  ]);
}

/** Demande l'autorisation, enregistre le jeton de l'appareil et gère l'ouverture des notifications. */
export function usePush(userId: string | undefined) {
  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    let alive = true;
    (async () => {
      await channels();
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
      if (status !== 'granted' || !alive) return;
      const token = await Notifications.getDevicePushTokenAsync();
      if (typeof token.data === 'string' && token.data.length >= 20)
        await supabase.rpc('register_device_token', { p_token: token.data, p_platform: Platform.OS });
    })().catch(() => undefined);

    // Application ouverte depuis une notification (même fermée auparavant).
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (r && alive) openRoute(r.notification.request.content.data);
      })
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openRoute(r.notification.request.content.data));
    return () => {
      alive = false;
      sub.remove();
    };
  }, [userId]);
}
