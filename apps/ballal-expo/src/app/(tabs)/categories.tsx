import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, styles } from '@/components/ui';
import { families, type Category } from '@/lib/api';
import { MARKET_CATEGORIES, marketFeed, marketPhoto, recommendedListings, type Listing } from '@/lib/market';
import { C, F } from '@/lib/theme';

const W = Dimensions.get('window').width;
const SIDE = 108;
const CELL = (W - SIDE - 12 * 2 - 8 * 2) / 3;
const PROS = '__pros';

/** Boutique façon AliExpress : catégories à gauche, articles en images à droite. */
export default function Categories() {
  const [jobs, setJobs] = useState<Category[]>([]);
  const [feed, setFeed] = useState<Listing[]>([]);
  const [sel, setSel] = useState<string>(MARKET_CATEGORIES[0]?.key ?? PROS);
  const [tab, setTab] = useState(0);
  useEffect(() => {
    families().then(setJobs).catch(() => undefined);
    AsyncStorage.getItem('bitiki_feed_v1')
      .then((raw) => raw && setFeed(JSON.parse(raw) as Listing[]))
      .catch(() => undefined);
  }, []);
  // Articles de la catégorie choisie, chargés depuis le serveur (le cache de l'accueil sert d'affichage instantané).
  const [byCat, setByCat] = useState<Record<string, Listing[]>>({});
  useEffect(() => {
    if (sel === PROS || byCat[sel]) return;
    marketFeed({ category: sel, limit: 24 })
      .then((l) => setByCat((m) => ({ ...m, [sel]: l.filter((x) => x.status === 'active') })))
      .catch(() => undefined);
  }, [sel, byCat]);
  // Recommandations : ordre « Pour vous » et articles proposés quand une catégorie est encore vide.
  const [recs, setRecs] = useState<Listing[]>([]);
  useEffect(() => {
    recommendedListings(24).then(setRecs).catch(() => undefined);
  }, []);
  const cat = MARKET_CATEGORIES.find((c) => c.key === sel);
  let list = byCat[sel] ?? feed.filter((l) => l.category === sel);
  if (tab === 0 && recs.length) {
    const rank = new Map(recs.map((r, i) => [r.id, i]));
    list = [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }
  const empty = !!byCat[sel] && !list.length;
  const others = (recs.length ? recs : feed).filter((l) => l.category !== sel).slice(0, 12);
  if (tab === 1) list = [...list].sort((a, b) => b.views - a.views);
  if (tab === 2) list = list.filter((l) => l.oldPriceGnf);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 12, paddingVertical: 8, gap: 12 }]}>
        <Pressable onPress={() => router.push('/market')} style={[styles.row, { flex: 1, height: 42, borderRadius: 21, borderWidth: 2, borderColor: C.text, paddingLeft: 12, paddingRight: 3 }]}>
          <Ionicons name="camera-outline" size={21} color={C.text} />
          <View style={{ width: 1, height: 16, backgroundColor: '#D0D0D0', marginHorizontal: 10 }} />
          <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 15, color: C.text }}>{cat ? cat.label.toLowerCase() : 'professionnels'}</Text>
          <View style={{ width: 50, height: 32, borderRadius: 16, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="search" size={18} color="#fff" />
          </View>
        </Pressable>
        <Pressable onPress={() => router.push('/notifications')} hitSlop={8} accessibilityLabel="Notifications">
          <Ionicons name="notifications-outline" size={26} color={C.text} />
        </Pressable>
      </View>

      <View style={{ flex: 1, flexDirection: 'row' }}>
        {/* Colonne de gauche */}
        <ScrollView style={{ width: SIDE, flexGrow: 0, backgroundColor: '#F5F5F5' }} contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          {[...MARKET_CATEGORIES.map((c) => ({ key: c.key, label: c.label })), { key: PROS, label: 'Professionnels' }].map((c) => {
            const on = c.key === sel;
            return (
              <Pressable key={c.key} onPress={() => { setSel(c.key); setTab(0); }} style={{ minHeight: 62, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: on ? '#fff' : 'transparent' }}>
                {on ? <View style={{ position: 'absolute', left: 0, top: 16, bottom: 16, width: 3, borderRadius: 2, backgroundColor: C.primary }} /> : null}
                <Text numberOfLines={2} adjustsFontSizeToFit style={{ fontFamily: on ? F.bold : F.body, fontSize: 13.5, color: on ? C.primary : C.text }}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Panneau de droite */}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          {sel === PROS ? (
            <FadeIn key={PROS}>
              <Pressable onPress={() => router.navigate('/pros')} style={{ borderRadius: 12, backgroundColor: C.green, padding: 14 }}>
                <Text style={{ fontFamily: F.heavy, fontSize: 17, color: '#fff' }}>Trouver un professionnel</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#E8FFF1', marginTop: 2 }}>Plombiers, électriciens, coiffeuses…</Text>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {jobs.map((j) => (
                  <Pressable key={j.id} onPress={() => router.push({ pathname: '/search', params: { category: j.id, name: j.name } })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#F2F2F2' }}>
                    <Text style={{ fontFamily: F.medium, fontSize: 13, color: C.text }}>{j.name}</Text>
                  </Pressable>
                ))}
              </View>
            </FadeIn>
          ) : (
            <FadeIn key={sel}>
              <Pressable onPress={() => router.push({ pathname: '/market', params: { cat: sel } })} style={{ borderRadius: 12, backgroundColor: C.primarySoft, padding: 12 }}>
                <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.primary }}>{cat?.label} <Text style={{ color: C.primary }}>+</Text></Text>
                <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.text, marginTop: 2 }}>Tous les articles de la catégorie</Text>
              </Pressable>
              <View style={[styles.row, { gap: 8, marginTop: 12, marginBottom: 12 }]}>
                {['Pour vous', 'Tendances', 'Promos'].map((l, i) => (
                  <Pressable key={l} onPress={() => setTab(i)} style={{ paddingHorizontal: 12, height: 32, justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: tab === i ? C.primary : '#F2F2F2', backgroundColor: tab === i ? '#fff' : '#F2F2F2' }}>
                    <Text style={{ fontFamily: F.semibold, fontSize: 13, color: tab === i ? C.primary : C.text }}>{l}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {list.slice(0, 11).map((l, i) => (
                  <FadeIn key={l.id} index={i}>
                    <Pressable onPress={() => router.push(`/market/${l.id}`)} style={{ width: CELL, alignItems: 'center' }}>
                      <View style={{ width: CELL, height: CELL, borderRadius: 10, overflow: 'hidden', backgroundColor: '#F5F5F5' }}>
                        {l.photos[0] ? <Image source={marketPhoto(l.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : null}
                      </View>
                      <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 12, color: C.text, textAlign: 'center', marginTop: 5 }}>{l.title}</Text>
                    </Pressable>
                  </FadeIn>
                ))}
                <Pressable onPress={() => router.push({ pathname: '/market', params: { cat: sel } })} style={{ width: CELL, alignItems: 'center' }}>
                  <View style={{ width: CELL, height: CELL, borderRadius: 10, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="ellipsis-horizontal" size={26} color={C.text} />
                  </View>
                  <Text style={{ fontFamily: F.body, fontSize: 12, color: C.text, marginTop: 5 }}>Voir plus</Text>
                </Pressable>
              </View>
              {empty && others.length ? (
                <>
                  <Text style={{ fontFamily: F.heavy, fontSize: 14.5, color: C.text, marginTop: 18, marginBottom: 4 }}>Articles publiés sur Bitiki</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted, marginBottom: 10 }}>Rien encore dans cette catégorie : voici d’autres articles qui pourraient vous plaire.</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {others.map((l, i) => (
                      <FadeIn key={l.id} index={i}>
                        <Pressable onPress={() => router.push(`/market/${l.id}`)} style={{ width: CELL, alignItems: 'center' }}>
                          <View style={{ width: CELL, height: CELL, borderRadius: 10, overflow: 'hidden', backgroundColor: '#F5F5F5' }}>
                            {l.photos[0] ? <Image source={marketPhoto(l.photos[0])} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : null}
                          </View>
                          <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 12, color: C.text, textAlign: 'center', marginTop: 5 }}>{l.title}</Text>
                        </Pressable>
                      </FadeIn>
                    ))}
                  </View>
                </>
              ) : null}
            </FadeIn>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
