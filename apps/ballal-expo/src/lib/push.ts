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
    Notifications.setNotificationChannelAsync('messages', { name: 'Messages', importance: AndroidImportance.HIGH, lightColor: '#E8213B', lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC }),
    Notifications.setNotificationChannelAsync('activity', { name: 'Commandes et compte', importance: AndroidImportance.HIGH, lightColor: '#E8213B', lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC }),
    Notifications.setNotificationChannelAsync('promos', { name: 'Promos et nouveautés', importance: AndroidImportance.DEFAULT, lightColor: '#E8213B', lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC }),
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

/**
 * Notifications de promos façon AliExpress : à chaque ouverture de l'accueil, programme
 * (au plus une fois toutes les 6 heures) une alerte sur une vraie offre en cours, qui s'affiche
 * quelques heures plus tard et ouvre directement l'article.
 */
export async function schedulePromoNudges(deals: { id: string; title: string; priceGnf: number; oldPriceGnf?: number | null }[], price: (n: number) => string) {
  if (Platform.OS === 'web' || !deals.length) return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    const last = Number((await AsyncStorage.getItem('promo_nudge_at')) ?? 0);
    if (Date.now() - last < 6 * 3600 * 1000) return;
    await channels();
    const pick = deals.slice(0, 3);
    const lines = pick.map((d, i) => {
      const off = d.oldPriceGnf && d.oldPriceGnf > d.priceGnf ? Math.round((1 - d.priceGnf / d.oldPriceGnf) * 100) : 0;
      const title = i === 0 ? 'Ventes flash sur Bitiki' : i === 1 ? 'Une offre vous attend' : 'Dernières heures de la promo';
      const body = off ? `-${off} % sur ${d.title} : ${price(d.priceGnf)}. Touchez pour voir.` : `${d.title} à ${price(d.priceGnf)}. Touchez pour voir.`;
      return { title, body, route: `/market/${d.id}` };
    });
    const delays = [3, 26, 50];
    for (let i = 0; i < lines.length; i++) {
      await Notifications.scheduleNotificationAsync({
        identifier: `promo-${i}`,
        content: { title: lines[i].title, body: lines[i].body, data: { route: lines[i].route }, ...(Platform.OS === 'android' ? { channelId: 'promos' } : {}) },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: delays[i] * 3600 },
      });
    }
    await AsyncStorage.setItem('promo_nudge_at', String(Date.now()));
  } catch {
    // notifications indisponibles : rien à faire
  }
}

/** À la déconnexion : ce téléphone ne reçoit plus les notifications de ce compte. */
export async function unregisterPush() {
  if (Platform.OS === 'web') return;
  try {
    const token = await Promise.race([Notifications.getDevicePushTokenAsync(), new Promise<null>((res) => setTimeout(() => res(null), 2000))]);
    if (token && typeof token.data === 'string') await supabase.rpc('unregister_device_token', { p_token: token.data });
  } catch {
    /* sans importance */
  }
}
