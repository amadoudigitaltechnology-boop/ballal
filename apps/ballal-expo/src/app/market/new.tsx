import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from '@/components/Flat';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BLUE, INK2, LINE, NAVY, PillButton, SOFT } from '@/components/brand';

import { Button, FadeIn, Pressy, styles, tap } from '@/components/ui';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { localCutout } from '@/lib/cutout';
import { MARKET_CATEGORIES, categoryLabel, createListing, gnf, marketFeed, uploadMarketPhoto } from '@/lib/market';
import { currencyInfo, usdToGnf, useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F, people, shadow } from '@/lib/theme';

type Picked = { uri: string; mime?: string | null; size?: number | null };
const MAX_PHOTOS = 6;
const MAX_MB = 5;
const W = Dimensions.get('window').width;
const TILE = (W - 16 * 2 - 18 * 2 - 10 * 3) / 4;
const DRAFT = 'bitiki_draft_listing_v1';
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '38', '39', '40', '41', '42', '43', '44', '45'];
const COLORS = ['Noir', 'Blanc', 'Rouge', 'Bleu', 'Vert', 'Gris', 'Beige', 'Rose', 'Marron', 'Doré'];
const BRANDS: Record<string, string> = { iphone: 'iPhone', ipad: 'iPad', macbook: 'MacBook', samsung: 'Samsung', galaxy: 'Galaxy', tecno: 'Tecno', infinix: 'Infinix', itel: 'Itel', xiaomi: 'Xiaomi', redmi: 'Redmi', huawei: 'Huawei', nike: 'Nike', adidas: 'Adidas', hp: 'HP', dell: 'Dell', lenovo: 'Lenovo', lg: 'LG', sony: 'Sony', toyota: 'Toyota', hyundai: 'Hyundai', ps5: 'PS5', ps4: 'PS4', tv: 'TV' };
/** Titre remis au propre : marques, capacités, majuscules et état. */
function tidyTitle(raw: string, condition: 'new' | 'used') {
  let t = raw.trim().replace(/\s+/g, ' ').replace(/(\d+)\s*(go|gb)\b/gi, '$1 Go').replace(/(\d+)\s*(to|tb)\b/gi, '$1 To');
  t = t.split(' ').map((w) => BRANDS[w.toLowerCase()] ?? (w.length > 2 && w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
  if (!/neuf|occasion|état|etat/i.test(t)) t += condition === 'new' ? ' – Neuf' : ' – Très bon état';
  return t.slice(0, 80);
}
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
  const [customCat, setCustomCat] = useState('');
  const [condition, setCondition] = useState<'new' | 'used'>('new');
  const [place, setPlace] = useState('');
  const [description, setDescription] = useState('');
  const [writing, setWriting] = useState(false);
  const [aiDone, setAiDone] = useState(false);
  const touched = useRef(false);
  /** L'IA rédige la description ; le vendeur peut ensuite la modifier librement. */
  const [aiStyle, setAiStyle] = useState<'court' | 'detaille' | 'vendeur'>('vendeur');
  const typer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (typer.current) clearInterval(typer.current); }, []);
  /** Affiche le texte de l'IA comme s'il s'écrivait en direct. */
  const typeOut = (full: string) => {
    if (typer.current) clearInterval(typer.current);
    let i = 0;
    typer.current = setInterval(() => {
      i = Math.min(full.length, i + 7);
      setDescription(full.slice(0, i));
      if (i >= full.length && typer.current) {
        clearInterval(typer.current);
        typer.current = null;
      }
    }, 16);
  };
  const writeDesc = async (auto: boolean) => {
    if (title.trim().length < 3) return auto ? undefined : Alert.alert('Description', 'Écrivez d’abord le titre de l’article.');
    setWriting(true);
    const { data, error } = await supabase.functions.invoke('assistant', {
      body: { mode: 'describe', title, category: categoryLabel(category ?? ''), condition, notes: [auto ? '' : description, place ? `Quartier : ${place}` : '', `Style souhaité : ${STYLES[aiStyle].hint}`].filter(Boolean).join('\n') },
    });
    setWriting(false);
    if (error || typeof data?.reply !== 'string') return auto ? undefined : Alert.alert('Description', 'La rédaction automatique est indisponible pour le moment.');
    if (auto && touched.current) return;
    typeOut(String(data.reply).slice(0, 2000));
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
  const [sizes, setSizes] = useState<string[]>([]);
  const [colors, setColors] = useState<string[]>([]);
  const [stock, setStock] = useState('');
  const [boostAfter, setBoostAfter] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [advice, setAdvice] = useState<{ gnf: number; n: number } | null>(null);
  const [restored, setRestored] = useState(false);

  // Brouillon : restauré à l'ouverture, enregistré à chaque modification.
  const loaded = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(DRAFT)
      .then((raw) => {
        loaded.current = true;
        if (!raw) return;
        const d = JSON.parse(raw);
        if (!d.title && !d.photos?.length) return;
        setTitle(d.title ?? ''); setPrice(d.price ?? ''); setOldPrice(d.oldPrice ?? ''); setCategory(d.category ?? null);
        setCondition(d.condition ?? 'new'); setPlace(d.place ?? ''); setDescription(d.description ?? ''); setPhotos(d.photos ?? []);
        setSizes(d.sizes ?? []); setColors(d.colors ?? []); setStock(d.stock ?? '');
        if (d.description) touched.current = true;
        setRestored(true);
      })
      .catch(() => (loaded.current = true));
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT, JSON.stringify({ title, price, oldPrice, category, customCategory: customCat, condition, place, description, photos, sizes, colors, stock })).catch(() => undefined);
    }, 600);
    return () => clearTimeout(t);
  }, [title, price, oldPrice, category, condition, place, description, photos, sizes, colors, stock]);

  // Prix conseillé : prix médian des articles semblables déjà en ligne.
  const adviceKey = `${category ?? ''}|${title.trim().split(' ').slice(0, 2).join(' ').toLowerCase()}`;
  useEffect(() => {
    if (!category || title.trim().length < 4) return;
    const t = setTimeout(() => {
      const q = title.trim().split(' ').slice(0, 2).join(' ');
      marketFeed({ category, query: q, limit: 30 })
        .then(async (l) => {
          const pool = l.length >= 2 ? l : await marketFeed({ category, limit: 30 });
          const ps = pool.map((x) => x.priceGnf).filter((v) => v > 0).sort((a, b) => a - b);
          setAdvice(ps.length >= 2 ? { gnf: ps[Math.floor(ps.length / 2)], n: ps.length } : null);
        })
        .catch(() => undefined);
    }, 900);
    return () => clearTimeout(t);
  }, [adviceKey, category, title]);

  /** Titre amélioré par l'IA (repli : mise au propre automatique). */
  const fixTitle = async () => {
    if (title.trim().length < 3) return Alert.alert('Titre', 'Écrivez d’abord quelques mots, par ex. « iphone 13 128go ».');
    setFixing(true);
    let next = tidyTitle(title, condition);
    try {
      const { data } = await supabase.functions.invoke('assistant', { body: { mode: 'title', title, category: categoryLabel(category ?? ''), condition } });
      const r = typeof data?.reply === 'string' ? data.reply.trim().split('\n')[0].replace(/^["«\s]+|["»\s]+$/g, '') : '';
      if (r.length >= 6 && r.length <= 80) next = r;
    } catch {
      // repli local
    }
    setFixing(false);
    setTitle(next);
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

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

  /** Fond blanc : l'IA détoure la photo principale et la pose sur un fond blanc propre. */
  const [cutting, setCutting] = useState(false);
  // Photo d'origine gardée : on peut toujours revenir en arrière après le fond blanc.
  const [beforeCut, setBeforeCut] = useState<{ cut: string; original: (typeof photos)[number] } | null>(null);
  const undoCut = () => {
    if (!beforeCut) return;
    setPhotos((prev) => [beforeCut.original, ...prev.filter((p) => p.uri !== beforeCut.cut && p.uri !== beforeCut.original.uri)]);
    setBeforeCut(null);
  };
  const cutout = async () => {
    const main = photos[0];
    if (!main) return;
    setCutting(true);
    try {
      // 1) Sur le téléphone, gratuit et sans internet (Android, Google ML Kit).
      try {
        const mid = await ImageManipulator.manipulateAsync(main.uri, [{ resize: { width: 1400 } }], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
        const out = await localCutout(mid.uri);
        if (out) {
          setBeforeCut({ cut: out, original: main });
          setPhotos((prev) => [{ uri: out, mime: 'image/jpeg', size: 0 }, ...prev.slice(1)]);
          return;
        }
      } catch {
        /* on essaie le serveur */
      }
      // 2) Sinon, l'IA du serveur.
      const small = await ImageManipulator.manipulateAsync(main.uri, [{ resize: { width: 1024 } }], { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      const { data, error } = await supabase.functions.invoke('assistant', { body: { mode: 'cutout', image: small.base64 } });
      if (error || typeof data?.image !== 'string') throw new Error('ai');
      const f = new File(Paths.cache, `fond-blanc-${Date.now()}.png`);
      f.create();
      await f.write(data.image, { encoding: 'base64' });
      setBeforeCut({ cut: f.uri, original: main });
      setPhotos((prev) => [{ uri: f.uri, mime: 'image/png', size: Math.round((data.image.length * 3) / 4) }, ...prev.slice(1)]);
    } catch {
      Alert.alert('Fond blanc', 'Le détourage n’a pas fonctionné. Prenez l’article en entier, bien visible sur la photo, puis réessayez.');
    } finally {
      setCutting(false);
    }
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
    if (category === 'other' && customCat.trim().length < 3) return Alert.alert('Catégorie', 'Écrivez le type d’article (ex. Pièces de moto).');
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
      if (sizes.length) extra.sizes = sizes;
      if (colors.length) extra.colors = colors;
      if (Number(stock) > 0) extra.stock = Math.min(100000, Number(stock));
      if (Object.keys(extra).length) await supabase.from('listings').update(extra).eq('id', id);
      // Juste après la publication, on propose de booster l'annonce (bouton « Plus tard » disponible).
      AsyncStorage.removeItem(DRAFT).catch(() => undefined);
      if (boostAfter) router.replace({ pathname: '/boost', params: { listing: id, fresh: '1' } });
      else router.replace(`/market/${id}`);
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
  const qChecks = [photos.length >= 3, title.trim().length >= 10, amount > 0, !!category, !!place.trim(), description.trim().length >= 40];
  const quality = Math.round((qChecks.filter(Boolean).length / qChecks.length) * 100);

  return (
    <View style={{ flex: 1 }}>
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
        {/* Assistant de vente IA */}
        <FadeIn>
          <View style={{ marginHorizontal: 10, borderRadius: 14, backgroundColor: C.primary, padding: 14, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -24, top: -24, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <View style={styles.row}>
              <Image source={people.aicha_ai} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: '#fff' }} contentFit="cover" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.heavy, fontSize: 16, color: '#fff' }}>Votre assistante de vente IA</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#FFE1E5', marginTop: 1 }}>Photo + titre : Aïcha écrit l’annonce pour vous</Text>
              </View>
            </View>
            <View style={[styles.row, { marginTop: 12, gap: 6 }]}>
              {(['1. Photos', '2. Titre et prix', '3. L’IA rédige'] as const).map((t, i) => {
                const ok = i === 0 ? photos.length > 0 : i === 1 ? title.trim().length >= 3 && amount > 0 : description.trim().length >= 10;
                return (
                  <View key={t} style={[styles.row, { flex: 1, justifyContent: 'center', backgroundColor: ok ? '#fff' : 'rgba(255,255,255,0.18)', borderRadius: 14, height: 28 }]}>
                    {ok ? <Ionicons name="checkmark-circle" size={13} color={C.green} style={{ marginRight: 3 }} /> : null}
                    <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 11, color: ok ? C.text : '#fff' }}>{t}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </FadeIn>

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
              <Pressy onPress={fromGallery} style={{ width: '100%', height: 150, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, backgroundColor: '#FFF5F6', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="camera" size={22} color="#fff" /></View>
                <Text style={{ fontFamily: F.heavy, fontSize: 15, color: NAVY, marginTop: 8 }}>Ajoutez vos photos</Text>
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

            {photos.length ? (
              <Pressy onPress={cutout} disabled={cutting} style={[styles.row, { marginTop: 12, height: 46, borderRadius: 23, backgroundColor: NAVY, justifyContent: 'center', gap: 8 }]}>
                {cutting ? <ActivityIndicator color="#fff" /> : <Ionicons name="color-wand" size={18} color="#fff" />}
                <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: '#fff' }}>{cutting ? 'L’IA embellit la photo…' : 'Photo pro : fond blanc + retouche'}</Text>
              </Pressy>
            ) : null}
            {beforeCut && photos[0]?.uri === beforeCut.cut ? (
              <Pressable onPress={undoCut} style={[styles.row, { alignSelf: 'center', marginTop: 8, gap: 6 }]} hitSlop={8}>
                <Ionicons name="arrow-undo" size={15} color={C.primary} />
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Revenir à la photo d’origine</Text>
              </Pressable>
            ) : null}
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
            {restored ? (
              <View style={[styles.row, { backgroundColor: '#E6F7EE', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 6 }]}>
                <Ionicons name="save-outline" size={15} color={C.green} />
                <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.medium, fontSize: 12.5, color: '#065F46' }}>Brouillon restauré : continuez là où vous étiez.</Text>
              </View>
            ) : null}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <FieldLabel text="Titre de l’annonce" count={`${title.length}/80`} />
              </View>
              <Pressable onPress={fixTitle} disabled={fixing} style={[styles.row, { backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 10, height: 28, marginLeft: 8 }]}>
                {fixing ? <ActivityIndicator size="small" color={C.primary} /> : <Ionicons name="sparkles" size={13} color={C.primary} />}
                <Text style={{ marginLeft: 5, fontFamily: F.bold, fontSize: 12, color: C.primary }}>Améliorer</Text>
              </Pressable>
            </View>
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
            {advice ? (
              <View style={[styles.row, { marginTop: 8, backgroundColor: C.goldSoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }]}>
                <Ionicons name="sparkles" size={15} color={C.text} />
                <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.medium, fontSize: 12.5, color: C.text }}>
                  Prix conseillé : <Text style={{ fontFamily: F.heavy }}>{gnf(advice.gnf)}</Text> (d’après {advice.n} articles semblables)
                </Text>
                <Pressable onPress={() => setPrice(String(Math.round((advice.gnf / usdToGnf(1)) * 100) / 100))} hitSlop={6} style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.primary }}>Appliquer</Text>
                </Pressable>
              </View>
            ) : null}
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
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {MARKET_CATEGORIES.map((c) => {
                const on = category === c.key;
                return (
                  <Pressy key={c.key} onPress={() => setCategory(c.key)} style={[styles.row, { height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: on ? C.primary : '#E0E0E0', backgroundColor: on ? C.primarySoft : '#fff' }]}>
                    {on ? <Ionicons name="checkmark" size={15} color={C.primary} style={{ marginRight: 4 }} /> : null}
                    <Text style={{ fontFamily: on ? F.bold : F.medium, fontSize: 14, color: on ? C.primary : NAVY }}>{c.label}</Text>
                  </Pressy>
                );
              })}
            </View>
            {category === 'other' ? (
              <View style={{ marginTop: 10 }}>
                <FieldLabel text="Quel type d’article ?" count={`${customCat.length}/40`} />
                <Field icon="pricetag-outline" value={customCat} onChangeText={setCustomCat} placeholder="Ex. Pièces de moto, instruments de musique" maxLength={40} />
              </View>
            ) : null}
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
              <TextInput value={groupPrice} onChangeText={setGroupPrice} placeholder={`Prix groupé (${currencyInfo().symbol})`} placeholderTextColor="#94A3B8" keyboardType="decimal-pad" style={{ flex: 1.4, minWidth: 0, height: 52, ...BOX, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text }} />
              <TextInput value={groupSize} onChangeText={(t) => setGroupSize(t.replace(/\D/g, '').slice(0, 2))} placeholder="Nb d’acheteurs" placeholderTextColor="#94A3B8" keyboardType="number-pad" style={{ flex: 1, minWidth: 0, height: 52, ...BOX, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text }} />
            </View>
            <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>Quand assez d’acheteurs rejoignent le groupe, chacun peut commander à ce prix pendant 48 h.</Text>
          </Section>
        </FadeIn>

        {/* Variantes */}
        {category === 'fashion' || category === 'beauty' || sizes.length || colors.length ? (
          <FadeIn index={3}>
            <Section icon="color-palette" title="Variantes (tailles, couleurs, stock)">
              <FieldLabel text="Tailles disponibles" first />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SIZES.map((v) => (
                  <VChip key={v} label={v} on={sizes.includes(v)} onPress={() => toggle(sizes, setSizes, v)} />
                ))}
              </View>
              <FieldLabel text="Couleurs" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {COLORS.map((v) => (
                  <VChip key={v} label={v} on={colors.includes(v)} onPress={() => toggle(colors, setColors, v)} />
                ))}
              </View>
              <FieldLabel text="Quantité en stock" />
              <Field icon="cube-outline" value={stock} onChangeText={setStock} placeholder="Ex. 10" keyboardType="number-pad" maxLength={4} />
            </Section>
          </FadeIn>
        ) : null}

        {/* Description */}
        <FadeIn index={4}>
          <Section n={6} icon="document-text" title="Description">
            {/* Rédaction par l'IA : style, génération, puis modification libre */}
            <View style={{ borderRadius: 12, borderWidth: 1, borderColor: '#FFD0D6', backgroundColor: '#FFF7F8', padding: 12, marginBottom: 12 }}>
              <View style={styles.row}>
                <Image source={people.aicha_ai} style={{ width: 34, height: 34, borderRadius: 17 }} contentFit="cover" />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={{ fontFamily: F.heavy, fontSize: 14.5, color: C.text }}>Rédaction par l’IA</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>Choisissez le ton, l’IA écrit, vous modifiez ensuite.</Text>
                </View>
              </View>
              <View style={[styles.row, { gap: 6, marginTop: 10 }]}>
                {(Object.keys(STYLES) as (keyof typeof STYLES)[]).map((k) => {
                  const on = aiStyle === k;
                  return (
                    <Pressable key={k} onPress={() => setAiStyle(k)} style={[styles.row, { flex: 1, justifyContent: 'center', height: 34, borderRadius: 17, borderWidth: 1, borderColor: on ? C.primary : '#E0E0E0', backgroundColor: on ? C.primary : '#fff' }]}>
                      <Ionicons name={STYLES[k].icon} size={14} color={on ? '#fff' : C.text} />
                      <Text style={{ marginLeft: 4, fontFamily: F.bold, fontSize: 12.5, color: on ? '#fff' : C.text }}>{STYLES[k].label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressy onPress={() => writeDesc(false)} disabled={writing} style={[styles.row, { marginTop: 10, height: 44, borderRadius: 22, backgroundColor: C.text, justifyContent: 'center' }]}>
                {writing ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="sparkles" size={16} color="#FFE45C" />}
                <Text style={{ marginLeft: 8, fontFamily: F.bold, fontSize: 14.5, color: '#fff' }}>{writing ? 'L’IA rédige…' : description ? 'Réécrire avec l’IA' : 'Générer la description'}</Text>
              </Pressy>
            </View>
            <FieldLabel text="Votre description" count={`${description.length}/2000`} first />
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

        {/* Aperçu acheteur et vérifications */}
        <FadeIn index={5}>
          <Section icon="eye" title={`Aperçu pour les acheteurs · qualité ${quality} %`}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: '#F0F0F0', marginBottom: 12, overflow: 'hidden' }}>
              <View style={{ width: `${quality}%`, height: 6, backgroundColor: quality >= 80 ? C.green : quality >= 50 ? '#F5B700' : C.primary }} />
            </View>
            <View style={[styles.row, { alignItems: 'flex-start', gap: 12 }]}>
              <View style={{ width: 120, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: '#EEE' }}>
                <View style={{ width: 120, height: 120, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
                  {main ? <Image source={main.uri} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Ionicons name="image-outline" size={28} color="#C4C4C4" />}
                  {oldAmount > amount && amount ? (
                    <View style={{ position: 'absolute', left: 0, top: 6, backgroundColor: C.primary, borderTopRightRadius: 4, borderBottomRightRadius: 4, paddingHorizontal: 5 }}>
                      <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: '#fff' }}>-{Math.round((1 - amount / oldAmount) * 100)}%</Text>
                    </View>
                  ) : null}
                </View>
                <View style={{ padding: 6 }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: C.text }}>
                    <Text style={{ fontFamily: F.heavy, fontSize: 11, backgroundColor: C.gold }}>{condition === 'new' ? ' Neuf ' : ' Occasion '}</Text> {title || 'Titre de l’article'}
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 14, color: C.text, marginTop: 2 }}>{amount ? gnf(amount) : 'Prix'}</Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 10.5, color: C.green }}>Livraison Bitiki</Text>
                </View>
              </View>
              <View style={{ flex: 1, gap: 7 }}>
                {(
                  [
                    [photos.length >= 3, 'Au moins 3 photos'],
                    [title.trim().length >= 10, 'Titre précis (marque, modèle)'],
                    [amount > 0, 'Prix indiqué'],
                    [!!category, 'Catégorie choisie'],
                    [!!place.trim(), 'Quartier renseigné'],
                    [description.trim().length >= 40, 'Description complète'],
                  ] as const
                ).map(([ok, label]) => (
                  <View key={label} style={styles.row}>
                    <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={17} color={ok ? C.green : '#C4C4C4'} />
                    <Text style={{ marginLeft: 6, fontFamily: ok ? F.semibold : F.body, fontSize: 12.5, color: ok ? C.text : C.muted, flexShrink: 1 }}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginTop: 10 }}>Les annonces complètes reçoivent beaucoup plus de messages.</Text>
          </Section>
        </FadeIn>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: '#fff', borderTopWidth: 0.5, borderTopColor: '#E5E5E5' }}>
        <Pressable onPress={() => setBoostAfter((v) => !v)} style={[styles.row, { marginBottom: 8 }]}>
          <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: boostAfter ? C.primary : '#BDBDBD', backgroundColor: boostAfter ? C.primary : '#fff', alignItems: 'center', justifyContent: 'center' }}>
            {boostAfter ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
          </View>
          <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.medium, fontSize: 13, color: C.text }}>
            <Text style={{ fontFamily: F.bold }}>Mettre en avant 3 jours</Text> : en tête de l’accueil, plus de vues
          </Text>
          <Ionicons name="rocket" size={16} color={C.primary} />
        </Pressable>
        {step ? <Text style={[styles.muted, { textAlign: 'center', marginBottom: 8 }]}>{step}</Text> : null}
        <PillButton label={amount ? `Publier · ${gnf(amount)}` : 'Publier l’article'} icon="rocket" onPress={publish} loading={busy} />
      </View>
    </View>
  );
}

const STYLES = {
  court: { label: 'Courte', icon: 'flash-outline', hint: 'courte, 2 à 3 phrases simples' },
  detaille: { label: 'Détaillée', icon: 'list-outline', hint: 'détaillée avec une liste des caractéristiques' },
  vendeur: { label: 'Vendeuse', icon: 'megaphone-outline', hint: 'accrocheuse et convaincante, avec un appel à commander' },
} as const;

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

function VChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ minWidth: 44, height: 34, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: on ? C.primary : '#E0E0E0', backgroundColor: on ? C.primarySoft : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: on ? F.bold : F.medium, fontSize: 13, color: on ? C.primary : C.text }}>{label}</Text>
    </Pressable>
  );
}
