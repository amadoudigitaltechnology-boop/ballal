import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, FadeIn, styles } from '@/components/ui';
import { gnf, marketPhoto } from '@/lib/market';
import { cartCount, cartTotal, clearCart, setQty, useCart } from '@/lib/shop';
import { C, F } from '@/lib/theme';

/** Panier : quantités, total, puis commande (paiement à la livraison). */
export default function Cart() {
  const cart = useCart();
  const n = cartCount(cart);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 20, height: 56 }]}>
        <Text style={[styles.h1, { flex: 1, fontSize: 26 }]}>Mon panier</Text>
        {n ? (
          <Pressable
            hitSlop={10}
            onPress={() => Alert.alert('Vider le panier', 'Retirer tous les articles ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Vider', style: 'destructive', onPress: clearCart }])}>
            <Ionicons name="trash-outline" size={22} color={C.danger} />
          </Pressable>
        ) : null}
      </View>

      {!n ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, paddingBottom: 120 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#FFF1E6', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="cart-outline" size={46} color={C.accent} />
          </View>
          <Text style={[styles.h2, { marginTop: 14 }]}>Votre panier est vide</Text>
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>Parcourez le Marketplace et ajoutez vos articles préférés.</Text>
          <Button label="Découvrir les articles" icon="storefront" variant="accent" onPress={() => router.push('/market')} style={{ marginTop: 18, alignSelf: 'stretch' }} />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 230 }}>
            {cart.map((i, idx) => {
              const url = marketPhoto(i.photo);
              return (
                <FadeIn key={i.id} index={idx}>
                  <Card style={[styles.row, { padding: 12 }]} onPress={() => router.push(`/market/${i.id}`)}>
                    <View style={{ width: 78, height: 78, borderRadius: 16, backgroundColor: C.field, overflow: 'hidden' }}>
                      {url ? <Image source={url} style={{ flex: 1 }} contentFit="cover" /> : null}
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text numberOfLines={2} style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>{i.title}</Text>
                      <Text style={{ fontFamily: F.display, fontSize: 15.5, color: C.accent, marginTop: 3 }}>{gnf(i.priceGnf)}</Text>
                      <View style={[styles.row, { marginTop: 8 }]}>
                        <View style={[styles.row, { backgroundColor: C.field, borderRadius: 12 }]}>
                          <Pressable onPress={() => setQty(i.id, i.qty - 1)} hitSlop={6} style={{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="remove" size={18} color={C.text} />
                          </Pressable>
                          <Text style={{ minWidth: 22, textAlign: 'center', fontFamily: F.heavy, fontSize: 14 }}>{i.qty}</Text>
                          <Pressable onPress={() => setQty(i.id, i.qty + 1)} hitSlop={6} style={{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="add" size={18} color={C.text} />
                          </Pressable>
                        </View>
                        <View style={{ flex: 1 }} />
                        <Pressable onPress={() => setQty(i.id, 0)} hitSlop={10}>
                          <Ionicons name="trash-outline" size={20} color={C.danger} />
                        </Pressable>
                      </View>
                    </View>
                  </Card>
                </FadeIn>
              );
            })}
          </ScrollView>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 96, paddingHorizontal: 16, paddingTop: 12, backgroundColor: 'rgba(243,246,253,0.97)' }}>
            <View style={[styles.row, { marginBottom: 10 }]}>
              <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: C.text }}>
                Total ({n} article{n > 1 ? 's' : ''})
              </Text>
              <Text style={{ fontFamily: F.displayHeavy, fontSize: 19, color: C.text }}>{gnf(cartTotal(cart))}</Text>
            </View>
            <Button label="Passer la commande" icon="arrow-forward" variant="accent" onPress={() => router.push('/checkout')} />
            <View style={[styles.row, { alignSelf: 'center', marginTop: 8 }]}>
              <Ionicons name="shield-checkmark" size={14} color={C.success} />
              <Text style={{ marginLeft: 5, fontFamily: F.semibold, fontSize: 12, color: C.muted }}>Paiement à la livraison · vous payez à la réception</Text>
            </View>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}
