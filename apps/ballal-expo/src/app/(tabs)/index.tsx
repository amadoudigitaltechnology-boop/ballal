import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Dimensions, Easing, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { ListingCard } from '@/components/ListingCard';
import { FadeIn, styles } from '@/components/ui';
import { unreadMessages } from '@/lib/api';
import { prefetch } from '@/lib/images';
import { VerifyBanner } from '@/components/VerifyBanner';
import { schedulePromoNudges } from '@/lib/push';
import { gnf, gnfShort, MARKET_CATEGORIES, marketFeed, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F, logo } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const W = Dimensions.get('window').width;
const COL = (W - 8 * 2 - 8) / 2;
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

  const ads = (featured.length ? featured : top).slice(0, 6);
  const topKey = top.map((l) => l.id).join(',');
  const nudged = useRef('');
  useEffect(() => {
    if (!top.length || nudged.current === topKey) return;
    nudged.current = topKey;
    schedulePromoNudges(top, gnf);
  });

  const cats = MARKET_CATEGORIES.map((c) => ({ ...c, photo: (items ?? []).find((l) => l.category === c.key && l.photos[0])?.photos[0] ?? null }));
  const alerts = bell + unread;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* En-tête AliExpress : logo, points, cloche — puis la recherche à bord noir */}
      <View style={{ backgroundColor: '#fff', paddingTop: insets.top + 4, paddingHorizontal: 14, paddingBottom: 8 }}>
        <View style={[styles.row, { height: 40 }]}>
          <Image source={logo} tintColor={C.primary} style={{ height: 34, width: 34 * 2.09 }} contentFit="contain" accessibilityLabel="Bitiki" />
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => router.push('/rewards')} style={[styles.row, { backgroundColor: C.goldSoft, borderRadius: 16, paddingLeft: 4, paddingRight: 10, height: 30, marginRight: 12 }]}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#F5B700', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="flash" size={13} color="#fff" />
            </View>
            <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.text, marginLeft: 6 }}>Points à gagner</Text>
            <Ionicons name="chevron-forward" size={13} color={C.text} />
          </Pressable>
          <Pressable onPress={() => router.push('/notifications')} hitSlop={8} accessibilityLabel="Notifications">
            <Ionicons name="notifications-outline" size={26} color={C.text} />
            {alerts ? (
              <View style={badge}>
                <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10 }}>{alerts > 99 ? '99' : alerts}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        <SearchBar />
      </View>

      <ScrollView
        style={{ backgroundColor: C.bg }}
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
            colors={[C.primary]}
          />
        }>
        <View style={{ backgroundColor: '#fff', paddingBottom: 8 }}>
          {/* Bandeau de confiance */}
          <Promises />

          {/* Publicités sponsorisées en premier, dans le bloc jaune « Offres du jour » */}
          {ads.length ? (
            <FadeIn style={{ marginHorizontal: 14, marginTop: 10, borderRadius: 12, backgroundColor: C.goldSoft, paddingHorizontal: 8, paddingVertical: 7 }}>
              <View style={[styles.row, { marginBottom: 6, paddingHorizontal: 2 }]}>
                <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text }}>{featured.length ? 'Offres du jour' : 'Populaires'}</Text>
                <View style={{ flex: 1 }} />
                {featured.length ? <Countdown /> : null}
                <Pressable onPress={() => router.push('/market')} hitSlop={8} style={{ marginLeft: 6 }}>
                  <Ionicons name="chevron-forward" size={18} color={C.text} />
                </Pressable>
              </View>
              <FlatList
                horizontal
                data={ads}
                keyExtractor={(l) => l.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
                renderItem={({ item, index }) => <DealCard item={item} index={index} />}
              />
            </FadeIn>
          ) : null}

          {/* Catégories : grandes images d'objets et libellés, « Pour vous » souligné */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 10, gap: 0 }}>
            <View style={{ width: 66, alignItems: 'center' }}>
              <View style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="heart" size={34} color={C.primary} />
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.text, marginTop: 3 }}>Pour vous</Text>
              <View style={{ width: 18, height: 2.5, borderRadius: 2, backgroundColor: C.text, marginTop: 3 }} />
            </View>
            {cats.map((c, i) => (
              <Press key={c.key} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ width: 66, alignItems: 'center' }}>
                <View style={{ width: 42, height: 42, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.photo ? '#F5F5F5' : 'transparent' }}>
                  {c.photo ? (
                    <Image source={marketPhoto(c.photo)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
                  ) : (
                    <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={28} color={CAT_COLORS[i % CAT_COLORS.length]} />
                  )}
                </View>
                <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 11.5, color: C.text, marginTop: 3 }}>{c.label}</Text>
              </Press>
            ))}
          </ScrollView>
        </View>

        <VerifyBanner />

        {pending ? (
          <Pressable onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} style={[styles.row, { marginHorizontal: 8, marginTop: 8, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: C.primarySoft }]}>
            <Ionicons name="receipt-outline" size={18} color={C.primary} />
            <Text style={{ flex: 1, marginLeft: 10, color: C.primaryDark, fontFamily: F.bold, fontSize: 14 }}>
              {pending} commande{pending > 1 ? 's' : ''} à confirmer
            </Text>
            <Ionicons name="chevron-forward" size={17} color={C.primary} />
          </Pressable>
        ) : null}

        {/* Bannière verte « Livraison Bitiki », comme la bannière Local d'AliExpress */}
        <FadeIn index={1}>
          <Pressable onPress={() => router.push('/market')} style={[styles.row, { marginHorizontal: 8, marginTop: 8, borderRadius: 12, backgroundColor: C.green, paddingLeft: 14, paddingRight: 10, height: 56, overflow: 'hidden' }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.heavy, fontSize: 15, color: C.gold }}>Livraison en 24 h</Text>
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: '#fff' }}>Payez seulement à la réception</Text>
            </View>
            <Truck />
          </Pressable>
        </FadeIn>

        {/* Raccourcis façon Alibaba */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 6, paddingTop: 8 }}>
          {SHORTCUTS.map((q, i) => (
            <FadeIn key={q.label} index={i}>
              <Press onPress={() => router.push(q.href as never)} style={[styles.row, { backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, height: 48, width: 150 }]}>
                <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: q.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={q.icon} size={17} color={q.color} />
                </View>
                <Text numberOfLines={2} style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 12.5, color: C.text, lineHeight: 15 }}>{q.label}</Text>
              </Press>
            </FadeIn>
          ))}
        </ScrollView>

        {items && items.length > 3 ? (
          <>
            <Rail title="Nouveautés" items={[...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12)} />
            <Rail title="Petits prix" items={[...items].filter((l) => l.priceGnf > 0).sort((a, b) => a.priceGnf - b.priceGnf).slice(0, 12)} sub="À partir de" />
            <Rail title="Les plus vus" items={[...items].sort((a, b) => b.views - a.views).slice(0, 12)} views />
          </>
        ) : null}

        {items && items.length ? <Text style={{ fontFamily: F.heavy, fontSize: 17, color: C.text, marginHorizontal: 14, marginTop: 14 }}>Pour vous</Text> : null}

        {/* Pour vous : grille de produits */}
        {items === null ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, marginTop: 8 }}>
            {[0, 1, 2, 3].map((k) => (
              <Skeleton key={k} />
            ))}
          </View>
        ) : items.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, marginTop: 8 }}>
            {items.slice(0, 30).map((l, i) => (
              <FadeIn key={l.id} index={i % 6}>
                <ListingCard item={l} width={COL} />
              </FadeIn>
            ))}
          </View>
        ) : (
          <Empty />
        )}
      </ScrollView>
    </View>
  );
}

const DEAL = (W - 28 - 16 - 24) / 4.3;
const RAIL = (W - 16 - 18) / 3.4;
const SHORTCUTS: { label: string; href: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }[] = [
  { label: 'Explorer par catégories', href: '/categories', icon: 'grid', color: '#FF7A00', bg: '#FFF1E5' },
  { label: 'Trouver un pro', href: '/pros', icon: 'construct', color: C.green, bg: '#E6F7EE' },
  { label: 'Vendre un article', href: '/market/new', icon: 'add-circle', color: C.primary, bg: C.primarySoft },
  { label: 'Toutes les offres', href: '/market', icon: 'pricetags', color: '#0A84FF', bg: '#E8F2FF' },
];

/** Rangée défilante façon Alibaba : titre + flèche, petites photos, prix en dessous. */
function Rail({ title, items, sub, views }: { title: string; items: Listing[]; sub?: string; views?: boolean }) {
  return (
    <View style={{ backgroundColor: '#fff', marginTop: 8, paddingVertical: 10 }}>
      <Pressable onPress={() => router.push('/market')} style={[styles.row, { paddingHorizontal: 14, marginBottom: 8 }]}>
        <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 16.5, color: C.text }}>{title}</Text>
        <Ionicons name="arrow-forward" size={20} color={C.text} />
      </Pressable>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(l) => l.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 8, gap: 6 }}
        renderItem={({ item, index }) => (
          <FadeIn index={index % 6}>
            <Press onPress={() => router.push(`/market/${item.id}`)} style={{ width: RAIL }}>
              <View style={{ width: RAIL, height: RAIL, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F5F5F5' }}>
                {item.photos[0] ? <Image source={marketPhoto(item.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : null}
              </View>
              {sub ? <Text style={{ fontFamily: F.body, fontSize: 11, color: C.muted, marginTop: 4 }}>{sub}</Text> : null}
              <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 13.5, color: C.text, marginTop: sub ? 0 : 4 }}>{gnfShort(item.priceGnf)}</Text>
              <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.muted }}>{views ? `${item.views} vues` : item.title}</Text>
            </Press>
          </FadeIn>
        )}
      />
    </View>
  );
}
const CAT_COLORS = ['#E8213B', '#191919', '#00A650', '#7B2FF7', '#0A84FF', '#FF7A00', '#C2185B', '#5D4037'];
const HINTS = ['iPhone 13', 'robe en wax', 'climatiseur', 'chaussures homme', 'télévision', 'sac à main'];

/** Barre de recherche AliExpress : bord noir, appareil photo, suggestions qui défilent, bouton noir. */
function SearchBar() {
  const [h, setH] = useState(0);
  const y = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(y, { toValue: 1, duration: 250, useNativeDriver: true }).start(() => {
        setH((v) => (v + 1) % HINTS.length);
        y.setValue(-1);
        Animated.timing(y, { toValue: 0, duration: 250, useNativeDriver: true }).start();
      });
    }, 3000);
    return () => clearInterval(t);
  }, [y]);
  return (
    <View style={[styles.row, { marginTop: 6, height: 44, borderRadius: 22, borderWidth: 2, borderColor: C.text, backgroundColor: '#fff', paddingLeft: 12, paddingRight: 3 }]}>
      <Pressable onPress={() => router.push({ pathname: '/market', params: { photo: '1' } })} hitSlop={8} accessibilityLabel="Recherche par photo">
        <Ionicons name="camera-outline" size={22} color={C.text} />
      </Pressable>
      <View style={{ width: 1, height: 18, backgroundColor: '#D0D0D0', marginHorizontal: 10 }} />
      <Pressable onPress={() => router.push('/market')} style={{ flex: 1, height: '100%', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={{ opacity: y.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: y.interpolate({ inputRange: [-1, 0, 1], outputRange: [12, 0, -12] }) }] }}>
          <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 15, color: C.text }}>{HINTS[h]}</Text>
        </Animated.View>
      </Pressable>
      <Pressable onPress={() => router.push('/market')} accessibilityLabel="Rechercher" style={{ width: 52, height: 34, borderRadius: 17, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="search" size={19} color="#fff" />
      </Pressable>
    </View>
  );
}

/** Zone cliquable qui s'enfonce légèrement au toucher. */
function Press({ children, onPress, style }: { children: React.ReactNode; onPress: () => void; style?: object }) {
  const s = useState(() => new Animated.Value(1))[0];
  const to = (v: number) => Animated.spring(s, { toValue: v, friction: 5, tension: 300, useNativeDriver: true }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => to(0.93)} onPressOut={() => to(1)}>
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Camion qui roule doucement sur la bannière verte. */
function Truck() {
  const x = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(x, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(x, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [x]);
  return (
    <Animated.View style={{ transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-4, 4] }) }, { translateY: x.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -2, 0] }) }] }}>
      <Ionicons name="bus" size={36} color="#fff" />
    </Animated.View>
  );
}

function Skeleton() {
  const v = useState(() => new Animated.Value(0.5))[0];
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 600, useNativeDriver: true }), Animated.timing(v, { toValue: 0.5, duration: 600, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <Animated.View style={{ width: COL, opacity: v, backgroundColor: '#fff', borderRadius: 10, overflow: 'hidden' }}>
      <View style={{ height: COL, backgroundColor: '#ECECEC' }} />
      <View style={{ height: 12, margin: 10, borderRadius: 6, backgroundColor: '#ECECEC' }} />
      <View style={{ height: 12, marginHorizontal: 10, marginBottom: 12, width: '50%', borderRadius: 6, backgroundColor: '#ECECEC' }} />
    </Animated.View>
  );
}

/** Compte à rebours jusqu'à minuit, en blocs noirs « 05 : 12 : 40 ». */
function Countdown() {
  const left = () => {
    const now = new Date();
    const end = new Date(now);
    end.setHours(24, 0, 0, 0);
    return Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
  };
  const [sec, setSec] = useState(left);
  useEffect(() => {
    const t = setInterval(() => setSec(left()), 1000);
    return () => clearInterval(t);
  }, []);
  const parts = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, '0'));
  return (
    <View style={[styles.row, { gap: 2 }]} accessibilityLabel={`Se termine dans ${parts[0]} heures ${parts[1]} minutes`}>
      <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.text, marginRight: 4 }}>Fin dans</Text>
      {parts.map((p, i) => (
        <View key={i} style={styles.row}>
          <View style={{ backgroundColor: C.text, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 2 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 12, color: '#fff' }}>{p}</Text>
          </View>
          {i < 2 ? <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.text, marginHorizontal: 1 }}>:</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Carte d'offre : photo carrée, prix rouge, vues. */
function DealCard({ item, index }: { item: Listing; index: number }) {
  const off = item.oldPriceGnf && item.oldPriceGnf > item.priceGnf ? Math.round((1 - item.priceGnf / item.oldPriceGnf) * 100) : 0;
  return (
    <FadeIn index={index}>
      <Press onPress={() => router.push(`/market/${item.id}`)} style={{ width: DEAL }}>
        <View style={{ width: DEAL, height: DEAL, borderRadius: 8, overflow: 'hidden', backgroundColor: '#fff' }}>
          {item.photos[0] ? <Image source={marketPhoto(item.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : null}
          {off ? (
            <View style={{ position: 'absolute', left: 0, top: 0, backgroundColor: C.primary, borderBottomRightRadius: 8, paddingHorizontal: 5, paddingVertical: 2 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: '#fff' }}>-{off}%</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 13.5, color: C.primary, marginTop: 3 }}>{gnfShort(item.priceGnf)}</Text>
      </Press>
    </FadeIn>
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
  top: -6,
  right: -8,
  minWidth: 20,
  height: 18,
  borderRadius: 9,
  backgroundColor: C.primary,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  paddingHorizontal: 4,
  borderWidth: 1.5,
  borderColor: '#fff',
};

const PROMISES: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'shield-checkmark', title: 'Paiement à la livraison partout en Guinée', text: 'Vous payez seulement quand vous recevez votre article, en espèces ou par mobile money. Rien à payer à l’avance.' },
  { icon: 'return-down-back', title: 'Article non conforme ? Refusez-le', text: 'À la livraison, vérifiez l’article. S’il ne correspond pas à l’annonce, refusez-le : vous ne payez rien.' },
  { icon: 'bus', title: 'Livraison suivie en direct', text: 'Suivez votre livreur sur la carte, et discutez avec lui et le vendeur dans la même conversation.' },
  { icon: 'checkmark-done-circle', title: 'Vendeurs vérifiés par Bitiki', text: 'Le badge rouge « Vérifié » signale les boutiques dont Bitiki a contrôlé l’identité et l’activité.' },
  { icon: 'headset', title: 'Un problème ? On vous aide', text: 'Notre équipe répond sur WhatsApp et dans l’application, et l’assistante Aïcha répond tout de suite.' },
];

/** Engagements Bitiki : un bandeau qui change de message tout seul ; un toucher ouvre le détail. */
function Promises() {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(y, { toValue: 1, duration: 260, useNativeDriver: true }).start(() => {
        setI((v) => (v + 1) % PROMISES.length);
        y.setValue(-1);
        Animated.timing(y, { toValue: 0, duration: 260, useNativeDriver: true }).start();
      });
    }, 3200);
    return () => clearInterval(t);
  }, [y]);
  const p = PROMISES[i];
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.row, { marginHorizontal: 14, marginTop: 2, backgroundColor: '#F7F7F7', borderRadius: 8, paddingHorizontal: 12, height: 38, overflow: 'hidden' }]}>
        <Animated.View style={[styles.row, { flex: 1, opacity: y.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: y.interpolate({ inputRange: [-1, 0, 1], outputRange: [14, 0, -14] }) }] }]}>
          <Ionicons name={p.icon} size={19} color={C.green} />
          <Text numberOfLines={1} style={{ flex: 1, marginLeft: 10, fontFamily: F.body, fontSize: 13, color: C.text }}>{p.title}</Text>
        </Animated.View>
        <Ionicons name="chevron-forward" size={15} color={C.text} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 30 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD', marginBottom: 12 }} />
          <View style={styles.row}>
            <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 19, color: C.text }}>Les engagements Bitiki</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.text} />
            </Pressable>
          </View>
          {PROMISES.map((x) => (
            <View key={x.title} style={[styles.row, { alignItems: 'flex-start', marginTop: 16 }]}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#E9F9EF', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={x.icon} size={19} color={C.green} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{x.title}</Text>
                <Text style={{ fontFamily: F.body, fontSize: 13.5, color: '#666', marginTop: 2, lineHeight: 19 }}>{x.text}</Text>
              </View>
            </View>
          ))}
        </View>
      </Modal>
    </>
  );
}
