// Statistiques animées : chiffres qui comptent jusqu'à leur valeur, cartes qui entrent avec un léger effet 3D.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentProps, useEffect, useState } from 'react';
import { Animated, Easing, type StyleProp, View, type ViewStyle } from 'react-native';
import { Text } from '@/components/T';

import { C, F } from '@/lib/theme';

const plain = (n: number) => Math.round(n).toLocaleString('fr-FR');

/** Nombre qui défile de 0 (ou de l'ancienne valeur) jusqu'à `value`. `format` doit être une fonction stable (définie hors du composant). */
export function CountUp({ value, format = plain, duration = 1100, style }: { value: number; format?: (n: number) => string; duration?: number; style?: ComponentProps<typeof Text>['style'] }) {
  const [v] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(format(0));
  useEffect(() => {
    const id = v.addListener(({ value: n }) => setShown(format(n)));
    Animated.timing(v, { toValue: value || 0, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [v, value, duration, format]);
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
      {shown}
    </Text>
  );
}

/** Entrée en 3D : la carte bascule depuis l'arrière, avec profondeur et ombre. */
export function Tilt3D({ children, index = 0, style }: { children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(p, { toValue: 1, delay: 80 + index * 110, useNativeDriver: true, speed: 8, bounciness: 9 }).start();
  }, [p, index]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
          transform: [
            { perspective: 700 },
            { rotateX: p.interpolate({ inputRange: [0, 1], outputRange: ['55deg', '0deg'] }) },
            { rotateY: p.interpolate({ inputRange: [0, 1], outputRange: [index % 2 ? '-14deg' : '14deg', '0deg'] }) },
            { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) },
            { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
          ],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

type Tone = 'blue' | 'orange' | 'green' | 'violet';
const TONES: Record<Tone, [string, string]> = {
  blue: ['#2F6BFF', '#1A3FB8'],
  orange: ['#FF8A1F', '#E5560B'],
  green: ['#16B364', '#0B7A44'],
  violet: ['#8B5CF6', '#5B32C9'],
};

/** Carte de statistique colorée en relief : icône, chiffre animé, libellé. */
export function StatCard({ icon, label, value, format, tone = 'blue', index = 0, style }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; value: number; format?: (n: number) => string; tone?: Tone; index?: number; style?: StyleProp<ViewStyle> }) {
  const [a, b] = TONES[tone];
  return (
    <Tilt3D index={index} style={[{ flex: 1, borderRadius: 20, shadowColor: b, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 8 }, style]}>
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 20, padding: 14, overflow: 'hidden', minHeight: 104 }}>
        {/* Reflets pour donner du volume */}
        <View style={{ position: 'absolute', right: -26, top: -26, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,255,255,0.14)' }} />
        <View style={{ position: 'absolute', left: -20, bottom: -34, width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.08)' }} />
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={18} color="#fff" />
        </View>
        <CountUp value={value} format={format} style={{ fontFamily: F.displayHeavy, fontSize: 22, color: '#fff', marginTop: 10 }} />
        <Text style={{ fontFamily: F.semibold, fontSize: 12, color: 'rgba(255,255,255,0.88)' }} numberOfLines={1}>{label}</Text>
      </LinearGradient>
    </Tilt3D>
  );
}

/** Barre de progression qui se remplit en douceur. */
export function GrowBar({ ratio, color = C.accent, height = 8 }: { ratio: number; color?: string; height?: number }) {
  const [w] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(w, { toValue: Math.max(0, Math.min(1, ratio)), duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [w, ratio]);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: C.field, overflow: 'hidden' }}>
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}
