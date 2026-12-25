import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Logo, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F } from '@/lib/theme';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'bag-handle-outline', title: 'Acheter', text: 'Téléphones, mode, maison, beauté et plus.' },
  { icon: 'construct-outline', title: 'Trouver un professionnel', text: 'Plombiers, électriciens, coiffeuses, mécaniciens.' },
  { icon: 'storefront-outline', title: 'Vendre', text: 'Ouvrez votre boutique et recevez des commandes.' },
];

/** Premier écran : présentation courte, puis connexion ou inscription. */
export default function Welcome() {
  const { markOnboardingSeen } = useSession();
  const go = async (path: '/login' | '/signup') => {
    await markOnboardingSeen();
    router.replace(path);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 24 }}>
        <Logo height={36} />
        <Text style={[styles.h1, { marginTop: 28 }]}>Bienvenue sur Bitiki</Text>
        <Text style={{ fontFamily: F.body, fontSize: 15, color: C.muted, marginTop: 6 }}>Achetez, vendez et trouvez des professionnels près de chez vous.</Text>
        <View style={{ marginTop: 28, borderTopWidth: 1, borderTopColor: C.border }}>
          {POINTS.map((p) => (
            <View key={p.title} style={[styles.row, { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border, alignItems: 'flex-start' }]}>
              <Ionicons name={p.icon} size={24} color={C.accent} style={{ marginTop: 1 }} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 15.5, color: C.text }}>{p.title}</Text>
                <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.muted, marginTop: 2 }}>{p.text}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={{ padding: 24, gap: 10 }}>
        <Button label="Créer un compte" variant="accent" onPress={() => go('/signup')} />
        <Button label="Se connecter" variant="outline" onPress={() => go('/login')} />
      </View>
    </SafeAreaView>
  );
}
