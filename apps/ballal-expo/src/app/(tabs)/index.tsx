import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Dimensions, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatbotButton } from '@/components/ChatbotButton';
import { ListingCard } from '@/components/ListingCard';
import { Logo, styles } from '@/components/ui';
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
const COL = (W - 12 * 2 - 8) / 2;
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
  }, [isSeller]);

  useFocusEffect(
    useCallback(() => {
      if (session) load();
    }, [session, load]),
  );

  const featured = (items ?? []).filter((l) => l.featured || l.oldPriceGnf);
  const top = featured.length ? featured : (items ?? []).slice(0, 8);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      {/* En-tête : logo, découvrir, messages, notifications, chatbot */}
      <View style={{ backgroundColor: '#fff', paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <View style={[styles.row, { height: 48 }]}>
          <View style={{ flex: 1 }}>
            <Logo height={28} />
          </View>
          <HeaderIcon icon="play-circle-outline" label="Vidéos" onPress={() => router.push('/discover')} />
          <HeaderIcon icon="chatbubble-outline" label="Messages" count={unread} onPress={() => router.push('/messages')} />
          <HeaderIcon icon="notifications-outline" label="Alertes" count={bell} onPress={() => router.push('/notifications')} />
          <ChatbotButton />
        </View>
        {/* Recherche */}
        <Pressable onPress={() => router.push('/market')} style={[styles.row, { height: 42, borderRadius: 6, borderWidth: 1, borderColor: '#D4D4D8', overflow: 'hidden' }]}>
          <Ionicons name="search" size={17} color="#8A8A90" style={{ marginLeft: 12 }} />
          <Text style={{ flex: 1, marginLeft: 8, color: '#8A8A90', fontFamily: F.body, fontSize: 14 }} numberOfLines={1}>{t('search')}</Text>
          <View style={{ height: '100%', paddingHorizontal: 16, backgroundColor: C.accent, justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 13 }}>Rechercher</Text>
          </View>
        </Pressable>
      </View>

      <ScrollView
        style={{ backgroundColor: C.bg }}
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
            tintColor={C.accent}
          />
        }>
        {/* Produits / Professionnels */}
        <View style={[styles.row, { backgroundColor: '#fff' }]}>
          <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: C.accent }}>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{t('products')}</Text>
          </View>
          <Pressable onPress={() => router.navigate('/pros')} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' }}>
            <Text style={{ fontFamily: F.medium, fontSize: 14, color: C.muted }}>{t('professionals')}</Text>
          </Pressable>
        </View>

        {/* Catégories en texte */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: '#fff', marginTop: 8 }} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
          {MARKET_CATEGORIES.map((c) => (
            <Pressable key={c.key} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 4, borderWidth: 1, borderColor: C.border, backgroundColor: '#fff' }}>
              <Text style={{ fontFamily: F.medium, fontSize: 13, color: C.text }}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <VerifyBanner />

        {pending ? (
          <Pressable onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} style={[styles.row, { marginHorizontal: 12, marginTop: 8, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: '#EFF4FF', borderWidth: 1, borderColor: '#C7D7FE' }]}>
            <Ionicons name="receipt-outline" size={18} color="#1E40AF" />
            <Text style={{ flex: 1, marginLeft: 10, color: '#1E3A8A', fontFamily: F.semibold, fontSize: 13.5 }}>
              {pending} commande{pending > 1 ? 's' : ''} à confirmer
            </Text>
            <Ionicons name="chevron-forward" size={17} color="#1E40AF" />
          </Pressable>
        ) : null}

        {/* Offres du moment */}
        <View style={{ marginTop: 8, backgroundColor: '#fff' }}>
          <View style={[styles.row, { backgroundColor: '#0B2A6F', paddingHorizontal: 12, paddingVertical: 9 }]}>
            <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: '#fff' }}>{featured.length ? 'Offres du moment' : 'À la une'}</Text>
            <Pressable onPress={() => router.push('/market')} hitSlop={8} style={styles.row}>
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: '#fff' }}>{t('seeAll')}</Text>
              <Ionicons name="chevron-forward" size={15} color="#fff" />
            </Pressable>
          </View>
          {items === null ? (
            <View style={{ height: 230 }} />
          ) : top.length ? (
            <FlatList
              horizontal
              data={top}
              keyExtractor={(l) => l.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ padding: 10, gap: 8 }}
              renderItem={({ item }) => <ListingCard item={item} width={W * 0.38} />}
            />
          ) : (
            <Empty />
          )}
        </View>

        {/* Nouveautés */}
        {items && items.length ? (
          <>
            <Section title="Nouveautés" onMore={() => router.push('/market')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12 }}>
              {items.slice(0, 12).map((l) => (
                <ListingCard key={l.id} item={l} width={COL} />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function HeaderIcon({ icon, label, count, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={{ marginLeft: 14, alignItems: 'center' }}>
      <Ionicons name={icon} size={22} color={C.text} />
      <Text style={{ fontFamily: F.medium, fontSize: 9.5, color: C.text, marginTop: -1 }}>{label}</Text>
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
    <View style={[styles.row, { paddingHorizontal: 12, marginTop: 14, marginBottom: 8 }]}>
      <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 16, color: C.text }}>{title}</Text>
      <Pressable onPress={onMore} hitSlop={8} style={styles.row}>
        <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.accent }}>{t('seeAll')}</Text>
        <Ionicons name="chevron-forward" size={14} color={C.accent} />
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
  top: -4,
  right: 4,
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
