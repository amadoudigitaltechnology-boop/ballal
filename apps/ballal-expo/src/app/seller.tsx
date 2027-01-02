import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from '@/components/Flat';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, Share, TextInput, View } from 'react-native';
import { Text } from '@/components/T';
import { BLUE, BrandScreen, INK2, LINE, NAVY, Pastille, PillButton, SectionTitle, SoftCard } from '@/components/brand';

import { Pressy, styles } from '@/components/ui';
import { CountUp, StatCard, Tilt3D } from '@/components/Stats';
import { VerifyBanner } from '@/components/VerifyBanner';
import { ShopMap } from '@/components/ShopMap';
import { gnf } from '@/lib/market';
import { useSession } from '@/lib/session';
import { sellerStats } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

/** Espace vendeur : ma boutique, statistiques, ajout de produits, commandes reçues. */
export default function Seller({ inTab }: { inTab?: boolean } = {}) {
  useCurrency(); // re-rend quand la devise change
  const { session, profile } = useSession();
  const [stats, setStats] = useState({ products: 0, orders: 0, pending: 0, views: 0, revenue: 0 });
  const [verified, setVerified] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const [place, setPlace] = useState('');
  const [edit, setEdit] = useState<{ district: string; city: string } | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const saveAddress = async () => {
    if (!session || !edit) return;
    const district = edit.district.trim().slice(0, 80);
    const city = edit.city.trim().slice(0, 80);
    if (!city) return Alert.alert('Adresse', 'Indiquez au moins la ville.');
    const { error } = await supabase.from('profiles').update({ district: district || null, city }).eq('id', session.user.id);
    if (error) return Alert.alert('Bitiki', 'Enregistrement impossible. Réessayez.');
    setPlace([district, city, country].filter(Boolean).join(', '));
    setEdit(null);
  };

  useFocusEffect(
    useCallback(() => {
      sellerStats().then(setStats).catch(() => undefined);
      if (session)
        supabase
          .from('professional_profiles')
          .select('identity_verified, company_verified, logo_path')
          .eq('user_id', session.user.id)
          .maybeSingle()
          .then(({ data }) => {
            setVerified(!!(data?.identity_verified || data?.company_verified));
            setIncomplete(!data?.logo_path);
          });
      if (session)
        supabase
          .from('profiles')
          .select('district, city, country_code')
          .eq('id', session.user.id)
          .maybeSingle()
          .then(({ data }) => {
            setCountry((data?.country_code as string | null) ?? null);
            setPlace([data?.district, data?.city, data?.country_code].filter(Boolean).join(', '));
          });
    }, [session]),
  );

  const rows: { icon: keyof typeof Ionicons.glyphMap; label: string; sub?: string; href: Href; badge?: number }[] = [
    { icon: 'stats-chart-outline', label: 'Mes publications', sub: 'Vues, messages, commandes, sponsorisation', href: '/my-listings' },
    { icon: 'cube-outline', label: 'Mes produits', sub: 'Modifier, marquer vendu, booster', href: { pathname: '/market', params: { mine: '1' } } },
    { icon: 'receipt-outline', label: 'Commandes reçues', sub: 'Confirmer et livrer', href: { pathname: '/orders', params: { role: 'seller' } }, badge: stats.pending },
    { icon: 'shield-checkmark-outline', label: verified ? 'Boutique vérifiée' : 'Faire vérifier ma boutique', sub: verified ? 'Badge actif' : 'Badge vérifié sur votre boutique', href: '/verification' },
    { icon: 'rocket-outline', label: 'Sponsoriser ma boutique', sub: 'Apparaître en premier', href: '/boost' },
    { icon: 'pricetag-outline', label: 'Codes promo', sub: 'Ex. TABASKI10 : -10 %', href: '/promos' },
    { icon: 'receipt-outline', label: 'Ventes et reçus', sub: 'Carnet des ventes livrées', href: '/receipts' },
    { icon: 'storefront-outline', label: 'Voir ma boutique', sub: 'Comme la voient les clients', href: `/shop/${session?.user.id ?? ''}` as Href },
  ];

  return (
    <BrandScreen logo noBack={inTab} onBack={() => (router.canGoBack() ? router.back() : router.replace('/account'))} right={<Pressable onPress={() => router.push(`/shop/${session?.user.id ?? ''}` as Href)} hitSlop={8}><Pastille icon="eye-outline" size={44} bg="#fff" /></Pressable>}>
      {/* Carte identité boutique */}
      <Tilt3D index={0}>
        <LinearGradient colors={['#E8213B']} style={{ borderRadius: 20, padding: 18, overflow: 'hidden' }}>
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
            <Pressable onPress={() => router.push(rows[2].href)} style={[styles.row, { marginTop: 12, alignSelf: 'flex-start', backgroundColor: '#E8213B', borderRadius: 4, paddingHorizontal: 12, paddingVertical: 7 }]}>
              <Ionicons name="notifications" size={14} color="#fff" />
              <Text style={{ marginLeft: 6, color: '#fff', fontFamily: F.bold, fontSize: 12.5 }}>{stats.pending} commande(s) à confirmer</Text>
            </Pressable>
          ) : null}
        </LinearGradient>
      </Tilt3D>

      {!verified ? (
        <Pressable onPress={() => router.push('/verification')} style={{ backgroundColor: '#EEF6FF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#BFDBFE', gap: 6 }}>
          <View style={styles.row}>
            <Ionicons name="shield-checkmark" size={22} color="#1D9BF0" />
            <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.heavy, fontSize: 15, color: '#0F3D7A' }}>Faites vérifier votre boutique</Text>
            <Ionicons name="chevron-forward" size={18} color="#1D9BF0" />
          </View>
          {['Vous apparaissez en premier dans les recherches', 'Le badge bleu rassure les clients : plus de commandes', 'Vos articles sont mis en avant sur l’accueil'].map((t) => (
            <View key={t} style={styles.row}>
              <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
              <Text style={{ marginLeft: 6, fontFamily: F.medium, fontSize: 12.5, color: '#0F3D7A' }}>{t}</Text>
            </View>
          ))}
          <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: '#1D9BF0', marginTop: 2 }}>Complétez vos informations et envoyez votre pièce d’identité →</Text>
        </Pressable>
      ) : null}

      {incomplete ? (
        <Pressable onPress={() => router.push('/pro-edit')} style={[styles.row, { backgroundColor: '#FFF1F2', borderRadius: 6, padding: 12, borderWidth: 1, borderColor: '#C7D7FE' }]}>
          <Ionicons name="create-outline" size={18} color="#B8001F" />
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: '#B8001F' }}>Complétez votre boutique</Text>
            <Text style={{ fontFamily: F.body, fontSize: 12, color: '#B8001F' }}>Logo, description et contacts</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color="#B8001F" />
        </Pressable>
      ) : null}

      <VerifyBanner only="seller" />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatCard icon="cube-outline" label="Produits" value={stats.products} tone="blue" index={1} />
        <StatCard icon="receipt-outline" label="Commandes" value={stats.orders} tone="orange" index={2} />
        <StatCard icon="eye-outline" label="Vues" value={stats.views} tone="violet" index={3} />
      </View>

      {place ? (
        <ShopMap place={place} title="Ma boutique sur la carte" onEdit={() => { const parts = place.split(', ').filter((x) => x !== country); setEdit({ district: parts.length > 1 ? parts[0] : '', city: parts[parts.length - 1] ?? '' }); }} />
      ) : (
        <Pressy onPress={() => setEdit({ district: '', city: '' })} style={[styles.row, { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: LINE }]}>
          <Ionicons name="location-outline" size={20} color="#E8213B" />
          <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 14, color: NAVY }}>Ajouter l’adresse de ma boutique</Text>
          <Ionicons name="chevron-forward" size={18} color="#9AA6C4" />
        </Pressy>
      )}
      <Modal visible={!!edit} transparent animationType="fade" onRequestClose={() => setEdit(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 10 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 17, color: NAVY }}>Adresse de la boutique</Text>
            <TextInput value={edit?.district ?? ''} onChangeText={(v) => setEdit((e) => (e ? { ...e, district: v } : e))} placeholder="Quartier (ex. Kipé)" maxLength={80} style={{ height: 46, borderRadius: 10, backgroundColor: '#F5F5F5', paddingHorizontal: 12, fontFamily: F.medium, fontSize: 15 }} />
            <TextInput value={edit?.city ?? ''} onChangeText={(v) => setEdit((e) => (e ? { ...e, city: v } : e))} placeholder="Ville (ex. Conakry)" maxLength={80} style={{ height: 46, borderRadius: 10, backgroundColor: '#F5F5F5', paddingHorizontal: 12, fontFamily: F.medium, fontSize: 15 }} />
            <View style={[styles.row, { gap: 10, marginTop: 4 }]}>
              <Pressable onPress={() => setEdit(null)} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: NAVY }}>Annuler</Text>
              </Pressable>
              <Pressable onPress={saveAddress} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: '#E8213B', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>Enregistrer</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Pressy onPress={() => Share.share({ message: `Découvrez ma boutique ${profile?.fullName ?? ''} sur Bitiki : https://bitiki.app/shop/${session?.user.id ?? ''}` }).catch(() => undefined)} style={[styles.row, { justifyContent: 'center', gap: 8, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#E8213B', backgroundColor: '#fff' }]}>
        <Ionicons name="share-social-outline" size={18} color="#E8213B" />
        <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#E8213B' }}>Partager ma boutique</Text>
      </Pressy>

      <PillButton label="Ajouter un produit" icon="add-circle" tone="orange" onPress={() => router.push('/market/new')} />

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
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: '#E8213B', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginRight: 6 }}>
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
