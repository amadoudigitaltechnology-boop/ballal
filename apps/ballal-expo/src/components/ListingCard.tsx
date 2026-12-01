import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/T';

import { timeAgo } from '@/lib/api';
import { gnf, gnfShort, marketPhoto, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { addToCart, discount, toggleFavorite, useFavorites } from '@/lib/shop';
import { C, F } from '@/lib/theme';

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
  return (
    <Card onPress={() => router.push(`/market/${item.id}`)} style={{ width, padding: 0, overflow: 'hidden' }}>
      <View style={{ height: photoHeight ?? width, backgroundColor: C.field }}>
        {urls.length ? (
          <CyclingPhoto urls={urls} />
        ) : (
          <LinearGradient colors={['#E8F0FF', '#FFE7D3']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="image-outline" size={30} color={C.muted} />
          </LinearGradient>
        )}
        {item.status === 'sold' ? (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 15, letterSpacing: 1 }}>VENDU</Text>
          </View>
        ) : off ? (
          <View style={{ position: 'absolute', left: 8, top: 8, backgroundColor: '#FF5A1F', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10.5 }}>-{off}%</Text>
          </View>
        ) : item.condition === 'new' ? (
          <View style={{ position: 'absolute', left: 8, top: 8, backgroundColor: C.success, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10 }}>NEUF</Text>
          </View>
        ) : null}
        {uid && !mine ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              toggleFavorite(uid, item.id);
            }}
            style={{ position: 'absolute', right: 8, top: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={fav ? 'heart' : 'heart-outline'} size={17} color={fav ? '#F43F5E' : C.text} />
          </Pressable>
        ) : null}
        {item.featured && item.status !== 'sold' ? (
          <View style={{ position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Ionicons name="flash" size={10} color="#fff" />
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10, marginLeft: 2 }}>SPONSORISÉ</Text>
          </View>
        ) : null}
      </View>
      <View style={{ padding: 8 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.text }}>
          {item.title}
        </Text>
        <View style={[styles.row, { marginTop: 2 }]}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: 14, color: C.accent }}>
              {width < 150 ? gnfShort(item.priceGnf) : gnf(item.priceGnf)}
            </Text>
            {off ? (
              <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.muted, textDecorationLine: 'line-through' }}>
                {gnf(item.oldPriceGnf ?? 0)}
              </Text>
            ) : null}
          </View>
          {!mine && item.status === 'active' ? (
            <Pressable
              hitSlop={6}
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
                addToCart(item);
              }}
              style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="cart" size={16} color="#fff" />
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.row, { marginTop: 3 }]}>
          <Ionicons name="location-outline" size={11} color={C.muted} />
          <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.muted, marginLeft: 2, flexShrink: 1 }}>
            {item.locationName || 'Conakry'} · {timeAgo(item.createdAt)}
          </Text>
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
