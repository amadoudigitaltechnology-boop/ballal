import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from '@/components/Flat';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BLUE, INK2, LINE, NAVY, PillButton, SOFT } from '@/components/brand';

import { Button, FadeIn, Pressy, styles, tap } from '@/components/ui';
import { MARKET_CATEGORIES, categoryLabel, createListing, gnf, uploadMarketPhoto } from '@/lib/market';
import { currencyInfo, usdToGnf, useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F, shadow } from '@/lib/theme';

type Picked = { uri: string; mime?: string | null; size?: number | null };
const MAX_PHOTOS = 6;
const MAX_MB = 5;
const W = Dimensions.get('window').width;
const TILE = (W - 16 * 2 - 18 * 2 - 10 * 3) / 4;
const COMMUNES = ['Kaloum', 'Dixinn', 'Matam', 'Ratoma', 'Matoto', 'Kipé', 'Lambanyi'];

/** Publier un article : photos (jusqu'à 6, galerie ou appareil photo), titre, prix, catégorie, état, quartier, description. */
export default function NewListing() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const { session, profile } = useSession();
  const isPro = !!profile?.roles.includes('professional');
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [condition, setCondition] = useState<'new' | 'used'>('new');
  const [place, setPlace] = useState('');
  const [description, setDescription] = useState('');
  const [writing, setWriting] = useState(false);
  const [aiDone, setAiDone] = useState(false);
  const touched = useRef(false);
  /** L'IA rédige la description ; le vendeur peut ensuite la modifier librement. */
  const writeDesc = async (auto: boolean) => {
    if (title.trim().length < 3) return auto ? undefined : Alert.alert('Description', 'Écrivez d’abord le titre de l’article.');
    setWriting(true);
    const { data, error } = await supabase.functions.invoke('assistant', {
      body: { mode: 'describe', title, category: categoryLabel(category ?? ''), condition, notes: auto ? '' : description },
    });
    setWriting(false);
    if (error || typeof data?.reply !== 'string') return auto ? undefined : Alert.alert('Description', 'La rédaction automatique est indisponible pour le moment.');
    if (auto && touched.current) return;
    setDescription(String(data.reply).slice(0, 2000));
    setAiDone(true);
  };
  // Dès que le titre et la catégorie sont remplis, la description s'écrit toute seule (si le vendeur n'a rien écrit).
  const autoKey = `${title.trim()}|${category ?? ''}|${condition}`;
  const lastAuto = useRef('');
  useEffect(() => {
    if (touched.current || title.trim().length < 6 || !category || lastAuto.current === autoKey) return;
    const t = setTimeout(() => {
      lastAuto.current = autoKey;
      writeDesc(true);
    }, 1800);
    return () => clearTimeout(t);
  });
  const [video, setVideo] = useState<{ uri: string; duration: number } | null>(null);
  const [groupPrice, setGroupPrice] = useState('');
  const [groupSize, setGroupSize] = useState('');
  const pickVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], videoMaxDuration: 30, quality: 0.6 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    if ((a.duration ?? 0) > 31000) return Alert.alert('Vidéo', 'Choisissez une vidéo de 30 secondes au plus.');
    setVideo({ uri: a.uri, duration: a.duration ?? 0 });
  };
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    const next = assets.map((a) => ({ uri: a.uri, mime: a.mimeType, size: a.fileSize }));
    const ok = next.filter((p) => !p.size || p.size <= MAX_MB * 1024 * 1024);
    if (ok.length < next.length) Alert.alert('Photos', `${next.length - ok.length} photo(s) de plus de ${MAX_MB} Mo ignorée(s).`);
    setPhotos((prev) => {
      const merged = [...prev, ...ok.filter((p) => !prev.some((x) => x.uri === p.uri))];
      if (merged.length > MAX_PHOTOS) Alert.alert('Photos', `${MAX_PHOTOS} photos maximum : les premières ont été gardées.`);
      return merged.slice(0, MAX_PHOTOS);
    });
  };

  /** Galerie : sélection de plusieurs photos d'un coup. */
  const fromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Autorisez l’accès à vos photos pour ajouter des images.');
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      orderedSelection: true,
      selectionLimit: Math.max(1, MAX_PHOTOS - photos.length),
      quality: 0.7,
    });
    if (!res.canceled) add(res.assets);
  };

  const fromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Appareil photo', 'Autorisez l’appareil photo pour prendre l’article en photo.');
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!res.canceled) add(res.assets);
  };

  const makeMain = (uri: string) => {
    tap();
    setPhotos((prev) => [...prev.filter((p) => p.uri === uri), ...prev.filter((p) => p.uri !== uri)]);
  };

  const dollars = (t: string) => Math.max(0, Number(t.replace(',', '.').replace(/[^0-9.]/g, '')) || 0);
  const amount = usdToGnf(dollars(price));
  const oldAmount = usdToGnf(dollars(oldPrice));
  const checks = [photos.length > 0, title.trim().length >= 3, amount > 0, !!category, description.trim().length >= 10];
  const progress = checks.filter(Boolean).length / checks.length;

  const publish = async () => {
    if (!session) return;
    if (photos.length === 0) return Alert.alert('Photos', 'Ajoutez au moins une photo de l’article.');
    if (title.trim().length < 3) return Alert.alert('Titre', 'Donnez un titre à votre article (3 caractères minimum).');
    if (!amount) return Alert.alert('Prix', 'Indiquez le prix.');
    if (!category) return Alert.alert('Catégorie', 'Choisissez une catégorie.');
    setBusy(true);
    try {
      const paths: string[] = [];
      for (let i = 0; i < photos.length; i++) {
        setStep(`Envoi des photos ${i + 1}/${photos.length}…`);
        paths.push(await uploadMarketPhoto(session.user.id, photos[i].uri, photos[i].mime, photos[i].size));
      }
      setStep('Publication…');
      const id = await createListing({ sellerId: session.user.id, title, description, priceGnf: amount, oldPriceGnf: oldAmount > amount ? oldAmount : null, category, condition, locationName: place, photos: paths });
      // Vidéo (facultative) et achat groupé (facultatif).
      const extra: Record<string, unknown> = {};
      if (video) {
        setStep('Envoi de la vidéo…');
        const body = await (await fetch(video.uri)).arrayBuffer();
        if (body.byteLength > 20 * 1024 * 1024) throw new Error('video_too_big');
        const vpath = `${session.user.id}/${Crypto.randomUUID()}.mp4`;
        const up = await supabase.storage.from('market').upload(vpath, body, { contentType: 'video/mp4', cacheControl: '31536000' });
        if (up.error) throw up.error;
        extra.video_path = vpath;
      }
      const gp = usdToGnf(dollars(groupPrice));
      const gs = Number(groupSize);
      if (gp > 0 && gp < amount && gs >= 2 && gs <= 20) {
        extra.group_price_gnf = gp;
        extra.group_size = gs;
      }
      if (Object.keys(extra).length) await supabase.from('listings').update(extra).eq('id', id);
      // Juste après la publication, on propose de booster l'annonce (bouton « Plus tard » disponible).
      router.replace({ pathname: '/boost', params: { listing: id, fresh: '1' } });
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      Alert.alert('Bitiki', m === 'photo_too_big' ? `Une photo dépasse ${MAX_MB} Mo.` : m === 'video_too_big' ? 'La vidéo dépasse 20 Mo : filmez 30 secondes au plus.' : friendlyError(e));
    } finally {
      setBusy(false);
      setStep('');
    }
  };

  if (!isPro)
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 14 }}>
        <Ionicons name="storefront-outline" size={56} color={C.accent} />
        <Text style={[styles.h2, { textAlign: 'center' }]}>Réservé aux professionnels</Text>
        <Text style={[styles.muted, { textAlign: 'center' }]}>Seuls les comptes professionnels peuvent vendre sur le Marketplace. Vous pouvez parcourir les articles et commander auprès des vendeurs.</Text>
        <Button label="Retour au Marketplace" icon="arrow-back" onPress={() => router.back()} />
      </View>
    );

  const main = photos[0];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#F5F5F5' }} />
      {/* En-tête façon AliExpress : fermer, titre, progression */}
      <View style={{ paddingTop: insets.top, backgroundColor: '#fff' }}>
        <View style={[styles.row, { height: 52, paddingHorizontal: 8 }]}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={25} color={NAVY} />
          </Pressable>
          <Text style={{ flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 17, color: NAVY }}>Vendre un article</Text>
          <View style={{ minWidth: 40, alignItems: 'flex-end', paddingRight: 6 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>{Math.round(progress * 100)} %</Text>
          </View>
        </View>
        <View style={{ height: 3, backgroundColor: '#F2F2F2' }}>
          <View style={{ width: `${Math.max(3, progress * 100)}%`, height: 3, backgroundColor: C.primary }} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: 150, gap: 8 }} keyboardShouldPersistTaps="handled" overScrollMode="never">
        {/* Photos */}
        <FadeIn>
          <Section n={1} icon="images" title="Photos" hint={`${photos.length}/${MAX_PHOTOS} · la première est la photo principale`}>
            {main ? (
              <View>
                <Image source={main.uri} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 18 }} contentFit="cover" />
                <View style={{ position: 'absolute', left: 10, top: 10, backgroundColor: 'rgba(15,23,42,0.65)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                  <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 11 }}>Photo principale</Text>
                </View>
              </View>
            ) : (
              <Pressy onPress={fromGallery} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, backgroundColor: '#FFF5F6', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="camera" size={30} color="#fff" /></View>
                <Text style={{ fontFamily: F.heavy, fontSize: 15.5, color: NAVY, marginTop: 10 }}>Ajoutez vos photos</Text>
                <Text style={[styles.muted, { fontSize: 12.5, marginTop: 2 }]}>Jusqu’à {MAX_PHOTOS} photos, sélection multiple</Text>
              </Pressy>
            )}

            {photos.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                {photos.map((p, i) => (
                  <Pressable key={p.uri} onPress={() => i > 0 && makeMain(p.uri)}>
                    <Image source={p.uri} style={{ width: TILE, height: TILE, borderRadius: 14, borderWidth: i === 0 ? 2.5 : 0, borderColor: '#FF4D5E' }} contentFit="cover" />
                    <Pressable onPress={() => setPhotos(photos.filter((x) => x.uri !== p.uri))} hitSlop={8} style={{ position: 'absolute', right: -5, top: -5, backgroundColor: C.danger, borderRadius: 11, padding: 3, borderWidth: 2, borderColor: '#fff' }}>
                      <Ionicons name="close" size={11} color="#fff" />
                    </Pressable>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {photos.length > 1 ? <Text style={[styles.muted, { fontSize: 12, marginTop: 8 }]}>Touchez une photo pour la mettre en principale.</Text> : null}

            {photos.length < MAX_PHOTOS ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <PickBtn icon="images-outline" label="Galerie" onPress={fromGallery} />
                <PickBtn icon="camera-outline" label="Appareil photo" onPress={fromCamera} />
              </View>
            ) : null}
            {photos.length === 1 ? (
              <Pressable onPress={() => setPhotos([])} style={{ alignSelf: 'center', marginTop: 8, padding: 4 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.danger }}>Retirer la photo</Text>
              </Pressable>
            ) : null}
          </Section>
        </FadeIn>

        {/* Informations */}
        <FadeIn index={1}>
          <Section n={2} icon="create" title="Informations">
            <FieldLabel text="Titre de l’annonce" count={`${title.length}/80`} />
            <Field icon="pricetag-outline" value={title} onChangeText={setTitle} placeholder="Ex. iPhone 13 128 Go, très propre" maxLength={80} />
            <FieldLabel text="Prix" />
            <View style={[styles.row, BOX, { height: 62, paddingHorizontal: 16 }]}>
              <TextInput
                value={price}
                onChangeText={setPrice}
                placeholder="0"
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                maxLength={18}
                style={{ flex: 1, minWidth: 0, fontFamily: F.displayHeavy, fontSize: 24, color: NAVY }}
              />
              <View style={{ backgroundColor: SOFT, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Text style={{ fontFamily: F.heavy, color: BLUE, fontSize: 13 }}>{currencyInfo().symbol}</Text>
              </View>
            </View>
            {amount ? <Text style={{ fontFamily: F.semibold, color: C.muted, fontSize: 12.5, marginTop: 6, marginLeft: 4 }}>Affiché : {gnf(amount)}</Text> : null}
            <FieldLabel text="Ancien prix (facultatif, pour afficher une promo)" />
            <View style={[styles.row, BOX, { height: 54, paddingHorizontal: 16 }]}>
              <TextInput
                value={oldPrice}
                onChangeText={setOldPrice}
                placeholder="Ex. 30"
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                maxLength={18}
                style={{ flex: 1, minWidth: 0, fontFamily: F.bold, fontSize: 17, color: C.text, textDecorationLine: oldAmount ? 'line-through' : 'none' }}
              />
              {oldAmount > amount && amount ? (
                <View style={{ backgroundColor: '#E8213B', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                  <Text style={{ fontFamily: F.heavy, color: '#fff', fontSize: 12 }}>-{Math.round((1 - amount / oldAmount) * 100)}%</Text>
                </View>
              ) : null}
            </View>
          </Section>
        </FadeIn>

        {/* Catégorie */}
        <FadeIn index={2}>
          <Section n={3} icon="grid" title="Catégorie">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {MARKET_CATEGORIES.map((c) => {
                const on = category === c.key;
                return (
                  <Pressy key={c.key} onPress={() => setCategory(c.key)} style={{ width: TILE, alignItems: 'center' }}>
                    <View style={{ width: TILE, height: TILE * 0.82, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FFF1F2' : '#fff', borderWidth: 1, borderColor: on ? '#E8213B' : LINE }}>
                      <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={24} color={on ? '#B8001F' : '#52525B'} />
                    </View>
                    <Text numberOfLines={1} style={{ fontFamily: on ? F.heavy : F.semibold, fontSize: 11.5, color: on ? '#B8001F' : NAVY, marginTop: 5 }}>{c.label}</Text>
                  </Pressy>
                );
              })}
            </View>
          </Section>
        </FadeIn>

        {/* État + quartier */}
        <FadeIn index={3}>
          <Section n={4} icon="pricetag" title="État et lieu">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(
                [
                  { k: 'new', label: 'Neuf', sub: 'Jamais utilisé', icon: 'star' },
                  { k: 'used', label: 'Occasion', sub: 'Déjà utilisé', icon: 'refresh' },
                ] as const
              ).map((o) => {
                const on = condition === o.k;
                return (
                  <Pressy key={o.k} onPress={() => setCondition(o.k)} style={{ flex: 1, borderRadius: 16, padding: 12, backgroundColor: on ? '#FFF1F2' : '#fff', borderWidth: 1, borderColor: on ? '#E8213B' : LINE }}>
                    <View style={styles.row}>
                      <Ionicons name={o.icon} size={18} color={on ? C.primary : C.muted} />
                      <Text style={{ marginLeft: 6, fontFamily: F.heavy, fontSize: 14.5, color: on ? C.primary : C.text }}>{o.label}</Text>
                      <View style={{ flex: 1 }} />
                      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={18} color={on ? C.primary : C.border} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 12, marginTop: 3 }]}>{o.sub}</Text>
                  </Pressy>
                );
              })}
            </View>
            <FieldLabel text="Quartier" />
            <Field icon="location-outline" value={place} onChangeText={setPlace} placeholder="Quartier ou commune" maxLength={60} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
              {COMMUNES.map((c) => (
                <Pressable key={c} onPress={() => setPlace(c)}>
                  <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: place === c ? '#FFF1F2' : '#fff', borderWidth: 1, borderColor: place === c ? '#E8213B' : LINE }}>
                    <Text style={{ fontFamily: F.semibold, fontSize: 12, color: place === c ? '#B8001F' : C.text }}>{c}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </Section>
        </FadeIn>

        {/* Vidéo et achat groupé */}
        <FadeIn index={4}>
          <Section n={5} icon="videocam" title="Vidéo et achat groupé (facultatif)">
            <Pressable onPress={video ? () => setVideo(null) : pickVideo} style={[styles.row, BOX, { padding: 12, borderStyle: 'dashed' }]}>
              <Ionicons name={video ? 'checkmark-circle' : 'videocam-outline'} size={22} color={video ? C.success : C.primary} />
              <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, fontSize: 13.5, color: C.text }}>
                {video ? `Vidéo ajoutée (${Math.round(video.duration / 1000)} s) · toucher pour retirer` : 'Ajouter une vidéo de 30 s (elle apparaît dans « Découvrir »)'}
              </Text>
            </Pressable>
            <FieldLabel text="Prix groupé et nombre d’acheteurs" />
            <View style={[styles.row, { gap: 8 }]}>
              <TextInput value={groupPrice} onChangeText={setGroupPrice} placeholder={`Prix groupé (${currencyInfo().symbol})`} placeholderTextColor="#94A3B8" keyboardType="decimal-pad" style={{ flex: 1.4, height: 52, ...BOX, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text }} />
              <TextInput value={groupSize} onChangeText={(t) => setGroupSize(t.replace(/\D/g, '').slice(0, 2))} placeholder="Acheteurs (2-20)" placeholderTextColor="#94A3B8" keyboardType="number-pad" style={{ flex: 1, height: 52, ...BOX, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text }} />
            </View>
            <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>Quand assez d’acheteurs rejoignent le groupe, chacun peut commander à ce prix pendant 48 h.</Text>
          </Section>
        </FadeIn>

        {/* Description */}
        <FadeIn index={4}>
          <Section n={6} icon="document-text" title="Description">
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <FieldLabel text="Décrivez votre article" count={`${description.length}/2000`} first />
              </View>
              <Pressable
                onPress={() => writeDesc(false)}
                disabled={writing}
                style={[styles.row, { backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 10, height: 30, marginBottom: 6 }]}>
                {writing ? <ActivityIndicator size="small" color={C.primary} /> : <Ionicons name="sparkles" size={14} color={C.primary} />}
                <Text style={{ marginLeft: 5, fontFamily: F.bold, fontSize: 12, color: C.primary }}>{description ? 'Réécrire avec l’IA' : 'Écrire avec l’IA'}</Text>
              </Pressable>
            </View>
            {aiDone ? (
              <View style={[styles.row, { marginBottom: 8, backgroundColor: C.goldSoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 }]}>
                <Ionicons name="sparkles" size={14} color={C.text} />
                <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.medium, fontSize: 12.5, color: C.text }}>Description écrite par l’IA : modifiez-la comme vous voulez.</Text>
              </View>
            ) : writing ? (
              <Text style={{ marginBottom: 8, fontFamily: F.medium, fontSize: 12.5, color: C.primary }}>L’IA rédige votre description…</Text>
            ) : null}
            <View style={[BOX, { padding: 14, minHeight: 130 }]}>
              <TextInput
                value={description}
                onChangeText={(v) => {
                  touched.current = true;
                  setDescription(v);
                }}
                placeholder="État, taille, couleur, garantie, livraison possible…"
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={2000}
                style={{ fontFamily: F.body, fontSize: 14.5, color: C.text, minHeight: 100, textAlignVertical: 'top' }}
              />
            </View>
            <View style={[styles.row, { marginTop: 10, backgroundColor: '#ECFDF5', borderRadius: 12, padding: 10 }]}>
              <Ionicons name="bulb-outline" size={16} color={C.success} />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.medium, fontSize: 12.5, color: '#065F46' }}>Conseil : prenez les photos à la lumière du jour.</Text>
            </View>
          </Section>
        </FadeIn>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: '#fff', borderTopWidth: 0.5, borderTopColor: '#E5E5E5' }}>
        {step ? <Text style={[styles.muted, { textAlign: 'center', marginBottom: 8 }]}>{step}</Text> : null}
        <PillButton label={amount ? `Publier · ${gnf(amount)}` : 'Publier l’article'} icon="rocket" onPress={publish} loading={busy} />
      </View>
    </KeyboardAvoidingView>
  );
}

const BOX = { backgroundColor: '#F7F7F7', borderRadius: 10, borderWidth: 1, borderColor: '#EBEBEB' } as const;

function Section({ n, icon, title, hint, children }: { n?: number; icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 16 }}>
      <View style={[styles.row, { marginBottom: 14 }]}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
          {n ? <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: '#fff' }}>{n}</Text> : <Ionicons name={icon} size={15} color="#fff" />}
        </View>
        <Text style={{ marginLeft: 10, fontFamily: F.heavy, fontSize: 17, color: NAVY, flexShrink: 1 }}>{title}</Text>
        {hint ? <Text style={{ flex: 1, textAlign: 'right', fontSize: 11.5, marginLeft: 8, fontFamily: F.medium, color: INK2 }} numberOfLines={1}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function FieldLabel({ text, count, first }: { text: string; count?: string; first?: boolean }) {
  return (
    <View style={[styles.row, { marginTop: first ? 0 : 14, marginBottom: 8 }]}>
      <Text style={{ flex: 1, fontFamily: F.display, fontSize: 14.5, color: NAVY }}>{text}</Text>
      {count ? <Text style={{ fontFamily: F.medium, fontSize: 11.5, color: INK2 }}>{count}</Text> : null}
    </View>
  );
}

function Field({ icon, ...p }: { icon: keyof typeof Ionicons.glyphMap } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={[styles.row, BOX, { height: 58, paddingHorizontal: 10 }]}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={BLUE} />
      </View>
      <TextInput placeholderTextColor="#94A3B8" {...p} style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, fontSize: 15, color: NAVY }} />
    </View>
  );
}

function PickBtn({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressy onPress={onPress} style={[styles.row, { flex: 1, justifyContent: 'center', height: 46, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D4D4D8' }]}>
      <Ionicons name={icon} size={18} color={BLUE} />
      <Text style={{ marginLeft: 6, fontFamily: F.bold, fontSize: 13.5, color: BLUE }}>{label}</Text>
    </Pressy>
  );
}
