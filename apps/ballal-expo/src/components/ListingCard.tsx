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
  const ph = (photoHeight ?? width) - 12;
  return (
    <Card onPress={() => router.push(`/market/${item.id}`)} style={{ width, padding: 6, overflow: 'hidden', borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F5', shadowColor: '#1A3FB8', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 }}>
      <View style={{ height: ph, backgroundColor: '#EEF2FA', borderRadius: 17, overflow: 'hidden' }}>
        {urls.length ? (
          <CyclingPhoto urls={urls} />
        ) : (
          <LinearGradient colors={['#E8F0FF', '#FFE7D3']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="image-outline" size={30} color={C.muted} />
          </LinearGradient>
        )}
        {item.status === 'sold' ? (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(11,31,92,0.5)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 15, letterSpacing: 1 }}>VENDU</Text>
          </View>
        ) : off ? (
          <View style={{ position: 'absolute', left: 8, top: 8, backgroundColor: '#E8590C', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 10.5 }}>-{off}%</Text>
          </View>
        ) : item.condition === 'new' ? (
          <View style={{ position: 'absolute', left: 8, top: 8, backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ color: '#0B7A44', fontFamily: F.heavy, fontSize: 10 }}>NEUF</Text>
          </View>
        ) : null}
        {uid && !mine ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              toggleFavorite(uid, item.id);
            }}
            style={{ position: 'absolute', right: 8, top: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={fav ? 'heart' : 'heart-outline'} size={17} color={fav ? '#F43F5E' : '#0B1F5C'} />
          </Pressable>
        ) : null}
        {item.featured && item.status !== 'sold' ? (
          <LinearGradient colors={['#FF9A3D', '#E8590C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Ionicons name="flash" size={10} color="#fff" />
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9.5, marginLeft: 3 }}>SPONSORISÉ</Text>
          </LinearGradient>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 6, paddingTop: 8, paddingBottom: 4 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13, color: '#0B1F5C' }}>
          {item.title}
        </Text>
        <View style={[styles.row, { marginTop: 1 }]}>
          <Ionicons name="location" size={11} color="#9AA6C4" />
          <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 11, color: '#7A86A6', marginLeft: 2, flexShrink: 1 }}>
            {item.locationName || 'Conakry'} · {timeAgo(item.createdAt)}
          </Text>
        </View>
        <View style={[styles.row, { marginTop: 6 }]}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.displayHeavy, fontSize: 15, color: '#E8590C', letterSpacing: -0.2 }}>
              {width < 150 ? gnfShort(item.priceGnf) : gnf(item.priceGnf)}
            </Text>
            {off ? (
              <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 11, color: '#9AA6C4', textDecorationLine: 'line-through' }}>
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
              }}>
              <LinearGradient colors={['#2F6BFF', '#0B2E9E']} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="add" size={20} color="#fff" />
              </LinearGradient>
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
