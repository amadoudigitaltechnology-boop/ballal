import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from '@/components/Flat';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { Empty, FadeIn, Pressy, styles } from '@/components/ui';
import { MARKET_CATEGORIES, marketByIds, logSearch, marketFeed, type Listing } from '@/lib/market';
import { currencyInfo, usdToGnf } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { C, F, shadow } from '@/lib/theme';

const W = Dimensions.get('window').width;
const COL = (W - 16 * 2 - 12) / 2;

/** Marketplace : les pros publient leurs articles ; tout le monde consulte et commande auprès du vendeur. */
export default function Market() {
  const { session, profile } = useSession();
  const insets = useSafeAreaInsets();
  const uid = session?.user.id;
  const isPro = !!profile?.roles.includes('professional');
  const params = useLocalSearchParams<{ cat?: string; q?: string; mine?: string; photo?: string }>();
  const [cat, setCat] = useState<string | null>(params.cat ?? null);
  const [q, setQ] = useState(params.q ?? '');
  const [mine, setMine] = useState(params.mine === '1');
  const [items, setItems] = useState<Listing[] | null>(null);
  const [sort, setSort] = useState<'recent' | 'asc' | 'desc'>('recent');
  const [showFilters, setShowFilters] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [photoIds, setPhotoIds] = useState<string[] | null>(null);
  // Recherche vocale : appui pour parler, nouvel appui pour chercher (8 s au plus).
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(false);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishVoice = async () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    setListening(false);
    setHearing(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      const uri = recorder.uri;
      if (!uri) throw new Error('no_audio');
      const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const b64 = btoa(bin);
      const { data, error } = await supabase.functions.invoke('assistant', { body: { mode: 'transcribe', audio: b64, mime: 'audio/mp4' } });
      const text = !error && typeof data?.reply === 'string' ? (data.reply as string).trim() : '';
      if (!text) return Alert.alert('Recherche vocale', 'Je n’ai pas compris. Parlez près du micro et réessayez.');
      setPhotoIds(null);
      setCat(null);
      setQ(text);
    } catch {
      Alert.alert('Recherche vocale', 'Indisponible pour le moment. Réessayez.');
    } finally {
      setHearing(false);
    }
  };
  const voice = async () => {
    if (hearing) return;
    if (listening) return finishVoice();
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert('Micro', 'Autorisez le micro pour chercher à la voix.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setListening(true);
    stopTimer.current = setTimeout(() => finishVoice(), 8000);
  };
  // Recherche par photo : appareil photo ou galerie → mots-clés → résultats.
  const photoSearch = () =>
    Alert.alert('Recherche par photo', 'Trouvez des articles qui ressemblent à votre photo.', [
      { text: 'Prendre une photo', onPress: () => runPhoto(true) },
      { text: 'Choisir dans la galerie', onPress: () => runPhoto(false) },
      { text: 'Annuler', style: 'cancel' },
    ]);
  const runPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photo', 'Autorisez l’accès pour rechercher par photo.');
    const res = camera ? await ImagePicker.launchCameraAsync({ quality: 0.6 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    setScanning(true);
    try {
      const small = await ImageManipulator.manipulateAsync(res.assets[0].uri, [{ resize: { width: 512 } }], { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      const { data, error } = await supabase.functions.invoke('assistant', { body: { mode: 'image_search', image: small.base64 } });
      if (error || !Array.isArray(data?.ids)) return Alert.alert('Recherche par photo', 'Indisponible pour le moment. Réessayez.');
      if (!data.ids.length) return Alert.alert('Recherche par photo', 'Aucun article ressemblant pour le moment.');
      setCat(null);
      setQ('');
      setPhotoIds(data.ids as string[]);
    } catch {
      Alert.alert('Recherche par photo', 'Indisponible pour le moment.');
    } finally {
      setScanning(false);
    }
  };
  const [fMin, setFMin] = useState('');
  const [fMax, setFMax] = useState('');
  const [fCond, setFCond] = useState<'all' | 'new' | 'used'>('all');
  const [fCity, setFCity] = useState('');
  const toG = (t: string) => (t.trim() ? usdToGnf(Number(t.replace(',', '.').replace(/[^0-9.]/g, '')) || 0) : null);
  const minG = toG(fMin);
  const maxG = toG(fMax);
  const nFilters = [minG, maxG].filter((x) => x != null).length + (fCond !== 'all' ? 1 : 0) + (fCity.trim() ? 1 : 0);
  // Filtres : prix (dans la devise affichée), état, ville.
  const filtered =
    items === null
      ? null
      : items.filter(
          (l) =>
            (minG == null || l.priceGnf >= minG) &&
            (maxG == null || l.priceGnf <= maxG) &&
            (fCond === 'all' || l.condition === fCond) &&
            (!fCity.trim() || (l.locationName ?? '').toLowerCase().includes(fCity.trim().toLowerCase())),
        );
  const shown = filtered === null ? null : sort === 'recent' ? filtered : [...filtered].sort((a, b) => (sort === 'asc' ? a.priceGnf - b.priceGnf : b.priceGnf - a.priceGnf));
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const res = photoIds ? await marketByIds(photoIds) : await marketFeed({ category: cat, query: q, seller: mine ? uid : undefined });
      if (q && !photoIds && !mine) logSearch(q);
      if (id === seq.current) setItems(res);
    } catch {
      if (id === seq.current) setItems((v) => v ?? []);
    }
  }, [cat, q, mine, uid, photoIds]);

  useEffect(() => {
    const t = setTimeout(load, 280);
    return () => clearTimeout(t);
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Ouvert depuis l'icône appareil photo de l'accueil : la recherche par photo démarre tout de suite.
  const askedPhoto = params.photo === '1';
  const photoAsked = useRef(false);
  useEffect(() => {
    if (!askedPhoto || photoAsked.current) return;
    photoAsked.current = true;
    photoSearch();
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* En-tête dégradé orange : retour, titre, « Mes annonces », recherche */}
      <LinearGradient colors={['#FF4D5E', C.accent, '#E8213B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 6, paddingBottom: 18 }}>
        <View style={[styles.row, { paddingHorizontal: 12 }]}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={26} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 4 }}>
            <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 20 }}>Marketplace</Text>
            <Text style={{ color: 'rgba(255,255,255,0.88)', fontFamily: F.medium, fontSize: 12.5 }} numberOfLines={1}>Commandez auprès des pros près de vous</Text>
          </View>
          {isPro ? (
          <Pressy onPress={() => setMine(!mine)} style={[styles.row, { backgroundColor: mine ? '#fff' : 'rgba(255,255,255,0.18)', borderRadius: 18, paddingHorizontal: 12, height: 36 }]}>
            <Ionicons name="pricetags-outline" size={15} color={mine ? C.accent : '#fff'} />
            <Text style={{ marginLeft: 5, fontFamily: F.bold, fontSize: 12.5, color: mine ? C.accent : '#fff' }}>Mes annonces</Text>
          </Pressy>
          ) : null}
        </View>

      <View style={[styles.row, { marginHorizontal: 16, marginTop: 14, backgroundColor: '#fff', borderRadius: 22, height: 46, paddingHorizontal: 16, ...shadow }]}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput
          value={q}
          onChangeText={(v) => {
            setPhotoIds(null);
            setQ(v);
          }}
          placeholder={listening ? 'Parlez… touchez ■ pour chercher' : 'Téléphone, chaussures, frigo…'}
          placeholderTextColor="#94A3B8"
          style={{ flex: 1, marginLeft: 10, fontFamily: F.body, fontSize: 14.5, color: C.text }}
        />
        <Pressable onPress={voice} hitSlop={8} style={{ paddingLeft: 10 }}>
          {hearing ? <ActivityIndicator size="small" color={C.accent} /> : <Ionicons name={listening ? 'stop-circle' : 'mic-outline'} size={listening ? 24 : 21} color={listening ? '#DC2626' : C.muted} />}
        </Pressable>
        <Pressable onPress={photoSearch} disabled={scanning} hitSlop={8} style={{ paddingLeft: 10 }}>
          {scanning ? <ActivityIndicator size="small" color={C.accent} /> : <Ionicons name="camera-outline" size={21} color={C.muted} />}
        </Pressable>
        <Pressable onPress={() => setShowFilters((v) => !v)} hitSlop={8} style={[styles.row, { paddingLeft: 10 }]}>
          <Ionicons name="options-outline" size={20} color={nFilters ? C.accent : C.muted} />
          {nFilters ? <Text style={{ marginLeft: 3, fontFamily: F.heavy, fontSize: 12, color: C.accent }}>{nFilters}</Text> : null}
        </Pressable>
      </View>
      </LinearGradient>

      {showFilters ? (
        <View style={{ marginHorizontal: 16, marginTop: 10, backgroundColor: '#fff', borderRadius: 18, padding: 12, borderWidth: 1, borderColor: C.border, gap: 10 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <TextInput value={fMin} onChangeText={setFMin} placeholder={`Prix min (${currencyInfo().symbol})`} placeholderTextColor="#94A3B8" keyboardType="decimal-pad" style={filterField} />
            <TextInput value={fMax} onChangeText={setFMax} placeholder={`Prix max (${currencyInfo().symbol})`} placeholderTextColor="#94A3B8" keyboardType="decimal-pad" style={filterField} />
          </View>
          <View style={[styles.row, { gap: 6 }]}>
            {([
              ['all', 'Tous'],
              ['new', 'Neuf'],
              ['used', 'Occasion'],
            ] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => setFCond(k)} style={{ flex: 1, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: fCond === k ? C.primary : C.field }}>
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: fCond === k ? '#fff' : C.text }}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={fCity} onChangeText={setFCity} placeholder="Ville ou quartier (ex. Conakry, Kipé)" placeholderTextColor="#94A3B8" style={[filterField, { flex: 0 }]} />
          {nFilters ? (
            <Pressable
              onPress={() => {
                setFMin('');
                setFMax('');
                setFCond('all');
                setFCity('');
              }}
              style={{ alignSelf: 'flex-end' }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.primary }}>Effacer les filtres</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {photoIds ? (
        <Pressable onPress={() => setPhotoIds(null)} style={[styles.row, { marginHorizontal: 16, marginTop: 12, backgroundColor: C.primarySoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }]}>
          <Ionicons name="image-outline" size={18} color={C.primary} />
          <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 13, color: C.primary }}>Articles qui ressemblent à votre photo</Text>
          <Ionicons name="close" size={18} color={C.primary} />
        </Pressable>
      ) : null}

      {/* Catégories : onglets texte façon Alibaba, soulignement rouge animé */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} overScrollMode="never" style={{ flexGrow: 0, flexShrink: 0, marginTop: 10, borderBottomWidth: 0.5, borderBottomColor: '#EEE' }} contentContainerStyle={{ paddingHorizontal: 10 }}>
        {[{ key: null, label: 'Tout' } as const, ...MARKET_CATEGORIES].map((c) => (
          <CatTab key={c.key ?? 'all'} label={c.label} on={cat === c.key} onPress={() => setCat(c.key)} />
        ))}
      </ScrollView>

      {/* Nombre d'articles + tri */}
      <View style={[styles.row, { paddingHorizontal: 16, marginTop: 14 }]}>
        <Text style={{ flex: 1, fontFamily: F.display, fontSize: 16, color: C.text }}>
          {shown === null ? 'Articles' : `${shown.length} article${shown.length > 1 ? 's' : ''}`}
        </Text>
        {(
          [
            { k: 'recent', label: 'Récents' },
            { k: 'asc', label: 'Prix ↑' },
            { k: 'desc', label: 'Prix ↓' },
          ] as const
        ).map((o) => (
          <Pressable key={o.k} onPress={() => setSort(o.k)} style={{ marginLeft: 6 }}>
            <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: sort === o.k ? C.primary : '#fff', borderWidth: 1, borderColor: sort === o.k ? C.primary : C.border }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: sort === o.k ? '#fff' : C.text }}>{o.label}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      {shown === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(l) => l.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
          contentContainerStyle={{ gap: 12, paddingTop: 12, paddingBottom: 110 }}
          ListHeaderComponent={
            isPro && !mine && (items?.length ?? 0) > 0 ? (
              <Pressy onPress={() => router.push('/market/new')} style={{ marginHorizontal: 16 }}>
                <LinearGradient colors={['#FFFFFF']} style={[styles.row, { borderRadius: 6, padding: 12, borderWidth: 1, borderColor: C.border }]}>
                  <Ionicons name="add-circle-outline" size={24} color={C.accent} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ fontFamily: F.semibold, color: C.text, fontSize: 14.5 }}>Vendre un article</Text>
                    <Text style={{ fontFamily: F.body, color: C.muted, fontSize: 12.5 }}>Ajoutez un article avec photos</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#A1A1AA" />
                </LinearGradient>
              </Pressy>
            ) : undefined
          }
          overScrollMode="never"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={C.primary}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          ListEmptyComponent={
            <Empty
              icon="storefront-outline"
              title={mine ? 'Vous n’avez encore rien publié' : 'Aucun article pour le moment'}
              text={isPro ? 'Touchez « Vendre » pour publier votre premier article.' : 'Les professionnels publient ici leurs articles. Revenez bientôt.'}
            />
          }
          renderItem={({ item, index }) => (
            <FadeIn index={index % 8}>
              <ListingCard item={item} width={COL} />
            </FadeIn>
          )}
        />
      )}

      {/* Bouton flottant « Vendre » */}
      {isPro ? (
      <Pressy onPress={() => router.push('/market/new')} style={{ position: 'absolute', right: 18, bottom: insets.bottom + 24 }}>
        <LinearGradient colors={['#FF4D5E', C.accent, '#E8213B']} style={[styles.row, { height: 52, borderRadius: 26, paddingHorizontal: 20, shadowColor: C.accent, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 }]}>
          <Ionicons name="add-circle" size={22} color="#fff" />
          <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 15, marginLeft: 6 }}>Vendre</Text>
        </LinearGradient>
      </Pressy>
      ) : null}
    </View>
  );
}


const filterField = { flex: 1, height: 40, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.semibold, fontSize: 13.5, color: C.text } as const;

/** Onglet de catégorie : texte qui grossit, soulignement rouge qui s'étire, petit rebond au toucher. */
function CatTab({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const [v] = useState(() => new Animated.Value(on ? 1 : 0));
  const [press] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.spring(v, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 8 }).start();
  }, [on, v]);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => Animated.spring(press, { toValue: 0.9, useNativeDriver: true, speed: 40, bounciness: 0 }).start()}
      onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 12 }).start()}
      style={{ paddingHorizontal: 10, height: 40, justifyContent: 'center', alignItems: 'center' }}>
      <Animated.View style={{ transform: [{ scale: Animated.multiply(press, v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] })) }] }}>
        <Text style={{ fontFamily: on ? F.heavy : F.medium, fontSize: 14, color: on ? C.primary : '#333' }}>{label}</Text>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', bottom: 2, height: 3, borderRadius: 2, left: 10, right: 10, backgroundColor: C.primary, opacity: v, transform: [{ scaleX: v }] }} />
    </Pressable>
  );
}
