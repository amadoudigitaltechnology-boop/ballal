import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Dimensions, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { ListingCard } from '@/components/ListingCard';
import { Logo, styles } from '@/components/ui';
import { unreadMessages } from '@/lib/api';
import { prefetch } from '@/lib/images';
import { VerifyBanner } from '@/components/VerifyBanner';
import { schedulePromoNudges } from '@/lib/push';
import { gnf, MARKET_CATEGORIES, marketFeed, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const W = Dimensions.get('window').width;
const COL = (W - 16 * 2 - 10) / 2;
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

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* En-tête bleu Bitiki : logo, raccourcis, recherche, rubriques */}
      <View style={{ backgroundColor: C.primary, paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 6 }}>
        <View style={[styles.row, { height: 40 }]}>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <View style={{ backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Logo height={22} />
            </View>
          </View>
          <HeaderIcon icon="play-circle-outline" label="Vidéos" onPress={() => router.push('/discover')} />
          <HeaderIcon icon="sparkles-outline" label="Chatbot" onPress={() => router.push('/assistant')} />
          <HeaderIcon icon="chatbubble-ellipses-outline" label="Messages" count={unread} onPress={() => router.push('/messages')} />
          <HeaderIcon icon="notifications-outline" label="Notifications" count={bell} onPress={() => router.push('/notifications')} />
        </View>
        <View style={[styles.row, { marginTop: 8, height: 42, borderRadius: 21, backgroundColor: '#fff', paddingLeft: 14, paddingRight: 4 }]}>
          <Pressable onPress={() => router.push('/market')} style={[styles.row, { flex: 1, height: '100%' }]}>
            <Ionicons name="search" size={18} color="#64748B" />
            <Text style={{ flex: 1, marginLeft: 8, color: '#64748B', fontFamily: F.body, fontSize: 14 }} numberOfLines={1}>Rechercher sur Bitiki</Text>
          </Pressable>
          <Pressable onPress={() => router.push({ pathname: '/market', params: { photo: '1' } })} hitSlop={6} accessibilityLabel="Recherche par photo" style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera-outline" size={20} color="#334155" />
          </Pressable>
          <Pressable onPress={() => router.push('/market')} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: C.primary, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: '#fff' }}>Chercher</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 18, paddingTop: 10, paddingBottom: 4 }}>
          <View style={{ borderBottomWidth: 2, borderBottomColor: '#fff', paddingBottom: 4 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>Pour vous</Text>
          </View>
          {MARKET_CATEGORIES.map((c) => (
            <Pressable key={c.key} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ paddingBottom: 6 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 14, color: '#DBE6FF' }}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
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
        {/* Publicités : les annonces sponsorisées des vendeurs, en premier, posées sur le bleu de l'en-tête */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 96, backgroundColor: C.primary, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 }} />
        {ads.length ? <AdCarousel ads={ads} /> : <View style={{ height: 12 }} />}

        {/* Catégories en icônes rondes */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: 4, gap: 4 }}>
          {MARKET_CATEGORIES.map((c, i) => (
            <Pressable key={c.key} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ width: 72, alignItems: 'center' }}>
              <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: CAT_TINTS[i % CAT_TINTS.length][0], alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={24} color={CAT_TINTS[i % CAT_TINTS.length][1]} />
              </View>
              <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 11.5, color: C.text, marginTop: 6 }}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Garanties, comme sur les grandes places de marché */}
        <View style={[styles.row, { marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingVertical: 10 }]}>
          {(
            [
              ['cash-outline', 'Paiement', 'à la livraison'],
              ['bicycle-outline', 'Livraison', 'par Bitiki'],
              ['shield-checkmark-outline', 'Vendeurs', 'vérifiés'],
            ] as const
          ).map(([icon, a, b], i) => (
            <View key={icon} style={[styles.row, { flex: 1, justifyContent: 'center', gap: 6, borderLeftWidth: i ? 1 : 0, borderLeftColor: C.border }]}>
              <Ionicons name={icon} size={18} color={C.primary} />
              <View>
                <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.text }}>{a}</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 10.5, color: C.muted }}>{b}</Text>
              </View>
            </View>
          ))}
        </View>

        <VerifyBanner />

        {pending ? (
          <Pressable onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} style={[styles.row, { marginHorizontal: 16, marginTop: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: C.primarySoft }]}>
            <Ionicons name="receipt-outline" size={18} color={C.primary} />
            <Text style={{ flex: 1, marginLeft: 10, color: '#1E3A8A', fontFamily: F.bold, fontSize: 14 }}>
              {pending} commande{pending > 1 ? 's' : ''} à confirmer
            </Text>
            <Ionicons name="chevron-forward" size={17} color={C.primary} />
          </Pressable>
        ) : null}

        {/* Ventes flash : promotions avec compte à rebours jusqu'à minuit */}
        {top.length > 1 ? (
          <View style={{ marginTop: 16, marginHorizontal: 12, borderRadius: 20, backgroundColor: '#E6EEFF', paddingBottom: 14, paddingTop: 14 }}>
            <View style={[styles.row, { paddingHorizontal: 14, marginBottom: 12, gap: 8 }]}>
              <Ionicons name="flash" size={18} color={C.primary} />
              <Text style={{ fontFamily: F.heavy, fontSize: 17, color: C.text }}>{featured.length ? 'Ventes flash' : 'Populaires'}</Text>
              {featured.length ? <Countdown /> : null}
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => router.push('/market')} hitSlop={8}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>{t('seeAll')}</Text>
              </Pressable>
            </View>
            <FlatList
              horizontal
              data={top}
              keyExtractor={(l) => l.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 14, gap: 10 }}
              renderItem={({ item }) => <FlashCard item={item} />}
            />
          </View>
        ) : null}

        {/* Nouveautés */}
        {items === null ? (
          <View style={{ height: 230 }} />
        ) : items.length ? (
          <>
            <Section title="Nouveautés" onMore={() => router.push('/market')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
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

const AD_W = W - 32;
/** Couleurs douces des catégories (fond, icône), sans jaune ni orange. */
const CAT_TINTS: [string, string][] = [
  ['#E0EAFF', '#1A56DB'],
  ['#DDF4F1', '#0F8A7E'],
  ['#EEE7FF', '#6D3FD6'],
  ['#FCE7F1', '#C0266D'],
  ['#E3F6E8', '#1F8A45'],
  ['#E4ECF7', '#2D4E7E'],
  ['#E5F3FF', '#0B6FB8'],
  ['#F1E9FB', '#8B3FB8'],
];

/** Compte à rebours jusqu'à minuit, en blocs « 05 : 12 : 40 ». */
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
    <View style={[styles.row, { gap: 3, marginLeft: 4 }]} accessibilityLabel={`Se termine dans ${parts[0]} heures ${parts[1]} minutes`}>
      {parts.map((p, i) => (
        <View key={i} style={styles.row}>
          <View style={{ backgroundColor: C.primary, borderRadius: 5, paddingHorizontal: 4, paddingVertical: 2 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: '#fff' }}>{p}</Text>
          </View>
          {i < 2 ? <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.primary, marginLeft: 3 }}>:</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Carte compacte des ventes flash : photo carrée, prix, réduction, barre d'intérêt. */
function FlashCard({ item }: { item: Listing }) {
  const off = item.oldPriceGnf && item.oldPriceGnf > item.priceGnf ? Math.round((1 - item.priceGnf / item.oldPriceGnf) * 100) : 0;
  const heat = Math.min(100, 20 + item.views * 4);
  return (
    <Pressable onPress={() => router.push(`/market/${item.id}`)} style={{ width: 128, backgroundColor: '#fff', borderRadius: 14, padding: 5 }}>
      <View style={{ width: 118, height: 118, borderRadius: 12, overflow: 'hidden', backgroundColor: '#EEF2F8' }}>
        {item.photos[0] ? <Image source={marketPhoto(item.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
        {off ? (
          <View style={{ position: 'absolute', left: 0, top: 0, backgroundColor: C.primary, borderBottomRightRadius: 10, paddingHorizontal: 6, paddingVertical: 3 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 11, color: '#fff' }}>-{off} %</Text>
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 14, color: C.text, marginTop: 6 }}>{gnf(item.priceGnf)}</Text>
      {off ? <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 11, color: '#94A3B8', textDecorationLine: 'line-through' }}>{gnf(item.oldPriceGnf ?? 0)}</Text> : null}
      <View style={{ height: 5, borderRadius: 3, backgroundColor: C.primarySoft, marginTop: 5, overflow: 'hidden' }}>
        <View style={{ width: `${heat}%`, height: 5, backgroundColor: C.primary }} />
      </View>
      <Text style={{ fontFamily: F.medium, fontSize: 10.5, color: C.muted, marginTop: 3 }}>{item.views} vues</Text>
    </Pressable>
  );
}

/** Carrousel des publicités : photo pleine largeur, mention « Sponsorisé », défile tout seul. */
function AdCarousel({ ads }: { ads: Listing[] }) {
  const ref = useRef<FlatList<Listing>>(null);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (ads.length < 2) return;
    let reduce = false;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduce = v)).catch(() => undefined);
    const t = setInterval(() => {
      if (reduce) return;
      setIdx((i) => {
        const n = (i + 1) % ads.length;
        ref.current?.scrollToOffset({ offset: n * (AD_W + 10), animated: true });
        return n;
      });
    }, 4500);
    return () => clearInterval(t);
  }, [ads.length]);
  return (
    <View style={{ marginTop: 12 }}>
      <FlatList
        ref={ref}
        horizontal
        data={ads}
        keyExtractor={(l) => l.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={AD_W + 10}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / (AD_W + 10)))}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/market/${item.id}`)} style={{ width: AD_W, height: 172, borderRadius: 18, overflow: 'hidden', backgroundColor: '#E6ECF6' }}>
            {item.photos[0] ? <Image source={marketPhoto(item.photos[0])} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
            <View style={{ position: 'absolute', left: 10, top: 10, backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: '#334155' }}>{item.featured ? 'Sponsorisé' : 'Populaire'}</Text>
            </View>
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: 'rgba(15,23,42,0.55)' }}>
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: '#fff' }}>{item.title}</Text>
              <View style={[styles.row, { marginTop: 2 }]}>
                <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 16, color: '#fff' }}>{gnf(item.priceGnf)}</Text>
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: '#fff' }}>Voir</Text>
                <Ionicons name="chevron-forward" size={14} color="#fff" />
              </View>
            </View>
          </Pressable>
        )}
      />
      {ads.length > 1 ? (
        <View style={[styles.row, { justifyContent: 'center', gap: 5, marginTop: 8 }]}>
          {ads.map((a, i) => (
            <View key={a.id} style={{ width: i === idx ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === idx ? C.primary : '#CBD5E1' }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function HeaderIcon({ icon, label, count, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityLabel={label} style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={23} color="#fff" />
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
    <View style={[styles.row, { paddingHorizontal: 16, marginTop: 16, marginBottom: 10 }]}>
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
