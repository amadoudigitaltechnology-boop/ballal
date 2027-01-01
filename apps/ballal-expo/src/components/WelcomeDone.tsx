import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Dimensions, Easing, View } from 'react-native';

import { Text } from '@/components/T';
import { C, F } from '@/lib/theme';

const { height: H } = Dimensions.get('window');

const SPACE: Record<string, string> = {
  client: 'Découvrez les articles près de chez vous',
  seller: 'Bienvenue dans votre tableau de bord',
  courier: 'Bienvenue dans votre espace livreur',
};

/**
 * « Votre compte a été créé avec succès » : coche qui se dessine, puis l'écran s'ouvre comme un rideau
 * et laisse apparaître l'espace de la personne (accueil, tableau de bord ou courses). Aucun bouton.
 */
export function WelcomeDone({ visible, name, role = 'client', onDone }: { visible: boolean; name: string; role?: string; onDone: () => void }) {
  const [pop] = useState(() => new Animated.Value(0));
  const [open] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    open.setValue(0);
    const a = Animated.sequence([
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
      Animated.delay(1100),
      Animated.timing(open, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]);
    a.start(({ finished }) => finished && onDone());
    return () => a.stop();
  }, [visible, pop, open, onDone]);
  if (!visible) return null;
  const first = (name || '').trim().split(' ')[0];
  return (
    <Animated.View
      pointerEvents="auto"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999,
        elevation: 999,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 28,
        opacity: open.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
        transform: [{ translateY: open.interpolate({ inputRange: [0, 1], outputRange: [0, -H * 0.35] }) }],
      }}>
      <Animated.View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }}>
        <Ionicons name="checkmark" size={58} color="#fff" />
      </Animated.View>
      <Animated.View style={{ alignItems: 'center', opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
        <Text style={{ fontFamily: F.heavy, fontSize: 22, color: C.text, textAlign: 'center', marginTop: 22 }}>Votre compte a été créé avec succès</Text>
        <Text style={{ fontFamily: F.medium, fontSize: 15, color: C.muted, textAlign: 'center', marginTop: 8 }}>
          {first ? `${first}, ` : ''}
          {(SPACE[role] ?? SPACE.client).replace(/^./, (c) => (first ? c.toLowerCase() : c))}
        </Text>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 48, flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => (
          <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.primary, opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 0.3 + i * 0.3] }) }} />
        ))}
      </View>
    </Animated.View>
  );
}

// Affiché par-dessus l'app, même si l'écran d'inscription se ferme.
let show: ((v: { name: string; role: string }) => void) | null = null;
export function celebrate(name: string, role: string) {
  show?.({ name, role });
}
export function WelcomeHost() {
  const [v, setV] = useState<{ name: string; role: string } | null>(null);
  const [done] = useState(() => () => setV(null));
  useEffect(() => {
    show = setV;
    return () => {
      show = null;
    };
  }, []);
  return <WelcomeDone visible={!!v} name={v?.name ?? ''} role={v?.role} onDone={done} />;
}
