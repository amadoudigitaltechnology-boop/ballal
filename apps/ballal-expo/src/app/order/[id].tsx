import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, styles } from '@/components/ui';
import { Stars } from '@/components/Stars';
import { dayLabel } from '@/lib/api';
import { gnf, marketPhoto } from '@/lib/market';
import { useSession } from '@/lib/session';
import { getOrder, ORDER_STEPS, setOrderStatus, statusLabel, type Order, type OrderStatus } from '@/lib/shop';
import { friendlyError, supabase } from '@/lib/supabase';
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

        {isSeller && (o.status === 'confirmed' || o.status === 'shipping') ? <CourierPicker orderId={o.id} onDone={load} /> : null}
        {!isSeller && o.status === 'delivered' ? <ReviewBox orderId={o.id} sellerId={o.sellerId} /> : null}
        {next ? <Button label={next.label} icon="arrow-forward" variant="accent" loading={busy} onPress={() => go(next.status)} /> : null}
        {canCancel ? (
          <Button label="Annuler la commande" variant="danger" onPress={() => go('cancelled', 'Annuler cette commande ?')} />
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Avis de l'acheteur après la livraison : étoiles et commentaire, modifiables. */
function ReviewBox({ orderId, sellerId }: { orderId: string; sellerId: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase
      .from('order_reviews')
      .select('rating, comment')
      .eq('order_id', orderId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setRating(data.rating);
          setComment(data.comment ?? '');
          setDone(true);
        }
      });
  }, [orderId]);
  const send = async () => {
    if (!rating) return Alert.alert('Avis', 'Choisissez une note de 1 à 5 étoiles.');
    setBusy(true);
    const { error } = await supabase.rpc('review_order', { p_order: orderId, p_rating: rating, p_comment: comment });
    setBusy(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setDone(true);
    Alert.alert('Merci', 'Votre avis aide les autres acheteurs.');
  };
  return (
    <Card style={{ padding: 14 }}>
      <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>{done ? 'Votre avis' : 'Notez le vendeur'}</Text>
      <Stars value={rating} size={30} onPick={setRating} />
      <TextInput
        value={comment}
        onChangeText={setComment}
        placeholder="Votre expérience (facultatif)"
        placeholderTextColor="#94A3B8"
        multiline
        maxLength={600}
        style={{ marginTop: 10, minHeight: 70, borderRadius: 12, backgroundColor: C.field, padding: 12, fontFamily: F.body, fontSize: 14, color: C.text, textAlignVertical: 'top' }}
      />
      <View style={[styles.row, { gap: 10, marginTop: 10 }]}>
        <Button label={done ? 'Modifier mon avis' : 'Envoyer mon avis'} icon="star" variant="accent" loading={busy} onPress={send} style={{ flex: 1 }} />
        <Pressable onPress={() => router.push(`/shop/${sellerId}`)} style={{ paddingHorizontal: 10 }}>
          <Text style={{ fontFamily: F.bold, color: C.primary, fontSize: 13 }}>Boutique</Text>
        </Pressable>
      </View>
    </Card>
  );
}

/** Le vendeur confie la livraison à un livreur moto inscrit. */
function CourierPicker({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ user_id: string; full_name: string; city: string; vehicle: string; phone: string }[]>([]);
  const [current, setCurrent] = useState<{ name: string; fee: number } | null>(null);
  const [fee, setFee] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    supabase
      .from('orders')
      .select('courier_id, delivery_fee_gnf')
      .eq('id', orderId)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data?.courier_id) return setCurrent(null);
        const c = await supabase.from('couriers').select('full_name').eq('user_id', data.courier_id).maybeSingle();
        setCurrent({ name: c.data?.full_name ?? 'Livreur', fee: data.delivery_fee_gnf });
      });
  }, [orderId]);
  const show = async () => {
    setOpen(true);
    const { data } = await supabase.from('couriers').select('user_id, full_name, city, vehicle, phone').eq('active', true).limit(100);
    setList(data ?? []);
  };
  const pick = async (id: string) => {
    const amount = Math.round(Number(fee.replace(/\s/g, '')) || 0);
    const { error } = await supabase.rpc('assign_courier', { p_order: orderId, p_courier: id, p_fee_gnf: amount });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setOpen(false);
    Alert.alert('Livreur prévenu', 'Le livreur et l’acheteur ont reçu une notification.');
    onDone();
  };
  const shown = list.filter((c) => !q || (c.city + ' ' + c.full_name).toLowerCase().includes(q.toLowerCase()));
  const field = { height: 44, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text } as const;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
      <View style={styles.row}>
        <Ionicons name="bicycle" size={20} color={C.primary} />
        <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>
          {current ? `Livreur : ${current.name}` : 'Livraison à moto'}
        </Text>
      </View>
      {!open ? (
        <Button label={current ? 'Changer de livreur' : 'Choisir un livreur'} icon="bicycle" variant="outline" onPress={show} />
      ) : (
        <>
          <TextInput value={fee} onChangeText={setFee} placeholder="Prix de la course (GNF)" placeholderTextColor="#94A3B8" keyboardType="number-pad" style={field} />
          <TextInput value={q} onChangeText={setQ} placeholder="Filtrer par ville ou nom" placeholderTextColor="#94A3B8" style={field} />
          {shown.length ? (
            shown.slice(0, 20).map((c) => (
              <Pressable key={c.user_id} onPress={() => pick(c.user_id)} style={[styles.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.border }]}>
                <Text style={{ flex: 1, fontFamily: F.bold, color: C.text }}>{c.full_name}</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>{c.city} · {c.vehicle}</Text>
              </Pressable>
            ))
          ) : (
            <Text style={[styles.muted, { fontSize: 12.5 }]}>Aucun livreur disponible pour le moment.</Text>
          )}
        </>
      )}
    </View>
  );
}
