import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FadeIn, Logo, PeopleStage, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F, people, promo } from '@/lib/theme';

const W = Dimensions.get('window').width;

type Slide = { title: string; text: string; photos?: (keyof typeof people)[]; poster?: keyof typeof promo };
const slides: Slide[] = [
  { photos: ['bitiki_woman'], title: 'Achetez tout ce qu’il vous faut', text: 'Téléphones, mode, maison, beauté… livrés près de chez vous, paiement à la livraison.' },
  { poster: 'cart', title: 'Des promos chaque jour', text: 'Remplissez votre panier en quelques secondes, au meilleur prix.' },
  { photos: ['builder', 'beauty'], title: 'Trouvez le bon professionnel', text: 'Plombiers, électriciens, coiffeuses, mécaniciens… contactez-les directement.' },
  { poster: 'jump', title: 'Vendez et proposez vos services', text: 'Ouvrez votre boutique Bitiki, publiez vos articles et recevez des commandes.' },
];

/** Écrans de présentation : personnages détourés sur l'arche dégradée (première version). Écran fixe, sans défilement vertical. */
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
        <Pressable onPress={() => finish('/login')} hitSlop={10}>
          <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.muted }}>Passer</Text>
        </Pressable>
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
                {item.poster ? <Poster name={item.poster} /> : <PeopleStage names={item.photos ?? []} />}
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
            style={{ width: i === page ? 24 : 8, height: 8, borderRadius: 8, marginHorizontal: 4, backgroundColor: i === page ? C.accent : C.border }}
          />
        ))}
      </View>
      <View style={{ padding: 24, paddingTop: 18, gap: 10 }}>
        <Button
          label={last ? 'Créer un compte' : 'Suivant'}
          variant="accent"
          onPress={() => (last ? finish('/signup') : list.current?.scrollToIndex({ index: page + 1, animated: true }))}
        />
        <Button label="J’ai déjà un compte" variant="outline" onPress={() => finish('/login')} />
      </View>
    </SafeAreaView>
  );
}

/** Visuel affiché en entier (aucune coupe, fond d'origine intact), à la plus grande taille possible. */
function Poster({ name }: { name: keyof typeof promo }) {
  const { src, ratio } = promo[name];
  const [box, setBox] = useState({ w: 0, h: 0 });
  const w = Math.min(box.w, box.h * ratio);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {w > 0 ? <Image source={src} style={{ width: w, height: w / ratio, borderRadius: 24 }} contentFit="contain" transition={300} /> : null}
    </View>
  );
}
