import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, FadeIn, ScreenHeader, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { gnf, marketPhoto } from '@/lib/market';
import { useSession } from '@/lib/session';
import { myOrders, statusLabel, type Order } from '@/lib/shop';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const TABS = [
  { key: 'open', label: 'En cours' },
  { key: 'delivered', label: 'Livrées' },
  { key: 'cancelled', label: 'Annulées' },
] as const;

export const STATUS_COLOR: Record<string, string> = { pending: C.accent, confirmed: C.primary, shipping: '#7C3AED', delivered: C.success, cancelled: C.danger };

/** Mes commandes (acheteur) ou Commandes reçues (vendeur, ?role=seller). */
export default function Orders() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const { role } = useLocalSearchParams<{ role?: string }>();
  const seller = role === 'seller';
  const { session } = useSession();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('open');
  const [orders, setOrders] = useState<Order[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (session) myOrders(session.user.id, seller ? 'seller' : 'buyer').then(setOrders).catch(() => setOrders([]));
    }, [session, seller]),
  );

  const shown = (orders ?? []).filter((o) => (tab === 'open' ? !['delivered', 'cancelled'].includes(o.status) : o.status === tab));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title={seller ? 'Commandes reçues' : 'Mes commandes'} subtitle={orders ? `${orders.length} commande${orders.length > 1 ? 's' : ''}` : undefined} onBack={() => (router.canGoBack() ? router.back() : router.replace('/account'))} />
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 12 }}>
        <View style={[styles.row, { gap: 8, paddingVertical: 10, paddingHorizontal: 4 }]}>
          {TABS.map((t) => {
            const on = t.key === tab;
            const n = (orders ?? []).filter((o) => (t.key === 'open' ? !['delivered', 'cancelled'].includes(o.status) : o.status === t.key)).length;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 999, backgroundColor: on ? C.accent : C.field }}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: on ? '#fff' : C.text }}>
                  {t.label}
                  {n ? ` (${n})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {orders === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : !shown.length ? (
        <View style={{ alignItems: 'center', padding: 40 }}>
          <Ionicons name="receipt-outline" size={46} color={C.muted} />
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 10 }]}>
            {seller ? 'Aucune commande ici pour le moment.' : 'Aucune commande ici. Vos achats apparaîtront dans cette liste.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: insets.bottom + 30 }}>
          {shown.map((o, i) => {
            const url = marketPhoto(o.items[0]?.photo);
            return (
              <FadeIn key={o.id} index={i}>
                <Card style={{ padding: 12 }} onPress={() => router.push(`/order/${o.id}`)}>
                  <View style={styles.row}>
                    <Text style={{ flex: 1, fontFamily: F.display, fontSize: 15, color: C.text }}>Commande #{o.code}</Text>
                    <View style={{ backgroundColor: `${STATUS_COLOR[o.status]}18`, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                      <Text style={{ fontFamily: F.heavy, fontSize: 11.5, color: STATUS_COLOR[o.status] }}>{statusLabel(o.status)}</Text>
                    </View>
                  </View>
                  <View style={[styles.row, { marginTop: 10 }]}>
                    <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: C.field, overflow: 'hidden' }}>
                      {url ? <Image source={url} cachePolicy="memory-disk" style={{ flex: 1 }} contentFit="cover" /> : null}
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 13.5, color: C.text }}>
                        {o.items.map((it) => `${it.quantity} × ${it.title}`).join(', ')}
                      </Text>
                      <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>{dayLabel(o.createdAt)}</Text>
                    </View>
                    <Text style={{ fontFamily: F.displayHeavy, fontSize: 15, color: C.accent }}>{gnf(o.totalGnf)}</Text>
                  </View>
                </Card>
              </FadeIn>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
