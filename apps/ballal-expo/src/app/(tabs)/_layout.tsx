import { useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, Tabs, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Keyboard, Pressable, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/T';
import { unreadMessages } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cartCount, useCart } from '@/lib/shop';
import { C, F, people } from '@/lib/theme';
import { Image } from 'expo-image';

type IconName = 'home' | 'grid' | 'chatbox-ellipses' | 'cart' | 'person' | 'bicycle' | 'stats-chart';

function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  const s = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    if (!focused) return;
    s.setValue(0.8);
    Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [focused, s]);
  return (
    <Animated.View style={{ transform: [{ scale: s }] }}>
      <Ionicons name={focused ? name : `${name}-outline`} size={23} color={color as string} />
    </Animated.View>
  );
}

/** Bouton de l'assistant IA, posé en bas à droite, qui « respire » et lance des ondes. */
function AiButton() {
  const wave = useState(() => new Animated.Value(0))[0];
  const breathe = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    let a: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) return;
        a = Animated.parallel([
          Animated.loop(Animated.timing(wave, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true })),
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
              Animated.timing(breathe, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            ]),
          ),
        ]);
        a.start();
      })
      .catch(() => undefined);
    return () => a?.stop();
  }, [wave, breathe]);
  const ring = (delay: number) => {
    const v = Animated.modulo(Animated.add(wave, delay), 1);
    return (
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: C.primary,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
        }}
      />
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 14, bottom: Math.round(Dimensions.get('window').height * 0.3), alignItems: 'center', justifyContent: 'center', width: 40, height: 40 }}>
      {ring(0)}
      {ring(0.5)}
      <Animated.View style={{ transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>
        <Pressable
          accessibilityLabel="Assistant IA Bitiki"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            router.push('/assistant');
          }}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff', shadowColor: C.primary, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
          <Image source={people.aicha_ai} style={{ width: 36, height: 36, borderRadius: 18 }} contentFit="cover" />
          <View style={{ position: 'absolute', bottom: -5, flexDirection: 'row', alignItems: 'center', backgroundColor: C.primary, borderRadius: 8, paddingHorizontal: 4, paddingVertical: 0, borderWidth: 1, borderColor: '#fff' }}>
            <Ionicons name="sparkles" size={7} color="#fff" />
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 8, marginLeft: 1 }}>IA</Text>
          </View>
          <View style={{ position: 'absolute', top: 1, right: 1, width: 8, height: 8, borderRadius: 4, backgroundColor: C.green, borderWidth: 2, borderColor: '#fff' }} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

type Tab = { name: string; href: string; label: string; icon: keyof typeof Ionicons.glyphMap };
/** Livreur : seulement ses courses, sa messagerie et son compte. */
const COURIER_TABS: Tab[] = [
  { name: 'courses', href: '/courses', label: 'Courses', icon: 'bicycle' },
  { name: 'inbox', href: '/inbox', label: 'Messagerie', icon: 'chatbox-ellipses' },
  { name: 'account', href: '/account', label: 'Mon compte', icon: 'person' },
];
/** Vendeur / professionnel : son tableau de bord, sa messagerie et son compte. */
const SELLER_TABS: Tab[] = [
  { name: 'dashboard', href: '/dashboard', label: 'Tableau de bord', icon: 'stats-chart' },
  { name: 'inbox', href: '/inbox', label: 'Messagerie', icon: 'chatbox-ellipses' },
  { name: 'account', href: '/account', label: 'Ma boutique', icon: 'person' },
];
const TABS: Tab[] = [
  { name: 'index', href: '/', label: 'Accueil', icon: 'home' },
  { name: 'categories', href: '/categories', label: 'Catégories', icon: 'grid' },
  { name: 'inbox', href: '/inbox', label: 'Messagerie', icon: 'chatbox-ellipses' },
  { name: 'cart', href: '/cart', label: 'Panier', icon: 'cart' },
  { name: 'account', href: '/account', label: 'Ma boutique', icon: 'person' },
];

const APP_ICON = require('../../../assets/icon.png');

/** Onglet Accueil actif : le petit logo Bitiki rond, comme le logo Alibaba. */
function HomeLogo() {
  const s = useState(() => new Animated.Value(0.6))[0];
  useEffect(() => {
    Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [s]);
  return (
    <Animated.View style={{ transform: [{ scale: s }], width: 26, height: 26, borderRadius: 13, overflow: 'hidden', backgroundColor: C.primary }}>
      <Image source={APP_ICON} style={{ width: 26, height: 26 }} contentFit="cover" />
    </Animated.View>
  );
}

function Bubble({ focused }: { focused: boolean }) {
  const v = useState(() => new Animated.Value(focused ? 1 : 0))[0];
  useEffect(() => {
    Animated.spring(v, { toValue: focused ? 1 : 0, friction: 6, tension: 140, useNativeDriver: true }).start();
  }, [focused, v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', top: 2, bottom: 2, left: 2, right: 2, borderRadius: 26, backgroundColor: C.primarySoft, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}
    />
  );
}

/** Barre du bas flottante façon Alibaba : pilule blanche, onglet actif dans une bulle rouge. */
function FloatingBar() {
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const n = cartCount(cart);
  const [msgs, setMsgs] = useState(0);
  const path = usePathname();
  const [kb, setKb] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKb(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  const { session } = useSession();
  const role = (session?.user.user_metadata as { role?: string } | undefined)?.role;
  const tabs = role === 'courier' ? COURIER_TABS : role === 'seller' ? SELLER_TABS : TABS;
  const current = tabs.find((x) => x.href !== '/' && path.startsWith(x.href))?.name ?? (path === '/' ? 'index' : '');
  useEffect(() => {
    let alive = true;
    const load = () => unreadMessages().then((x) => alive && setMsgs(x)).catch(() => undefined);
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [current]);
  if (kb) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 8), paddingHorizontal: 10 }}>
      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 30, height: 60, paddingHorizontal: 4, alignItems: 'center', borderWidth: 0.5, borderColor: '#E5E5E5', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 10 }}>
        {tabs.map((tab) => {
          const focused = current === tab.name;
          const badge = tab.name === 'cart' ? n : tab.name === 'inbox' ? msgs : 0;
          return (
            <TabPress
              key={tab.name}
              label={tab.label}
              focused={focused}
              onPress={() => {
                Haptics.selectionAsync().catch(() => undefined);
                if (!focused) router.navigate(tab.href as never);
              }}>
              <Bubble focused={focused} />
              <View>
                {tab.name === 'index' && focused ? (
                  <HomeLogo />
                ) : (
                  <TabIcon name={tab.icon as IconName} color={focused ? C.primary : '#191919'} focused={focused} />
                )}
                {badge ? (
                  <View style={{ position: 'absolute', top: -4, right: -10, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1.5, borderColor: '#fff' }}>
                    <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9.5 }}>{badge > 99 ? '99+' : badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={{ fontFamily: focused ? F.bold : F.medium, fontSize: 10.5, color: focused ? C.primary : '#191919', marginTop: 2 }}>{tab.label}</Text>
            </TabPress>
          );
        })}
      </View>
    </View>
  );
}

/** Bouton de la barre du bas : il s'enfonce au toucher, rebondit, et une onde rouge part du centre. */
function TabPress({ label, focused, onPress, children }: { label: string; focused: boolean; onPress: () => void; children: React.ReactNode }) {
  const [scale] = useState(() => new Animated.Value(1));
  const [wave] = useState(() => new Animated.Value(0));
  const pressIn = () => Animated.spring(scale, { toValue: 0.86, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const pressOut = () => Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 14 }).start();
  const tap = () => {
    wave.setValue(0);
    Animated.timing(wave, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    onPress();
  };
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} onPressIn={pressIn} onPressOut={pressOut} onPress={tap} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', width: 52, height: 52, borderRadius: 26, backgroundColor: C.primary, opacity: wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.18, 0] }), transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.25] }) }] }} />
      <Animated.View style={{ alignItems: 'center', justifyContent: 'center', transform: [{ scale }] }}>{children}</Animated.View>
    </Pressable>
  );
}

/** Barre du bas : Accueil · Catégories · Messagerie · Panier · Mon compte. Les Pros restent accessibles depuis l'accueil. */
export default function TabsLayout() {
  useLang();
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={() => <FloatingBar />}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg } }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="categories" />
        <Tabs.Screen name="inbox" />
        <Tabs.Screen name="cart" />
        <Tabs.Screen name="account" />
        <Tabs.Screen name="pros" />
        <Tabs.Screen name="courses" />
        <Tabs.Screen name="dashboard" />
      </Tabs>
      <AiButton />
    </View>
  );
}
