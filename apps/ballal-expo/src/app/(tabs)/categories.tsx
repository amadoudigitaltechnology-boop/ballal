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
import { MARKET_CATEGORIES, marketFeed, marketPhoto, type Listing } from '@/lib/market';
import { C, F } from '@/lib/theme';

const W = Dimensions.get('window').width;
const SIDE = 108;
const CELL = (W - SIDE - 12 * 2 - 8 * 2) / 3;
const PROS = '__pros';

type Sub = { label: string; icon: keyof typeof Ionicons.glyphMap; q?: string };
/** Sous-catégories façon Alibaba : on touche, on voit les articles correspondants. */
const SUBS: Record<string, Sub[]> = {
  phones: [
    { label: 'Smartphones', icon: 'phone-portrait-outline', q: 'smartphone' },
    { label: 'iPhone', icon: 'phone-portrait', q: 'iphone' },
    { label: 'Samsung', icon: 'phone-portrait', q: 'samsung' },
    { label: 'Tecno', icon: 'phone-portrait-outline', q: 'tecno' },
    { label: 'Infinix', icon: 'phone-portrait-outline', q: 'infinix' },
    { label: 'Itel', icon: 'phone-portrait-outline', q: 'itel' },
    { label: 'Tablettes', icon: 'tablet-portrait-outline', q: 'tablette' },
    { label: 'Montres connectées', icon: 'watch-outline', q: 'montre' },
    { label: 'Écouteurs', icon: 'headset-outline', q: 'écouteur' },
    { label: 'Chargeurs', icon: 'battery-charging-outline', q: 'chargeur' },
    { label: 'Power bank', icon: 'battery-full-outline', q: 'power bank' },
    { label: 'Coques', icon: 'shield-outline', q: 'coque' },
  ],
  electronics: [
    { label: 'Télévisions', icon: 'tv-outline', q: 'télé' },
    { label: 'Ordinateurs', icon: 'laptop-outline', q: 'ordinateur' },
    { label: 'Enceintes', icon: 'volume-high-outline', q: 'enceinte' },
    { label: 'Casques', icon: 'headset-outline', q: 'casque' },
    { label: 'Appareils photo', icon: 'camera-outline', q: 'appareil photo' },
    { label: 'Consoles', icon: 'game-controller-outline', q: 'console' },
    { label: 'Climatiseurs', icon: 'snow-outline', q: 'climatiseur' },
    { label: 'Ventilateurs', icon: 'aperture-outline', q: 'ventilateur' },
    { label: 'Panneaux solaires', icon: 'sunny-outline', q: 'solaire' },
    { label: 'Groupes électrogènes', icon: 'flash-outline', q: 'groupe' },
    { label: 'Imprimantes', icon: 'print-outline', q: 'imprimante' },
    { label: 'Câbles & accessoires', icon: 'git-network-outline', q: 'câble' },
  ],
  fashion: [
    { label: 'Homme', icon: 'man-outline', q: 'homme' },
    { label: 'Femme', icon: 'woman-outline', q: 'femme' },
    { label: 'Enfant', icon: 'happy-outline', q: 'enfant' },
    { label: 'Bazin', icon: 'color-palette-outline', q: 'bazin' },
    { label: 'Pagnes & wax', icon: 'layers-outline', q: 'pagne' },
    { label: 'Robes', icon: 'shirt-outline', q: 'robe' },
    { label: 'T-shirts', icon: 'shirt-outline', q: 't-shirt' },
    { label: 'Chaussures', icon: 'footsteps-outline', q: 'chaussure' },
    { label: 'Sacs', icon: 'bag-handle-outline', q: 'sac' },
    { label: 'Montres', icon: 'watch-outline', q: 'montre' },
    { label: 'Bijoux', icon: 'diamond-outline', q: 'bijou' },
    { label: 'Lunettes', icon: 'glasses-outline', q: 'lunette' },
  ],
  home: [
    { label: 'Meubles', icon: 'bed-outline', q: 'meuble' },
    { label: 'Salon', icon: 'home-outline', q: 'salon' },
    { label: 'Cuisine', icon: 'restaurant-outline', q: 'cuisine' },
    { label: 'Électroménager', icon: 'cube-outline', q: 'frigo' },
    { label: 'Décoration', icon: 'flower-outline', q: 'déco' },
    { label: 'Literie', icon: 'moon-outline', q: 'matelas' },
    { label: 'Éclairage', icon: 'bulb-outline', q: 'lampe' },
    { label: 'Bricolage', icon: 'hammer-outline', q: 'outil' },
    { label: 'Matériaux', icon: 'construct-outline', q: 'ciment' },
  ],
  vehicles: [
    { label: 'Voitures', icon: 'car-sport-outline', q: 'voiture' },
    { label: 'Motos', icon: 'bicycle-outline', q: 'moto' },
    { label: 'Tricycles', icon: 'bicycle', q: 'tricycle' },
    { label: 'Camions', icon: 'bus-outline', q: 'camion' },
    { label: 'Pièces auto', icon: 'cog-outline', q: 'pièce' },
    { label: 'Pneus', icon: 'ellipse-outline', q: 'pneu' },
    { label: 'Huiles', icon: 'water-outline', q: 'huile' },
    { label: 'Accessoires', icon: 'build-outline', q: 'accessoire' },
    { label: 'Location', icon: 'key-outline', q: 'location' },
  ],
  beauty: [
    { label: 'Parfums', icon: 'flask-outline', q: 'parfum' },
    { label: 'Maquillage', icon: 'brush-outline', q: 'maquillage' },
    { label: 'Soins visage', icon: 'happy-outline', q: 'crème' },
    { label: 'Soins corps', icon: 'body-outline', q: 'lait' },
    { label: 'Cheveux', icon: 'cut-outline', q: 'cheveux' },
    { label: 'Mèches & perruques', icon: 'sparkles-outline', q: 'mèche' },
    { label: 'Ongles', icon: 'hand-left-outline', q: 'ongle' },
    { label: 'Savons', icon: 'water-outline', q: 'savon' },
    { label: 'Homme', icon: 'man-outline', q: 'barbe' },
  ],
  food: [
    { label: 'Riz', icon: 'nutrition-outline', q: 'riz' },
    { label: 'Huile', icon: 'water-outline', q: 'huile' },
    { label: 'Fruits', icon: 'nutrition-outline', q: 'fruit' },
    { label: 'Légumes', icon: 'leaf-outline', q: 'légume' },
    { label: 'Viande & poisson', icon: 'fish-outline', q: 'poisson' },
    { label: 'Boissons', icon: 'wine-outline', q: 'boisson' },
    { label: 'Eau', icon: 'water-outline', q: 'eau' },
    { label: 'Épices', icon: 'flame-outline', q: 'épice' },
    { label: 'Plats préparés', icon: 'fast-food-outline', q: 'plat' },
  ],
  other: [
    { label: 'Bébé', icon: 'happy-outline', q: 'bébé' },
    { label: 'Jouets', icon: 'game-controller-outline', q: 'jouet' },
    { label: 'Sport', icon: 'football-outline', q: 'sport' },
    { label: 'Livres', icon: 'book-outline', q: 'livre' },
    { label: 'Fournitures', icon: 'pencil-outline', q: 'cahier' },
    { label: 'Animaux', icon: 'paw-outline', q: 'animal' },
    { label: 'Musique', icon: 'musical-notes-outline', q: 'guitare' },
    { label: 'Santé', icon: 'medkit-outline', q: 'santé' },
    { label: 'Divers', icon: 'cube-outline' },
  ],
};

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
  const cat = MARKET_CATEGORIES.find((c) => c.key === sel);
  let list = byCat[sel] ?? feed.filter((l) => l.category === sel);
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
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                {(SUBS[sel] ?? []).map((s, i) => (
                  <FadeIn key={s.label} index={i}>
                    <Pressable onPress={() => router.push({ pathname: '/market', params: s.q ? { cat: sel, q: s.q } : { cat: sel } })} style={{ width: CELL, alignItems: 'center' }}>
                      <View style={{ width: CELL * 0.78, height: CELL * 0.78, borderRadius: CELL, backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name={s.icon} size={Math.round(CELL * 0.36)} color={C.primary} />
                      </View>
                      <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 11.5, color: C.text, textAlign: 'center', marginTop: 4 }}>{s.label}</Text>
                    </Pressable>
                  </FadeIn>
                ))}
              </View>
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
                {byCat[sel] && !list.length ? (
                  <View style={{ width: '100%', alignItems: 'center', paddingVertical: 24 }}>
                    <Ionicons name="bag-handle-outline" size={44} color="#C4C4C4" />
                    <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text, marginTop: 8, textAlign: 'center' }}>Pas encore d’article dans cette catégorie</Text>
                    <Pressable onPress={() => router.push('/market/new')} style={{ marginTop: 12, height: 38, paddingHorizontal: 18, borderRadius: 19, backgroundColor: C.primary, justifyContent: 'center' }}>
                      <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: '#fff' }}>Vendre le premier</Text>
                    </Pressable>
                  </View>
                ) : null}
                <Pressable onPress={() => router.push({ pathname: '/market', params: { cat: sel } })} style={{ width: CELL, alignItems: 'center' }}>
                  <View style={{ width: CELL, height: CELL, borderRadius: 10, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="ellipsis-horizontal" size={26} color={C.text} />
                  </View>
                  <Text style={{ fontFamily: F.body, fontSize: 12, color: C.text, marginTop: 5 }}>Voir plus</Text>
                </Pressable>
              </View>
            </FadeIn>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
