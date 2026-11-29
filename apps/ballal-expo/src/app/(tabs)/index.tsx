import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Dimensions, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { FadeIn, Logo, Pressy, styles } from '@/components/ui';
import { unreadMessages } from '@/lib/api';
import { MARKET_CATEGORIES, marketFeed, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { C, F, people, shadow } from '@/lib/theme';

const W = Dimensions.get('window').width;
const COL = (W - 16 * 2 - 12) / 2;

/** Accueil Bitiki : recherche, bannière, catégories, articles à la une et nouveautés. */
export default function Home() {
  const { session } = useSession();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [list, n] = await Promise.all([marketFeed({ limit: 40 }).catch(() => [] as Listing[]), unreadMessages().catch(() => 0)]);
    setItems(list.filter((l) => l.status === 'active'));
    setUnread(n);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (session) load();
    }, [session, load]),
  );

  const featured = (items ?? []).filter((l) => l.featured || l.oldPriceGnf);
  const top = featured.length ? featured : (items ?? []).slice(0, 8);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      {/* En-tête : logo, messages, assistante */}
      <View style={[styles.row, { paddingHorizontal: 16, height: 56 }]}>
        <View style={{ flex: 1 }}>
          <Logo height={40} />
        </View>
        <Pressy onPress={() => router.push('/messages')} style={headerBtn}>
          <Ionicons name="chatbubble-ellipses-outline" size={21} color={C.text} />
          {unread ? (
            <View style={badge}>
              <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9.5 }}>{unread > 9 ? '9+' : unread}</Text>
            </View>
          ) : null}
        </Pressy>
        <AgentButton />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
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
        {/* Recherche */}
        <Pressy onPress={() => router.push('/market')} style={{ marginHorizontal: 16, marginTop: 6 }}>
          <View style={[styles.row, { backgroundColor: '#fff', height: 50, borderRadius: 25, paddingHorizontal: 18, borderWidth: 1, borderColor: C.border }]}>
            <Ionicons name="search" size={19} color={C.muted} />
            <Text style={{ flex: 1, marginLeft: 10, color: '#94A3B8', fontFamily: F.body, fontSize: 14.5 }}>Rechercher sur Bitiki…</Text>
          </View>
        </Pressy>

        {/* Bannière */}
        <FadeIn>
          <Pressy onPress={() => router.push('/market')} style={{ marginHorizontal: 16, marginTop: 16 }}>
            <LinearGradient colors={['#2F6BFF', '#1A3FB0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 168, borderRadius: 24, overflow: 'hidden', ...shadow }}>
              <View style={{ position: 'absolute', right: -40, top: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.08)' }} />
              <Image source={people.woman_phone} style={{ position: 'absolute', right: -6, bottom: 0, width: 150, height: 168 }} contentFit="contain" contentPosition="bottom" />
              <View style={{ padding: 18, width: '64%' }}>
                <View style={{ alignSelf: 'flex-start', backgroundColor: C.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
                  <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 12 }}>Offres spéciales</Text>
                </View>
                <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 17, lineHeight: 22, marginTop: 10 }}>
                  Tout ce que vous cherchez, <Text style={{ color: '#FFB15C' }}>au même endroit !</Text>
                </Text>
                <View style={[styles.row, { alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }]}>
                  <Text style={{ color: C.primary, fontFamily: F.heavy, fontSize: 13 }}>Découvrir</Text>
                  <Ionicons name="arrow-forward" size={15} color={C.primary} style={{ marginLeft: 4 }} />
                </View>
              </View>
            </LinearGradient>
          </Pressy>
        </FadeIn>

        {/* Catégories */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 18, gap: 4 }}>
          {[...MARKET_CATEGORIES.slice(0, 6).map((c) => ({ key: c.key as string, label: c.label as string, icon: c.icon as string })), { key: 'services', label: 'Services', icon: 'construct' }].map((c, i) => (
            <FadeIn key={c.key} index={i}>
              <Pressy
                onPress={() => (c.key === 'services' ? router.push('/services') : router.push({ pathname: '/market', params: { cat: c.key } }))}
                style={{ alignItems: 'center', width: 74 }}>
                <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: c.key === 'services' ? '#FFF1E6' : '#EEF3FF', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={25} color={c.key === 'services' ? C.accent : C.primary} />
                </View>
                <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 12, color: C.text, marginTop: 6 }}>{c.label}</Text>
              </Pressy>
            </FadeIn>
          ))}
        </ScrollView>

        {/* À la une */}
        <Section title="À la une" icon="flame" onMore={() => router.push('/market')} />
        {items === null ? (
          <View style={{ height: 230 }} />
        ) : top.length ? (
          <FlatList
            horizontal
            data={top}
            keyExtractor={(l) => l.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
            renderItem={({ item, index }) => (
              <FadeIn index={index}>
                <ListingCard item={item} width={W * 0.42} />
              </FadeIn>
            )}
          />
        ) : (
          <Empty />
        )}

        {/* Nouveautés */}
        {items && items.length ? (
          <>
            <Section title="Nouveautés" icon="sparkles" onMore={() => router.push('/market')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 }}>
              {items.slice(0, 12).map((l, i) => (
                <FadeIn key={l.id} index={i % 6}>
                  <ListingCard item={l} width={COL} />
                </FadeIn>
              ))}
            </View>
          </>
        ) : null}

        {/* Services */}
        <Pressy onPress={() => router.push('/services')} style={{ marginHorizontal: 16, marginTop: 22 }}>
          <LinearGradient colors={['#FF9A3D', C.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.row, { borderRadius: 22, padding: 16 }]}>
            <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="construct" size={24} color="#fff" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 15.5 }}>Besoin d’un artisan ?</Text>
              <Text style={{ color: 'rgba(255,255,255,0.9)', fontFamily: F.medium, fontSize: 12.5 }}>Plombier, électricien, coiffeuse… près de chez vous</Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </LinearGradient>
        </Pressy>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, icon, onMore }: { title: string; icon: keyof typeof Ionicons.glyphMap; onMore: () => void }) {
  return (
    <View style={[styles.row, { paddingHorizontal: 16, marginTop: 22, marginBottom: 10 }]}>
      <Ionicons name={icon} size={19} color={C.accent} />
      <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.displayHeavy, fontSize: 18, color: C.text }}>{title}</Text>
      <Pressable onPress={onMore} hitSlop={8} style={styles.row}>
        <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Voir tout</Text>
        <Ionicons name="arrow-forward" size={14} color={C.primary} style={{ marginLeft: 3 }} />
      </Pressable>
    </View>
  );
}

function Empty() {
  return (
    <View style={{ marginHorizontal: 16, padding: 20, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center' }}>
      <Ionicons name="storefront-outline" size={34} color={C.accent} />
      <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text, marginTop: 8 }}>Les premiers articles arrivent</Text>
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 4 }]}>Vendeurs : publiez vos produits depuis votre Espace vendeur.</Text>
    </View>
  );
}

/** Awa, l'assistante : avatar avec un halo qui pulse et un point « en ligne ». */
function AgentButton() {
  const pulse = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1300, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(2200),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Pressy onPress={() => router.push('/assistant')} style={{ marginLeft: 10 }}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 42,
          height: 42,
          borderRadius: 21,
          backgroundColor: C.primary,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
        }}
      />
      <Image source={require('../../../assets/agent.png')} style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: '#fff' }} />
      <View style={{ position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22C55E', borderWidth: 2, borderColor: '#fff' }} />
    </Pressy>
  );
}

const headerBtn = { width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: C.border };
const badge = {
  position: 'absolute' as const,
  top: -2,
  right: -2,
  minWidth: 18,
  height: 18,
  borderRadius: 9,
  backgroundColor: C.accent,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  paddingHorizontal: 4,
  borderWidth: 2,
  borderColor: '#fff',
};
