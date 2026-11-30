import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Platform, View, type ColorValue } from 'react-native';

import { cartCount, useCart } from '@/lib/shop';
import { C, F } from '@/lib/theme';

type IconName = 'home' | 'grid' | 'cart' | 'construct' | 'person';

/** Icône d'onglet épurée : l'icône se remplit et un petit trait apparaît au-dessus quand l'onglet est actif. */
function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  const v = useState(() => new Animated.Value(focused ? 1 : 0))[0];
  useEffect(() => {
    Animated.spring(v, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 16, bounciness: 8 }).start();
  }, [focused, v]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  return (
    <View style={{ width: 46, height: 34, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{ position: 'absolute', top: -9, width: 22, height: 3, borderRadius: 2, backgroundColor: C.primary, opacity: v, transform: [{ scaleX: v }] }}
      />
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={focused ? name : `${name}-outline`} size={22} color={color as string} />
      </Animated.View>
    </View>
  );
}

/** Barre du bas blanche et flottante : Accueil · Catégories · Pros · Panier · Compte. */
export default function TabsLayout() {
  useLang();
  const cart = useCart();
  const n = cartCount(cart);
  const icon = (name: IconName) => function TabBarIcon(p: { color: ColorValue; focused: boolean }) {
    return <TabIcon name={name} {...p} />;
  };
  return (
    <Tabs
      screenListeners={{ tabPress: () => Haptics.selectionAsync().catch(() => undefined) }}
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        tabBarActiveTintColor: C.primary,
        tabBarInactiveTintColor: '#98A2B3',
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 10.5, letterSpacing: 0 },
        tabBarStyle: {
          position: 'absolute',
          left: 12,
          right: 12,
          bottom: Platform.OS === 'ios' ? 24 : 14,
          height: 66,
          borderRadius: 24,
          paddingTop: 8,
          paddingBottom: 8,
          backgroundColor: '#FFFFFF',
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: 'rgba(15,23,42,0.06)',
          shadowColor: '#0F172A',
          shadowOpacity: 0.12,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 10,
        },
        sceneStyle: { backgroundColor: C.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: t('home'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="categories" options={{ title: t('categories'), tabBarIcon: icon('grid') }} />
      <Tabs.Screen name="pros" options={{ title: t('pros'), tabBarIcon: icon('construct') }} />
      <Tabs.Screen
        name="cart"
        options={{
          title: t('cart'),
          tabBarIcon: icon('cart'),
          tabBarBadge: n ? (n > 99 ? '99+' : n) : undefined,
          tabBarBadgeStyle: { backgroundColor: C.accent, fontFamily: F.heavy, fontSize: 10 },
        }}
      />

      <Tabs.Screen name="account" options={{ title: t('account'), tabBarIcon: icon('person') }} />
    </Tabs>
  );
}
