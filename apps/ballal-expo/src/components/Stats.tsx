// Statistiques : cartes simples, chiffres affichés tels quels.
import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, useEffect, useState } from 'react';
import { Animated, Easing, type StyleProp, View, type ViewStyle } from 'react-native';
import { Text } from '@/components/T';

import { C, F } from '@/lib/theme';

const plain = (n: number) => Math.round(n).toLocaleString('fr-FR');

/** Chiffre affiché directement (sans défilement). `format` : fonction de mise en forme. */
export function CountUp({ value, format = plain, style }: { value: number; format?: (n: number) => string; duration?: number; style?: ComponentProps<typeof Text>['style'] }) {
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
      {format(value || 0)}
    </Text>
  );
}

/** Conteneur simple (l'ancien effet 3D est retiré). */
export function Tilt3D({ children, style }: { children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={style}>{children}</View>;
}

type Tone = 'blue' | 'orange' | 'green' | 'violet';
const TONES: Record<Tone, string> = { blue: C.primary, orange: C.accent, green: C.success, violet: '#6D28D9' };

/** Carte de statistique sobre : libellé, chiffre, petite icône. */
export function StatCard({ icon, label, value, format, tone = 'blue', style }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; value: number; format?: (n: number) => string; tone?: Tone; index?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1, backgroundColor: '#fff', borderRadius: 8, padding: 12, borderWidth: 1, borderColor: C.border }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name={icon} size={15} color={TONES[tone]} />
        <Text style={{ marginLeft: 5, fontFamily: F.medium, fontSize: 12, color: C.muted, flexShrink: 1 }} numberOfLines={1}>{label}</Text>
      </View>
      <CountUp value={value} format={format} style={{ fontFamily: F.heavy, fontSize: 20, color: C.text, marginTop: 6 }} />
    </View>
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
