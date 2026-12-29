import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert, Animated } from 'react-native';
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
    <Card onPress={() => router.push(`/market/${item.id}`)} style={{ width, padding: 0, overflow: 'hidden', borderRadius: 10, shadowOpacity: 0, elevation: 0, borderWidth: 0, backgroundColor: '#fff' }}>
      <View style={{ height: ph, backgroundColor: '#F2F2F2' }}>
        {urls.length ? (
          <CyclingPhoto urls={urls} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="bag-handle-outline" size={34} color="#C4C4C4" />
          </View>
        )}
        {item.status === 'sold' ? (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 14, letterSpacing: 1 }}>VENDU</Text>
          </View>
        ) : off ? (
          <View style={{ position: 'absolute', left: 0, top: 8, backgroundColor: '#E8213B', borderTopRightRadius: 4, borderBottomRightRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 11 }}>-{off}%</Text>
          </View>
        ) : null}
        {item.featured && item.status !== 'sold' ? (
          <View style={{ position: 'absolute', right: 6, top: 6, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
            <Text style={{ color: '#fff', fontFamily: F.medium, fontSize: 10.5 }}>Pub</Text>
          </View>
        ) : null}
        {uid && !mine ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              toggleFavorite(uid, item.id);
              if (!fav) askAlerts();
            }}
            style={{ position: 'absolute', right: 6, bottom: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
            <Heart on={fav} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 8, paddingTop: 7, paddingBottom: 9 }}>
        <Text numberOfLines={1} style={{ fontSize: 13.5, color: '#191919', fontFamily: F.body }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 12, color: '#191919', backgroundColor: '#FFE45C' }}>{item.condition === 'new' ? ' Neuf ' : ' Occasion '}</Text>
          {' '}{item.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: '#757575', marginTop: 3 }}>
          {item.views > 0 ? `${item.views} vues · ` : ''}{item.locationName || 'Conakry'}
        </Text>
        <View style={[styles.row, { marginTop: 3 }]}>
          <Ionicons name="bus" size={13} color="#00A650" />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.semibold, fontSize: 11.5, color: '#00A650', marginLeft: 4 }}>Livraison Bitiki</Text>
        </View>
        <View style={[styles.row, { marginTop: 4 }]}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 17, color: '#191919' }}>
              {width < 150 ? gnfShort(item.priceGnf) : gnf(item.priceGnf)}
            </Text>
            {off ? <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11.5, color: '#999', textDecorationLine: 'line-through' }}>{gnfShort(item.oldPriceGnf ?? 0)}</Text> : null}
          </View>
          {!mine && item.status === 'active' ? (
            <Pressable
              hitSlop={8}
              accessibilityLabel="Ajouter au panier"
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
                addToCart(item);
              }}
              style={{ width: 34, height: 26, borderRadius: 13, backgroundColor: '#E8213B', alignItems: 'center', justifyContent: 'center', marginLeft: 6 }}>
              <Ionicons name="cart-outline" size={16} color="#fff" />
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

/** Au premier favori : proposer les alertes d'offres sur WhatsApp et par e-mail (une seule fois). */
function askAlerts() {
  AsyncStorage.getItem('bitiki_alert_prompt')
    .then((v) => {
      if (v) return;
      AsyncStorage.setItem('bitiki_alert_prompt', '1').catch(() => undefined);
      Alert.alert('Ne ratez pas les promos', 'Recevoir les offres semblables sur WhatsApp et par e-mail ?', [
        { text: 'Plus tard', style: 'cancel' },
        { text: 'Oui, activer', onPress: () => router.push('/alerts') },
      ]);
    })
    .catch(() => undefined);
}

/** Cœur qui « saute » quand on l'ajoute aux favoris. */
function Heart({ on }: { on: boolean }) {
  const [v] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!on) return;
    v.setValue(0.4);
    Animated.spring(v, { toValue: 1, friction: 3, tension: 220, useNativeDriver: true }).start();
  }, [on, v]);
  return (
    <Animated.View style={{ transform: [{ scale: v }] }}>
      <Ionicons name={on ? 'heart' : 'heart-outline'} size={16} color={on ? '#E8213B' : '#191919'} />
    </Animated.View>
  );
}
