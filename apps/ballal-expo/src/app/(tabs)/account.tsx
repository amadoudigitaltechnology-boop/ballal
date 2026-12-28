import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { IMMUTABLE_CACHE, optimizePhoto } from '@/lib/images';
import { t, useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { gnf, marketPhoto } from '@/lib/market';
import { myOrders, ORDER_STEPS, statusLabel, type Order } from '@/lib/shop';
import { friendlyError, publicUrl, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Row = { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; sub?: string; href: Href };

/** Mon compte : commandes, Espace vendeur, profil, paramètres et aide. */
export default function Account() {
  useLang();
  const { session, profile, signOut } = useSession();
  const isPro = !!profile?.roles.includes('professional');
  const name = profile?.fullName || 'Mon compte';

  const uid = session?.user.id;
  const [avatar, setAvatar] = useState<string | null>(profile?.avatarPath ?? null);
  const [cover, setCover] = useState<string | null>(null);
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState<'' | 'avatar' | 'cover'>('');
  const [isCourier, setIsCourier] = useState(false);
  const [points, setPoints] = useState(0);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          setAvatar((data.avatar_path as string | null) ?? null);
          setCover((data.cover_path as string | null) ?? null);
          setPlace([data.district, data.city].filter(Boolean).join(', '));
        });
      supabase.from('couriers').select('user_id').eq('user_id', uid).maybeSingle().then(({ data }) => setIsCourier(!!data));
      supabase.from('profiles').select('loyalty_points').eq('id', uid).maybeSingle().then(({ data }) => setPoints(data?.loyalty_points ?? 0));
      myOrders(uid, 'buyer').then((o) => setLastOrder(o[0] ?? null)).catch(() => undefined);
    }, [uid]),
  );
  const avatarUrl = avatar ? (avatar.startsWith('http') ? avatar : publicUrl('avatars', avatar)) : null;

  const editPhoto = (kind: 'avatar' | 'cover') => {
    const has = kind === 'avatar' ? !!avatar : !!cover;
    const title = kind === 'avatar' ? 'Photo de profil' : 'Photo de couverture';
    Alert.alert(title, undefined, [
      { text: has ? 'Changer la photo' : 'Ajouter une photo', onPress: () => pickAndSave(kind) },
      ...(has ? [{ text: 'Supprimer la photo', style: 'destructive' as const, onPress: () => removePhoto(kind) }] : []),
      { text: 'Annuler', style: 'cancel' as const },
    ]);
  };

  const pickAndSave = async (kind: 'avatar' | 'cover') => {
    if (!uid) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Autorisez l’accès à vos photos.');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: kind === 'avatar' ? [1, 1] : [16, 7], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    setBusy(kind);
    try {
      const opt = await optimizePhoto(a.uri, kind === 'avatar' ? 600 : 1280);
      const body = await (await fetch(opt.uri)).arrayBuffer();
      if (body.byteLength > 5 * 1024 * 1024) throw new Error('Photo trop lourde (5 Mo maximum).');
      const type = 'image/jpeg';
      const path = `${uid}/${kind}-${Crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from('avatars').upload(path, body, { contentType: type, cacheControl: IMMUTABLE_CACHE });
      if (up.error) throw up.error;
      const col = kind === 'avatar' ? 'avatar_path' : 'cover_path';
      const { error } = await supabase.from('profiles').update({ [col]: path }).eq('id', uid);
      if (error) throw error;
      const old = kind === 'avatar' ? avatar : cover;
      if (old && !old.startsWith('http')) supabase.storage.from('avatars').remove([old]).then(() => undefined);
      if (kind === 'avatar') setAvatar(path);
      else setCover(path);
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy('');
    }
  };

  const removePhoto = async (kind: 'avatar' | 'cover') => {
    if (!uid) return;
    const col = kind === 'avatar' ? 'avatar_path' : 'cover_path';
    const old = kind === 'avatar' ? avatar : cover;
    setBusy(kind);
    const { error } = await supabase.from('profiles').update({ [col]: null }).eq('id', uid);
    setBusy('');
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    if (old && !old.startsWith('http')) supabase.storage.from('avatars').remove([old]).then(() => undefined);
    if (kind === 'avatar') setAvatar(null);
    else setCover(null);
  };

  const isAdmin = !!profile?.roles.some((r) => r === 'admin' || r === 'super_admin');
  // Chaque profil voit d'abord ce qui le concerne : vendeur, livreur ou client.
  const roleLabel = isPro ? 'Vendeur' : isCourier ? 'Livreur' : 'Client';
  const level = loyaltyLevel(points);
  const groups: { title: string; rows: Row[] }[] = [
    ...(isAdmin
      ? [{ title: 'Administration', rows: [{ icon: 'stats-chart-outline', color: '#52525B', label: 'Tableau de bord', sub: 'Utilisateurs, ventes, boosts, vérifications', href: '/admin' } as Row] }]
      : []),
    ...(isPro
      ? [
          {
            title: 'Ma boutique',
            rows: [
              { icon: 'storefront-outline', color: C.accent, label: 'Espace vendeur', sub: 'Produits, commandes, chiffres', href: '/seller' },
              { icon: 'add-circle-outline', color: C.accent, label: 'Vendre un article', href: '/market/new' },
              { icon: 'briefcase-outline', color: '#52525B', label: 'Profil de la boutique', sub: 'Nom, photos, contacts', href: '/pro-edit' },
              { icon: 'shield-checkmark-outline', color: '#52525B', label: 'Badge vérifié', href: '/verification' },
              { icon: 'rocket-outline', color: '#52525B', label: 'Sponsoriser', href: '/boost' },
            ] as Row[],
          },
        ]
      : []),
    ...(isCourier
      ? [
          {
            title: 'Livraisons',
            rows: [
              { icon: 'bicycle-outline', color: C.accent, label: 'Espace livreur', sub: 'Courses proposées, carte, messages', href: '/courier' },
              { icon: 'shield-checkmark-outline', color: '#52525B', label: 'Badge livreur vérifié', href: '/verification' },
            ] as Row[],
          },
        ]
      : []),
    ...(!isPro || !isCourier
      ? [
          {
            title: 'Gagner de l’argent sur Bitiki',
            rows: [
              ...(!isPro ? [{ icon: 'storefront-outline', color: '#52525B', label: 'Devenir vendeur', sub: 'Ouvrir une boutique', href: '/support' } as Row] : []),
              ...(!isCourier ? [{ icon: 'bicycle-outline', color: '#52525B', label: 'Devenir livreur', sub: 'Livrer des commandes', href: '/courier' } as Row] : []),
            ],
          },
        ]
      : []),
    {
      title: 'Compte',
      rows: [
        { icon: 'lock-closed-outline', color: '#52525B', label: t('password'), href: '/new-password' },
        { icon: 'settings-outline', color: '#52525B', label: t('settings'), sub: t('settingsSub'), href: '/settings' },
      ],
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {/* En-tête : photo, bonjour, profil */}
        <View style={[styles.row, { paddingHorizontal: 18, paddingTop: 14, gap: 12 }]}>
          <Pressable onPress={() => editPhoto('avatar')} accessibilityLabel="Changer ma photo">
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {avatarUrl ? (
                <Image source={avatarUrl} cachePolicy="memory-disk" style={{ width: '100%', height: '100%' }} contentFit="cover" transition={250} />
              ) : (
                <Text style={{ color: C.primary, fontFamily: F.heavy, fontSize: 20 }}>{name.charAt(0).toUpperCase()}</Text>
              )}
              {busy === 'avatar' ? <ActivityIndicator color={C.primary} style={{ position: 'absolute' }} /> : null}
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.medium, fontSize: 13, color: C.muted }}>Bonjour,</Text>
            <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 21, color: C.text, letterSpacing: -0.3 }}>{name}</Text>
            {place ? <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>{place}</Text> : null}
          </View>
          <View style={{ paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: '#C9D6F5' }}>
            <Text style={{ color: C.primary, fontFamily: F.bold, fontSize: 12 }}>{roleLabel}</Text>
          </View>
        </View>

        {/* Carte de fidélité */}
        <Pressable onPress={() => router.push('/rewards')} style={{ marginHorizontal: 18, marginTop: 18, backgroundColor: C.primary, borderRadius: 22, padding: 18 }}>
          <View style={[styles.row, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#DBE6FF' }}>Points de fidélité</Text>
              <Text style={{ fontFamily: F.heavy, fontSize: 32, color: '#fff', letterSpacing: -0.5 }}>{points}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#DBE6FF' }}>Niveau</Text>
              <Text style={{ fontFamily: F.bold, fontSize: 16, color: '#fff' }}>{level.name}</Text>
            </View>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 14, overflow: 'hidden' }}>
            <View style={{ width: `${level.pct}%`, height: 6, backgroundColor: '#fff' }} />
          </View>
          <Text style={{ fontFamily: F.medium, fontSize: 12, color: '#DBE6FF', marginTop: 8 }}>{level.next}</Text>
        </Pressable>

        {/* Raccourcis */}
        <Text style={{ marginHorizontal: 18, marginTop: 20, fontFamily: F.heavy, fontSize: 15, color: C.text }}>Raccourcis</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 18, marginTop: 10 }}>
          {(
            [
              ['receipt-outline', 'Commandes', '/orders'],
              ['heart-outline', 'Favoris', '/favorites'],
              ['chatbubble-outline', 'Messages', '/messages'],
              ['gift-outline', 'Parrainer', '/invite'],
              ['star-outline', 'Mes points', '/rewards'],
              ['help-circle-outline', 'Aide', '/support'],
            ] as const
          ).map(([icon, label, href]) => (
            <Pressable key={label} onPress={() => router.push(href)} style={{ width: TILE, backgroundColor: C.field, borderRadius: 16, paddingVertical: 14, alignItems: 'center' }}>
              <Ionicons name={icon} size={23} color={C.primary} />
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.text, marginTop: 6 }}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Dernière commande */}
        {lastOrder ? (
          <>
            <View style={[styles.row, { marginHorizontal: 18, marginTop: 20 }]}>
              <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 15, color: C.text }}>Dernière commande</Text>
              <Pressable onPress={() => router.push('/orders')} hitSlop={8}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Tout voir</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => router.push(`/order/${lastOrder.id}`)} style={{ marginHorizontal: 18, marginTop: 10, borderWidth: 1, borderColor: C.border, borderRadius: 18, padding: 14, backgroundColor: '#fff' }}>
              <View style={[styles.row, { gap: 12 }]}>
                <View style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: C.field, overflow: 'hidden' }}>
                  {lastOrder.items[0]?.photo ? <Image source={marketPhoto(lastOrder.items[0].photo)} style={{ flex: 1 }} contentFit="cover" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{lastOrder.items[0]?.title ?? `Commande ${lastOrder.code}`}</Text>
                  <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>{gnf(lastOrder.totalGnf)}</Text>
                </View>
              </View>
              {lastOrder.status !== 'cancelled' ? (
                <View style={{ flexDirection: 'row', gap: 4, marginTop: 14 }}>
                  {ORDER_STEPS.map((st, i) => (
                    <View key={st.key} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= ORDER_STEPS.findIndex((x) => x.key === lastOrder.status) ? C.primary : C.border }} />
                  ))}
                </View>
              ) : null}
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: lastOrder.status === 'cancelled' ? C.danger : C.primary, marginTop: 8 }}>{statusLabel(lastOrder.status)}</Text>
            </Pressable>
          </>
        ) : null}
        <View style={{ height: 20 }} />

        {groups.map((g, gi) => (
          <FadeIn key={g.title} index={gi + 1} style={{ marginHorizontal: 18, marginBottom: 16 }}>
            <Text style={{ fontFamily: F.heavy, color: C.text, fontSize: 15, marginBottom: 10 }}>{g.title}</Text>
            <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
              {g.rows.map((r, i) => (
                <Pressy key={r.label} onPress={() => router.push(r.href)} style={[styles.row, { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }]}>
                  <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={r.icon} size={19} color={C.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{r.label}</Text>
                    {r.sub ? <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </Pressy>
              ))}
            </View>
          </FadeIn>
        ))}

        <Pressable
          onPress={() => Alert.alert('Se déconnecter', 'Voulez-vous vous déconnecter ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: signOut }])}
          style={[styles.row, { marginHorizontal: 16, justifyContent: 'center', height: 46, borderRadius: 8, borderWidth: 1, borderColor: C.danger }]}>
          <Ionicons name="log-out-outline" size={20} color={C.danger} />
          <Text style={{ marginLeft: 8, fontFamily: F.bold, fontSize: 15, color: C.danger }}>Se déconnecter</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const TILE = (Dimensions.get('window').width - 18 * 2 - 20) / 3;

/** Niveau de fidélité selon les points : Bronze, Argent, Or. */
function loyaltyLevel(p: number) {
  const tiers = [
    { name: 'Bronze', min: 0 },
    { name: 'Argent', min: 200 },
    { name: 'Or', min: 500 },
  ];
  const i = tiers.reduce((acc, t, k) => (p >= t.min ? k : acc), 0);
  const next = tiers[i + 1];
  if (!next) return { name: tiers[i].name, pct: 100, next: 'Niveau maximum atteint' };
  const pct = Math.round(((p - tiers[i].min) / (next.min - tiers[i].min)) * 100);
  return { name: tiers[i].name, pct, next: `${next.min - p} points avant le niveau ${next.name}` };
}
