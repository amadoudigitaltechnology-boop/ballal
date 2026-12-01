import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, styles } from '@/components/ui';
import { startPayment } from '@/lib/api';
import { marketPhoto } from '@/lib/market';
import { useMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const RETURN_URL = 'com.amadoutechnology.ballal://payment-return';
type Plan = { name?: string; days: number; price_gnf: number };

/** Sponsoriser son profil, ou booster une annonce du Marketplace (?listing=…) : en tête, avec la mention « Sponsorisé ». */
export default function Boost() {
  const gnf = useMoney();
  const { welcome, listing, fresh } = useLocalSearchParams<{ welcome?: string; listing?: string; fresh?: string }>();
  const isListing = !!listing;
  const isWelcome = welcome === '1' || fresh === '1';
  const leave = () => {
    if (isListing && fresh === '1') return router.replace(`/market/${listing}`);
    return isWelcome || !router.canGoBack() ? router.replace('/') : router.back();
  };
  const [item, setItem] = useState<{ title: string; photo: string | null } | null>(null);
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const uid = session?.user.id ?? '';
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  const [isPro, setIsPro] = useState(true);
  const [choice, setChoice] = useState(9);
  const [busy, setBusy] = useState('');
  const [credit, setCredit] = useState(0);

  const load = useCallback(async () => {
    supabase.rpc('my_referral').then(({ data }) => setCredit(Number((data as { credit_days?: number } | null)?.credit_days) || 0));
    // Mêmes formules (Starter, Standard, Premium) pour booster une annonce ou sponsoriser sa boutique.
    const { data: s } = await supabase.from('app_settings').select('value').eq('key', 'boost_plans').maybeSingle();
    const list = Array.isArray(s?.value) ? (s!.value as Plan[]) : [];
    if (listing) {
      const { data: l } = await supabase.from('listings').select('title, photos, featured_until').eq('id', listing).maybeSingle();
      setPlans(list);
      setIsPro(true);
      setItem(l ? { title: l.title as string, photo: ((l.photos as string[]) ?? [])[0] ?? null } : null);
      setUntil(l?.featured_until && new Date(l.featured_until) > new Date() ? (l.featured_until as string) : null);
      return;
    }
    const { data: p } = await supabase.from('professional_profiles').select('featured_until').eq('user_id', uid).maybeSingle();
    setPlans(list);
    setIsPro(!!p);
    setUntil(p?.featured_until && new Date(p.featured_until) > new Date() ? p.featured_until : null);
  }, [uid, listing]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => setPlans([]));
    }, [load]),
  );

  const pay = async () => {
    if (!plans?.some((p) => p.days === choice)) return;
    try {
      setBusy('Ouverture du paiement…');
      const data = await startPayment(isListing ? { purpose: 'listing_boost', listing_id: listing, days: choice } : { purpose: 'boost', days: choice });
      setBusy('Paiement en cours…');
      await WebBrowser.openAuthSessionAsync(data.redirect_url as string, RETURN_URL);
      setBusy('Vérification du paiement…');
      for (let i = 0; i < 6; i++) {
        const { data: p } = await supabase.from('payments').select('status').eq('id', data.payment_id).maybeSingle();
        if (p?.status === 'success') {
          await load();
          Alert.alert(
            isListing ? 'Annonce boostée' : 'Profil sponsorisé',
            isListing ? `Votre article est en tête du Marketplace pendant ${choice} jours.` : `Votre profil est en tête des résultats pendant ${choice} jours.`,
          );
          if (isWelcome) leave();
          return;
        }
        if (p?.status === 'failed' || p?.status === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      Alert.alert('Bitiki', 'Paiement non confirmé pour le moment. Si vous avez payé, la sponsorisation s’activera dans quelques minutes.');
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy('');
    }
  };

  const selected = plans?.find((p) => p.days === choice);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <LinearGradient colors={['#FF9A3D', C.accent, '#F25C05']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 6, paddingBottom: 24, paddingHorizontal: 12, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={styles.row}>
          {isWelcome ? null : (
            <Pressable onPress={leave} hitSlop={10} style={{ padding: 6 }}>
              <Ionicons name="chevron-back" size={26} color="#fff" />
            </Pressable>
          )}
          <View style={{ flex: 1, marginLeft: isWelcome ? 8 : 4 }}>
            <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 22 }}>
              {isListing ? (fresh === '1' ? 'Annonce publiée !' : 'Booster mon annonce') : isWelcome ? 'Votre compte est prêt' : 'Sponsoriser mon profil'}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.9)', fontFamily: F.medium, fontSize: 13 }}>
              {isListing
                ? 'Boostez-la pour être contacté par plus d’acheteurs'
                : isWelcome
                  ? 'Boostez votre profil pour recevoir vos premiers clients'
                  : 'Soyez vu en premier par les clients'}
            </Text>
          </View>
          <Ionicons name="rocket" size={32} color="#fff" />
        </View>
      </LinearGradient>

      {plans === null ? (
        <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
      ) : !isPro ? (
        <View style={{ alignItems: 'center', margin: 30, gap: 16 }}>
          <Text style={[styles.muted, { textAlign: 'center' }]}>La sponsorisation est réservée aux comptes professionnels.</Text>
          <Button label="Continuer" icon="arrow-forward" onPress={leave} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 30 }}>
          {until ? (
            <Card style={{ padding: 14, backgroundColor: '#FFF4EA', flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="flash" size={22} color={C.accent} />
              <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, color: C.text }}>
                {isListing ? 'Annonce boostée' : 'Sponsorisé'} jusqu’au {new Date(until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}. Une nouvelle période s’ajoute à la suite.
              </Text>
            </Card>
          ) : null}

          {isListing && item ? (
            <FadeIn>
              <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }}>
                {item.photo ? <Image source={{ uri: marketPhoto(item.photo) ?? undefined }} style={{ width: 64, height: 64, borderRadius: 14 }} contentFit="cover" /> : null}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text numberOfLines={2} style={{ fontFamily: F.display, fontSize: 15.5, color: C.text }}>{item.title}</Text>
                  <View style={[styles.row, { marginTop: 6, alignSelf: 'flex-start', backgroundColor: '#FFF4EA', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }]}>
                    <Ionicons name="flash" size={12} color={C.accent} />
                    <Text style={{ marginLeft: 4, fontFamily: F.heavy, fontSize: 11, color: C.accent }}>SPONSORISÉ APRÈS PAIEMENT</Text>
                  </View>
                </View>
              </Card>
            </FadeIn>
          ) : null}
          <FadeIn>
            <Card style={{ padding: 18 }}>
              {(isListing
                ? [
                    ['trending-up-outline', 'En tête du Marketplace et des recherches'],
                    ['megaphone-outline', 'Mention « Sponsorisé » bien visible'],
                    ['chatbubbles-outline', 'Plus d’acheteurs vous contactent'],
                  ]
                : [
                    ['trending-up-outline', 'En tête des recherches et de l’accueil'],
                    ['megaphone-outline', 'Mention « Sponsorisé » bien visible'],
                    ['people-outline', 'Plus de clients vous contactent'],
                  ]
              ).map(([icon, label]) => (
                <View key={label} style={[styles.row, { marginBottom: 10 }]}>
                  <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={C.accent} />
                  <Text style={{ marginLeft: 10, fontFamily: F.semibold, color: C.text }}>{label}</Text>
                </View>
              ))}
            </Card>
          </FadeIn>

          {credit > 0 ? (
            <Pressable
              onPress={async () => {
                const { error } = await supabase.rpc('use_boost_credit', { p_listing: isListing ? listing : null, p_days: credit });
                if (error) return Alert.alert('Bitiki', String(error.message).includes('target_not_found') ? 'Publiez d’abord votre profil professionnel.' : 'Impossible d’utiliser vos jours offerts.');
                Alert.alert('C’est fait', `${credit} jours de boost offerts appliqués.`);
                setCredit(0);
                load();
              }}
              style={[styles.row, { backgroundColor: '#ECFDF3', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#A7F3D0' }]}>
              <Ionicons name="gift" size={22} color={C.success} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, color: C.text }}>{credit} jours offerts par vos parrainages</Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>Touchez pour les utiliser gratuitement</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.success} />
            </Pressable>
          ) : null}
          <Text style={{ fontFamily: F.bold, color: C.text }}>Choisissez votre formule</Text>
          {plans.map((p, i) => {
            const on = p.days === choice;
            return (
              <FadeIn key={p.days} index={i}>
                <Pressable
                  onPress={() => setChoice(p.days)}
                  style={[styles.row, { backgroundColor: '#fff', borderRadius: 20, padding: 16, borderWidth: 2, borderColor: on ? C.accent : C.border }]}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? C.accent : C.border, alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.accent }} /> : null}
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>{p.name ?? `${p.days} jours`}</Text>
                    <Text style={[styles.muted, { fontSize: 12.5 }]}>{p.days} jours de visibilité</Text>
                  </View>
                  {p.days === 9 ? (
                    <View style={{ backgroundColor: C.accentSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginRight: 8 }}>
                      <Text style={{ color: C.accent, fontFamily: F.heavy, fontSize: 10.5 }}>POPULAIRE</Text>
                    </View>
                  ) : null}
                  <Text style={{ fontFamily: F.displayHeavy, fontSize: 16, color: C.text }}>{gnf(p.price_gnf)}</Text>
                </Pressable>
              </FadeIn>
            );
          })}

          <Button label={busy || `Payer ${selected ? gnf(selected.price_gnf) : ''}`} icon="lock-closed" variant="accent" onPress={pay} loading={!!busy} style={{ marginTop: 6 }} />
          <Text style={[styles.muted, { textAlign: 'center', fontSize: 12 }]}>Carte bancaire, ou Wave, Orange Money, MTN selon le pays. Paiement sécurisé par GeniusPay.</Text>
          {isWelcome ? (
            <Pressable onPress={leave} style={{ alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 24 }}>
              <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 15 }}>Plus tard</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
