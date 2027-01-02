import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { GenderAvatar } from '@/components/GenderAvatar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Logo, Pressy, styles } from '@/components/ui';
import { Flag } from '@/components/brand';
import { IMMUTABLE_CACHE, optimizePhoto } from '@/lib/images';
import { t, useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useRole } from '@/lib/role';
import { gnf, marketPhoto } from '@/lib/market';
import { myOrders, ORDER_STEPS, statusLabel, type Order } from '@/lib/shop';
import { friendlyError, publicUrl, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Row = { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; sub?: string; href: Href };

/** Mon compte : commandes, Espace vendeur, profil, paramètres et aide. */
export default function AccountTab() {
  const role = useRole();
  return role === 'courier' ? <CourierAccount /> : <Account />;
}

/** Compte livreur : seulement ce qui sert au livreur (courses, profil, réglages, devenir vendeur). */
function CourierAccount() {
  useLang();
  const { session, profile, signOut } = useSession();
  const uid = session?.user.id;
  const [avatar, setAvatar] = useState<string | null>(profile?.avatarPath ?? null);
  const [gender, setGender] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      supabase
        .from('profiles')
        .select('avatar_path, gender')
        .eq('id', uid)
        .maybeSingle()
        .then(({ data }) => {
          setAvatar((data?.avatar_path as string | null) ?? null);
          setGender((data?.gender as string | null) ?? null);
        });
    }, [uid]),
  );
  const avatarUrl = avatar ? (avatar.startsWith('http') ? avatar : publicUrl('avatars', avatar)) : null;
  const changePhoto = async () => {
    if (!uid || busy) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Autorisez l’accès à vos photos.');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      const opt = await optimizePhoto(res.assets[0].uri, 600);
      const body = await (await fetch(opt.uri)).arrayBuffer();
      if (body.byteLength > 5 * 1024 * 1024) throw new Error('Photo trop lourde (5 Mo maximum).');
      const path = `${uid}/avatar-${Crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from('avatars').upload(path, body, { contentType: 'image/jpeg', cacheControl: IMMUTABLE_CACHE });
      if (up.error) throw up.error;
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', uid);
      if (error) throw error;
      if (avatar && !avatar.startsWith('http')) supabase.storage.from('avatars').remove([avatar]).then(() => undefined);
      setAvatar(path);
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const rows: [keyof typeof Ionicons.glyphMap, string, string, string?][] = [
    ['bicycle-outline', 'Mes courses', '/courses', 'Courses disponibles et en cours'],
    ['person-outline', 'Mon profil', '/profile', 'Nom, photo, téléphone'],
    ['notifications-outline', 'Notifications', '/notifications', 'Nouvelles courses, confirmations'],
    ['people-outline', 'Parrainer un livreur', '/invite', 'Invitez vos collègues'],
    ['shield-checkmark-outline', 'Vérification du compte', '/verification', 'Pièce d’identité, badge vérifié'],
    ['storefront-outline', 'Devenir vendeur', '/verification', 'Envoyez vos documents pour vendre sur Bitiki'],
    ['settings-outline', 'Paramètres', '/settings', 'Devise, langue, notifications'],
    ['document-text-outline', 'Conditions d’utilisation', '/legal', ''],
    ['headset-outline', 'Service client', '/support', ''],
  ];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F5F5F5' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={{ backgroundColor: '#fff', padding: 16, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={changePhoto} accessibilityLabel="Changer la photo de profil">
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {avatarUrl ? <Image source={{ uri: avatarUrl }} style={{ width: 60, height: 60 }} contentFit="cover" transition={200} /> : <GenderAvatar gender={gender} size={60} />}
              {busy ? <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
            </View>
            <View style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="camera" size={12} color="#fff" />
            </View>
          </Pressable>
          <Pressable onPress={() => router.push('/profile')} style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 18, color: C.text }}>{profile?.fullName || 'Livreur'}</Text>
            <Text style={{ fontFamily: F.medium, fontSize: 13, color: C.primary }}>Modifier mon profil</Text>
          </Pressable>
          <Logo height={22} />
        </View>
        <View style={{ backgroundColor: '#fff', marginTop: 8 }}>
          {rows.map(([ic, label, href, sub], i) => (
            <Pressable key={label} onPress={() => router.push(href as Href)} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: i ? 0.5 : 0, borderTopColor: '#EEE' }}>
              <Ionicons name={ic} size={21} color={C.text} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.text }}>{label}</Text>
                {sub ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginTop: 1 }}>{sub}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#BBB" />
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => Alert.alert('Se déconnecter', 'Voulez-vous vous déconnecter ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: signOut }])}
          style={{ marginHorizontal: 14, marginTop: 16, height: 46, borderRadius: 4, backgroundColor: '#FF4747', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff' }}>Déconnexion</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Account() {
  useLang();
  const { session, profile, signOut } = useSession();
  // Le vendeur ne voit que ses outils de boutique ; le client ne voit que ses achats.
  const seller = useRole() === 'seller';
  const isPro = seller || !!profile?.roles.includes('professional');
  const name = profile?.fullName || 'Mon compte';

  const uid = session?.user.id;
  const [avatar, setAvatar] = useState<string | null>(profile?.avatarPath ?? null);
  const [gender, setGender] = useState<string | null>(null);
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
          setGender((data.gender as string | null) ?? null);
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
  const roleLabel = seller || isPro ? 'Vendeur' : isCourier ? 'Livreur' : 'Client';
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
              { icon: 'stats-chart-outline', color: C.accent, label: 'Mes publications', sub: 'Vues, personnes qui ont écrit, sponsorisation', href: '/my-listings' },
              { icon: 'briefcase-outline', color: '#52525B', label: 'Profil de la boutique', sub: 'Nom, photos, contacts', href: '/pro-edit' },
              { icon: 'shield-checkmark-outline', color: '#52525B', label: 'Badge vérifié', href: '/verification' },
              { icon: 'rocket-outline', color: '#52525B', label: 'Sponsoriser', href: '/boost' },
            ] as Row[],
          },
        ]
      : []),
    ...(isCourier && !seller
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
    ...(!seller && (!isPro || !isCourier)
      ? [
          {
            title: 'Gagner de l’argent sur Bitiki',
            rows: [
              ...(!isPro ? [{ icon: 'storefront-outline', color: '#52525B', label: 'Devenir vendeur', sub: 'Ouvrir une boutique', href: '/contact?sujet=vendeur' } as Row] : []),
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

  const go = (h: Href) => () => router.push(h);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      {/* En-tête : photo, nom, drapeau, réglages, cloche */}
      <View style={[styles.row, { backgroundColor: '#fff', paddingHorizontal: 14, height: 56, gap: 10 }]}>
        <Pressable onPress={() => editPhoto('avatar')} accessibilityLabel="Changer ma photo">
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            {avatarUrl ? (
              <Image source={avatarUrl} cachePolicy="memory-disk" style={{ width: '100%', height: '100%' }} contentFit="cover" transition={250} />
            ) : (
              <GenderAvatar gender={gender} size={42} />
            )}
            {busy === 'avatar' ? <ActivityIndicator color={C.primary} style={{ position: 'absolute' }} /> : null}
          </View>
          <View style={{ position: 'absolute', right: -3, bottom: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: C.primary, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera" size={9} color="#fff" />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 18, color: C.text }}>{name}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{roleLabel}{place ? ` · ${place}` : ''}</Text>
        </View>
        <Flag code="gn" size={22} />
        <Pressable onPress={go('/settings')} hitSlop={8} accessibilityLabel="Paramètres">
          <Ionicons name="settings-outline" size={24} color={C.text} />
        </Pressable>
        <Pressable onPress={go('/notifications')} hitSlop={8} accessibilityLabel="Notifications">
          <Ionicons name="notifications-outline" size={25} color={C.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
        {seller ? (
          <>
        <FadeIn style={{ backgroundColor: '#fff', paddingVertical: 14 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
            {(
              [
                ['cube-outline', 'Commandes reçues', '/seller'],
                ['receipt-outline', 'Ventes et reçus', '/receipts'],
                ['qr-code-outline', 'Vérifier un reçu', '/scan'],
                ['people-outline', 'Parrainer', '/invite'],
                ['headset-outline', 'Service client', '/support'],
                ['mail-outline', 'Contacter Bitiki', '/contact'],
              ] as const
            ).map(([icon, label, href]) => (
              <Pressy key={label} onPress={go(href)} style={{ width: '25%', alignItems: 'center' }}>
                <Ionicons name={icon} size={25} color={C.text} />
                <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 11.5, color: C.text, marginTop: 6, textAlign: 'center' }}>{label}</Text>
              </Pressy>
            ))}
          </View>
        </FadeIn>

          </>
        ) : (
          <>
        {/* Mes commandes */}
        <FadeIn style={{ backgroundColor: '#fff', paddingBottom: 14 }}>
          <View style={[styles.row, { paddingHorizontal: 14, paddingTop: 12 }]}>
            <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 20, color: C.text }}>Mes commandes</Text>
            <Pressable onPress={go('/orders')} hitSlop={8} style={styles.row}>
              <Text style={{ fontFamily: F.body, fontSize: 14, color: C.muted }}>Voir tout</Text>
              <Ionicons name="chevron-forward" size={15} color={C.muted} />
            </Pressable>
          </View>
          <View style={[styles.row, { marginTop: 14 }]}>
            {(
              [
                ['wallet-outline', 'À payer'],
                ['cube-outline', 'À expédier'],
                ['bus-outline', 'Expédiées'],
                ['chatbox-ellipses-outline', 'Ajouter un avis'],
                ['return-down-back-outline', 'Retour'],
              ] as const
            ).map(([icon, label]) => (
              <Pressy key={label} onPress={go('/orders')} style={{ flex: 1, alignItems: 'center' }}>
                <Ionicons name={icon} size={27} color={C.text} />
                <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: C.text, marginTop: 6 }}>{label}</Text>
              </Pressy>
            ))}
          </View>
        </FadeIn>

        {/* Raccourcis */}
        <FadeIn index={1} style={[styles.row, { backgroundColor: '#fff', marginTop: 8, paddingVertical: 14 }]}>
          {(
            [
              ['time-outline', 'Historique', '/orders'],
              ['heart-outline', 'Liste de favoris', '/favorites'],
              ['play-circle-outline', 'Vidéos', '/discover'],
            ] as const
          ).map(([icon, label, href]) => (
            <Pressy key={label} onPress={go(href)} style={{ flex: 1, alignItems: 'center' }}>
              <Ionicons name={icon} size={25} color={C.text} />
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 12.5, color: C.text, marginTop: 6 }}>{label}</Text>
            </Pressy>
          ))}
        </FadeIn>

        <View style={{ backgroundColor: '#fff', marginTop: 8, paddingHorizontal: 14, paddingVertical: 14 }}>
          {/* Bannière cadeau */}
          <FadeIn index={2}>
            <Pressy onPress={go('/invite')} style={[styles.row, { height: 84, borderRadius: 12, backgroundColor: '#BDEBFF', paddingHorizontal: 16, overflow: 'hidden' }]}>
              <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 19, color: '#0B3B5C' }}>Invitez un ami,{'\n'}récupérez votre cadeau</Text>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#0B3B5C', alignItems: 'center', justifyContent: 'center', marginRight: 6 }}>
                <Ionicons name="chevron-forward" size={14} color="#fff" />
              </View>
              <Ionicons name="gift" size={52} color={C.primary} />
            </Pressy>
          </FadeIn>

          {/* Points et parrainage */}
          <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
            <FadeIn index={3} style={{ flex: 1 }}>
              <Pressy onPress={go('/rewards')} style={{ borderRadius: 12, backgroundColor: C.goldSoft, padding: 12, height: 96 }}>
                <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text }}>Mes points</Text>
                <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>Niveau {level.name}</Text>
                <View style={[styles.row, { marginTop: 'auto' }]}>
                  <View style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.text }}>{points} pts</Text>
                  </View>
                  <View style={{ flex: 1 }} />
                  <Ionicons name="star" size={30} color="#F5B700" />
                </View>
              </Pressy>
            </FadeIn>
            <FadeIn index={4} style={{ flex: 1 }}>
              <Pressy onPress={go('/promos')} style={{ borderRadius: 12, backgroundColor: '#FFE4E8', padding: 12, height: 96 }}>
                <View style={styles.row}>
                  <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text }}>Promos</Text>
                  <View style={{ backgroundColor: C.gold, borderRadius: 4, paddingHorizontal: 4, marginLeft: 6 }}>
                    <Text style={{ fontFamily: F.heavy, fontSize: 11, color: C.text }}>-%</Text>
                  </View>
                </View>
                <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>Offres du moment</Text>
                <View style={[styles.row, { marginTop: 'auto' }]}>
                  <View style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.text }}>Découvrir</Text>
                  </View>
                  <View style={{ flex: 1 }} />
                  <Ionicons name="pricetags" size={28} color={C.primary} />
                </View>
              </Pressy>
            </FadeIn>
          </View>

          {/* Services */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, rowGap: 14 }}>
            {(
              [
                ['receipt-outline', 'Mes reçus', '/receipts'],
                ['logo-whatsapp', 'Alertes WhatsApp', '/alerts'],
                ['headset-outline', 'Service client', '/support'],
                ['mail-outline', 'Contacter Bitiki', '/contact'],
              ] as const
            ).map(([icon, label, href]) => (
              <Pressy key={label} onPress={go(href)} style={{ width: '25%', alignItems: 'center' }}>
                <Ionicons name={icon} size={25} color={C.text} />
                <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 11.5, color: C.text, marginTop: 6, textAlign: 'center' }}>{label}</Text>
              </Pressy>
            ))}
          </View>
        </View>

          </>
        )}
        {/* Dernière commande */}
        {lastOrder && !seller ? (
          <Pressable onPress={go(`/order/${lastOrder.id}`)} style={{ backgroundColor: '#fff', marginTop: 8, padding: 14 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text, marginBottom: 10 }}>Dernière commande</Text>
            <View style={[styles.row, { gap: 12 }]}>
              <View style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: C.field, overflow: 'hidden' }}>
                {lastOrder.items[0]?.photo ? <Image source={marketPhoto(lastOrder.items[0].photo)} style={{ flex: 1 }} contentFit="cover" /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>{lastOrder.items[0]?.title ?? `Commande ${lastOrder.code}`}</Text>
                <Text style={{ fontFamily: F.heavy, fontSize: 15, color: C.text }}>{gnf(lastOrder.totalGnf)}</Text>
                <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: lastOrder.status === 'cancelled' ? C.danger : C.green }}>{statusLabel(lastOrder.status)}</Text>
              </View>
            </View>
            {lastOrder.status !== 'cancelled' ? (
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 12 }}>
                {ORDER_STEPS.map((st, i) => (
                  <View key={st.key} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= ORDER_STEPS.findIndex((x) => x.key === lastOrder.status) ? C.green : C.border }} />
                ))}
              </View>
            ) : null}
          </Pressable>
        ) : null}

        {/* Espaces selon le profil, en liste simple */}
        {groups.map((g) => (
          <View key={g.title} style={{ backgroundColor: '#fff', marginTop: 8 }}>
            <Text style={{ fontFamily: F.heavy, color: C.text, fontSize: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4 }}>{g.title}</Text>
            {g.rows.map((r) => (
              <Pressy key={r.label} onPress={go(r.href)} style={[styles.row, { paddingHorizontal: 14, minHeight: 52 }]}>
                <Ionicons name={r.icon} size={22} color={C.text} />
                <View style={{ flex: 1, marginLeft: 12, paddingVertical: 8 }}>
                  <Text style={{ fontFamily: F.body, fontSize: 15, color: C.text }}>{r.label}</Text>
                  {r.sub ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{r.sub}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={17} color={C.text} />
              </Pressy>
            ))}
          </View>
        ))}

        <Pressable
          onPress={() => Alert.alert('Se déconnecter', 'Voulez-vous vous déconnecter ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: signOut }])}
          style={{ marginHorizontal: 14, marginTop: 16, height: 46, borderRadius: 4, backgroundColor: '#FF4747', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff' }}>Déconnexion</Text>
        </Pressable>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <Logo height={22} />
          <Text style={{ fontFamily: F.body, fontSize: 12, color: '#999', marginTop: 4 }}>© 2025-{new Date().getFullYear()} Bitiki · Amadou Technology</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}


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
