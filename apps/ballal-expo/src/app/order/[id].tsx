import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, styles } from '@/components/ui';
import { LiveMap } from '@/components/LiveMap';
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

        {isSeller && o.status === 'confirmed' ? <CourierOffers orderId={o.id} onDone={load} /> : null}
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

type CourierRow = { user_id: string; full_name: string; city: string; vehicle: string; country_code: string | null; verified: boolean };
type Offer = { id: string; courier_id: string; fee_gnf: number; status: string };
const VEH: Record<string, string> = { moto: 'Moto', voiture: 'Voiture', velo: 'Vélo', tricycle: 'Tricycle' };

/** Dès que la commande est validée : les livreurs vérifiés disponibles du pays s'affichent ;
 *  le vendeur en choisit jusqu'à 4, propose un prix à chacun, et le premier qui accepte prend la course. */
function CourierOffers({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const { session, profile } = useSession();
  const [list, setList] = useState<CourierRow[] | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [myCity, setMyCity] = useState('');
  const [allCities, setAllCities] = useState(false);
  const [fees, setFees] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const load = useCallback(async () => {
    const uid = session?.user.id;
    const [c, f, me] = await Promise.all([
      supabase.from('couriers').select('user_id, full_name, city, vehicle, country_code, verified').eq('active', true).limit(200),
      supabase.from('delivery_offers').select('id, courier_id, fee_gnf, status').eq('order_id', orderId),
      uid ? supabase.from('profiles').select('city').eq('id', uid).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    setMyCity(cityKey((me.data as { city?: string } | null)?.city));
    setList(((c.data as CourierRow[]) ?? []).filter((x) => x.user_id !== uid && (!profile?.countryCode || x.country_code === profile.countryCode)));
    setOffers((f.data as Offer[]) ?? []);
  }, [orderId, session, profile]);
  useEffect(() => {
    const t0 = setTimeout(load, 0);
    const t = setInterval(load, 10000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [load]);
  if (!list) return null;
  const local = myCity ? list.filter((c) => cityKey(c.city) === myCity) : list;
  const others = list.length - local.length;
  const sorted = allCities || !myCity ? [...list].sort((a, b) => Number(cityKey(b.city) === myCity) - Number(cityKey(a.city) === myCity)) : local;
  const chosen = Object.keys(fees);
  const toggle = (id: string) =>
    setFees((f) => {
      const n = { ...f };
      if (id in n) delete n[id];
      else if (Object.keys(n).length < 4) n[id] = Object.values(n)[0] ?? '';
      else Alert.alert('Livreurs', 'Choisissez 4 livreurs au plus.');
      return n;
    });
  const send = async () => {
    const ids = chosen;
    const amounts = ids.map((id) => Math.round(Number((fees[id] ?? '').replace(/\s/g, '')) || 0));
    if (!ids.length) return Alert.alert('Livreurs', 'Choisissez au moins un livreur.');
    if (amounts.some((a) => a <= 0)) return Alert.alert('Livreurs', 'Indiquez le prix de la course pour chaque livreur choisi.');
    setSending(true);
    const { error } = await supabase.rpc('offer_delivery', { p_order: orderId, p_couriers: ids, p_fees: amounts });
    setSending(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setFees({});
    Alert.alert('Offre envoyée', 'Les livreurs choisis ont reçu votre offre. Le premier qui accepte prend la course.');
    load();
    onDone();
  };
  const field = { width: 110, height: 40, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 10, fontFamily: F.bold, fontSize: 13, color: C.text } as const;
  const stateOf = (id: string) => offers.find((x) => x.courier_id === id);
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
      <View style={styles.row}>
        <Ionicons name="bicycle" size={20} color={C.primary} />
        <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>Livreurs disponibles</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{sorted.length}</Text>
      </View>
      <Text style={[styles.muted, { fontSize: 12.5 }]}>Choisissez jusqu’à 4 livreurs et proposez un prix à chacun (en GNF). Le premier qui accepte prend la course.</Text>
      {myCity && others > 0 ? (
        <Pressable onPress={() => setAllCities((v) => !v)} style={[styles.row, { alignSelf: 'flex-start', backgroundColor: C.primarySoft, borderRadius: 14, paddingHorizontal: 10, height: 28 }]}>
          <Ionicons name={allCities ? 'location' : 'globe-outline'} size={14} color={C.primary} />
          <Text style={{ marginLeft: 5, fontFamily: F.bold, fontSize: 12, color: C.primary }}>{allCities ? 'Seulement ma ville' : `Voir les autres villes (${others})`}</Text>
        </Pressable>
      ) : null}
      {sorted.length ? (
        sorted.slice(0, 30).map((c) => {
          const on = c.user_id in fees;
          const st = stateOf(c.user_id);
          return (
            <View key={c.user_id} style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, gap: 8 }}>
              <Pressable onPress={() => (st?.status === 'pending' ? undefined : toggle(c.user_id))} style={styles.row}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? C.primary : C.muted} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <View style={styles.row}>
                    <Text style={{ fontFamily: F.bold, color: C.text }}>{c.full_name}</Text>
                    {c.verified ? <Ionicons name="shield-checkmark" size={14} color={C.success} style={{ marginLeft: 4 }} /> : null}
                  </View>
                  <Text style={[styles.muted, { fontSize: 12 }]}>{c.verified ? 'Vérifié · ' : ''}{c.city} · {VEH[c.vehicle] ?? c.vehicle}</Text>
                </View>
                {st ? (
                  <Text style={{ fontFamily: F.bold, fontSize: 12, color: st.status === 'declined' ? '#DC2626' : C.accent }}>
                    {st.status === 'pending' ? `Offre : ${gnf(st.fee_gnf)}` : st.status === 'declined' ? 'A refusé' : st.status === 'cancelled' ? 'Annulée' : 'Accepté'}
                  </Text>
                ) : null}
              </Pressable>
              {on ? (
                <View style={[styles.row, { marginLeft: 32, gap: 8 }]}>
                  <Text style={[styles.muted, { fontSize: 12.5 }]}>Prix proposé</Text>
                  <TextInput value={fees[c.user_id]} onChangeText={(v) => setFees((f) => ({ ...f, [c.user_id]: v.replace(/[^\d]/g, '') }))} placeholder="ex. 25000" placeholderTextColor="#94A3B8" keyboardType="number-pad" style={field} />
                  <Text style={[styles.muted, { fontSize: 12 }]}>GNF</Text>
                </View>
              ) : null}
            </View>
          );
        })
      ) : (
        <Text style={[styles.muted, { fontSize: 12.5 }]}>{myCity && !allCities ? 'Aucun livreur disponible dans votre ville pour le moment.' : 'Aucun livreur disponible dans votre pays pour le moment.'}</Text>
      )}
      {chosen.length ? <Button label={`Envoyer l’offre à ${chosen.length} livreur${chosen.length > 1 ? 's' : ''}`} icon="send" variant="accent" onPress={send} loading={sending} /> : null}
    </View>
  );
}

/** Livreur de la commande : nom, appel, messagerie et position en direct sur la carte. */
function CourierTrack({ orderId, address, buyerId, sellerId, live, isSeller }: { orderId: string; address: string; buyerId: string; sellerId: string; live: boolean; isSeller: boolean }) {
  const [c, setC] = useState<{ user_id: string; full_name: string; phone: string; vehicle: string; verified: boolean; lat: number | null; lng: number | null; location_at: string | null } | null>(null);
  const [delivered, setDelivered] = useState(false);
  const [fresh, setFresh] = useState(false);
  const { session } = useSession();
  useEffect(() => {
    const tick = () => {
      supabase.rpc('order_courier', { p_order: orderId }).then(({ data }) => {
        const row = ((data as (typeof c)[]) ?? [])[0] ?? null;
        setC(row);
        // Position considérée en direct si reçue il y a moins de 10 minutes.
        setFresh(!!row?.location_at && Date.now() - new Date(row.location_at).getTime() < 10 * 60 * 1000);
      });
      supabase.from('orders').select('courier_delivered_at').eq('id', orderId).maybeSingle().then(({ data }) => setDelivered(!!data?.courier_delivered_at));
    };
    tick();
    if (!live) return;
    const t = setInterval(tick, 8000);
    return () => clearInterval(t);
  }, [orderId, live]);
  if (!c) return null;
  const me = session?.user.id;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
      <View style={styles.row}>
        <Ionicons name="bicycle" size={20} color={C.primary} />
        <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>{c.full_name}</Text>
        {c.verified ? <Ionicons name="shield-checkmark" size={16} color={C.success} /> : null}
      </View>
      {delivered && live ? (
        <View style={{ backgroundColor: '#DCFCE7', borderRadius: 12, padding: 10 }}>
          <Text style={{ fontFamily: F.bold, color: C.success, fontSize: 13 }}>
            {isSeller ? 'Le livreur indique avoir livré. Confirmez la livraison avec le bouton de la commande.' : 'Le livreur indique vous avoir remis la commande.'}
          </Text>
        </View>
      ) : null}
      {live && c.lat != null && c.lng != null && fresh ? (
        <LiveMap lat={c.lat} lng={c.lng} dest={address} />
      ) : live ? (
        <Text style={[styles.muted, { fontSize: 12.5 }]}>La position du livreur apparaîtra ici dès qu’il sera en route.</Text>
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

/** Ville comparable : minuscules, sans accents ni espaces superflus (« Conakry » = « conakry »). */
function cityKey(c?: string | null) {
  return (c ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}
