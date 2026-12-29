import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/T';
import { cartCount, useCart } from '@/lib/shop';
import { C, F, people } from '@/lib/theme';
import { Image } from 'expo-image';

type IconName = 'home' | 'storefront' | 'cart' | 'person';

function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  const s = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    if (!focused) return;
    s.setValue(0.8);
    Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [focused, s]);
  return (
    <Animated.View style={{ transform: [{ scale: s }] }}>
      <Ionicons name={focused ? name : `${name}-outline`} size={24} color={color as string} />
    </Animated.View>
  );
}

/** Pastille verte centrale, comme « Local » sur AliExpress : ici l'espace des professionnels. */
function CenterPill({ focused }: { focused: boolean }) {
  return (
    <View style={{ alignItems: 'center', marginTop: -14 }}>
      <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4, transform: [{ scale: focused ? 1.05 : 1 }] }}>
        <Ionicons name="construct" size={22} color="#fff" />
      </View>
      <Text style={{ fontFamily: F.bold, fontSize: 11, color: focused ? C.green : '#191919', marginTop: 1 }}>Pros</Text>
    </View>
  );
}

/** Bouton de l'assistant IA, posé en bas à droite, qui « respire » et lance des ondes. */
function AiButton() {
  const insets = useSafeAreaInsets();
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
          width: 46,
          height: 46,
          borderRadius: 23,
          backgroundColor: C.primary,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
        }}
      />
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 14, bottom: insets.bottom + 70, alignItems: 'center', justifyContent: 'center', width: 48, height: 48 }}>
      {ring(0)}
      {ring(0.5)}
      <Animated.View style={{ transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>
        <Pressable
          accessibilityLabel="Assistant IA Bitiki"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            router.push('/assistant');
          }}
          style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff', shadowColor: C.primary, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
          <Image source={people.aicha_ai} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" />
          <View style={{ position: 'absolute', bottom: -5, flexDirection: 'row', alignItems: 'center', backgroundColor: C.primary, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, borderWidth: 1.5, borderColor: '#fff' }}>
            <Ionicons name="sparkles" size={9} color="#fff" />
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9, marginLeft: 2 }}>IA</Text>
          </View>
          <View style={{ position: 'absolute', top: 2, right: 2, width: 10, height: 10, borderRadius: 5, backgroundColor: C.green, borderWidth: 2, borderColor: '#fff' }} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Barre du bas façon AliExpress : Accueil · Boutique · [Pros] · Panier · Compte. */
export default function TabsLayout() {
  useLang();
  const cart = useCart();
  const n = cartCount(cart);
  const icon = (name: IconName) => function TabBarIcon(p: { color: ColorValue; focused: boolean }) {
    return <TabIcon name={name} {...p} />;
  };
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenListeners={{ tabPress: () => Haptics.selectionAsync().catch(() => undefined) }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: C.primary,
          tabBarInactiveTintColor: '#191919',
          tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11, fontWeight: '500' },
          tabBarStyle: { backgroundColor: '#FFFFFF', borderTopWidth: 0.5, borderTopColor: '#E5E5E5', elevation: 0 },
          sceneStyle: { backgroundColor: C.bg },
        }}>
        <Tabs.Screen name="index" options={{ title: t('home'), tabBarIcon: icon('home') }} />
        <Tabs.Screen name="categories" options={{ title: 'Boutique', tabBarIcon: icon('storefront') }} />
        <Tabs.Screen
          name="pros"
          options={{
            title: '',
            tabBarLabel: () => null,
            tabBarIcon: function Pill({ focused }) {
              return <CenterPill focused={focused} />;
            },
          }}
        />
        <Tabs.Screen
          name="cart"
          options={{
            title: t('cart'),
            tabBarIcon: icon('cart'),
            tabBarBadge: n ? (n > 99 ? '99+' : n) : undefined,
            tabBarBadgeStyle: { backgroundColor: C.primary, fontSize: 10, fontWeight: '800' },
          }}
        />
        <Tabs.Screen name="account" options={{ title: t('account'), tabBarIcon: icon('person') }} />
      </Tabs>
      <AiButton />
    </View>
  );
}
