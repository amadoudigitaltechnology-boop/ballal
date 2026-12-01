import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { gnf, marketPhoto } from '@/lib/market';
import { useCurrency } from '@/lib/money';
import { cartCount, cartTotal, clearCart, setQty, useCart } from '@/lib/shop';
import { C, F, people } from '@/lib/theme';

/** Panier : articles, quantités, récapitulatif, puis commande (paiement à la livraison). */
export default function Cart() {
  useCurrency(); // re-rend quand la devise change
  const cart = useCart();
  const n = cartCount(cart);
  const total = cartTotal(cart);
  const sellers = new Set(cart.map((i) => i.sellerId)).size;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 16, height: 54 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.displayHeavy, fontSize: 20, color: C.text }}>Mon panier</Text>
          <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>{n ? `${n} article${n > 1 ? 's' : ''}${sellers > 1 ? ` · ${sellers} vendeurs` : ''}` : 'Aucun article pour le moment'}</Text>
        </View>
        {n ? (
          <Pressable
            hitSlop={10}
            onPress={() => Alert.alert('Vider le panier', 'Retirer tous les articles ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Vider', style: 'destructive', onPress: clearCart }])}
            style={[styles.row, { height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#FEF2F2' }]}>
            <Ionicons name="trash-outline" size={15} color={C.danger} />
            <Text style={{ marginLeft: 5, fontFamily: F.bold, fontSize: 12, color: C.danger }}>Vider</Text>
          </Pressable>
        ) : null}
      </View>

      {!n ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingBottom: 120 }}>
          <FadeIn style={{ alignItems: 'center', alignSelf: 'stretch' }}>
            <LinearGradient colors={['#FFF4EA', '#FFFFFF']} style={{ width: 230, height: 200, borderRadius: 115, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
              <Image source={people.bitiki_woman} style={{ width: 210, height: 184 }} contentFit="contain" contentPosition="bottom" />
            </LinearGradient>
            <Text style={{ fontFamily: F.displayHeavy, fontSize: 20, color: C.text, marginTop: 16 }}>Votre panier vous attend</Text>
            <Text style={[styles.muted, { textAlign: 'center', marginTop: 6, fontSize: 13.5 }]}>Découvrez les promos du jour et ajoutez vos articles préférés.</Text>
            <Pressy onPress={() => router.push('/market')} style={{ alignSelf: 'stretch', marginTop: 18 }}>
              <LinearGradient colors={['#FF9A3D', C.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.row, { height: 48, borderRadius: 24, justifyContent: 'center' }]}>
                <Ionicons name="storefront" size={18} color="#fff" />
                <Text style={{ marginLeft: 8, color: '#fff', fontFamily: F.bold, fontSize: 15 }}>Découvrir les articles</Text>
              </LinearGradient>
            </Pressy>
          </FadeIn>
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: 200 }} showsVerticalScrollIndicator={false}>
            {cart.map((i, idx) => {
              const url = marketPhoto(i.photo);
              return (
                <FadeIn key={i.id} index={idx}>
                  <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 10, borderWidth: 1, borderColor: C.border, flexDirection: 'row' }}>
                    <Pressable onPress={() => router.push(`/market/${i.id}`)} style={{ width: 88, height: 88, borderRadius: 14, backgroundColor: C.field, overflow: 'hidden' }}>
                      {url ? <Image source={url} cachePolicy="memory-disk" style={{ flex: 1 }} contentFit="cover" transition={200} /> : <Ionicons name="image-outline" size={26} color={C.muted} style={{ margin: 31 }} />}
                    </Pressable>
                    <View style={{ flex: 1, marginLeft: 12, justifyContent: 'space-between' }}>
                      <View style={[styles.row, { alignItems: 'flex-start' }]}>
                        <Text numberOfLines={2} style={{ flex: 1, fontFamily: F.bold, fontSize: 14, color: C.text, lineHeight: 19 }}>{i.title}</Text>
                        <Pressable onPress={() => setQty(i.id, 0)} hitSlop={10} style={{ marginLeft: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="close" size={15} color={C.muted} />
                        </Pressable>
                      </View>
                      <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>{gnf(i.priceGnf)} l’unité</Text>
                      <View style={styles.row}>
                        <View style={[styles.row, { borderWidth: 1.5, borderColor: C.border, borderRadius: 999, height: 32 }]}>
                          <Pressable onPress={() => setQty(i.id, i.qty - 1)} hitSlop={6} style={{ width: 32, height: 30, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name={i.qty > 1 ? 'remove' : 'trash-outline'} size={i.qty > 1 ? 17 : 15} color={i.qty > 1 ? C.text : C.danger} />
                          </Pressable>
                          <Text style={{ minWidth: 20, textAlign: 'center', fontFamily: F.heavy, fontSize: 14, color: C.text }}>{i.qty}</Text>
                          <Pressable onPress={() => setQty(i.id, i.qty + 1)} hitSlop={6} style={{ width: 32, height: 30, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="add" size={17} color={C.primary} />
                          </Pressable>
                        </View>
                        <Text style={{ flex: 1, textAlign: 'right', fontFamily: F.displayHeavy, fontSize: 16, color: C.text }}>{gnf(i.priceGnf * i.qty)}</Text>
                      </View>
                    </View>
                  </View>
                </FadeIn>
              );
            })}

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
                <Line label="Livraison" value="À convenir avec le vendeur" muted />
                <View style={{ height: 1, backgroundColor: C.border, marginVertical: 2 }} />
                <Line label="Total" value={gnf(total)} strong />
              </View>
            </FadeIn>
          </ScrollView>

          {/* Barre de commande */}
          <View
            style={{
              position: 'absolute',
              left: 12,
              right: 12,
              bottom: 92,
              backgroundColor: '#fff',
              borderRadius: 22,
              padding: 10,
              paddingLeft: 16,
              flexDirection: 'row',
              alignItems: 'center',
              shadowColor: '#0B1B3F',
              shadowOpacity: 0.12,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 11.5, color: C.muted }}>Total à payer</Text>
              <Text numberOfLines={1} style={{ fontFamily: F.displayHeavy, fontSize: 19, color: C.text }}>{gnf(total)}</Text>
            </View>
            <Pressy onPress={() => router.push('/checkout')}>
              <LinearGradient colors={['#FF9A3D', C.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.row, { height: 46, paddingHorizontal: 20, borderRadius: 23 }]}>
                <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 15 }}>Commander</Text>
                <Ionicons name="arrow-forward" size={17} color="#fff" style={{ marginLeft: 6 }} />
              </LinearGradient>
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
