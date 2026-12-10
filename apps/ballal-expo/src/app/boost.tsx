import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { Text } from '@/components/T';
import { BrandScreen, INK2, LINE, NAVY, Pastille, PillButton, SectionTitle, SoftCard } from '@/components/brand';

import { FadeIn, styles } from '@/components/ui';
import { startPayment } from '@/lib/api';
import { marketPhoto } from '@/lib/market';
import { useMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { F } from '@/lib/theme';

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

  const title = isListing ? (fresh === '1' ? 'Annonce publiée !' : 'Booster mon annonce') : isWelcome ? 'Votre compte est prêt' : 'Sponsoriser mon profil';
  const subtitle = isListing ? 'Boostez-la pour être contacté par plus d’acheteurs' : isWelcome ? 'Boostez votre profil pour recevoir vos premiers clients' : 'Soyez vu en premier par les clients';
  const perks = isListing
    ? [['trending-up', 'En tête du Marketplace'], ['megaphone', 'Mention « Sponsorisé »'], ['chatbubbles', 'Plus d’acheteurs']]
    : [['trending-up', 'En tête des recherches'], ['megaphone', 'Mention « Sponsorisé »'], ['people', 'Plus de clients']];

  return (
    <BrandScreen
      title={title}
      subtitle={subtitle}
      onBack={leave}
      right={<Pastille icon="rocket" size={46} color="#fff" bg="#FF8A1F" />}
      footer={plans && isPro ? (
        <View style={{ gap: 8 }}>
          <PillButton label={busy || `Payer ${selected ? gnf(selected.price_gnf) : ''}`} icon="lock-closed" tone="orange" onPress={pay} loading={!!busy} />
          {isWelcome ? (
            <Pressable onPress={leave} style={{ alignSelf: 'center', paddingVertical: 4, paddingHorizontal: 24 }}>
              <Text style={{ fontFamily: F.bold, color: INK2, fontSize: 14.5 }}>Plus tard</Text>
            </Pressable>
          ) : null}
        </View>
      ) : undefined}>
      {plans === null ? (
        <ActivityIndicator color="#E8590C" style={{ marginTop: 40 }} />
      ) : !isPro ? (
        <SoftCard style={{ alignItems: 'center', gap: 16, padding: 24 }}>
          <Pastille icon="briefcase" size={64} />
          <Text style={{ fontFamily: F.semibold, color: INK2, textAlign: 'center' }}>La sponsorisation est réservée aux comptes professionnels.</Text>
          <PillButton label="Continuer" icon="arrow-forward" onPress={leave} style={{ alignSelf: 'stretch' }} />
        </SoftCard>
      ) : (
        <>
          {/* Aperçu : la carte telle qu'elle apparaîtra, avec le bandeau Sponsorisé */}
          <FadeIn>
            <LinearGradient colors={['#FF9A3D', '#E8590C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 16, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', right: -30, top: -30, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.12)' }} />
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: 'rgba(255,255,255,0.85)', letterSpacing: 0.5 }}>APERÇU APRÈS PAIEMENT</Text>
              <View style={[styles.row, { marginTop: 12, backgroundColor: '#fff', borderRadius: 20, padding: 12 }]}>
                {isListing && item?.photo ? (
                  <Image source={{ uri: marketPhoto(item.photo) ?? undefined }} style={{ width: 62, height: 62, borderRadius: 14 }} contentFit="cover" />
                ) : (
                  <Pastille icon={isListing ? 'cube' : 'storefront'} size={56} />
                )}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text numberOfLines={2} style={{ fontFamily: F.display, fontSize: 15.5, color: NAVY }}>{isListing ? item?.title ?? 'Votre annonce' : 'Votre profil professionnel'}</Text>
                  <View style={[styles.row, { marginTop: 6, alignSelf: 'flex-start', backgroundColor: '#FFF1E6', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }]}>
                    <Ionicons name="flash" size={12} color="#E8590C" />
                    <Text style={{ marginLeft: 4, fontFamily: F.heavy, fontSize: 11, color: '#E8590C' }}>SPONSORISÉ</Text>
                  </View>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                {perks.map(([icon, label]) => (
                  <View key={label} style={{ flex: 1, alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 4 }}>
                    <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color="#fff" />
                    <Text numberOfLines={2} style={{ fontFamily: F.bold, fontSize: 11, color: '#fff', textAlign: 'center' }}>{label}</Text>
                  </View>
                ))}
              </View>
            </LinearGradient>
          </FadeIn>

          {until ? (
            <SoftCard style={[styles.row, { gap: 12, backgroundColor: '#FFF7F0', borderColor: '#FFD9BD' }]}>
              <Pastille icon="flash" size={38} color="#E8590C" bg="#FFE6D2" />
              <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 13.5, color: NAVY }}>
                {isListing ? 'Annonce boostée' : 'Sponsorisé'} jusqu’au {new Date(until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}. Une nouvelle période s’ajoute à la suite.
              </Text>
            </SoftCard>
          ) : null}

          {credit > 0 ? (
            <SoftCard
              onPress={async () => {
                const { error } = await supabase.rpc('use_boost_credit', { p_listing: isListing ? listing : null, p_days: credit });
                if (error) return Alert.alert('Bitiki', String(error.message).includes('target_not_found') ? 'Publiez d’abord votre profil professionnel.' : 'Impossible d’utiliser vos jours offerts.');
                Alert.alert('C’est fait', `${credit} jours de boost offerts appliqués.`);
                setCredit(0);
                load();
              }}
              style={[styles.row, { gap: 12, backgroundColor: '#ECFDF3', borderColor: '#A7F3D0' }]}>
              <Pastille icon="gift" size={42} color="#0B7A44" bg="#D1FADF" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, color: NAVY }}>{credit} jours offerts par vos parrainages</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 12, color: INK2 }}>Touchez pour les utiliser gratuitement</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#0B7A44" />
            </SoftCard>
          ) : null}

          <SectionTitle>Choisissez votre formule</SectionTitle>
          {plans.map((p, i) => {
            const on = p.days === choice;
            const popular = p.days === 9;
            return (
              <FadeIn key={p.days} index={i}>
                <Pressable onPress={() => setChoice(p.days)} style={[styles.row, { backgroundColor: on ? '#FFF7F0' : '#fff', borderRadius: 22, padding: 16, borderWidth: 2, borderColor: on ? '#FF8A1F' : LINE, shadowColor: '#E8590C', shadowOpacity: on ? 0.15 : 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: on ? 4 : 1 }]}>
                  <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: on ? '#FF8A1F' : '#F4F7FF', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: F.displayHeavy, fontSize: 19, color: on ? '#fff' : NAVY }}>{p.days}</Text>
                    <Text style={{ fontFamily: F.bold, fontSize: 9.5, color: on ? '#fff' : INK2, marginTop: -3 }}>JOURS</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <View style={styles.row}>
                      <Text style={{ fontFamily: F.display, fontSize: 16, color: NAVY }}>{p.name ?? `${p.days} jours`}</Text>
                      {popular ? (
                        <View style={{ backgroundColor: '#0B2E9E', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, marginLeft: 8 }}>
                          <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 9.5 }}>POPULAIRE</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontFamily: F.displayHeavy, fontSize: 17, color: on ? '#E8590C' : NAVY, marginTop: 2 }}>{gnf(p.price_gnf)}</Text>
                  </View>
                  <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? '#FF8A1F' : '#B8C2DA', alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FF8A1F' : '#fff' }}>
                    {on ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
                  </View>
                </Pressable>
              </FadeIn>
            );
          })}
          <View style={[styles.row, { gap: 8, justifyContent: 'center' }]}>
            <Ionicons name="lock-closed" size={13} color="#12A150" />
            <Text style={{ fontFamily: F.medium, fontSize: 12, color: INK2, textAlign: 'center', flexShrink: 1 }}>Carte, Wave, Orange Money ou MTN. Paiement sécurisé par GeniusPay.</Text>
          </View>
        </>
      )}
    </BrandScreen>
  );
}
