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
import { estimateMinutes } from '@/lib/eta';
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
  const isCourier = !isSeller && o.buyerId !== session?.user.id;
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
        ? { status: 'shipping', label: 'Je livre moi-même' }
        : o.status === 'shipping'
          ? { status: 'delivered', label: 'Confirmer : livrée et reçue' }
          : null
    : null;
  const canCancel = !isCourier && ['pending', 'confirmed'].includes(o.status);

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

        {isSeller && o.status === 'confirmed' ? <CourierOffers orderId={o.id} address={o.address} onDone={load} /> : null}
        {o.status === 'shipping' || o.status === 'delivered' ? <CourierTrack orderId={o.id} address={o.address} buyerId={o.buyerId} sellerId={o.sellerId} live={o.status === 'shipping'} isSeller={isSeller} /> : null}
        {o.status === 'delivered' ? (
          <Pressable onPress={() => router.push(`/receipt/${o.id}`)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E5E5E5' }}>
            <Ionicons name="receipt" size={22} color={C.primary} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Reçu de la commande</Text>
              <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>Créé automatiquement · QR code vérifiable</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.text} />
          </Pressable>
        ) : null}
        {!isSeller && o.status === 'delivered' ? <ReviewBox orderId={o.id} sellerId={o.sellerId} /> : null}
        {isCourier ? <Button label="Ouvrir mon espace livreur" icon="bicycle" variant="accent" onPress={() => router.push('/courier')} /> : null}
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

/** Ouvre la messagerie avec une autre personne de la commande (acheteur, vendeur ou livreur). */
export async function openOrderChat(orderId: string, other: string) {
  const { data, error } = await supabase.rpc('start_order_conversation', { p_order: orderId, p_with: other });
  if (error || !data) return Alert.alert('Bitiki', friendlyError(error));
  router.push(`/chat/${data as string}`);
}

type Offer = { id: string; courier_id: string; fee_gnf: number; counter_fee_gnf: number | null; status: string };
const VEH: Record<string, string> = { moto: 'Moto', voiture: 'Voiture', velo: 'Vélo', tricycle: 'Tricycle' };

/** Dès que la commande est validée, le vendeur met SON prix : tous les livreurs vérifiés de sa zone reçoivent la course
 *  (départ, arrivée, prix, temps estimé). Un livreur accepte ce prix — le premier prend la course — ou propose le sien,
 *  et le vendeur accepte la proposition qui lui convient. */
function CourierOffers({ orderId, address, onDone }: { orderId: string; address: string; onDone: () => void }) {
  const { session } = useSession();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [names, setNames] = useState<Record<string, { full_name: string; vehicle: string }>>({});
  const [from, setFrom] = useState<string[]>([]);
  const [eta, setEta] = useState<{ minutes: number; km: number } | null | undefined>(undefined);
  const [fee, setFee] = useState('');
  const [sending, setSending] = useState(false);
  const load = useCallback(async () => {
    const uid = session?.user.id;
    const [f, me] = await Promise.all([
      supabase.from('delivery_offers').select('id, courier_id, fee_gnf, counter_fee_gnf, status').eq('order_id', orderId),
      uid ? supabase.from('profiles').select('district, city').eq('id', uid).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const list = (f.data as Offer[]) ?? [];
    setOffers(list);
    const p = (me.data as { district?: string | null; city?: string | null } | null) ?? null;
    setFrom([p?.district ?? '', p?.city ?? '']);
    const ids = list.filter((x) => x.status === 'countered').map((x) => x.courier_id);
    if (ids.length) {
      const { data } = await supabase.from('couriers').select('user_id, full_name, vehicle').in('user_id', ids);
      setNames(Object.fromEntries(((data as { user_id: string; full_name: string; vehicle: string }[]) ?? []).map((c) => [c.user_id, c])));
    }
  }, [orderId, session]);
  useEffect(() => {
    const t0 = setTimeout(load, 0);
    const t = setInterval(load, 8000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [load]);
  // Temps estimé automatiquement : boutique du vendeur → adresse du client.
  const fromKey = from.join('|');
  useEffect(() => {
    if (!fromKey.replace(/\|/g, '').trim()) return;
    let on = true;
    const city = fromKey.split('|')[1] ?? '';
    estimateMinutes(fromKey.split('|'), [address, city]).then((r) => on && setEta(r));
    return () => {
      on = false;
    };
  }, [fromKey, address]);

  const hasFrom = !!fromKey.replace(/\|/g, '').trim();
  const shownEta = hasFrom ? eta : null;
  const live = offers.filter((x) => x.status === 'pending' || x.status === 'countered');
  const counters = offers.filter((x) => x.status === 'countered');
  const sent = live.length > 0;
  const broadcast = async () => {
    const v = Math.round(Number(fee.replace(/\s/g, '')) || 0);
    if (v < 1000) return Alert.alert('Prix de la course', 'Indiquez le prix de la course en GNF (1 000 GNF minimum).');
    setSending(true);
    const { data, error } = await supabase.rpc('broadcast_delivery', { p_order: orderId, p_fee: v, p_eta: shownEta?.minutes ?? null });
    setSending(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setFee('');
    Alert.alert('Course envoyée', `${data} livreur${Number(data) > 1 ? 's' : ''} de votre zone ont reçu la course. Le premier qui accepte la prend.`);
    load();
    onDone();
  };
  const accept = async (id: string) => {
    const { data, error } = await supabase.rpc('accept_counter', { p_offer: id });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    if (data === 'taken') Alert.alert('Course déjà prise', 'Un autre livreur a déjà pris cette course.');
    load();
    onDone();
  };
  const field = { flex: 1, height: 46, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 15, color: C.text } as const;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
      <View style={styles.row}>
        <Ionicons name="bicycle" size={20} color={C.primary} />
        <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>Trouver un livreur</Text>
      </View>
      <View style={[styles.row, { backgroundColor: C.field, borderRadius: 12, padding: 10 }]}>
        <Ionicons name="time-outline" size={16} color={C.text} />
        <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.semibold, fontSize: 13, color: C.text }}>
          {shownEta === undefined ? 'Calcul du temps de course…' : shownEta ? `Temps estimé : environ ${shownEta.minutes} min (${shownEta.km} km)` : 'Temps estimé indisponible pour cette adresse'}
        </Text>
      </View>
      <Text style={[styles.muted, { fontSize: 12.5 }]}>
        {sent
          ? `Course envoyée à ${live.length} livreur${live.length > 1 ? 's' : ''} de votre zone. Le premier qui accepte votre prix la prend, ou un livreur vous propose son prix.`
          : 'Mettez votre prix : tous les livreurs de votre zone recevront la course avec le départ, l’arrivée, le prix et le temps estimé.'}
      </Text>
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={fee} onChangeText={(v) => setFee(v.replace(/[^\d]/g, ''))} placeholder={sent ? 'Nouveau prix (GNF)' : 'Prix de la course (GNF)'} placeholderTextColor="#94A3B8" keyboardType="number-pad" style={field} />
      </View>
      <Button label={sent ? 'Renvoyer avec ce prix' : 'Envoyer aux livreurs'} icon="send" variant="accent" onPress={broadcast} loading={sending} />
      {counters.length ? (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={{ fontFamily: F.display, fontSize: 14, color: C.text }}>Prix proposés par les livreurs</Text>
          {counters.map((x) => (
            <View key={x.id} style={[styles.row, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, color: C.text }}>{names[x.courier_id]?.full_name ?? 'Livreur'}</Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>
                  {VEH[names[x.courier_id]?.vehicle ?? ''] ?? 'Livreur vérifié'} · votre prix {gnf(x.fee_gnf)}
                </Text>
              </View>
              <Text style={{ fontFamily: F.displayHeavy, fontSize: 16, color: C.accent, marginRight: 10 }}>{gnf(x.counter_fee_gnf ?? 0)}</Text>
              <Button label="Accepter" icon="checkmark" variant="accent" size="sm" onPress={() => accept(x.id)} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Livreur de la commande : nom, appel, messagerie et position en direct sur la carte. */
function CourierTrack({ orderId, address, buyerId, sellerId, live, isSeller }: { orderId: string; address: string; buyerId: string; sellerId: string; live: boolean; isSeller: boolean }) {
  const [c, setC] = useState<{ user_id: string; full_name: string; phone: string; vehicle: string; verified: boolean; lat: number | null; lng: number | null; location_at: string | null } | null>(null);
  const [delivered, setDelivered] = useState(false);
  const [times, setTimes] = useState(0);
  const [stage, setStage] = useState<string | null>(null);
  const { session } = useSession();
  useEffect(() => {
    const tick = () => {
      supabase.rpc('order_courier', { p_order: orderId }).then(({ data }) => {
        const row = ((data as (typeof c)[]) ?? [])[0] ?? null;
        setC(row);
        // Position considérée en direct si reçue il y a moins de 10 minutes.
      });
      supabase
        .from('orders')
        .select('courier_delivered_at, courier_stage')
        .eq('id', orderId)
        .maybeSingle()
        .then(({ data }) => {
          setDelivered(!!data?.courier_delivered_at);
          setStage((data?.courier_stage as string | null) ?? null);
        });
    };
    tick();
    if (!live) return;
    const t = setInterval(tick, 8000);
    return () => clearInterval(t);
  }, [orderId, live]);
  const courierId = c?.user_id;
  useEffect(() => {
    if (isSeller || !courierId) return;
    supabase.rpc('my_courier_history', { p_courier: courierId }).then(({ data }) => setTimes(typeof data === 'number' ? data : 0));
  }, [courierId, isSeller]);
  if (!c) return null;
  const me = session?.user.id;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
      <View style={styles.row}>
        <Ionicons name="bicycle" size={20} color={C.primary} />
        <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>{c.full_name}</Text>
        {c.verified ? <Ionicons name="shield-checkmark" size={16} color={C.success} /> : null}
      </View>
      {times > 0 ? (
        <View style={[styles.row, { alignSelf: 'flex-start', backgroundColor: '#FEF3C7', borderRadius: 12, paddingHorizontal: 9, height: 24 }]}>
          <Ionicons name="star" size={12} color="#B45309" />
          <Text style={{ marginLeft: 4, fontFamily: F.bold, fontSize: 11.5, color: '#B45309' }}>Votre livreur habituel · vous a déjà livré {times} fois</Text>
        </View>
      ) : null}
      {delivered && live ? (
        <View style={{ backgroundColor: '#DCFCE7', borderRadius: 12, padding: 10 }}>
          <Text style={{ fontFamily: F.bold, color: C.success, fontSize: 13 }}>
            {isSeller ? 'Le livreur indique avoir livré. Confirmez la livraison avec le bouton de la commande.' : 'Le livreur indique vous avoir remis la commande.'}
          </Text>
        </View>
      ) : null}
      {live ? (
        <View style={{ gap: 8 }}>
          {(
            [
              ['cube', 'Commande confirmée, livreur trouvé', true],
              ['bicycle', 'Le livreur est en route', !!stage || delivered],
              ['location', 'Le livreur est arrivé', stage === 'arrived' || delivered],
              ['checkmark-circle', 'Commande remise', delivered],
            ] as const
          ).map(([icon, label, on]) => (
            <View key={label} style={styles.row}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: on ? C.success : C.field, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={icon} size={14} color={on ? '#fff' : C.muted} />
              </View>
              <Text style={{ marginLeft: 10, fontFamily: on ? F.bold : F.medium, fontSize: 13, color: on ? C.text : C.muted }}>{label}</Text>
            </View>
          ))}
          <Text style={[styles.muted, { fontSize: 12 }]}>Le livreur vous appelle en arrivant. Vous pouvez aussi l’appeler ou lui écrire.</Text>
        </View>
      ) : null}
      <View style={[styles.row, { gap: 8 }]}>
        <Button label="Appeler" icon="call" variant="outline" size="sm" onPress={() => Linking.openURL(`tel:${c.phone}`)} style={{ flex: 1 }} />
        <Button label="Message" icon="chatbubble-ellipses" size="sm" onPress={() => openOrderChat(orderId, c.user_id)} style={{ flex: 1 }} />
      </View>
      {me && me !== buyerId && me !== sellerId ? null : (
        <Button label={isSeller ? 'Écrire à l’acheteur' : 'Écrire au vendeur'} icon="chatbubbles-outline" variant="outline" size="sm" onPress={() => openOrderChat(orderId, isSeller ? buyerId : sellerId)} />
      )}
    </View>
  );
}

