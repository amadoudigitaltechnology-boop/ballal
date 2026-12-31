import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from '@/components/Flat';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, FlatList, Modal, Pressable, ScrollView, Share, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { ProPhoto } from '@/components/ProTile';
import { Button, Card, Empty, styles } from '@/components/ui';
import { timeAgo } from '@/lib/api';
import { categoryLabel, contactSeller, deleteListing, getListing, gnf, marketFeed, marketPhoto, setListingStatus, type Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { addToCart, discount, toggleFavorite, useFavorites } from '@/lib/shop';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const W = Dimensions.get('window').width;

/** Fiche d'un article : photos à faire glisser, prix, état, vendeur, description, contact. */
export default function ListingScreen() {
  useCurrency(); // re-rend quand la devise change
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [item, setItem] = useState<Listing | null | undefined>(undefined);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const favs = useFavorites(session?.user.id);

  const [vars, setVars] = useState<{ sizes: string[]; colors: string[]; stock: number | null }>({ sizes: [], colors: [], stock: null });
  const [size, setSize] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [same, setSame] = useState<Listing[]>([]);
  const [similar, setSimilar] = useState<Listing[]>([]);
  useEffect(() => {
    getListing(id)
      .then((l) => {
        setItem(l);
        if (!l) return;
        // « Du même vendeur » et « Produits similaires » (même catégorie, autres vendeurs).
        marketFeed({ seller: l.sellerId, limit: 12 }).then((r) => setSame(r.filter((x) => x.id !== l.id && x.status === 'active'))).catch(() => undefined);
        marketFeed({ category: l.category, limit: 20 }).then((r) => setSimilar(r.filter((x) => x.sellerId !== l.sellerId && x.status === 'active'))).catch(() => undefined);
      })
      .catch(() => setItem(null));
    supabase.rpc('record_listing_view', { p_listing: id }).then(() => undefined);
    supabase
      .from('listings')
      .select('sizes, colors, stock')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => data && setVars({ sizes: data.sizes ?? [], colors: data.colors ?? [], stock: data.stock ?? null }));
  }, [id]);

  if (item === undefined) return <ActivityIndicator color={C.primary} style={{ flex: 1 }} />;
  if (item === null) return <Empty icon="cube-outline" title="Article introuvable" text="Il a peut-être été vendu ou retiré." />;
  const mine = item.sellerId === session?.user.id;
  const photos = item.photos.length ? item.photos : [null];

  const contact = async () => {
    setBusy(true);
    try {
      const conv = await contactSeller(item.id);
      router.push({ pathname: '/chat/[id]', params: { id: conv, name: item.sellerName, avatar: item.sellerAvatar ?? '', pro: '0', other: item.sellerId } });
    } catch (e) {
      Alert.alert('BITIKI', friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const share = () => {
    Share.share({
      message: `${item.title} à ${gnf(item.priceGnf)} sur Bitiki.\n\nVoir l’article dans l’application Bitiki (code article : ${item.id.slice(0, 8).toUpperCase()}).\nTélécharger Bitiki : https://play.google.com/store/apps/details?id=com.amadoutechnology.ballal`,
    }).catch(() => undefined);
  };

  const report = () =>
    Alert.alert('Signaler cet article', 'Quel est le problème ?', [
      ...([
        ['fraud', 'Arnaque ou faux article'],
        ['inappropriate', 'Contenu choquant'],
        ['spam', 'Publicité ou doublon'],
      ] as const).map(([reason, label]) => ({
        text: label,
        onPress: async () => {
          const { error } = await supabase.rpc('report_content', {
            p_target_type: 'user',
            p_target_id: item.sellerId,
            p_reason: reason,
            p_description: `Article « ${item.title} » (${item.id})`,
          });
          Alert.alert('Bitiki', error ? friendlyError(error) : 'Merci. Notre équipe va examiner cet article.');
        },
      })),
      { text: 'Annuler', style: 'cancel' as const },
    ]);

  const toggleSold = async () => {
    const next = item.status === 'sold' ? 'active' : 'sold';
    try {
      await setListingStatus(item.id, next);
      setItem({ ...item, status: next });
    } catch (e) {
      Alert.alert('BITIKI', friendlyError(e));
    }
  };

  const remove = () =>
    Alert.alert('Supprimer l’annonce', 'Cette annonce et ses photos seront effacées.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteListing(item);
            router.back();
          } catch (e) {
            Alert.alert('BITIKI', friendlyError(e));
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: mine ? 200 : 130 }} overScrollMode="never" bounces={false}>
        <View style={{ height: W * 0.9, backgroundColor: C.field, overflow: 'hidden' }}>
          <FlatList
            data={photos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(p, i) => p ?? String(i)}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / W))}
            renderItem={({ item: p }) => {
              const url = marketPhoto(p);
              return url ? (
                <Image source={url} cachePolicy="memory-disk" style={{ width: W, height: W * 0.9 }} contentFit="cover" transition={250} />
              ) : (
                <LinearGradient colors={['#FFEDEF', '#E0E9FF']} style={{ width: W, height: W * 0.9, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="image-outline" size={48} color={C.muted} />
                </LinearGradient>
              );
            }}
          />
          {photos.length > 1 ? (
            <View style={[styles.row, { position: 'absolute', bottom: 14, alignSelf: 'center', gap: 5 }]}>
              {photos.map((_, i) => (
                <View key={i} style={{ width: i === page ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === page ? '#fff' : 'rgba(255,255,255,0.55)' }} />
              ))}
            </View>
          ) : null}
          <Pressable onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14, width: 40, height: 40, backgroundColor: '#fff', borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={22} color="#0F172A" />
          </Pressable>
          {!mine && session ? (
            <Pressable
              onPress={() => toggleFavorite(session.user.id, item.id)}
              style={{ position: 'absolute', top: insets.top + 8, right: 14, width: 40, height: 40, backgroundColor: '#fff', borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={favs.has(item.id) ? 'heart' : 'heart-outline'} size={22} color={favs.has(item.id) ? '#F43F5E' : C.text} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={share}
            style={{ position: 'absolute', top: insets.top + 8, right: !mine && session ? 66 : 14, width: 40, height: 40, backgroundColor: '#fff', borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="share-social-outline" size={20} color="#1F1F1F" />
          </Pressable>
        </View>

        {/* Feuille blanche arrondie qui chevauche la photo */}
        <View style={{ marginTop: -24, backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 20, paddingBottom: 18 }}>
          <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.primary }}>{item.condition === 'new' ? 'Neuf' : 'Occasion'}</Text>
            </View>
            <View style={{ backgroundColor: C.field, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: '#334155' }}>{item.category === 'other' && item.customCategory ? item.customCategory : categoryLabel(item.category)}</Text>
            </View>
            {item.featured ? (
              <View style={{ backgroundColor: C.field, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: '#334155' }}>Sponsorisé</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ fontFamily: F.heavy, fontSize: 21, lineHeight: 27, color: C.text, marginTop: 10, letterSpacing: -0.3 }}>{item.title}</Text>
          <View style={[styles.row, { marginTop: 6, gap: 10, alignItems: 'flex-end' }]}>
            <Text style={{ fontFamily: F.heavy, fontSize: 26, color: C.text, letterSpacing: -0.4 }}>{gnf(item.priceGnf)}</Text>
            {discount(item.priceGnf, item.oldPriceGnf) ? (
              <Text style={{ fontFamily: F.medium, fontSize: 14, color: '#94A3B8', textDecorationLine: 'line-through', marginBottom: 4 }}>{gnf(item.oldPriceGnf ?? 0)}</Text>
            ) : null}
          </View>
          <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted, marginTop: 4 }}>
            {timeAgo(item.createdAt)} · {item.views} vues
          </Text>
          {item.status === 'sold' ? (
            <View style={{ marginTop: 10, backgroundColor: C.primarySoft, borderRadius: 12, padding: 10 }}>
              <Text style={{ fontFamily: F.bold, color: '#B8001F' }}>Cet article est marqué comme vendu.</Text>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {([['shield-checkmark-outline', 'Paiement sécurisé'], ['bicycle-outline', 'Livraison Bitiki'], ['location-outline', item.locationName || 'Conakry']] as const).map(([ic, l]) => (
              <View key={ic} style={{ flex: 1, alignItems: 'center', gap: 4, backgroundColor: C.field, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 4 }}>
                <Ionicons name={ic} size={20} color={C.primary} />
                <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 11.5, color: C.text, textAlign: 'center' }}>{l}</Text>
              </View>
            ))}
          </View>

          <Pressable onPress={() => router.push(`/shop/${item.sellerId}`)} style={[styles.row, { marginTop: 14, borderWidth: 1, borderColor: C.border, borderRadius: 18, padding: 12, gap: 12 }]}>
            <ProPhoto path={item.sellerAvatar} name={item.sellerName} size={44} radius={22} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{mine ? 'Vous' : item.sellerName}</Text>
              <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>Vendeur sur Bitiki</Text>
            </View>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Boutique</Text>
          </Pressable>

          {vars.sizes.length || vars.colors.length || vars.stock != null ? (
            <View style={{ marginTop: 14, gap: 10 }}>
              {vars.sizes.length ? (
                <View>
                  <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text, marginBottom: 6 }}>Taille{size ? ` : ${size}` : ''}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {vars.sizes.map((v) => (
                      <Pressable key={v} onPress={() => setSize(v)} style={{ minWidth: 44, height: 34, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1.5, borderColor: size === v ? C.primary : '#E0E0E0', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontFamily: size === v ? F.bold : F.medium, fontSize: 13, color: size === v ? C.primary : C.text }}>{v}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {vars.colors.length ? (
                <View>
                  <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text, marginBottom: 6 }}>Couleur{color ? ` : ${color}` : ''}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {vars.colors.map((v) => (
                      <Pressable key={v} onPress={() => setColor(v)} style={{ height: 34, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1.5, borderColor: color === v ? C.primary : '#E0E0E0', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontFamily: color === v ? F.bold : F.medium, fontSize: 13, color: color === v ? C.primary : C.text }}>{v}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {vars.stock != null ? (
                <Text style={{ fontFamily: F.semibold, fontSize: 13, color: vars.stock <= 5 ? C.primary : C.green }}>
                  {vars.stock === 0 ? 'Rupture de stock' : vars.stock <= 5 ? `Plus que ${vars.stock} en stock` : `${vars.stock} en stock`}
                </Text>
              ) : null}
            </View>
          ) : null}
          {!mine ? (
            <Pressable onPress={() => router.push('/alerts')} style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: '#E9F9EF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Ionicons name="logo-whatsapp" size={22} color="#25D366" />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.semibold, fontSize: 13, color: '#0B5D2A' }}>Recevez les offres comme celle-ci sur WhatsApp et par e-mail</Text>
              <Ionicons name="chevron-forward" size={16} color="#0B5D2A" />
            </Pressable>
          ) : null}
          {item.description ? <Text style={{ marginTop: 14, fontFamily: F.body, fontSize: 14, lineHeight: 21, color: '#334155' }}>{item.description}</Text> : null}
          <Text style={{ marginTop: 12, fontFamily: F.body, fontSize: 12, color: C.muted }}>Conseil : vérifiez l’article avant de payer.</Text>
        </View>

        <Extras listingId={item.id} mine={mine} />
        <Questions listingId={item.id} mine={mine} canAsk={!!session && !mine} />
        {same.length ? <Row title="Du même vendeur" items={same} /> : null}
        {similar.length ? <Row title="Produits similaires" items={similar} /> : null}
        {!mine && session ? (
          <Pressable onPress={report} style={[styles.row, { alignSelf: 'center', marginTop: 18, padding: 8 }]}>
            <Ionicons name="flag-outline" size={15} color={C.muted} />
            <Text style={{ marginLeft: 6, fontFamily: F.semibold, fontSize: 12.5, color: C.muted }}>Signaler cet article</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: Math.max(insets.bottom, 14), backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.border }}>
        {mine ? (
          <View style={{ gap: 10 }}>
          {item.status === 'active' ? (
            <Button
              label={item.featured ? 'Annonce boostée · prolonger' : 'Booster cette annonce'}
              icon="rocket"
              variant="accent"
              onPress={() => router.push({ pathname: '/boost', params: { listing: item.id } })}
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label={item.status === 'sold' ? 'Remettre en vente' : 'Marquer vendu'} icon="checkmark-done" onPress={toggleSold} style={{ flex: 1 }} />
            <Button label="Supprimer" variant="danger" onPress={remove} style={{ flex: 0.6 }} />
          </View>
          </View>
        ) : (
          <View style={[styles.row, { gap: 10 }]}>
            {item.status === 'active' ? (
              <View style={[styles.row, { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: C.border, height: 54 }]}>
                <Pressable onPress={() => setQty((q) => Math.max(1, q - 1))} hitSlop={6} style={{ width: 38, alignItems: 'center' }}>
                  <Ionicons name="remove" size={20} color={C.text} />
                </Pressable>
                <Text style={{ minWidth: 20, textAlign: 'center', fontFamily: F.heavy, fontSize: 16 }}>{qty}</Text>
                <Pressable onPress={() => setQty((q) => Math.min(99, q + 1))} hitSlop={6} style={{ width: 38, alignItems: 'center' }}>
                  <Ionicons name="add" size={20} color={C.text} />
                </Pressable>
              </View>
            ) : null}
            <Pressable onPress={contact} disabled={busy} accessibilityLabel="Écrire au vendeur" style={{ width: 54, height: 54, borderRadius: 16, borderWidth: 1, borderColor: '#C9D6F5', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator color={C.primary} /> : <Ionicons name="chatbubble-outline" size={22} color={C.primary} />}
            </Pressable>
            {item.status === 'active' ? (
              <Button
                label="Ajouter au panier"
                icon="cart"
                variant="accent"
                onPress={() => {
                  if (vars.sizes.length && !size) return Alert.alert('Taille', 'Choisissez une taille.');
                  if (vars.colors.length && !color) return Alert.alert('Couleur', 'Choisissez une couleur.');
                  addToCart(item, qty, [size, color].filter(Boolean).join(', ') || undefined);
                  Alert.alert('Ajouté au panier', `${qty} × ${item.title}`, [
                    { text: 'Continuer mes achats', style: 'cancel' },
                    { text: 'Voir le panier', onPress: () => router.push('/cart') },
                  ]);
                }}
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}

/** Rangée horizontale de produits (même vendeur, similaires). */
function Row({ title, items }: { title: string; items: Listing[] }) {
  return (
    <View style={{ marginTop: 18 }}>
      <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text, marginHorizontal: 16, marginBottom: 8 }}>{title}</Text>
      <FlatList
        horizontal
        data={items.slice(0, 12)}
        keyExtractor={(l) => l.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        renderItem={({ item }) => <ListingCard item={item} width={W * 0.4}/>}
      />
    </View>
  );
}

type Q = { id: string; question: string; answer: string | null; created_at: string };
/** Questions publiques : l'acheteur demande, le vendeur répond, tout le monde voit. */
function Questions({ listingId, mine, canAsk }: { listingId: string; mine: boolean; canAsk: boolean }) {
  const [list, setList] = useState<Q[]>([]);
  const [text, setText] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    supabase
      .from('listing_questions')
      .select('id, question, answer, created_at')
      .eq('listing_id', listingId)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setList((data ?? []) as Q[]));
  }, [listingId]);
  useEffect(load, [load]);
  const ask = async () => {
    if (text.trim().length < 3) return;
    const { error } = await supabase.rpc('ask_question', { p_listing: listingId, p_question: text.trim() });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setText('');
    load();
  };
  const answer = async (id: string) => {
    const a = (answers[id] ?? '').trim();
    if (!a) return;
    const { error } = await supabase.rpc('answer_question', { p_question: id, p_answer: a });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    load();
  };
  if (!list.length && !canAsk) return null;
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, gap: 10 }}>
      <Text style={styles.h3}>Questions {list.length ? `(${list.length})` : ''}</Text>
      {canAsk ? (
        <View style={[styles.row, { gap: 8 }]}>
          <TextInput value={text} onChangeText={setText} placeholder="Poser une question au vendeur" placeholderTextColor="#94A3B8" maxLength={400} style={{ flex: 1, height: 40, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.body, fontSize: 13.5, color: C.text }} />
          <Pressable onPress={ask} style={{ height: 40, width: 44, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="send" size={16} color="#fff" />
          </Pressable>
        </View>
      ) : null}
      {list.map((q) => (
        <View key={q.id} style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>Q : {q.question}</Text>
          {q.answer ? (
            <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#475569', marginTop: 3 }}>R : {q.answer}</Text>
          ) : mine ? (
            <View style={[styles.row, { gap: 6, marginTop: 6 }]}>
              <TextInput value={answers[q.id] ?? ''} onChangeText={(t) => setAnswers((v) => ({ ...v, [q.id]: t }))} placeholder="Votre réponse" placeholderTextColor="#94A3B8" maxLength={600} style={{ flex: 1, height: 36, borderRadius: 10, backgroundColor: C.field, paddingHorizontal: 10, fontFamily: F.body, fontSize: 13, color: C.text }} />
              <Pressable onPress={() => answer(q.id)} style={{ height: 36, paddingHorizontal: 12, borderRadius: 10, backgroundColor: C.accent, justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 12 }}>Répondre</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.muted, { fontSize: 12, marginTop: 3 }]}>En attente de réponse du vendeur</Text>
          )}
        </View>
      ))}
    </Card>
  );
}

/** Vidéo de l'article et achat groupé. */
function Extras({ listingId, mine }: { listingId: string; mine: boolean }) {
  const [x, setX] = useState<{ video_path: string | null; group_price_gnf: number | null; group_size: number | null } | null>(null);
  const [count, setCount] = useState(0);
  const [joined, setJoined] = useState(false);
  const [play, setPlay] = useState(false);
  const { session } = useSession();
  useEffect(() => {
    supabase.from('listings').select('video_path, group_price_gnf, group_size').eq('id', listingId).maybeSingle().then(({ data }) => setX(data));
    supabase
      .from('group_members')
      .select('user_id')
      .eq('listing_id', listingId)
      .then(({ data }) => {
        setCount(data?.length ?? 0);
        setJoined(!!data?.some((m) => m.user_id === session?.user.id));
      });
  }, [listingId, session]);
  if (!x || (!x.video_path && !x.group_size)) return null;
  const join = async () => {
    const { data, error } = await supabase.rpc('join_group', { p_listing: listingId });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    const r = data as { count: number; size: number; complete: boolean };
    if (r.complete) {
      setCount(0);
      setJoined(false);
      Alert.alert('Groupe complet', 'Le prix groupé est débloqué pour vous pendant 48 h : ajoutez l’article au panier et commandez.');
    } else {
      setCount(r.count);
      setJoined(true);
      Alert.alert('Vous êtes dans le groupe', `${r.count}/${r.size} acheteurs. Partagez l’article pour compléter le groupe plus vite.`);
    }
  };
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, gap: 10 }}>
      {x.video_path ? (
        <Pressable onPress={() => setPlay(true)} style={[styles.row, { backgroundColor: '#0F172A', borderRadius: 16, padding: 14 }]}>
          <Ionicons name="play-circle" size={30} color="#fff" />
          <Text style={{ flex: 1, marginLeft: 10, color: '#fff', fontFamily: F.bold }}>Voir la vidéo de l’article</Text>
        </Pressable>
      ) : null}
      {x.group_size && x.group_price_gnf ? (
        <Card style={{ gap: 8 }}>
          <View style={styles.row}>
            <Ionicons name="people" size={20} color={C.accent} />
            <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 15, color: C.text }}>Achat groupé : {gnf(x.group_price_gnf)}</Text>
          </View>
          <Text style={[styles.muted, { fontSize: 12.5 }]}>
            {count}/{x.group_size} acheteurs. Quand le groupe est complet, chacun commande à ce prix pendant 48 h.
          </Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: C.field, overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, (count / x.group_size) * 100)}%`, height: 6, backgroundColor: C.accent }} />
          </View>
          {!mine && session ? (
            <Button label={joined ? 'Vous êtes dans le groupe' : 'Rejoindre le groupe'} icon="people" variant={joined ? 'outline' : 'accent'} onPress={joined ? () => {} : join} />
          ) : null}
        </Card>
      ) : null}
      {play && x.video_path ? <VideoModal path={x.video_path} onClose={() => setPlay(false)} /> : null}
    </View>
  );
}

function VideoModal({ path, onClose }: { path: string; onClose: () => void }) {
  const player = useVideoPlayer(marketPhoto(path) ?? '', (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
        <Pressable onPress={onClose} style={{ position: 'absolute', top: 44, right: 16, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 20, padding: 8 }}>
          <Ionicons name="close" size={24} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  );
}
