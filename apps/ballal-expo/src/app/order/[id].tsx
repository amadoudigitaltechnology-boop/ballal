import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { gnf, marketPhoto } from '@/lib/market';
import { useSession } from '@/lib/session';
import { getOrder, ORDER_STEPS, setOrderStatus, statusLabel, type Order, type OrderStatus } from '@/lib/shop';
import { friendlyError } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

/** Détail d'une commande : suivi en étapes, articles, livraison, actions vendeur / acheteur. */
export default function OrderDetail() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (id) getOrder(id).then(setO).catch(() => setO(null));
  }, [id]);
  useFocusEffect(load);

  if (o === undefined) return <ActivityIndicator color={C.primary} style={{ flex: 1 }} />;
  if (!o)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={styles.muted}>Commande introuvable.</Text>
      </View>
    );

  const isSeller = o.sellerId === session?.user.id;
  const step = ORDER_STEPS.findIndex((s) => s.key === o.status);
  const go = async (status: OrderStatus, confirm?: string) => {
    const run = async () => {
      setBusy(true);
      try {
        await setOrderStatus(o.id, status);
        load();
      } catch (e) {
        Alert.alert('Bitiki', friendlyError(e));
      } finally {
        setBusy(false);
      }
    };
    if (confirm) Alert.alert('Confirmer', confirm, [{ text: 'Non', style: 'cancel' }, { text: 'Oui', style: 'destructive', onPress: run }]);
    else run();
  };
  const next: { status: OrderStatus; label: string } | null = isSeller
    ? o.status === 'pending'
      ? { status: 'confirmed', label: 'Confirmer la commande' }
      : o.status === 'confirmed'
        ? { status: 'shipping', label: 'Marquer « en livraison »' }
        : o.status === 'shipping'
          ? { status: 'delivered', label: 'Marquer « livrée »' }
          : null
    : null;
  const canCancel = ['pending', 'confirmed'].includes(o.status);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[styles.row, { paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <View style={{ marginLeft: 4 }}>
          <Text style={styles.h2}>Commande #{o.code}</Text>
          <Text style={[styles.muted, { fontSize: 12.5 }]}>{dayLabel(o.createdAt)} · {gnf(o.totalGnf)}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
        <FadeIn>
          <Card style={{ padding: 18 }}>
            {o.status === 'cancelled' ? (
              <View style={[styles.row, { justifyContent: 'center' }]}>
                <Ionicons name="close-circle" size={22} color={C.danger} />
                <Text style={{ marginLeft: 8, fontFamily: F.display, fontSize: 15.5, color: C.danger }}>Commande annulée</Text>
              </View>
            ) : (
              <View style={styles.row}>
                {ORDER_STEPS.map((s, i) => {
                  const done = i <= step;
                  return (
                    <View key={s.key} style={{ flex: 1, alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                        <View style={{ flex: 1, height: 3, backgroundColor: i === 0 ? 'transparent' : i <= step ? C.primary : C.border }} />
                        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: done ? C.primary : '#fff', borderWidth: 2, borderColor: done ? C.primary : C.border, alignItems: 'center', justifyContent: 'center' }}>
                          {done ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}
                        </View>
                        <View style={{ flex: 1, height: 3, backgroundColor: i === ORDER_STEPS.length - 1 ? 'transparent' : i < step ? C.primary : C.border }} />
                      </View>
                      <Text style={{ fontFamily: done ? F.bold : F.medium, fontSize: 11.5, color: done ? C.text : C.muted, marginTop: 6, textAlign: 'center' }}>{s.label}</Text>
                    </View>
                  );
                })}
              </View>
            )}
            <Text style={[styles.muted, { textAlign: 'center', marginTop: 12 }]}>Statut : {statusLabel(o.status)}</Text>
          </Card>
        </FadeIn>

        <FadeIn index={1}>
          <Card style={{ padding: 14, gap: 10 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>Articles</Text>
            {o.items.map((it, i) => {
              const url = marketPhoto(it.photo);
              return (
                <Pressable key={i} onPress={() => it.listingId && router.push(`/market/${it.listingId}`)} style={styles.row}>
                  <View style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: C.field, overflow: 'hidden' }}>
                    {url ? <Image source={url} cachePolicy="memory-disk" style={{ flex: 1 }} contentFit="cover" /> : null}
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text numberOfLines={2} style={{ fontFamily: F.semibold, fontSize: 13.5, color: C.text }}>{it.title}</Text>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {it.quantity} × {gnf(it.unitPriceGnf)}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{gnf(it.unitPriceGnf * it.quantity)}</Text>
                </Pressable>
              );
            })}
            <View style={[styles.row, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }]}>
              <Text style={{ flex: 1, fontFamily: F.bold, color: C.text }}>Total · paiement à la livraison</Text>
              <Text style={{ fontFamily: F.displayHeavy, fontSize: 17, color: C.accent }}>{gnf(o.totalGnf)}</Text>
            </View>
          </Card>
        </FadeIn>

        <FadeIn index={2}>
          <Card style={{ padding: 14, gap: 8 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>Livraison</Text>
            <View style={styles.row}>
              <Ionicons name="location-outline" size={18} color={C.muted} />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.medium, color: C.text }}>{o.address}</Text>
            </View>
            <Pressable onPress={() => Linking.openURL(`tel:${o.phone.replace(/\s/g, '')}`)} style={styles.row}>
              <Ionicons name="call-outline" size={18} color={C.primary} />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, color: C.primary }}>{o.phone}</Text>
            </Pressable>
            {o.note ? (
              <View style={styles.row}>
                <Ionicons name="create-outline" size={18} color={C.muted} />
                <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.medium, color: C.text }}>{o.note}</Text>
              </View>
            ) : null}
          </Card>
        </FadeIn>

        {next ? <Button label={next.label} icon="arrow-forward" variant="accent" loading={busy} onPress={() => go(next.status)} /> : null}
        {canCancel ? (
          <Button label="Annuler la commande" variant="danger" onPress={() => go('cancelled', 'Annuler cette commande ?')} />
        ) : null}
      </ScrollView>
    </View>
  );
}
