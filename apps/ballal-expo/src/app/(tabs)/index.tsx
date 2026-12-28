import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Dimensions, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { ListingCard } from '@/components/ListingCard';
import { styles } from '@/components/ui';
import { unreadMessages } from '@/lib/api';
import { prefetch } from '@/lib/images';
import { VerifyBanner } from '@/components/VerifyBanner';
import { MARKET_CATEGORIES, marketFeed, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const W = Dimensions.get('window').width;
const COL = (W - 18 * 2 - 12) / 2;
const FEED_CACHE = 'bitiki_feed_v1';

/** Accueil Bitiki : les produits. Les professionnels ont leur propre espace (bouton « Professionnels » et onglet « Pros »). */
export default function Home() {
  useLang();
  useCurrency(); // re-rend quand la devise change
  const { session, profile } = useSession();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [bell, setBell] = useState(0);
  const [pending, setPending] = useState(0);
  const isSeller = !!profile?.roles.includes('professional');
  const [refreshing, setRefreshing] = useState(false);
  const [place, setPlace] = useState('');
  const insets = useSafeAreaInsets();

  // Affichage instantané : le dernier fil connu s'affiche tout de suite, puis il est rafraîchi.
  useEffect(() => {
    AsyncStorage.getItem(FEED_CACHE)
      .then((raw) => {
        if (!raw) return;
        const cached = JSON.parse(raw) as Listing[];
        setItems((cur) => cur ?? cached);
        prefetch(cached.slice(0, 16).map((l) => marketPhoto(l.photos[0])));
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    const [list, n, b, st] = await Promise.all([
      marketFeed({ limit: 40 }).catch(() => null),
      unreadMessages().catch(() => 0),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
      isSeller ? sellerStats().catch(() => null) : Promise.resolve(null),
    ]);
    const uid = session?.user.id;
    if (uid)
      supabase
        .from('profiles')
        .select('district, city')
        .eq('id', uid)
        .maybeSingle()
        .then(({ data }) => data && setPlace([data.district, data.city].filter(Boolean).join(', ')));
    setUnread(n);
    setBell(b.count ?? 0);
    setPending(st?.pending ?? 0);
    if (!list) return;
    const active = list.filter((l) => l.status === 'active');
    setItems(active);
    // Photos préchargées en arrière-plan : elles apparaissent sans attente au défilement.
    prefetch(active.slice(0, 24).map((l) => marketPhoto(l.photos[0])));
    prefetch(active.filter((l) => l.featured || l.oldPriceGnf).flatMap((l) => l.photos.slice(1, 4).map((p) => marketPhoto(p))));
    AsyncStorage.setItem(FEED_CACHE, JSON.stringify(active.slice(0, 24))).catch(() => undefined);
  }, [isSeller, session]);

  useFocusEffect(
    useCallback(() => {
      if (session) load();
    }, [session, load]),
  );

  const featured = (items ?? []).filter((l) => l.featured || l.oldPriceGnf);
  const top = featured.length ? featured : (items ?? []).slice(0, 8);

  const banner = featured[0];
  const firstName = (profile?.fullName ?? '').split(' ')[0];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={C.primary}
          />
        }>
        {/* En-tête bleu nuit : adresse, raccourcis, titre, recherche */}
        <View style={{ backgroundColor: C.navy, paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#A5B4D4' }}>{firstName ? `Bonjour ${firstName} · livraison à` : 'Livraison à'}</Text>
              <View style={[styles.row, { gap: 4, marginTop: 1 }]}>
                <Ionicons name="location" size={15} color="#60A5FA" />
                <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: '#fff', flexShrink: 1 }}>{place || 'Conakry'}</Text>
              </View>
            </View>
            <HeaderIcon icon="play-circle-outline" label="Vidéos" onPress={() => router.push('/discover')} />
            <HeaderIcon icon="sparkles-outline" label="Chatbot" onPress={() => router.push('/assistant')} />
            <HeaderIcon icon="chatbubble-outline" label="Messages" count={unread} onPress={() => router.push('/messages')} />
            <HeaderIcon icon="notifications-outline" label="Notifications" count={bell} onPress={() => router.push('/notifications')} />
          </View>
          <Text style={{ fontFamily: F.heavy, fontSize: 24, lineHeight: 30, color: '#fff', marginTop: 16, letterSpacing: -0.4 }}>Tout Conakry,{'\n'}livré chez vous.</Text>
          <View style={[styles.row, { marginTop: 14, height: 50, borderRadius: 14, backgroundColor: '#fff', paddingLeft: 14, paddingRight: 6 }]}>
            <Pressable onPress={() => router.push('/market')} style={[styles.row, { flex: 1, height: '100%' }]}>
              <Ionicons name="search" size={19} color="#64748B" />
              <Text style={{ flex: 1, marginLeft: 10, color: '#64748B', fontFamily: F.body, fontSize: 14 }} numberOfLines={1}>Rechercher un article, un pro…</Text>
            </Pressable>
            <Pressable onPress={() => router.push({ pathname: '/market', params: { photo: '1' } })} hitSlop={6} accessibilityLabel="Recherche par photo" style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="camera-outline" size={19} color={C.primary} />
            </Pressable>
          </View>
        </View>

        {/* Catégories en pastilles */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 16, gap: 8 }}>
          <View style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: C.primary }}>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: '#fff' }}>Pour vous</Text>
          </View>
          {MARKET_CATEGORIES.map((c) => (
            <Pressable key={c.key} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: '#fff' }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.text }}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <VerifyBanner />

        {pending ? (
          <Pressable onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} style={[styles.row, { marginHorizontal: 18, marginTop: 12, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border }]}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="receipt-outline" size={18} color={C.primary} />
            </View>
            <Text style={{ flex: 1, marginLeft: 10, color: C.text, fontFamily: F.bold, fontSize: 14 }}>
              {pending} commande{pending > 1 ? 's' : ''} à confirmer
            </Text>
            <Ionicons name="chevron-forward" size={17} color="#94A3B8" />
          </Pressable>
        ) : null}

        {/* Bannière : l'offre du moment */}
        {banner ? (
          <Pressable onPress={() => router.push(`/market/${banner.id}`)} style={[styles.row, { marginHorizontal: 18, marginTop: 14, borderRadius: 20, backgroundColor: C.primary, padding: 16, gap: 12 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, letterSpacing: 0.6, color: '#BFD3FF' }}>OFFRES DU MOMENT</Text>
              <Text numberOfLines={2} style={{ fontFamily: F.heavy, fontSize: 18, lineHeight: 23, color: '#fff', marginTop: 4 }}>
                {banner.oldPriceGnf && banner.oldPriceGnf > banner.priceGnf ? `-${Math.round((1 - banner.priceGnf / banner.oldPriceGnf) * 100)} % · ` : ''}{banner.title}
              </Text>
              <View style={{ alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: '#fff' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Voir l’offre</Text>
              </View>
            </View>
            {banner.photos[0] ? <Image source={marketPhoto(banner.photos[0])} style={{ width: 100, height: 110, borderRadius: 14 }} contentFit="cover" /> : null}
          </Pressable>
        ) : null}

        {/* À la une */}
        {top.length > 1 ? (
          <>
            <Section title={featured.length ? 'À la une' : 'Populaires'} onMore={() => router.push('/market')} />
            <FlatList
              horizontal
              data={top}
              keyExtractor={(l) => l.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }}
              renderItem={({ item }) => <ListingCard item={item} width={W * 0.42} />}
            />
          </>
        ) : null}

        {/* Nouveautés */}
        {items === null ? (
          <View style={{ height: 230 }} />
        ) : items.length ? (
          <>
            <Section title="Nouveautés" onMore={() => router.push('/market')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 18 }}>
              {items.slice(0, 12).map((l) => (
                <ListingCard key={l.id} item={l} width={COL} />
              ))}
            </View>
          </>
        ) : (
          <Empty />
        )}
      </ScrollView>
    </View>
  );
}

function HeaderIcon({ icon, label, count, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityLabel={label} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={19} color="#fff" />
      {count ? (
        <View style={badge}>
          <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 9 }}>{count > 9 ? '9+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Section({ title, onMore }: { title: string; onMore: () => void }) {
  useLang();
  return (
    <View style={[styles.row, { paddingHorizontal: 18, marginTop: 20, marginBottom: 10 }]}>
      <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 17, color: C.text }}>{title}</Text>
      <Pressable onPress={onMore} hitSlop={8}>
        <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>{t('seeAll')}</Text>
      </Pressable>
    </View>
  );
}

function Empty() {
  return (
    <View style={{ padding: 18, alignItems: 'center' }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text }}>Aucun article pour le moment</Text>
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 4, fontSize: 13 }]}>Les vendeurs publient depuis leur Espace vendeur.</Text>
    </View>
  );
}

const badge = {
  position: 'absolute' as const,
  top: -3,
  right: -3,
  minWidth: 17,
  height: 17,
  borderRadius: 9,
  backgroundColor: C.accent,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  paddingHorizontal: 4,
  borderWidth: 2,
  borderColor: '#fff',
};
