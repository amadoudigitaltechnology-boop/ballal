import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Animated, Easing, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { gnf, marketPhoto } from '@/lib/market';
import { useCurrency } from '@/lib/money';
import { cartCount, cartTotal, clearCart, setQty, useCart } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

/** Panier : articles, quantités, récapitulatif, puis commande (paiement à la livraison). */
export default function Cart() {
  const insets = useSafeAreaInsets();
  useCurrency(); // re-rend quand la devise change
  const cart = useCart();
  const n = cartCount(cart);
  const total = cartTotal(cart);
  const sellerKey = [...new Set(cart.map((i) => i.sellerId))].sort().join(',');
  const [shops, setShops] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = sellerKey ? sellerKey.split(',') : [];
    if (!ids.length) return;
    supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', ids)
      .then(({ data }) => setShops(Object.fromEntries(((data as { id: string; full_name: string | null }[]) ?? []).map((r) => [r.id, r.full_name || 'Boutique']))));
  }, [sellerKey]);
  // Articles regroupés par boutique, comme une vraie commande par vendeur.
  const groups = sellerKey ? sellerKey.split(',').map((sid) => ({ sid, items: cart.filter((i) => i.sellerId === sid) })) : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 14, height: 54, backgroundColor: '#fff', gap: 14 }]}>
        <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 20, color: C.text }}>Panier ({n})</Text>
        <View style={styles.row}>
          <Ionicons name="location-outline" size={20} color={C.text} />
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text, marginLeft: 2 }}>Guinée</Text>
        </View>
        <Pressable onPress={() => router.push('/favorites')} hitSlop={8} accessibilityLabel="Favoris">
          <Ionicons name="heart-outline" size={23} color={C.text} />
        </Pressable>
        <Pressable
          hitSlop={8}
          accessibilityLabel="Vider le panier"
          onPress={() => n && Alert.alert('Vider le panier', 'Retirer tous les articles ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Vider', style: 'destructive', onPress: clearCart }])}>
          <Ionicons name="trash-outline" size={22} color={C.text} />
        </Pressable>
      </View>

      {!n ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 130 }}>
          <FadeIn style={{ alignItems: 'center', backgroundColor: '#fff', paddingVertical: 26, paddingHorizontal: 24 }}>
            <Bounce />
            <Text style={{ fontFamily: F.bold, fontSize: 17, color: C.text, marginTop: 12 }}>Pas encore d’articles ?</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.muted, marginTop: 4 }}>Continuez votre shopping pour en trouver.</Text>
            <Pressy onPress={() => router.push('/market')} style={{ marginTop: 18, height: 44, paddingHorizontal: 34, borderRadius: 22, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 15 }}>Parcourir les articles</Text>
            </Pressy>
            <Pressy onPress={() => router.push('/favorites')} style={{ marginTop: 10, height: 40, paddingHorizontal: 26, borderRadius: 20, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.text, fontFamily: F.bold, fontSize: 14 }}>Mes favoris</Text>
            </Pressy>
          </FadeIn>
          <FadeIn index={1} style={{ backgroundColor: '#fff', marginTop: 8, padding: 14 }}>
            <View style={styles.row}>
              <Ionicons name="shield-checkmark-outline" size={21} color={C.text} />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 16, color: C.text }}>Sécurité et vie privée</Text>
            </View>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.muted, marginTop: 8 }}>Paiement à la livraison · Vendeurs vérifiés · Données protégées</Text>
            <View style={[styles.row, { gap: 8, marginTop: 12 }]}>
              {(['Orange Money', 'MTN MoMo', 'Espèces', 'Carte'] as const).map((m) => (
                <View key={m} style={{ flex: 1, height: 34, borderRadius: 4, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 11, color: m === 'Orange Money' ? '#FF6600' : m === 'MTN MoMo' ? '#C9A400' : C.text }}>{m}</Text>
                </View>
              ))}
            </View>
          </FadeIn>
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: 230 }} showsVerticalScrollIndicator={false}>
            {groups.map((g, gi) => (
              <FadeIn key={g.sid} index={gi}>
                <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                  <Pressable onPress={() => router.push(`/shop/${g.sid}`)} style={[styles.row, { paddingHorizontal: 12, height: 44, borderBottomWidth: 1, borderBottomColor: C.border }]}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="storefront" size={14} color={C.primary} />
                    </View>
                    <Text numberOfLines={1} style={{ flex: 1, marginLeft: 8, fontFamily: F.heavy, fontSize: 14.5, color: C.text }}>{shops[g.sid] ?? 'Boutique'}</Text>
                    <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.muted, marginRight: 2 }}>Voir la boutique</Text>
                    <Ionicons name="chevron-forward" size={15} color={C.muted} />
                  </Pressable>
                  {g.items.map((i, idx) => {
                    const url = marketPhoto(i.photo);
                    return (
                      <View key={i.id} style={{ padding: 10, flexDirection: 'row', borderTopWidth: idx ? 1 : 0, borderTopColor: C.border }}>
                        <Pressable onPress={() => router.push(`/market/${i.id}`)} style={{ width: 92, height: 92, borderRadius: 12, backgroundColor: C.field, overflow: 'hidden' }}>
                          {url ? <Image source={url} cachePolicy="memory-disk" style={{ flex: 1 }} contentFit="cover" transition={200} /> : <Ionicons name="image-outline" size={26} color={C.muted} style={{ margin: 33 }} />}
                        </Pressable>
                        <View style={{ flex: 1, marginLeft: 12, justifyContent: 'space-between' }}>
                          <View style={[styles.row, { alignItems: 'flex-start' }]}>
                            <Text numberOfLines={2} style={{ flex: 1, fontFamily: F.bold, fontSize: 14, color: C.text, lineHeight: 19 }}>
                              {i.title}
                              {i.variant ? <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>{`\n${i.variant}`}</Text> : null}
                            </Text>
                            <Pressable onPress={() => setQty(i.id, 0)} hitSlop={10} accessibilityLabel="Retirer" style={{ marginLeft: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center' }}>
                              <Ionicons name="trash-outline" size={14} color={C.muted} />
                            </Pressable>
                          </View>
                          <Text style={{ fontFamily: F.displayHeavy, fontSize: 17, color: C.primary }}>{gnf(i.priceGnf)}</Text>
                          <View style={styles.row}>
                            <View style={[styles.row, { backgroundColor: C.field, borderRadius: 999, height: 32 }]}>
                              <Pressable onPress={() => setQty(i.id, i.qty - 1)} hitSlop={6} style={{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name={i.qty > 1 ? 'remove' : 'trash-outline'} size={i.qty > 1 ? 17 : 15} color={i.qty > 1 ? C.text : C.danger} />
                              </Pressable>
                              <Text style={{ minWidth: 22, textAlign: 'center', fontFamily: F.heavy, fontSize: 14, color: C.text }}>{i.qty}</Text>
                              <Pressable onPress={() => setQty(i.id, i.qty + 1)} hitSlop={6} style={{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                                <Ionicons name="add" size={17} color={C.primary} />
                              </Pressable>
                            </View>
                            {i.qty > 1 ? <Text style={{ flex: 1, textAlign: 'right', fontFamily: F.semibold, fontSize: 12.5, color: C.muted }}>Total {gnf(i.priceGnf * i.qty)}</Text> : null}
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </FadeIn>
            ))}

            {/* Garanties */}
            <FadeIn index={cart.length} style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              {[
                { icon: 'cash-outline' as const, label: 'Paiement à la livraison' },
                { icon: 'chatbubbles-outline' as const, label: 'Contact direct vendeur' },
                { icon: 'navigate-outline' as const, label: 'Suivi de commande' },
              ].map((g) => (
                <View key={g.label} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', borderWidth: 1, borderColor: C.border }}>
                  <Ionicons name={g.icon} size={18} color={C.primary} />
                  <Text style={{ marginTop: 4, fontFamily: F.semibold, fontSize: 10.5, color: C.text, textAlign: 'center' }}>{g.label}</Text>
                </View>
              ))}
            </FadeIn>

            {/* Récapitulatif */}
            <FadeIn index={cart.length + 1}>
              <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border, gap: 8 }}>
                <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>Récapitulatif</Text>
                <Line label={`Sous-total (${n} article${n > 1 ? 's' : ''})`} value={gnf(total)} />
                <Line label="Livraison" value="Prix donné par le vendeur" muted />
                {groups.length > 1 ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{groups.length} boutiques : une commande sera envoyée à chaque vendeur.</Text> : null}
                <View style={{ height: 1, backgroundColor: C.border, marginVertical: 2 }} />
                <Line label="Total" value={gnf(total)} strong />
              </View>
            </FadeIn>
          </ScrollView>

          {/* Barre de commande */}
          <View style={[styles.row, { position: 'absolute', left: 10, right: 10, bottom: Math.max(insets.bottom, 8) + 66, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 0.5, borderColor: '#E5E5E5', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, elevation: 4 }]}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark" size={14} color="#fff" />
            </View>
            <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text, marginLeft: 6 }}>Tout</Text>
            <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', fontFamily: F.heavy, fontSize: 18, color: C.text, marginRight: 10 }}>{gnf(total)}</Text>
            <Pressy onPress={() => router.push('/checkout')} style={{ height: 44, paddingHorizontal: 22, borderRadius: 22, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 15 }}>Commander ({n})</Text>
            </Pressy>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={{ flex: 1, fontFamily: strong ? F.bold : F.medium, fontSize: strong ? 15 : 13.5, color: strong ? C.text : '#475569' }}>{label}</Text>
      <Text style={{ fontFamily: strong ? F.displayHeavy : F.semibold, fontSize: strong ? 18 : 13.5, color: muted ? C.muted : strong ? C.accent : C.text }}>{value}</Text>
    </View>
  );
}

/** Panier qui sautille sur l'écran vide. */
function Bounce() {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 450, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(500),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <Animated.View style={{ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-8deg'] }) }] }}>
      <Ionicons name="basket" size={78} color={C.primary} />
    </Animated.View>
  );
}
