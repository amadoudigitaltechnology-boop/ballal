import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FadeIn, Logo, PeopleStage, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F, people } from '@/lib/theme';

const W = Dimensions.get('window').width;

const slides: { photos?: (keyof typeof people)[]; image?: number; title: string; text: string }[] = [
  { image: people.bitiki_jump, title: 'Achetez tout ce qu’il vous faut', text: 'Téléphones, mode, maison, beauté… livrés près de chez vous, paiement à la livraison.' },
  { photos: ['builder', 'beauty'], title: 'Trouvez le bon professionnel', text: 'Plombiers, électriciens, coiffeuses, mécaniciens… contactez-les directement.' },
  { image: people.bitiki_cart, title: 'Vendez et proposez vos services', text: 'Ouvrez votre boutique Bitiki, publiez vos articles et recevez des commandes.' },
];

/** Écrans de présentation : personnages détourés sur l'arche dégradée (première version). Écran fixe, sans défilement vertical. */
export default function Welcome() {
  const { markOnboardingSeen } = useSession();
  const [page, setPage] = useState(0);
  const list = useRef<FlatList>(null);
  const x = useState(() => new Animated.Value(0))[0];
  const [slideH, setSlideH] = useState(0);
  const last = page === slides.length - 1;

  const finish = async () => {
    await markOnboardingSeen();
    router.replace('/login');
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
        scrollEnabled={false}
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
                <Text style={{ color: C.primary, fontFamily: F.semibold, fontSize: 15, marginTop: 10, lineHeight: 21 }}>{item.text}</Text>
              </FadeIn>
              <View style={{ flex: 1, marginTop: 16, marginBottom: 4 }}>
                {item.image ? (
                  <View style={{ flex: 1, borderRadius: 28, overflow: 'hidden', backgroundColor: C.field }}>
                    <Image source={item.image} style={{ flex: 1 }} contentFit="cover" transition={300} />
                  </View>
                ) : (
                  <PeopleStage names={item.photos ?? []} />
                )}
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
      <View style={{ padding: 24, paddingTop: 18 }}>
        <Button
          label={last ? 'Commencer' : 'Suivant'}
          icon="arrow-forward"
          onPress={() => (last ? finish() : list.current?.scrollToIndex({ index: page + 1, animated: true }))}
        />
      </View>
    </SafeAreaView>
  );
}
