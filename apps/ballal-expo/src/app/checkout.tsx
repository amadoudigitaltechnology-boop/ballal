import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, Input, styles } from '@/components/ui';
import { gnf } from '@/lib/market';
import { useSession } from '@/lib/session';
import { cartCount, cartTotal, checkPromo, clearCart, placeOrder, useCart } from '@/lib/shop';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

const ERRORS: Record<string, string> = {
  listing_unavailable: 'Un article n’est plus disponible. Retirez-le du panier puis réessayez.',
  own_listing: 'Vous ne pouvez pas commander votre propre article.',
  bad_phone: 'Numéro de téléphone invalide.',
  bad_address: 'Indiquez une adresse de livraison plus précise.',
  rate_limited: 'Trop de commandes en peu de temps. Réessayez plus tard.',
};

/** Validation de la commande : adresse, téléphone, mode de paiement (à la livraison). */
export default function Checkout() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { session } = useSession();
  const [address, setAddress] = useState('');
  const [locating, setLocating] = useState(false);
  const [code, setCode] = useState('');
  const [promo, setPromo] = useState<{ seller_id: string; percent: number; code: string } | null>(null);
  const discount = promo ? Math.floor(cart.filter((i) => i.sellerId === promo.seller_id).reduce((t, i) => t + i.priceGnf * i.qty, 0) * promo.percent / 100) : 0;
  const applyCode = async () => {
    const p = await checkPromo(code, [...new Set(cart.map((i) => i.sellerId))]);
    if (!p) return Alert.alert('Code promo', 'Ce code n’est pas valable pour les articles de votre panier.');
    setPromo(p);
  };
  // Position GPS → adresse (quartier, ville) remplie automatiquement ; modifiable ensuite.
  const locate = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return Alert.alert('Localisation', 'Autorisez la localisation pour remplir votre adresse automatiquement.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [g] = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      const parts = [g?.street && g?.streetNumber ? `${g.streetNumber} ${g.street}` : g?.street, g?.district ?? g?.subregion, g?.city].filter(Boolean);
      if (parts.length) setAddress([...new Set(parts)].join(', '));
      else Alert.alert('Localisation', 'Adresse introuvable ici : écrivez votre quartier et un repère.');
    } catch {
      Alert.alert('Localisation', 'Position indisponible. Activez le GPS puis réessayez.');
    } finally {
      setLocating(false);
    }
  };
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!session) return;
    // Adresse préremplie avec le quartier et la ville du profil.
    supabase
      .from('profiles')
      .select('city, district')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.district) setAddress((a) => a || `${data.district}${data.city ? `, ${data.city}` : ''}`);
      });
  }, [session]);
  const sellers = new Set(cart.map((i) => i.sellerId)).size;

  const submit = async () => {
    if (!cart.length) return;
    if (address.trim().length < 3) return Alert.alert('Bitiki', 'Indiquez votre adresse de livraison (quartier, repère).');
    if (!/^\+?[0-9 ]{8,20}$/.test(phone.trim())) return Alert.alert('Bitiki', 'Indiquez un numéro de téléphone valide pour la livraison.');
    setBusy(true);
    try {
      const variants = cart.filter((i) => i.variant).map((i) => `${i.title} : ${i.variant}`).join(' · ');
      await placeOrder(cart, address.trim(), phone.trim(), [variants, note.trim()].filter(Boolean).join(' — ').slice(0, 500), promo?.code);
      clearCart();
      Alert.alert(
        'Commande envoyée',
        sellers > 1 ? `Vos commandes ont été envoyées à ${sellers} vendeurs. Ils vont vous contacter pour la livraison.` : 'Votre commande a été envoyée au vendeur. Il va vous contacter pour la livraison.',
      );
      router.replace('/orders');
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '';
      const key = Object.keys(ERRORS).find((k) => m.includes(k));
      Alert.alert('Bitiki', key ? ERRORS[key] : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <View style={[styles.row, { paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <Text style={[styles.h2, { marginLeft: 4 }]}>Finaliser la commande</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <FadeIn>
          <Card style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15.5, color: C.text }}>Livraison</Text>
            <Pressable onPress={locate} disabled={locating} style={[styles.row, { alignSelf: 'flex-start', backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 12, height: 34 }]}>
              {locating ? <ActivityIndicator size="small" color={C.primary} /> : <Ionicons name="navigate" size={15} color={C.primary} />}
              <Text style={{ marginLeft: 6, fontFamily: F.bold, fontSize: 12.5, color: C.primary }}>Utiliser ma position</Text>
            </Pressable>
            <Input label="Adresse de livraison" icon="location-outline" placeholder="Quartier, rue, repère (ex. Kipé, près de la pharmacie)" value={address} onChangeText={setAddress} maxLength={300} multiline />
            <Input label="Téléphone" hint="Le vendeur vous appelle pour la livraison." icon="call-outline" placeholder="Ex. 620 00 00 00" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} />
            <Input label="Note pour le vendeur" hint="Facultatif" icon="create-outline" placeholder="Ex. livrer après 17 h" value={note} onChangeText={setNote} maxLength={500} />
          </Card>
        </FadeIn>
        <FadeIn index={1}>
          <Card style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15.5, color: C.text }}>Paiement</Text>
            <View style={[styles.row, { borderWidth: 2, borderColor: C.accent, borderRadius: 16, padding: 12, backgroundColor: '#F5F8FF' }]}>
              <Ionicons name="radio-button-on" size={22} color={C.accent} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>Paiement à la livraison</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>Vous payez en espèces ou par mobile money à la réception.</Text>
              </View>
              <Ionicons name="cash-outline" size={22} color={C.accent} />
            </View>
            <View style={[styles.row, { borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 12, opacity: 0.55 }]}>
              <Ionicons name="radio-button-off" size={22} color={C.muted} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>Paiement en ligne</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>Bientôt disponible</Text>
              </View>
              <Ionicons name="card-outline" size={22} color={C.muted} />
            </View>
          </Card>
        </FadeIn>
        <FadeIn index={2}>
          <Card style={{ padding: 16, gap: 8 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15.5, color: C.text }}>Récapitulatif</Text>
            {cart.map((i) => (
              <View key={i.id} style={styles.row}>
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medium, fontSize: 13.5, color: C.text }}>
                  {i.qty} × {i.title}{i.variant ? ` (${i.variant})` : ""}
                </Text>
                <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{gnf(i.priceGnf * i.qty)}</Text>
              </View>
            ))}
            <View style={[styles.row, { gap: 8, marginTop: 6 }]}>
              <TextInput
                value={code}
                onChangeText={(t) => {
                  setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16));
                  setPromo(null);
                }}
                placeholder="Code promo"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                style={{ flex: 1, height: 40, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text }}
              />
              <Pressable onPress={applyCode} disabled={code.length < 3} style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center', backgroundColor: code.length >= 3 ? C.primary : '#CBD5E1' }}>
                <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 13 }}>Appliquer</Text>
              </Pressable>
            </View>
            {promo ? (
              <View style={styles.row}>
                <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 13.5, color: C.success }}>Code {promo.code} (-{promo.percent} %)</Text>
                <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.success }}>-{gnf(discount)}</Text>
              </View>
            ) : null}
            <View style={[styles.row, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, marginTop: 4 }]}>
              <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: C.text }}>Total ({cartCount(cart)} articles)</Text>
              <Text style={{ fontFamily: F.displayHeavy, fontSize: 18, color: C.accent }}>{gnf(cartTotal(cart) - discount)}</Text>
            </View>
            {sellers > 1 ? <Text style={[styles.muted, { fontSize: 12 }]}>Vos articles viennent de {sellers} vendeurs : une commande sera envoyée à chacun.</Text> : null}
          </Card>
        </FadeIn>
        <Button label="Confirmer la commande" icon="checkmark-circle" variant="accent" onPress={submit} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
