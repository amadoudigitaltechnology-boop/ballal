import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, Pressable, View } from 'react-native';

import { Text } from '@/components/T';
import { Logo } from '@/components/ui';
import { C, F } from '@/lib/theme';

const { width: W, height: H } = Dimensions.get('window');
const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 53) % W,
  delay: (i % 7) * 120,
  size: 6 + (i % 4) * 2,
  color: ['#FFE45C', '#fff', '#FFB3BD', '#00A650'][i % 4],
}));

function Piece({ x, delay, size, color }: (typeof CONFETTI)[number]) {
  const y = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.loop(Animated.timing(y, { toValue: 1, duration: 2600, delay, easing: Easing.linear, useNativeDriver: true })).start();
  }, [y, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x,
        top: -20,
        width: size,
        height: size * 1.6,
        borderRadius: 2,
        backgroundColor: color,
        opacity: 0.9,
        transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, H + 40] }) }, { rotate: y.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '540deg'] }) }],
      }}
    />
  );
}

const TIPS: Record<string, [keyof typeof Ionicons.glyphMap, string][]> = {
  client: [['search', 'Trouvez un article près de chez vous'], ['cash-outline', 'Payez seulement à la livraison'], ['chatbubbles-outline', 'Discutez avec le vendeur']],
  seller: [['camera-outline', 'Publiez votre premier article'], ['sparkles-outline', 'L’IA rédige l’annonce pour vous'], ['stats-chart-outline', 'Suivez vos ventes dans votre tableau de bord']],
  courier: [['bicycle-outline', 'Recevez les courses de votre ville'], ['location-outline', 'Activez votre position'], ['wallet-outline', 'Fixez votre prix pour chaque course']],
};

/** Écran plein « Compte créé » : rouge Bitiki, logo, coche animée, confettis et premiers pas. */
export function WelcomeDone({ visible, name, role = 'client', onDone }: { visible: boolean; name: string; role?: string; onDone: () => void }) {
  const pop = useState(() => new Animated.Value(0))[0];
  const ring = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    ring.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
    Animated.loop(Animated.timing(ring, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true })).start();
  }, [visible, pop, ring]);
  const first = (name || '').trim().split(' ')[0];
  const tips = TIPS[role] ?? TIPS.client;
  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden' }}>
        {CONFETTI.map((c, i) => (
          <Piece key={i} {...c} />
        ))}
        <View style={{ backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 28 }}>
          <Logo height={30} />
        </View>
        <View style={{ width: 130, height: 130, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={{ position: 'absolute', width: 130, height: 130, borderRadius: 65, borderWidth: 3, borderColor: '#fff', opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.4] }) }] }}
          />
          <Animated.View style={{ width: 100, height: 100, borderRadius: 50, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }}>
            <Ionicons name="checkmark" size={62} color={C.primary} />
          </Animated.View>
        </View>
        <Animated.View style={{ alignItems: 'center', opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 26, color: '#fff', textAlign: 'center', marginTop: 22 }}>{first ? `Bienvenue, ${first} !` : 'Bienvenue !'}</Text>
          <Text style={{ fontFamily: F.medium, fontSize: 15, color: '#FFE4E8', textAlign: 'center', marginTop: 6 }}>Votre compte Bitiki est prêt.</Text>
        </Animated.View>
        <View style={{ alignSelf: 'stretch', backgroundColor: '#fff', borderRadius: 18, padding: 14, marginTop: 26, gap: 12 }}>
          {tips.map(([ic, t]) => (
            <View key={t} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={ic} size={17} color={C.primary} />
              </View>
              <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, fontSize: 14, color: C.text }}>{t}</Text>
            </View>
          ))}
        </View>
        <Pressable onPress={onDone} style={{ alignSelf: 'stretch', height: 52, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 18 }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.primary }}>Commencer</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

// Célébration globale : affichée par-dessus l'app, même si l'écran d'inscription se ferme.
let show: ((v: { name: string; role: string }) => void) | null = null;
export function celebrate(name: string, role: string) {
  show?.({ name, role });
}
export function WelcomeHost() {
  const [v, setV] = useState<{ name: string; role: string } | null>(null);
  useEffect(() => {
    show = setV;
    return () => {
      show = null;
    };
  }, []);
  return <WelcomeDone visible={!!v} name={v?.name ?? ''} role={v?.role} onDone={() => setV(null)} />;
}
