import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/T';
import { FadeIn, Pressy, styles } from '@/components/ui';
import { conversations } from '@/lib/api';
import { gnf, marketFeed, marketPhoto, setListingStatus, type Listing } from '@/lib/market';
import { useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { myOrders } from '@/lib/shop';
import { C, F } from '@/lib/theme';

type Stat = { chats: number; orders: number };
const TABS = ['En ligne', 'Sponsorisés', 'Vendus'] as const;

/** Mes publications : chaque article en ligne avec ses vues, les personnes qui ont écrit, les commandes et la sponsorisation. */
export default function MyListings() {
  useCurrency();
  const { session } = useSession();
  const uid = session?.user.id;
  const [items, setItems] = useState<Listing[] | null>(null);
  const [stats, setStats] = useState<Record<string, Stat>>({});
  const [tab, setTab] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    const [list, convs, orders] = await Promise.all([
      marketFeed({ seller: uid, limit: 100 }).catch(() => [] as Listing[]),
      conversations().catch(() => []),
      myOrders(uid, 'seller').catch(() => []),
    ]);
    const s: Record<string, Stat> = {};
    const get = (id: string) => (s[id] ??= { chats: 0, orders: 0 });
    for (const c of convs) if (c.listingId) get(c.listingId).chats += 1;
    for (const o of orders) if (o.status !== 'cancelled') for (const i of o.items) if (i.listingId) get(i.listingId).orders += i.quantity;
    setStats(s);
    setItems(list.filter((l) => l.status !== 'removed'));
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = items ?? [];
  const totViews = all.reduce((a, l) => a + l.views, 0);
  const totChats = Object.values(stats).reduce((a, x) => a + x.chats, 0);
  const totOrders = Object.values(stats).reduce((a, x) => a + x.orders, 0);
  const shown = all.filter((l) => (tab === 0 ? l.status === 'active' : tab === 1 ? l.featured : l.status === 'sold'));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { backgroundColor: '#fff', height: 52, paddingHorizontal: 10 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/seller'))} hitSlop={10} style={{ padding: 4 }}>
          <Ionicons name="arrow-back" size={24} color={C.text} />
        </Pressable>
        <Text style={{ flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 17, color: C.text }}>Mes publications</Text>
        <Pressable onPress={() => router.push('/market/new')} hitSlop={10} style={{ padding: 4 }} accessibilityLabel="Publier un article">
          <Ionicons name="add-circle-outline" size={26} color={C.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} colors={[C.primary]} tintColor={C.primary} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {/* Résumé */}
        <FadeIn style={{ backgroundColor: '#fff', marginTop: 8, padding: 14 }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 18, color: C.text }}>Mes statistiques</Text>
          <View style={[styles.row, { marginTop: 12 }]}>
            {(
              [
                ['eye-outline', totViews, 'Vues'],
                ['chatbubbles-outline', totChats, 'Personnes qui ont écrit'],
                ['cart-outline', totOrders, 'Commandes'],
                ['cloud-done-outline', all.filter((l) => l.status === 'active').length, 'En ligne'],
              ] as const
            ).map(([icon, n, label]) => (
              <View key={label} style={{ flex: 1, alignItems: 'center' }}>
                <Ionicons name={icon} size={22} color={C.primary} />
                <Text style={{ fontFamily: F.heavy, fontSize: 19, color: C.text, marginTop: 4 }}>{n}</Text>
                <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 11, color: C.muted, textAlign: 'center' }}>{label}</Text>
              </View>
            ))}
          </View>
          <Pressy onPress={() => router.push('/boost')} style={[styles.row, { marginTop: 14, borderRadius: 10, backgroundColor: C.goldSoft, padding: 12 }]}>
            <Ionicons name="rocket" size={22} color={C.primary} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>Sponsorisez pour être vu en premier</Text>
              <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>Vos articles en tête de l’accueil</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={C.text} />
          </Pressy>
        </FadeIn>

        {/* Onglets */}
        <View style={[styles.row, { backgroundColor: '#fff', marginTop: 8, paddingHorizontal: 6 }]}>
          {TABS.map((l, i) => {
            const n = all.filter((x) => (i === 0 ? x.status === 'active' : i === 1 ? x.featured : x.status === 'sold')).length;
            return (
              <Pressable key={l} onPress={() => setTab(i)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
                <Text style={{ fontFamily: tab === i ? F.bold : F.body, fontSize: 14, color: tab === i ? C.text : C.muted }}>{l} ({n})</Text>
                {tab === i ? <View style={{ position: 'absolute', bottom: 0, width: 28, height: 3, borderRadius: 2, backgroundColor: C.primary }} /> : null}
              </Pressable>
            );
          })}
        </View>

        {items === null ? null : shown.length ? (
          shown.map((l, i) => <Row key={l.id} item={l} stat={stats[l.id]} index={i} onChanged={load} />)
        ) : (
          <View style={{ alignItems: 'center', padding: 30 }}>
            <Ionicons name="cube-outline" size={46} color="#C4C4C4" />
            <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text, marginTop: 8 }}>Aucun article ici</Text>
            <Pressy onPress={() => router.push('/market/new')} style={{ marginTop: 14, height: 42, paddingHorizontal: 24, borderRadius: 21, backgroundColor: C.primary, justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 14 }}>Publier un article</Text>
            </Pressy>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ item, stat, index, onChanged }: { item: Listing; stat?: Stat; index: number; onChanged: () => void }) {
  const sold = item.status === 'sold';
  const markSold = () =>
    Alert.alert(sold ? 'Remettre en ligne' : 'Marquer comme vendu', item.title, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Confirmer', onPress: () => setListingStatus(item.id, sold ? 'active' : 'sold').then(onChanged).catch(() => undefined) },
    ]);
  return (
    <FadeIn index={index} style={{ backgroundColor: '#fff', marginTop: 8, padding: 12 }}>
      <Pressable onPress={() => router.push(`/market/${item.id}`)} style={[styles.row, { alignItems: 'flex-start', gap: 12 }]}>
        <View style={{ width: 84, height: 84, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F2F2F2' }}>
          {item.photos[0] ? <Image source={marketPhoto(item.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <View style={{ backgroundColor: sold ? '#F2F2F2' : '#E6F7EE', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11, color: sold ? C.muted : C.green }}>{sold ? 'Vendu' : 'En ligne'}</Text>
            </View>
            {item.featured ? (
              <View style={{ backgroundColor: C.gold, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 11, color: C.text }}>Sponsorisé</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 14, color: C.text, marginTop: 4 }}>{item.title}</Text>
          <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text, marginTop: 2 }}>{gnf(item.priceGnf)}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.muted }}>Publié le {new Date(item.createdAt).toLocaleDateString('fr-FR')}</Text>
        </View>
      </Pressable>

      <View style={[styles.row, { marginTop: 10, backgroundColor: '#F7F7F7', borderRadius: 8, paddingVertical: 8 }]}>
        {(
          [
            ['eye-outline', item.views, 'vues'],
            ['chatbubbles-outline', stat?.chats ?? 0, 'ont écrit'],
            ['cart-outline', stat?.orders ?? 0, 'commandes'],
          ] as const
        ).map(([icon, n, label]) => (
          <View key={label} style={[styles.row, { flex: 1, justifyContent: 'center', gap: 4 }]}>
            <Ionicons name={icon} size={16} color={C.text} />
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>{n}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.row, { marginTop: 10, gap: 8, justifyContent: 'flex-end' }]}>
        <Pressable onPress={() => router.push('/messages')} style={btn}>
          <Text style={btnT}>Messages</Text>
        </Pressable>
        <Pressable onPress={markSold} style={btn}>
          <Text style={btnT}>{sold ? 'Remettre en ligne' : 'Marquer vendu'}</Text>
        </Pressable>
        {!sold ? (
          <Pressable onPress={() => router.push({ pathname: '/boost', params: { listing: item.id } })} style={[btn, { backgroundColor: C.primary, borderColor: C.primary }]}>
            <Text style={[btnT, { color: '#fff' }]}>{item.featured ? 'Prolonger' : 'Sponsoriser'}</Text>
          </Pressable>
        ) : null}
      </View>
    </FadeIn>
  );
}

const btn = { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: '#D0D0D0', justifyContent: 'center' as const };
const btnT = { fontFamily: F.bold, fontSize: 12.5, color: C.text };
