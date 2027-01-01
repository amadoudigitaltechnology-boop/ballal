import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from '@/components/Flat';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Pressable, ScrollView, Share, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { ProPhoto } from '@/components/ProTile';
import { Stars } from '@/components/Stars';
import { ShopMap } from '@/components/ShopMap';
import { FadeIn, Pressy, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { flag } from '@/lib/geo';
import { marketFeed, type Listing } from '@/lib/market';
import { useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { friendlyError, publicUrl, supabase } from '@/lib/supabase';
import { C, F, brandGradient } from '@/lib/theme';

const W = Dimensions.get('window').width;
const COL = (W - 16 * 2 - 10) / 2;

type Shop = {
  id: string;
  name: string | null;
  avatar: string | null;
  avatar_bucket: string;
  cover: string | null;
  city: string | null;
  country: string | null;
  verified: boolean;
  since: string;
  rating: number | null;
  reviews: number;
  products: number;
  sales: number;
  followers: number;
  following: boolean;
  last_reviews: { rating: number; comment: string | null; created_at: string; name: string }[];
};

/** Page boutique d'un vendeur, façon Alibaba : couverture, badge, note, abonnés, produits, avis. */
export default function ShopPage() {
  useCurrency();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [shop, setShop] = useState<Shop | null | undefined>(undefined);
  const [items, setItems] = useState<Listing[] | null>(null);
  const [tab, setTab] = useState<'products' | 'reviews'>('products');
  const mine = session?.user.id === id;

  useEffect(() => {
    supabase.rpc('shop_profile', { p_seller: id }).then(({ data }) => setShop((data as Shop | null) ?? null));
    marketFeed({ seller: id, limit: 60 })
      .then((r) => setItems(r.filter((l) => l.status === 'active')))
      .catch(() => setItems([]));
  }, [id]);

  if (shop === undefined) return <ActivityIndicator color={C.primary} style={{ flex: 1 }} />;
  if (!shop)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={styles.muted}>Boutique introuvable.</Text>
      </View>
    );

  const follow = async () => {
    if (!session) return;
    const next = !shop.following;
    setShop({ ...shop, following: next, followers: shop.followers + (next ? 1 : -1) });
    const { error } = next
      ? await supabase.from('shop_follows').insert({ user_id: session.user.id, seller_id: shop.id })
      : await supabase.from('shop_follows').delete().eq('user_id', session.user.id).eq('seller_id', shop.id);
    if (error) Alert.alert('Bitiki', friendlyError(error));
  };
  const contact = () => {
    const first = items?.[0];
    if (first) router.push(`/market/${first.id}`);
    else Alert.alert('Bitiki', 'Cette boutique n’a pas encore d’article en ligne.');
  };
  const cover = publicUrl('avatars', shop.cover);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        {/* Couverture */}
        <View style={{ height: 170 + insets.top }}>
          {cover ? (
            <Image source={cover} style={{ flex: 1 }} contentFit="cover" transition={200} />
          ) : (
            <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
          )}
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 60 }} />
          <View style={[styles.row, { position: 'absolute', top: insets.top + 6, left: 10, right: 10 }]}>
            <Pressable onPress={() => router.back()} style={roundBtn}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={() => Share.share({ message: `Découvrez la boutique ${shop.name ?? ''} sur Bitiki : https://play.google.com/store/apps/details?id=com.amadoutechnology.bitiki` }).catch(() => undefined)}
              style={roundBtn}>
              <Ionicons name="share-social-outline" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>

        {/* Identité */}
        <FadeIn style={{ marginHorizontal: 16, marginTop: -44, backgroundColor: '#fff', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: C.border }}>
          <View style={styles.row}>
            <View style={{ borderRadius: 34, borderWidth: 3, borderColor: '#fff', marginTop: -36 }}>
              <ProPhoto path={shop.avatar_bucket === 'avatars' ? publicUrl('avatars', shop.avatar) : shop.avatar} name={shop.name ?? 'B'} size={64} radius={32} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.row}>
                <Text numberOfLines={1} style={{ fontFamily: F.displayHeavy, fontSize: 18, color: C.text, flexShrink: 1 }}>{shop.name ?? 'Boutique'}</Text>
                {shop.verified ? <Ionicons name="checkmark-circle" size={17} color={C.primary} style={{ marginLeft: 4 }} /> : null}
              </View>
              <Text style={[styles.muted, { fontSize: 12 }]}>
                {shop.country ? `${flag(shop.country)} ` : ''}
                {shop.city ?? ''} · Membre depuis {new Date(shop.since).getFullYear()}
              </Text>
            </View>
          </View>
          <View style={[styles.row, { marginTop: 14, justifyContent: 'space-between' }]}>
            <Stat value={shop.rating ? `${shop.rating}` : '—'} label={`${shop.reviews} avis`} icon="star" />
            <Stat value={String(shop.products)} label="Produits" />
            <Stat value={String(shop.sales)} label="Ventes" />
            <Stat value={String(shop.followers)} label="Abonnés" />
          </View>
          {!mine && session ? (
            <View style={[styles.row, { gap: 10, marginTop: 14 }]}>
              <Pressy onPress={follow} style={{ flex: 1 }}>
                <View style={[styles.row, { justifyContent: 'center', height: 42, borderRadius: 21, backgroundColor: shop.following ? C.field : C.accent }]}>
                  <Ionicons name={shop.following ? 'checkmark' : 'add'} size={18} color={shop.following ? C.text : '#fff'} />
                  <Text style={{ marginLeft: 6, fontFamily: F.bold, color: shop.following ? C.text : '#fff' }}>{shop.following ? 'Abonné' : 'Suivre'}</Text>
                </View>
              </Pressy>
              <Pressy onPress={contact} style={{ flex: 1 }}>
                <View style={[styles.row, { justifyContent: 'center', height: 42, borderRadius: 21, backgroundColor: C.primarySoft }]}>
                  <Ionicons name="chatbubble-ellipses-outline" size={17} color={C.primary} />
                  <Text style={{ marginLeft: 6, fontFamily: F.bold, color: C.primary }}>Contacter</Text>
                </View>
              </Pressy>
            </View>
          ) : null}
          {shop.city ? (
            <View style={{ marginTop: 14 }}>
              <ShopMap place={[shop.city, shop.country].filter(Boolean).join(', ')} />
            </View>
          ) : null}
        </FadeIn>

        {/* Onglets */}
        <View style={[styles.row, { marginHorizontal: 16, marginTop: 14, backgroundColor: '#E6ECF8', borderRadius: 999, padding: 3 }]}>
          {([
            ['products', `Produits (${shop.products})`],
            ['reviews', `Avis (${shop.reviews})`],
          ] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? '#fff' : 'transparent' }}>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: tab === k ? C.text : C.muted }}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'products' ? (
          items === null ? (
            <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
          ) : items.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, marginTop: 12 }}>
              {items.map((l, i) => (
                <FadeIn key={l.id} index={i % 6}>
                  <ListingCard item={l} width={COL} photoHeight={COL * 0.9} />
                </FadeIn>
              ))}
            </View>
          ) : (
            <Text style={[styles.muted, { textAlign: 'center', marginTop: 30 }]}>Aucun article en ligne.</Text>
          )
        ) : shop.last_reviews.length ? (
          <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 8 }}>
            {shop.last_reviews.map((r, i) => (
              <View key={i} style={{ backgroundColor: '#fff', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.border }}>
                <View style={styles.row}>
                  <Text style={{ flex: 1, fontFamily: F.bold, color: C.text }}>{r.name}</Text>
                  <Text style={[styles.muted, { fontSize: 11 }]}>{dayLabel(r.created_at)}</Text>
                </View>
                <Stars value={r.rating} size={14} />
                {r.comment ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#475569', marginTop: 4 }}>{r.comment}</Text> : null}
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 30 }]}>Pas encore d’avis.</Text>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ value, label, icon }: { value: string; label: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <View style={styles.row}>
        {icon ? <Ionicons name={icon} size={14} color={C.star} style={{ marginRight: 3 }} /> : null}
        <Text style={{ fontFamily: F.displayHeavy, fontSize: 16, color: C.text }}>{value}</Text>
      </View>
      <Text style={[styles.muted, { fontSize: 11.5 }]}>{label}</Text>
    </View>
  );
}

const roundBtn = { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center' as const, justifyContent: 'center' as const };
