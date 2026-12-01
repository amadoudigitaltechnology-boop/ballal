import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatbotButton } from '@/components/ChatbotButton';
import { ListingCard } from '@/components/ListingCard';
import { FadeIn, Logo, Pressy, styles } from '@/components/ui';
import { unreadMessages } from '@/lib/api';
import { prefetch } from '@/lib/images';
import { MARKET_CATEGORIES, marketFeed, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F, people, promo } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const W = Dimensions.get('window').width;
const COL = (W - 16 * 2 - 10) / 2;
const BANNER_W = W - 32;
const BANNER_H = 128;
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
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      {/* En-tête : logo, messages, chatbot */}
      <View style={[styles.row, { paddingHorizontal: 16, height: 50 }]}>
        <View style={{ flex: 1 }}>
          <Logo height={32} />
        </View>
        <Pressy onPress={() => router.push('/discover')} style={[headerBtn, { marginRight: 8 }]}>
          <Ionicons name="play-circle-outline" size={20} color={C.text} />
        </Pressy>
        <Pressy onPress={() => router.push('/messages')} style={headerBtn}>
          <Ionicons name="chatbubble-ellipses-outline" size={19} color={C.text} />
          {unread ? (
            <View style={badge}>
              <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9 }}>{unread > 9 ? '9+' : unread}</Text>
            </View>
          ) : null}
        </Pressy>
        <Pressy onPress={() => router.push('/notifications')} style={[headerBtn, { marginLeft: 8 }]}>
          <Ionicons name="notifications-outline" size={19} color={C.text} />
          {bell ? (
            <View style={badge}>
              <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9 }}>{bell > 9 ? '9+' : bell}</Text>
            </View>
          ) : null}
        </Pressy>
        <ChatbotButton />
      </View>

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
        {/* Produits / Professionnels */}
        <View style={[styles.row, { marginHorizontal: 16, marginTop: 4, backgroundColor: '#E6ECF8', borderRadius: 999, padding: 3 }]}>
          <View style={[styles.row, { flex: 1, justifyContent: 'center', height: 34, borderRadius: 999, backgroundColor: '#fff' }]}>
            <Ionicons name="bag-handle" size={15} color={C.accent} />
            <Text style={{ marginLeft: 6, fontFamily: F.bold, fontSize: 13, color: C.text }}>{t('products')}</Text>
          </View>
          <Pressable onPress={() => router.navigate('/pros')} style={[styles.row, { flex: 1, justifyContent: 'center', height: 34 }]}>
            <Ionicons name="construct-outline" size={15} color={C.muted} />
            <Text style={{ marginLeft: 6, fontFamily: F.semibold, fontSize: 13, color: C.muted }}>{t('professionals')}</Text>
          </Pressable>
        </View>

        {/* Recherche */}
        <Pressy onPress={() => router.push('/market')} style={{ marginHorizontal: 16, marginTop: 10 }}>
          <View style={[styles.row, { backgroundColor: '#fff', height: 44, borderRadius: 22, paddingHorizontal: 16, borderWidth: 1, borderColor: C.border }]}>
            <Ionicons name="search" size={18} color={C.muted} />
            <Text style={{ flex: 1, marginLeft: 10, color: '#94A3B8', fontFamily: F.body, fontSize: 14 }}>{t('search')}</Text>
          </View>
        </Pressy>

        {/* Bannière animée */}
        <BannerCarousel />

        {/* Catégories */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 14, gap: 2 }}>
          {[...MARKET_CATEGORIES.slice(0, 6).map((c) => ({ key: c.key as string, label: c.label as string, icon: c.icon as string })), { key: 'services', label: 'Services', icon: 'construct' }].map((c, i) => (
            <FadeIn key={c.key} index={i}>
              <Pressy
                onPress={() => (c.key === 'services' ? router.navigate('/pros') : router.push({ pathname: '/market', params: { cat: c.key } }))}
                style={{ alignItems: 'center', width: 70 }}>
                <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: c.key === 'services' ? C.accentSoft : C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={21} color={c.key === 'services' ? C.accent : C.primary} />
                </View>
                <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 11, color: C.text, marginTop: 5 }}>{c.label}</Text>
              </Pressy>
            </FadeIn>
          ))}
        </ScrollView>

        {/* À la une */}
        {pending ? (
          <Pressy onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} style={{ marginHorizontal: 16, marginTop: 14 }}>
            <LinearGradient colors={['#FF9A3D', C.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.row, { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 }]}>
              <Ionicons name="receipt" size={19} color="#fff" />
              <Text style={{ flex: 1, marginLeft: 10, color: '#fff', fontFamily: F.bold, fontSize: 13.5 }}>
                {pending} nouvelle{pending > 1 ? 's' : ''} commande{pending > 1 ? 's' : ''} à confirmer
              </Text>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </LinearGradient>
          </Pressy>
        ) : null}

        <Section title="À la une" icon="flame" onMore={() => router.push('/market')} />
        {items === null ? (
          <View style={{ height: 210 }} />
        ) : top.length ? (
          <FlatList
            horizontal
            data={top}
            keyExtractor={(l) => l.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            renderItem={({ item, index }) => (
              <FadeIn index={index}>
                <ListingCard item={item} width={W * 0.4} />
              </FadeIn>
            )}
          />
        ) : (
          <Empty />
        )}

        {/* Nouveautés */}
        {items && items.length ? (
          <>
            <Section title="Nouveautés" icon="time" onMore={() => router.push('/market')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
              {items.slice(0, 12).map((l, i) => (
                <FadeIn key={l.id} index={i % 6}>
                  <ListingCard item={l} width={COL} photoHeight={COL * 0.9} />
                </FadeIn>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type Slide = { tag: string; title: string; hi: string; image: number; colors: [string, string, ...string[]]; vertical?: boolean; go: () => void; messages?: string[]; light?: boolean; wide?: boolean };

const SLIDES: Slide[] = [
  {
    tag: 'Offres spéciales',
    title: 'Tout ce que vous cherchez,',
    hi: 'au même endroit !',
    image: people.bitiki_woman,
    colors: ['#FFFFFF', '#FFF1E6'],
    light: true,
    wide: true,
    go: () => router.push('/market'),
    messages: ['Livraison près de chez vous', 'Paiement à la livraison', 'Des promos chaque jour', 'Des vendeurs vérifiés'],
  },
  {
    tag: 'Shopping',
    title: 'Remplissez votre panier,',
    hi: 'sans bouger de chez vous',
    image: promo.cart.src,
    // Dégradé calqué sur le fond jaune de la photo : aucune démarcation.
    colors: ['#FECA04', '#FDDA03', '#FDC903', '#FDE81D'],
    vertical: true,
    light: true,
    wide: true,
    go: () => router.push('/market'),
    messages: ['Téléphones, mode, maison…', 'Des milliers d’articles', 'Commande en 1 minute'],
  },
  {
    tag: 'Services',
    title: 'Un artisan de confiance,',
    hi: 'en quelques minutes',
    image: people.builder,
    colors: ['#FF9A3D', '#F06400'],
    go: () => router.navigate('/pros'),
    messages: ['Plombiers, électriciens, coiffeuses…', 'Contact direct par message', 'Profils vérifiés et notés'],
  },
  {
    tag: 'Vendeurs',
    title: 'Vendez vos produits',
    hi: 'partout en Afrique',
    image: people.delivery,
    colors: ['#0B2A6F', '#1A56DB'],
    go: () => router.push('/seller'),
    messages: ['Publiez en 1 minute', 'Boostez vos articles', 'Suivez vos commandes'],
  },
];

/** Bannière fine qui défile toute seule ; le personnage flotte et des messages passent l'un après l'autre. */
function BannerCarousel() {
  const list = useRef<FlatList<Slide>>(null);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      setPage((p) => {
        const n = (p + 1) % SLIDES.length;
        list.current?.scrollToOffset({ offset: n * (BANNER_W + 10), animated: true });
        return n;
      });
    }, 4500);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={{ marginTop: 12 }}>
      <FlatList
        ref={list}
        horizontal
        data={SLIDES}
        keyExtractor={(s) => s.tag}
        showsHorizontalScrollIndicator={false}
        snapToInterval={BANNER_W + 10}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / (BANNER_W + 10)))}
        renderItem={({ item, index }) => <BannerSlide slide={item} active={index === page} />}
      />
      <View style={[styles.row, { justifyContent: 'center', marginTop: 8, gap: 4 }]}>
        {SLIDES.map((s, i) => (
          <View key={s.tag} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? C.primary : '#CBD5E1' }} />
        ))}
      </View>
    </View>
  );
}

function BannerSlide({ slide, active }: { slide: Slide; active: boolean }) {
  const float = useState(() => new Animated.Value(0))[0];
  const msg = useState(() => new Animated.Value(1))[0];
  const [m, setM] = useState(0);
  const messages = slide.messages ?? [];

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1600, useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  useEffect(() => {
    if (!active || messages.length < 2) return;
    const t = setInterval(() => {
      Animated.timing(msg, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setM((v) => (v + 1) % messages.length);
        Animated.timing(msg, { toValue: 1, duration: 260, useNativeDriver: true }).start();
      });
    }, 1700);
    return () => clearInterval(t);
  }, [active, messages.length, msg]);

  return (
    <Pressy onPress={slide.go} style={{ width: BANNER_W }}>
      <LinearGradient
        colors={slide.colors}
        start={{ x: 0, y: 0 }}
        end={slide.vertical ? { x: 0, y: 1 } : { x: 1, y: 1 }}
        style={{ height: BANNER_H, borderRadius: 20, overflow: 'hidden', borderWidth: slide.light && slide.colors[0] === '#FFFFFF' ? 1 : 0, borderColor: C.border }}>
        {!slide.light ? <View style={{ position: 'absolute', right: -30, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.09)' }} /> : null}
        <Animated.View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: BANNER_W * (slide.wide ? 0.5 : 0.44),
            height: slide.wide ? BANNER_H : BANNER_H - 6,
            // Les visuels pleine hauteur restent fixes : rien n'est coupé ni décollé du fond.
            transform: slide.wide ? [] : [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
          }}>
          <Image source={slide.image} style={{ flex: 1 }} contentFit="contain" contentPosition="bottom right" />
        </Animated.View>
        <View style={{ paddingHorizontal: 14, paddingVertical: 12, width: '60%', flex: 1, justifyContent: 'space-between' }}>
          <View>
            <View style={{ alignSelf: 'flex-start', backgroundColor: slide.light ? C.accent : 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
              <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10.5 }}>{slide.tag}</Text>
            </View>
            <Text style={{ color: slide.light ? C.primaryDark : '#fff', fontFamily: F.display, fontSize: 14, lineHeight: 18, marginTop: 6 }}>
              {slide.title} <Text style={{ color: slide.light ? (slide.colors[0] === '#FFFFFF' ? C.accent : C.primary) : '#FFD08A' }}>{slide.hi}</Text>
            </Text>
          </View>
          {messages.length ? (
            <Animated.View
              style={[
                styles.row,
                { alignSelf: 'flex-start', backgroundColor: slide.light ? C.primary : '#fff', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, maxWidth: '100%' },
                { opacity: msg, transform: [{ translateY: msg.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
              ]}>
              <Ionicons name="checkmark-circle" size={13} color={slide.light ? '#fff' : C.success} />
              <Text numberOfLines={1} style={{ marginLeft: 4, color: slide.light ? '#fff' : C.text, fontFamily: F.bold, fontSize: 11 }}>{messages[m % messages.length]}</Text>
            </Animated.View>
          ) : null}
        </View>
      </LinearGradient>
    </Pressy>
  );
}

function Section({ title, icon, onMore }: { title: string; icon: keyof typeof Ionicons.glyphMap; onMore: () => void }) {
  useLang();
  return (
    <View style={[styles.row, { paddingHorizontal: 16, marginTop: 18, marginBottom: 8 }]}>
      <Ionicons name={icon} size={16} color={C.accent} />
      <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.display, fontSize: 16, color: C.text }}>{title}</Text>
      <Pressable onPress={onMore} hitSlop={8} style={styles.row}>
        <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.primary }}>{t('seeAll')}</Text>
        <Ionicons name="chevron-forward" size={14} color={C.primary} />
      </Pressable>
    </View>
  );
}

function Empty() {
  return (
    <View style={{ marginHorizontal: 16, padding: 18, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center' }}>
      <Ionicons name="storefront-outline" size={30} color={C.accent} />
      <Text style={{ fontFamily: F.display, fontSize: 14.5, color: C.text, marginTop: 6 }}>Les premiers articles arrivent</Text>
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 4, fontSize: 13 }]}>Vendeurs : publiez vos produits depuis votre Espace vendeur.</Text>
    </View>
  );
}

const headerBtn = { width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: C.border };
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
