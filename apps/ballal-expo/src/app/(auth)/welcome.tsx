import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FadeIn, Logo, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F, people } from '@/lib/theme';

const W = Dimensions.get('window').width;

type Icon = keyof typeof Ionicons.glyphMap;
type Slide = { title: string; text: string; icon: Icon; photo?: keyof typeof people; fleet?: boolean; points: [Icon, string][] };
const slides: Slide[] = [
  { icon: 'bag-handle', photo: 'woman_phone', title: 'Achetez près de chez vous', text: 'Téléphones, mode, maison, beauté et bien plus.', points: [['cash-outline', 'Paiement à la livraison'], ['shield-checkmark-outline', 'Vendeurs vérifiés'], ['chatbubbles-outline', 'Discutez avec le vendeur']] },
  { icon: 'storefront', title: 'Vendez et proposez vos services', text: 'Ouvrez votre boutique en quelques minutes.', points: [['camera-outline', 'Publiez vos articles en photo'], ['sparkles-outline', 'L’IA rédige vos annonces'], ['construct-outline', 'Proposez vos services de pro']] },
  { icon: 'bicycle', fleet: true, title: 'Livraison rapide et suivie', text: 'Des livreurs à moto, en voiture et à vélo, suivis en direct.', points: [['location-outline', 'Suivi de la commande'], ['receipt-outline', 'Reçu automatique avec QR code'], ['star-outline', 'Notez chaque livraison']] },
];

/** Écrans de présentation avec les affiches. Écran fixe, sans défilement vertical. */
export default function Welcome() {
  const { markOnboardingSeen } = useSession();
  const [page, setPage] = useState(0);
  const list = useRef<FlatList>(null);
  const x = useState(() => new Animated.Value(0))[0];
  const [slideH, setSlideH] = useState(0);
  const last = page === slides.length - 1;

  const finish = async (path: '/login' | '/signup' = '/signup') => {
    await markOnboardingSeen();
    router.replace(path);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={[styles.row, { paddingHorizontal: 24, paddingTop: 8, height: 48 }]}>
        <Logo height={30} />
        <View style={{ flex: 1 }} />
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setSlideH(e.nativeEvent.layout.height)}>
      <Animated.FlatList
        ref={list}
        data={slides}
        horizontal
        bounces={false}
        overScrollMode="never"
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(_, i) => String(i)}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / W))}
        renderItem={({ item, index }) => {
          const opacity = x.interpolate({ inputRange: [(index - 1) * W, index * W, (index + 1) * W], outputRange: [0, 1, 0] });
          return (
            <Animated.View style={{ width: W, height: slideH, paddingHorizontal: 24, opacity }}>
              <FadeIn>
                <Text style={[styles.h1, { marginTop: 16 }]}>{item.title}</Text>
                <Text style={{ color: C.muted, fontFamily: F.body, fontSize: 15, marginTop: 8, lineHeight: 21 }}>{item.text}</Text>
              </FadeIn>
              <View style={{ flex: 1, marginTop: 16, marginBottom: 4 }}>
                <Visual slide={item} />
              </View>
            </Animated.View>
          );
        }}
      />
      </View>
      <View style={[styles.row, { justifyContent: 'center', marginTop: 8 }]}>
        {slides.map((_, i) => (
          <View
            key={i}
            style={{ width: i === page ? 24 : 8, height: 8, borderRadius: 8, marginHorizontal: 4, backgroundColor: i === page ? C.primary : C.border }}
          />
        ))}
      </View>
      <View style={{ padding: 24, paddingTop: 18, gap: 10 }}>
        <Button
          label={last ? 'Créer un compte' : 'Suivant'}
          variant="accent"
          onPress={() => (last ? finish('/signup') : list.current?.scrollToIndex({ index: page + 1, animated: true }))}
        />
        {last ? <Button label="J’ai déjà un compte" variant="outline" onPress={() => finish('/login')} /> : null}
        <Text style={{ textAlign: 'center', fontFamily: F.medium, fontSize: 11.5, color: C.muted, marginTop: 2 }}>Powered by Amadou Technology</Text>
      </View>
    </SafeAreaView>
  );
}

/** Illustration aux couleurs Bitiki (rouge), sans photo. */
function Visual({ slide }: { slide: Slide }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
      {slide.photo ? (
      <View style={{ alignSelf: 'center', width: 230, height: 230, alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ position: 'absolute', bottom: 0, width: 210, height: 210, borderRadius: 105, backgroundColor: C.primary }} />
        <Image source={people[slide.photo]} style={{ width: 210, height: 230 }} contentFit="contain" />
        <View style={{ position: 'absolute', right: 6, bottom: 10, width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.primary }}>
          <Ionicons name={slide.icon} size={24} color={C.primary} />
        </View>
      </View>
      ) : slide.fleet ? (
        <Fleet />
      ) : (
        <View style={{ alignSelf: 'center', width: 150, height: 150, borderRadius: 75, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={slide.icon} size={54} color="#fff" />
          </View>
        </View>
      )}
      <View style={{ gap: 10 }}>
        {slide.points.map(([ic, label], i) => (
          <FadeIn key={label} index={i + 1}>
            <View style={[styles.row, { backgroundColor: '#F7F7F7', borderRadius: 14, paddingHorizontal: 14, height: 50 }]}>
              <Ionicons name={ic} size={20} color={C.primary} />
              <Text style={{ marginLeft: 12, fontFamily: F.semibold, fontSize: 14.5, color: C.text }}>{label}</Text>
            </View>
          </FadeIn>
        ))}
      </View>
    </View>
  );
}

/** Les trois livreurs Bitiki : moto au centre, voiture et vélo de chaque côté, qui roulent doucement. */
function Fleet() {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(t, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [t]);
  const bob = (d: number) => ({ transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, d] }) }] });
  const items: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; big?: boolean; d: number }[] = [
    { icon: 'car-side', label: 'Voiture', d: -4 },
    { icon: 'motorbike', label: 'Moto', big: true, d: -7 },
    { icon: 'bicycle', label: 'Vélo', d: -4 },
  ];
  return (
    <View style={{ alignSelf: 'center', alignItems: 'center' }}>
      <View style={{ position: 'absolute', top: 8, width: 190, height: 190, borderRadius: 95, backgroundColor: C.primarySoft }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingTop: 26 }}>
        {items.map((it) => (
          <Animated.View key={it.label} style={[{ alignItems: 'center' }, bob(it.d)]}>
            <View style={{ width: it.big ? 112 : 76, height: it.big ? 112 : 76, borderRadius: 60, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#fff', shadowColor: C.primary, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
              <MaterialCommunityIcons name={it.icon} size={it.big ? 60 : 38} color="#fff" />
            </View>
            <Text style={{ marginTop: 6, fontFamily: F.bold, fontSize: 13, color: C.text }}>{it.label}</Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
