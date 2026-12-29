import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/T';
import { code39, qrMatrix, receiptLink } from '@/lib/codes';
import { gnf, marketPhoto } from '@/lib/market';
import { getOrder, type Order } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C, F, logo } from '@/lib/theme';

const PAY: Record<string, string> = { cod: 'Espèces à la livraison', cash: 'Espèces à la livraison', mobile_money: 'Mobile money', card: 'Carte bancaire' };

/** Reçu Bitiki d'une commande livrée : logo, détails, QR code et code-barres vérifiables. */
export default function Receipt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [names, setNames] = useState<{ buyer: string; seller: string }>({ buyer: '', seller: '' });
  useEffect(() => {
    getOrder(id)
      .then(async (x) => {
        setO(x);
        if (!x) return;
        const { data } = await supabase.from('profiles').select('id, full_name').in('id', [x.buyerId, x.sellerId]);
        const n = (u: string) => (data ?? []).find((p) => p.id === u)?.full_name ?? '';
        setNames({ buyer: n(x.buyerId), seller: n(x.sellerId) });
      })
      .catch(() => setO(null));
  }, [id]);

  if (o === undefined) return <ActivityIndicator color={C.primary} style={{ marginTop: 80 }} />;
  if (!o || !o.receiptCode)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
        <Ionicons name="receipt-outline" size={46} color="#C4C4C4" />
        <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.text, marginTop: 10, textAlign: 'center' }}>Le reçu sera créé automatiquement dès que la commande sera livrée.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ fontFamily: F.bold, color: C.primary }}>Retour</Text>
        </Pressable>
      </View>
    );

  const rc = o.receiptCode;
  const sub = o.items.reduce((a, i) => a + i.unitPriceGnf * i.quantity, 0);
  const date = new Date(o.receiptAt ?? o.createdAt);
  const qr = qrMatrix(receiptLink(rc));
  const bars = code39(rc);
  const share = () =>
    Share.share({
      message: `Reçu Bitiki n° ${rc}\nCommande ${o.code} · ${date.toLocaleDateString('fr-FR')}\n${o.items.map((i) => `${i.quantity} × ${i.title}`).join('\n')}\nTotal payé : ${gnf(o.totalGnf)}\nVérifier : ${receiptLink(rc)}\n\nBitiki Marketplace · Powered by Amadou Technology`,
    }).catch(() => undefined);
  return (
    <View style={{ flex: 1, backgroundColor: '#F5F5F5' }}>
      <View style={{ paddingTop: insets.top, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', height: insets.top + 52, paddingHorizontal: 6 }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/receipts'))} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-back" size={24} color={C.text} />
        </Pressable>
        <Text style={{ flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 17, color: C.text }}>Reçu</Text>
        <Pressable onPress={share} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Partager le reçu">
          <Ionicons name="share-social-outline" size={23} color={C.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 30 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, paddingBottom: 8 }}>
            <Image source={logo} tintColor={C.primary} style={{ height: 32, width: 67 }} contentFit="contain" />
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#E9F9EF', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Ionicons name="checkmark" size={14} color={C.green} />
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.green, marginLeft: 3 }}>Livré</Text>
            </View>
          </View>
          <View style={{ paddingHorizontal: 18 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 20, color: C.text }}>Reçu de commande</Text>
            <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#757575' }}>
              N° {o.receiptCode} · {date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}, {date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
          <Cut />
          <Line k="Commande" v={o.code} />
          <Line k="Client" v={names.buyer || '—'} />
          <Line k="Vendeur" v={names.seller || '—'} />
          <Line k="Livré à" v={o.address || '—'} />
          <Line k="Commandée le" v={new Date(o.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} />
          <Line k="Livrée le" v={date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} />
          <Line k="Délai de livraison" v={delay(new Date(o.createdAt), date)} />
          <Cut />
          {o.items.map((i, k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, marginBottom: 8, gap: 10 }}>
              <View style={{ width: 48, height: 48, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F2F2F2' }}>
                {i.photo ? <Image source={marketPhoto(i.photo)} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>{i.title}</Text>
                <Text style={{ fontFamily: F.body, fontSize: 12, color: '#757575' }}>Qté {i.quantity} × {gnf(i.unitPriceGnf)}</Text>
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{gnf(i.unitPriceGnf * i.quantity)}</Text>
            </View>
          ))}
          <Cut />
          <Line k="Sous-total" v={gnf(sub)} />
          {o.deliveryFeeGnf ? <Line k="Livraison" v={gnf(o.deliveryFeeGnf)} /> : null}
          {o.discountGnf ? <Line k={`Réduction${o.promoCode ? ` (${o.promoCode})` : ''}`} v={`– ${gnf(o.discountGnf)}`} /> : null}
          <Line k="Total payé" v={gnf(o.totalGnf)} strong />
          <Line k="Paiement" v={PAY[o.paymentMethod ?? ''] ?? 'Espèces à la livraison'} />
          <Cut />
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 14 }}>
            <View style={{ padding: 4, backgroundColor: '#fff' }}>
              {qr.map((row, y) => (
                <View key={y} style={{ flexDirection: 'row' }}>
                  {row.map((on, x) => (
                    <View key={x} style={{ width: 3, height: 3, backgroundColor: on ? '#000' : '#fff' }} />
                  ))}
                </View>
              ))}
            </View>
            <Text style={{ flex: 1, fontFamily: F.body, fontSize: 12.5, color: '#757575', lineHeight: 18 }}>Scannez ce code dans Bitiki (Compte, puis Vérifier un reçu) pour confirmer que ce reçu est authentique.</Text>
          </View>
          <View style={{ alignItems: 'center', marginTop: 14, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', height: 46 }}>
              {bars.map(([w, black], k) => (
                <View key={k} style={{ width: w * 1.2, backgroundColor: black ? '#000' : '#fff' }} />
              ))}
            </View>
            <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.text, letterSpacing: 3, marginTop: 3 }}>{o.receiptCode}</Text>
          </View>
          <View style={{ backgroundColor: '#191919', paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#fff' }}>Bitiki Marketplace · Conakry, Guinée</Text>
            <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#fff' }}>
              Powered by <Text style={{ fontFamily: F.bold, color: '#fff' }}>Amadou Technology</Text>
            </Text>
          </View>
        </View>
        <Pressable onPress={share} style={{ marginTop: 14, height: 46, borderRadius: 23, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Ionicons name="logo-whatsapp" size={19} color="#fff" />
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff' }}>Partager le reçu</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 18, paddingVertical: 4 }}>
      <Text style={{ flex: 1, fontFamily: strong ? F.bold : F.body, fontSize: 13.5, color: strong ? C.text : '#757575' }}>{k}</Text>
      <Text style={{ fontFamily: strong ? F.heavy : F.body, fontSize: strong ? 17 : 13.5, color: strong ? C.primary : C.text, textAlign: 'right', flexShrink: 1 }}>{v}</Text>
    </View>
  );
}
function Cut() {
  return <View style={{ borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#E5E5E5', marginVertical: 12 }} />;
}

function delay(a: Date, b: Date) {
  const m = Math.max(1, Math.round((b.getTime() - a.getTime()) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} jours`;
}
