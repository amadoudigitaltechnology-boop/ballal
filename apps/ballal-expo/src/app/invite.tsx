import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, FadeIn, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Ref = { code: string; invited: number; credit_days: number; reward_days: number; referred: boolean };

const ERR: Record<string, string> = {
  invalid_code: 'Ce code n’existe pas.',
  own_code: 'Vous ne pouvez pas utiliser votre propre code.',
  already_referred: 'Vous avez déjà utilisé un code de parrainage.',
  too_late: 'Le code se saisit dans les 14 jours suivant l’inscription.',
  not_enough_credit: 'Vous n’avez pas assez de jours offerts.',
  target_not_found: 'Publiez d’abord votre profil professionnel pour sponsoriser votre boutique.',
};
const msg = (e: unknown) => {
  const m = String((e as { message?: string })?.message ?? '');
  const k = Object.keys(ERR).find((x) => m.includes(x));
  return k ? ERR[k] : friendlyError(e);
};

/** Parrainage : chaque ami inscrit avec votre code vous offre des jours de boost. */
export default function Invite() {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const isPro = !!profile?.roles.includes('professional');
  const [r, setR] = useState<Ref | null>(null);
  const [link, setLink] = useState('https://play.google.com/store/apps/details?id=com.amadoutechnology.ballal');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: s }] = await Promise.all([
      supabase.rpc('my_referral'),
      supabase.from('app_settings').select('value').eq('key', 'app_download_url').maybeSingle(),
    ]);
    if (!error) setR(data as Ref);
    if (typeof s?.value === 'string') setLink(s.value);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const share = () => {
    if (!r) return;
    Share.share({
      message: `Rejoins-moi sur Bitiki : achète, vends et trouve des pros près de chez toi.\n\nTélécharge l’application : ${link}\nÀ l’inscription, entre mon code : ${r.code}`,
    }).catch(() => undefined);
  };

  const apply = async () => {
    if (code.length < 8) return;
    setBusy(true);
    const { error } = await supabase.rpc('apply_referral_code', { p_code: code });
    setBusy(false);
    if (error) return Alert.alert('Parrainage', msg(error));
    setCode('');
    Alert.alert('Merci', 'Votre parrain a reçu ses jours de boost.');
    load();
  };

  const useOnShop = () =>
    r &&
    Alert.alert('Sponsoriser ma boutique', `Utiliser vos ${r.credit_days} jours offerts pour mettre votre boutique en tête ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Utiliser',
        onPress: async () => {
          const { error } = await supabase.rpc('use_boost_credit', { p_listing: null, p_days: r.credit_days });
          if (error) return Alert.alert('Bitiki', msg(error));
          Alert.alert('C’est fait', `Votre boutique est sponsorisée pendant ${r.credit_days} jours.`);
          load();
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <LinearGradient colors={['#FF9A3D', C.accent, '#F25C05']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 4, paddingHorizontal: 12, paddingBottom: 26, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={styles.row}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </Pressable>
          <Text style={{ flex: 1, marginLeft: 4, color: '#fff', fontFamily: F.displayHeavy, fontSize: 19 }}>Inviter des amis</Text>
        </View>
        <View style={{ paddingHorizontal: 8, marginTop: 14 }}>
          <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 22, lineHeight: 27 }}>
            {r ? `${r.reward_days} jours de boost offerts` : 'Des jours de boost offerts'}
            {'\n'}pour chaque ami inscrit
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.92)', fontFamily: F.medium, fontSize: 13, marginTop: 6 }}>
            Partagez votre code. Dès qu’un ami s’inscrit avec, vos jours sont crédités.
          </Text>
        </View>
      </LinearGradient>

      {!r ? (
        <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
          <FadeIn>
            <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: C.border, alignItems: 'center' }}>
              <Text style={[styles.muted, { fontSize: 12.5 }]}>Votre code</Text>
              <Text selectable style={{ fontFamily: F.displayHeavy, fontSize: 30, letterSpacing: 4, color: C.text, marginTop: 4 }}>{r.code}</Text>
              <View style={[styles.row, { gap: 10, marginTop: 14, alignSelf: 'stretch' }]}>
                <Button label="Partager" icon="share-social" variant="accent" onPress={share} style={{ flex: 1 }} />
              </View>
            </View>
          </FadeIn>

          <FadeIn index={1} style={{ flexDirection: 'row', gap: 10 }}>
            <Stat n={r.invited} l="Amis inscrits" icon="people" color={C.primary} />
            <Stat n={r.credit_days} l="Jours offerts" icon="rocket" color={C.accent} />
          </FadeIn>

          {r.credit_days > 0 ? (
            <FadeIn index={2}>
              <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: C.border, gap: 10 }}>
                <Text style={{ fontFamily: F.display, fontSize: 14.5, color: C.text }}>Utiliser mes jours offerts</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>Sur un article : ouvrez-le puis touchez « Booster ».</Text>
                {isPro ? <Button label="Sponsoriser ma boutique" icon="storefront" variant="outline" onPress={useOnShop} /> : null}
              </View>
            </FadeIn>
          ) : null}

          <FadeIn index={3}>
            <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: C.border }}>
              <Text style={{ fontFamily: F.display, fontSize: 14.5, color: C.text, marginBottom: 10 }}>Comment ça marche</Text>
              {[
                ['share-social-outline', 'Partagez votre code sur WhatsApp, Facebook ou par SMS.'],
                ['person-add-outline', 'Votre ami télécharge Bitiki et entre votre code à l’inscription.'],
                ['gift-outline', `Vous recevez ${r.reward_days} jours de boost pour vos articles ou votre boutique.`],
              ].map(([icon, t], i) => (
                <View key={i} style={[styles.row, { marginBottom: 10, alignItems: 'flex-start' }]}>
                  <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={16} color={C.accent} />
                  </View>
                  <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.medium, fontSize: 13, color: C.text, marginTop: 6 }}>{t}</Text>
                </View>
              ))}
            </View>
          </FadeIn>

          {!r.referred ? (
            <FadeIn index={4}>
              <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: C.border }}>
                <Text style={{ fontFamily: F.display, fontSize: 14.5, color: C.text }}>Un ami vous a invité ?</Text>
                <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
                  <TextInput
                    value={code}
                    onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                    placeholder="Son code, ex. BTK7F2A9"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 15, letterSpacing: 1, color: C.text }}
                  />
                  <Pressable onPress={apply} disabled={busy || code.length < 8} style={{ height: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: code.length === 8 ? C.primary : '#CBD5E1', justifyContent: 'center' }}>
                    {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontFamily: F.bold }}>Valider</Text>}
                  </Pressable>
                </View>
              </View>
            </FadeIn>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function Stat({ n, l, icon, color }: { n: number; l: string; icon: keyof typeof Ionicons.glyphMap; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border }}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: `${color}18`, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <Text style={{ fontFamily: F.displayHeavy, fontSize: 22, color: C.text, marginTop: 8 }}>{n}</Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{l}</Text>
    </View>
  );
}
