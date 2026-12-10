import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/T';
import { BLUE, BrandScreen, INK2, LINE, NAVY, Pastille, PillButton, SectionTitle, SOFT, SoftCard } from '@/components/brand';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { CountUp, StatCard, Tilt3D } from '@/components/Stats';
import { VerifyBanner } from '@/components/VerifyBanner';
import { gnf } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

/** Espace vendeur : ma boutique, statistiques, ajout de produits, commandes reçues. */
export default function Seller() {
  useCurrency(); // re-rend quand la devise change
  const { session, profile } = useSession();
  const [stats, setStats] = useState({ products: 0, orders: 0, pending: 0, views: 0, revenue: 0 });
  const [verified, setVerified] = useState(false);

  useFocusEffect(
    useCallback(() => {
      sellerStats().then(setStats).catch(() => undefined);
      if (session)
        supabase
          .from('professional_profiles')
          .select('identity_verified, company_verified')
          .eq('user_id', session.user.id)
          .maybeSingle()
          .then(({ data }) => setVerified(!!(data?.identity_verified || data?.company_verified)));
    }, [session]),
  );

  const rows: { icon: keyof typeof Ionicons.glyphMap; label: string; sub?: string; href: Href; badge?: number }[] = [
    { icon: 'cube-outline', label: 'Mes produits', sub: 'Modifier, marquer vendu, booster', href: { pathname: '/market', params: { mine: '1' } } },
    { icon: 'receipt-outline', label: 'Commandes reçues', sub: 'Confirmer et livrer', href: { pathname: '/orders', params: { role: 'seller' } }, badge: stats.pending },
    { icon: 'shield-checkmark-outline', label: verified ? 'Boutique vérifiée' : 'Faire vérifier ma boutique', sub: verified ? 'Badge actif' : 'Inspirez confiance aux acheteurs', href: '/verification' },
    { icon: 'rocket-outline', label: 'Sponsoriser ma boutique', sub: 'Apparaître en premier', href: '/boost' },
    { icon: 'pricetag-outline', label: 'Codes promo', sub: 'Ex. TABASKI10 : -10 %', href: '/promos' },
    { icon: 'storefront-outline', label: 'Voir ma boutique', sub: 'Comme la voient les clients', href: `/shop/${session?.user.id ?? ''}` as Href },
  ];

  const tiles: { icon: keyof typeof Ionicons.glyphMap; label: string; href: Href; tone: string; bg: string }[] = [
    { icon: 'cube', label: 'Produits', href: rows[0].href, tone: BLUE, bg: SOFT },
    { icon: 'receipt', label: 'Commandes', href: rows[1].href, tone: '#E8590C', bg: '#FFF1E6' },
    { icon: 'rocket', label: 'Sponsoriser', href: '/boost', tone: '#7C3AED', bg: '#F3EEFF' },
    { icon: 'pricetag', label: 'Promos', href: '/promos', tone: '#0B7A44', bg: '#E8F8EE' },
  ];

  return (
    <BrandScreen logo onBack={() => (router.canGoBack() ? router.back() : router.replace('/account'))} right={<Pressable onPress={() => router.push(`/shop/${session?.user.id ?? ''}` as Href)} hitSlop={8}><Pastille icon="eye-outline" size={44} bg="#fff" /></Pressable>}>
      {/* Carte identité boutique */}
      <Tilt3D index={0}>
        <LinearGradient colors={['#2F6BFF', '#0B2E9E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 18, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -40, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.08)' }} />
          <View style={{ position: 'absolute', right: 30, bottom: -60, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,154,61,0.25)' }} />
          <View style={styles.row}>
            <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="storefront" size={26} color={BLUE} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: F.semibold, fontSize: 12.5 }}>Espace vendeur</Text>
              <Text numberOfLines={1} style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 19 }}>{profile?.fullName || 'Ma boutique'}</Text>
            </View>
            <View style={[styles.row, { backgroundColor: verified ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }]}>
              <Ionicons name={verified ? 'checkmark-circle' : 'time-outline'} size={14} color={verified ? '#4ADE80' : '#fff'} />
              <Text style={{ marginLeft: 4, color: '#fff', fontFamily: F.bold, fontSize: 11.5 }}>{verified ? 'Vérifiée' : 'Non vérifiée'}</Text>
            </View>
          </View>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: F.semibold, fontSize: 12.5, marginTop: 18 }}>Ventes livrées</Text>
          <CountUp value={stats.revenue} format={gnf} style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 30, letterSpacing: -0.5 }} />
          {stats.pending ? (
            <Pressable onPress={() => router.push(rows[1].href)} style={[styles.row, { marginTop: 12, alignSelf: 'flex-start', backgroundColor: '#FF9A3D', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }]}>
              <Ionicons name="notifications" size={14} color="#fff" />
              <Text style={{ marginLeft: 6, color: '#fff', fontFamily: F.bold, fontSize: 12.5 }}>{stats.pending} commande(s) à confirmer</Text>
            </Pressable>
          ) : null}
        </LinearGradient>
      </Tilt3D>

      <VerifyBanner only="seller" />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatCard icon="cube-outline" label="Produits" value={stats.products} tone="blue" index={1} />
        <StatCard icon="receipt-outline" label="Commandes" value={stats.orders} tone="orange" index={2} />
        <StatCard icon="eye-outline" label="Vues" value={stats.views} tone="violet" index={3} />
      </View>

      <PillButton label="Ajouter un produit" icon="add-circle" tone="orange" onPress={() => router.push('/market/new')} />

      <SectionTitle>Accès rapide</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {tiles.map((t, i) => (
          <FadeIn key={t.label} index={i} style={{ flex: 1 }}>
            <Pressy onPress={() => router.push(t.href)} style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: LINE, paddingVertical: 14, alignItems: 'center', gap: 8 }}>
              <Pastille icon={t.icon} size={44} color={t.tone} bg={t.bg} />
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 12, color: NAVY }}>{t.label}</Text>
            </Pressy>
          </FadeIn>
        ))}
      </View>

      <SectionTitle>Gérer ma boutique</SectionTitle>
      <SoftCard style={{ padding: 0, overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <Pressy key={r.label} onPress={() => router.push(r.href)} style={[styles.row, { padding: 15, borderTopWidth: i ? 1 : 0, borderTopColor: LINE }]}>
            <Pastille icon={r.icon} size={42} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: NAVY }}>{r.label}</Text>
              {r.sub ? <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: INK2, marginTop: 1 }}>{r.sub}</Text> : null}
            </View>
            {r.badge ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: '#E8590C', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginRight: 6 }}>
                <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 11 }}>{r.badge}</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color="#9AA6C4" />
          </Pressy>
        ))}
      </SoftCard>
    </BrandScreen>
  );
}
