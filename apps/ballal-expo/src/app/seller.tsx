import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, FadeIn, Pressy, styles } from '@/components/ui';
import { VerifyBanner } from '@/components/VerifyBanner';
import { gnf } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F, brandGradient } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

/** Espace vendeur : ma boutique, statistiques, ajout de produits, commandes reçues. */
export default function Seller() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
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

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 6, paddingHorizontal: 14, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={styles.row}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={26} color="#fff" />
          </Pressable>
          <Text style={{ flex: 1, marginLeft: 4, color: '#fff', fontFamily: F.displayHeavy, fontSize: 20 }}>Espace vendeur</Text>
        </View>
        <View style={[styles.row, { marginTop: 14, marginHorizontal: 6 }]}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="storefront" size={28} color="#fff" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text numberOfLines={1} style={{ color: '#fff', fontFamily: F.display, fontSize: 17 }}>{profile?.fullName || 'Ma boutique'}</Text>
            <View style={[styles.row, { marginTop: 4 }]}>
              <Ionicons name={verified ? 'checkmark-circle' : 'alert-circle-outline'} size={15} color={verified ? '#4ADE80' : 'rgba(255,255,255,0.8)'} />
              <Text style={{ marginLeft: 5, color: 'rgba(255,255,255,0.9)', fontFamily: F.semibold, fontSize: 12.5 }}>{verified ? 'Boutique vérifiée' : 'Boutique non vérifiée'}</Text>
            </View>
          </View>
        </View>
      </LinearGradient>

      <VerifyBanner only="seller" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
        <FadeIn style={{ flexDirection: 'row', gap: 10 }}>
          {[
            { n: stats.products, l: 'Produits' },
            { n: stats.orders, l: 'Commandes' },
            { n: stats.views, l: 'Vues' },
          ].map((s) => (
            <View key={s.l} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: C.border }}>
              <Text style={{ fontFamily: F.displayHeavy, fontSize: 22, color: C.text }}>{s.n >= 1000 ? `${(s.n / 1000).toFixed(1)}k` : s.n}</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>{s.l}</Text>
            </View>
          ))}
        </FadeIn>
        <FadeIn index={1}>
          <View style={[styles.row, { backgroundColor: '#ECFDF3', borderRadius: 18, padding: 14 }]}>
            <Ionicons name="wallet-outline" size={22} color={C.success} />
            <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, color: C.text }}>Ventes livrées</Text>
            <Text style={{ fontFamily: F.displayHeavy, fontSize: 16, color: C.success }}>{gnf(stats.revenue)}</Text>
          </View>
        </FadeIn>
        <Button label="Ajouter un produit" icon="add-circle" variant="accent" onPress={() => router.push('/market/new')} />
        <FadeIn index={2} style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
          {rows.map((r, i) => (
            <Pressy key={r.label} onPress={() => router.push(r.href)} style={[styles.row, { padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }]}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: '#EEF3FF', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={r.icon} size={20} color={C.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>{r.label}</Text>
                {r.sub ? <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text> : null}
              </View>
              {r.badge ? (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginRight: 6 }}>
                  <Text style={{ color: '#fff', fontFamily: F.heavy, fontSize: 11 }}>{r.badge}</Text>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressy>
          ))}
        </FadeIn>
      </ScrollView>
    </View>
  );
}
