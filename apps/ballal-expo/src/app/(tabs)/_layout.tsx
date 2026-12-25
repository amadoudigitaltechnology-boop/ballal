import { t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import { type ColorValue } from 'react-native';

import { cartCount, useCart } from '@/lib/shop';
import { C, F } from '@/lib/theme';

type IconName = 'home' | 'grid' | 'cart' | 'construct' | 'person';

/** Icône d'onglet : pleine quand l'onglet est actif. */
function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  return <Ionicons name={focused ? name : `${name}-outline`} size={22} color={color as string} />;
}

/** Barre du bas classique : Accueil · Catégories · Pros · Panier · Compte. */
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
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: '#71717A',
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 10.5 },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E4E4E7',
          elevation: 0,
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
