import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { IMMUTABLE_CACHE, optimizePhoto } from '@/lib/images';
import { t, useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { friendlyError, publicUrl, supabase } from '@/lib/supabase';
import { C, F, brandGradient } from '@/lib/theme';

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
    }, [uid]),
  );
  const avatarUrl = avatar ? (avatar.startsWith('http') ? avatar : publicUrl('avatars', avatar)) : null;
  const coverUrl = cover ? publicUrl('avatars', cover) : null;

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
  const groups: { title: string; rows: Row[] }[] = [
    ...(isAdmin
      ? [{ title: 'Administration', rows: [{ icon: 'stats-chart-outline', color: '#7C3AED', label: 'Tableau de bord', sub: 'Utilisateurs, ventes, boosts, vérifications', href: '/admin' } as Row] }]
      : []),
    {
      title: 'Vendre et proposer mes services',
      rows: isPro
        ? [
            { icon: 'storefront-outline', color: C.accent, label: 'Espace vendeur', sub: 'Produits, commandes, statistiques', href: '/seller' },
            { icon: 'briefcase-outline', color: C.primary, label: 'Mon profil professionnel', sub: 'Métier, photos, contacts', href: '/pro-edit' },
            { icon: 'shield-checkmark-outline', color: '#0E9F6E', label: 'Badge vérifié', sub: 'Être recommandé en priorité', href: '/verification' },
          ]
        : [{ icon: 'storefront-outline', color: C.accent, label: 'Devenir vendeur ou pro', sub: 'Vendez ou proposez vos services', href: '/support' }],
    },
    {
      title: 'Compte',
      rows: [
        { icon: 'gift-outline', color: C.accent, label: t('invite'), sub: t('inviteSub'), href: '/invite' },
        { icon: 'bicycle-outline', color: C.primary, label: t('courier'), sub: t('courierSub'), href: '/courier' },
        { icon: 'star-outline', color: '#CA8A04', label: t('rewards'), sub: t('rewardsSub'), href: '/rewards' },
        { icon: 'lock-closed-outline', color: '#7C3AED', label: t('password'), href: '/new-password' },
        { icon: 'settings-outline', color: '#475569', label: t('settings'), sub: t('settingsSub'), href: '/settings' },
      ],
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {/* Couverture + photo de profil */}
        <FadeIn>
          <View style={{ margin: 16, marginBottom: 12, backgroundColor: '#fff', borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: C.border }}>
            <Pressable onPress={() => editPhoto('cover')} style={{ height: 128 }}>
              {coverUrl ? (
                <Image source={coverUrl} cachePolicy="memory-disk" style={{ flex: 1 }} contentFit="cover" transition={250} />
              ) : (
                <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
                  <View style={{ position: 'absolute', right: -30, top: -50, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                  <View style={{ position: 'absolute', left: 40, bottom: -70, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.06)' }} />
                </LinearGradient>
              )}
              <View style={[styles.row, { position: 'absolute', right: 10, top: 10, backgroundColor: 'rgba(15,23,42,0.55)', borderRadius: 999, paddingHorizontal: 10, height: 30 }]}>
                {busy === 'cover' ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="camera" size={14} color="#fff" />}
                <Text style={{ marginLeft: 5, color: '#fff', fontFamily: F.bold, fontSize: 11.5 }}>Couverture</Text>
              </View>
            </Pressable>
            <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
              <Pressable onPress={() => editPhoto('avatar')} style={{ marginTop: -42, alignSelf: 'flex-start' }}>
                <View style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: '#fff', backgroundColor: C.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {avatarUrl ? (
                    <Image source={avatarUrl} cachePolicy="memory-disk" style={{ width: '100%', height: '100%' }} contentFit="cover" transition={250} />
                  ) : (
                    <Text style={{ color: C.primary, fontFamily: F.displayHeavy, fontSize: 30 }}>{name.charAt(0).toUpperCase()}</Text>
                  )}
                  {busy === 'avatar' ? <ActivityIndicator color={C.primary} style={{ position: 'absolute' }} /> : null}
                </View>
                <View style={{ position: 'absolute', right: 0, bottom: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' }}>
                  <Ionicons name="camera" size={13} color="#fff" />
                </View>
              </Pressable>
              <View style={[styles.row, { marginTop: 8 }]}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.displayHeavy, fontSize: 19, color: C.text }}>{name}</Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>
                    {[place, session?.user.email].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={[styles.row, { backgroundColor: isPro ? C.accentSoft : C.primarySoft, borderRadius: 999, paddingHorizontal: 10, height: 26 }]}>
                  <Ionicons name={isPro ? 'storefront' : 'bag-handle'} size={12} color={isPro ? C.accent : C.primary} />
                  <Text style={{ marginLeft: 5, color: isPro ? C.accent : C.primary, fontFamily: F.heavy, fontSize: 11.5 }}>{isPro ? 'Vendeur' : 'Client'}</Text>
                </View>
              </View>
            </View>
          </View>
        </FadeIn>

        {/* Raccourcis */}
        <FadeIn index={1} style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 16 }}>
          {[
            { icon: 'receipt-outline' as const, label: 'Commandes', href: '/orders' as Href, color: C.primary },
            { icon: 'heart-outline' as const, label: 'Favoris', href: '/favorites' as Href, color: '#F43F5E' },
            { icon: 'chatbubble-ellipses-outline' as const, label: 'Messages', href: '/messages' as Href, color: '#0E9F6E' },
          ].map((q) => (
            <Pressy key={q.label} onPress={() => router.push(q.href)} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: C.border }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: `${q.color}14`, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={q.icon} size={19} color={q.color} />
              </View>
              <Text style={{ marginTop: 6, fontFamily: F.bold, fontSize: 12, color: C.text }}>{q.label}</Text>
            </Pressy>
          ))}
        </FadeIn>

        {groups.map((g, gi) => (
          <FadeIn key={g.title} index={gi + 1} style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 12.5, marginBottom: 8, marginLeft: 4 }}>{g.title.toUpperCase()}</Text>
            <View style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
              {g.rows.map((r, i) => (
                <Pressy key={r.label} onPress={() => router.push(r.href)} style={[styles.row, { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }]}>
                  <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: `${r.color}18`, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={r.icon} size={20} color={r.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{r.label}</Text>
                    {r.sub ? <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Pressy>
              ))}
            </View>
          </FadeIn>
        ))}

        <Pressable
          onPress={() => Alert.alert('Se déconnecter', 'Voulez-vous vous déconnecter ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: signOut }])}
          style={[styles.row, { marginHorizontal: 16, justifyContent: 'center', height: 46, borderRadius: 16, borderWidth: 1.5, borderColor: C.danger }]}>
          <Ionicons name="log-out-outline" size={20} color={C.danger} />
          <Text style={{ marginLeft: 8, fontFamily: F.bold, fontSize: 15, color: C.danger }}>Se déconnecter</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
