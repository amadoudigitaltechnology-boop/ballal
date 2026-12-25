import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/T';

import { gnf, gnfShort, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { addToCart, discount, toggleFavorite, useFavorites } from '@/lib/shop';
import { F } from '@/lib/theme';

import { Card, styles } from './ui';
import { dataSaver, prefetch } from '@/lib/images';
import { useCurrency } from '@/lib/money';

/** Carte d'article : photo carrée, prix en orange, titre, quartier et date. */
export function ListingCard({ item, width, photoHeight }: { item: Listing; width: number; photoHeight?: number }) {
  useCurrency(); // re-rend quand la devise change
  const urls = item.photos.map((p) => marketPhoto(p)).filter((u): u is string => !!u);
  const { session } = useSession();
  const uid = session?.user.id;
  const favs = useFavorites(uid);
  const fav = favs.has(item.id);
  const off = discount(item.priceGnf, item.oldPriceGnf);
  const mine = item.sellerId === uid;
  const ph = photoHeight ?? width;
  return (
    <Card onPress={() => router.push(`/market/${item.id}`)} style={{ width, padding: 0, overflow: 'hidden', borderRadius: 6, shadowOpacity: 0, elevation: 0, borderWidth: 1, borderColor: '#EBEBEE' }}>
      <View style={{ height: ph, backgroundColor: '#F4F4F5' }}>
        {urls.length ? (
          <CyclingPhoto urls={urls} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="image-outline" size={28} color="#A1A1AA" />
          </View>
        )}
        {item.status === 'sold' ? (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 14, letterSpacing: 1 }}>VENDU</Text>
          </View>
        ) : off ? (
          <View style={{ position: 'absolute', right: 6, top: 6, backgroundColor: '#FEF3E7', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 2 }}>
            <Text style={{ color: '#E0730F', fontFamily: F.bold, fontSize: 11 }}>-{off}%</Text>
          </View>
        ) : null}
        {uid && !mine ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              toggleFavorite(uid, item.id);
            }}
            style={{ position: 'absolute', left: 6, top: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={fav ? 'heart' : 'heart-outline'} size={17} color={fav ? '#E11D48' : '#52525B'} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8 }}>
        <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 13, lineHeight: 17, color: '#27272A', minHeight: 34 }}>
          {item.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: '#1F1F1F', marginTop: 4 }}>
          {width < 150 ? gnfShort(item.priceGnf) : gnf(item.priceGnf)}
        </Text>
        {off ? (
          <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: '#8A8A90', textDecorationLine: 'line-through' }}>
            {gnf(item.oldPriceGnf ?? 0)}
          </Text>
        ) : null}
        <View style={[styles.row, { marginTop: 4 }]}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.body, fontSize: 11, color: '#8A8A90' }}>
            {item.featured && item.status !== 'sold' ? 'Sponsorisé · ' : ''}{item.condition === 'new' ? 'Neuf · ' : ''}{item.locationName || 'Conakry'}
          </Text>
          {!mine && item.status === 'active' ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
                addToCart(item);
              }}>
              <Ionicons name="cart-outline" size={19} color="#F68B1E" />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

/** Les photos d'un article défilent toutes seules, l'une après l'autre, avec un fondu. */
function CyclingPhoto({ urls }: { urls: string[] }) {
  const [i, setI] = useState(0);
  const n = urls.length;
  useEffect(() => {
    if (n < 2 || dataSaver()) return;
    // Décalage aléatoire pour que toutes les cartes ne changent pas en même temps.
    let t: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      t = setInterval(() => setI((v) => (v + 1) % n), 2800);
    }, Math.random() * 1500);
    return () => {
      clearTimeout(start);
      if (t) clearInterval(t);
    };
  }, [n]);
  // Les photos suivantes sont chargées à l'avance : le défilement est fluide, sans écran vide.
  const key = urls.slice(1, 6).join('|');
  useEffect(() => {
    if (key) prefetch(key.split('|'));
  }, [key]);
  return (
    <View style={{ flex: 1 }}>
      <Image source={urls[i % n]} cachePolicy="memory-disk" recyclingKey={urls[0]} style={{ flex: 1 }} contentFit="cover" transition={i ? 400 : 120} />
      {n > 1 ? (
        <View style={{ position: 'absolute', bottom: 7, right: 8, flexDirection: 'row', gap: 3 }}>
          {urls.slice(0, 6).map((_, k) => (
            <View key={k} style={{ width: k === i % n ? 10 : 5, height: 5, borderRadius: 3, backgroundColor: k === i % n ? '#fff' : 'rgba(255,255,255,0.6)' }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
