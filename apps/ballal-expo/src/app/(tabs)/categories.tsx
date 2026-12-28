import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { styles } from '@/components/ui';
import { families, type Category } from '@/lib/api';
import { MARKET_CATEGORIES, marketPhoto, type Listing } from '@/lib/market';
import { C, F } from '@/lib/theme';

const W = Dimensions.get('window').width;
const TILE = (W - 18 * 2 - 12) / 2;

/** Catégories : grandes tuiles avec une photo réelle de la catégorie, puis les métiers des professionnels. */
export default function Categories() {
  const [jobs, setJobs] = useState<Category[]>([]);
  const [cover, setCover] = useState<Record<string, { photo: string | null; n: number }>>({});
  useEffect(() => {
    families().then(setJobs).catch(() => undefined);
    // Photo de couverture et nombre d'articles par catégorie, tirés du dernier fil de l'accueil.
    AsyncStorage.getItem('bitiki_feed_v1')
      .then((raw) => {
        if (!raw) return;
        const out: Record<string, { photo: string | null; n: number }> = {};
        for (const l of JSON.parse(raw) as Listing[]) {
          const c = out[l.category] ?? { photo: null, n: 0 };
          c.n += 1;
          if (!c.photo && l.photos[0]) c.photo = l.photos[0];
          out[l.category] = c;
        }
        setCover(out);
      })
      .catch(() => undefined);
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 26, color: C.text, letterSpacing: -0.4 }}>Catégories</Text>
          <Pressable onPress={() => router.push('/market')} style={[styles.row, { marginTop: 14, height: 48, borderRadius: 14, backgroundColor: C.field, paddingHorizontal: 14 }]}>
            <Ionicons name="search" size={18} color="#64748B" />
            <Text style={{ marginLeft: 10, fontFamily: F.body, fontSize: 14, color: '#64748B' }}>Chercher un article</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 18, paddingTop: 16 }}>
          {MARKET_CATEGORIES.map((c, i) => {
            const dark = i === 0;
            const info = cover[c.key];
            return (
              <Pressable
                key={c.key}
                onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })}
                style={({ pressed }) => ({ width: TILE, borderRadius: 20, overflow: 'hidden', backgroundColor: dark ? C.navy : C.field, opacity: pressed ? 0.9 : 1 })}>
                <View style={{ height: 92, backgroundColor: dark ? '#1E293B' : '#E6ECF6', alignItems: 'center', justifyContent: 'center' }}>
                  {info?.photo ? (
                    <Image source={marketPhoto(info.photo)} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  ) : (
                    <Ionicons name={`${c.icon}-outline` as keyof typeof Ionicons.glyphMap} size={34} color={dark ? '#93B4FB' : C.primary} />
                  )}
                </View>
                <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 }}>
                  <Text style={{ fontFamily: F.heavy, fontSize: 15, color: dark ? '#fff' : C.text }}>{c.label}</Text>
                  <Text style={{ fontFamily: F.medium, fontSize: 12, color: dark ? '#A5B4D4' : C.muted, marginTop: 2 }}>
                    {info?.n ? `${info.n} article${info.n > 1 ? 's' : ''} récents` : 'Voir les articles'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable onPress={() => router.navigate('/pros')} style={[styles.row, { marginHorizontal: 18, marginTop: 16, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 14, gap: 12 }]}>
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="construct-outline" size={22} color={C.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>Trouver un professionnel</Text>
            <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>Plombiers, électriciens, coiffeuses</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </Pressable>

        {jobs.length ? (
          <>
            <Text style={{ paddingHorizontal: 18, paddingTop: 22, paddingBottom: 10, fontFamily: F.heavy, fontSize: 17, color: C.text }}>Métiers</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18 }}>
              {jobs.map((j) => (
                <Pressable key={j.id} onPress={() => router.push({ pathname: '/search', params: { category: j.id, name: j.name } })} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.border }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.text }}>{j.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
