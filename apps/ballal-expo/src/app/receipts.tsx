import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { BrandScreen } from '@/components/brand';
import { Text } from '@/components/T';
import { FadeIn } from '@/components/ui';
import { gnf, marketPhoto } from '@/lib/market';
import { useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { myOrders, type Order } from '@/lib/shop';
import { C, F } from '@/lib/theme';

/** Mes reçus : achats et ventes livrés, avec totaux, comme un carnet de ventes. */
export default function Receipts() {
  useCurrency();
  const { session, profile } = useSession();
  const uid = session?.user.id;
  const isPro = !!profile?.roles.includes('professional');
  const [tab, setTab] = useState<'buyer' | 'seller'>(isPro ? 'seller' : 'buyer');
  const [list, setList] = useState<Order[] | null>(null);
  useEffect(() => {
    if (!uid) return;
    myOrders(uid, tab).then((o) => setList(o.filter((x) => x.receiptCode))).catch(() => setList([]));
  }, [uid, tab]);
  const total = (list ?? []).reduce((a, o) => a + o.totalGnf, 0);
  const month = new Date().toISOString().slice(0, 7);
  const monthTotal = (list ?? []).filter((o) => (o.receiptAt ?? '').startsWith(month)).reduce((a, o) => a + o.totalGnf, 0);

  return (
    <BrandScreen title="Mes reçus" subtitle="Créés automatiquement à chaque livraison" right={<Pressable onPress={() => router.push('/scan')} hitSlop={8}><Ionicons name="qr-code-outline" size={24} color={C.text} /></Pressable>} scroll={false}>
      <View style={{ flexDirection: 'row', backgroundColor: '#fff' }}>
        {(
          [
            ['buyer', 'Mes achats'],
            ['seller', 'Mes ventes'],
          ] as const
        ).map(([k, l]) => (
          <Pressable key={k} onPress={() => { if (k !== tab) { setList(null); setTab(k); } }} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
            <Text style={{ fontFamily: tab === k ? F.bold : F.body, fontSize: 15, color: tab === k ? C.text : C.muted }}>{l}</Text>
            {tab === k ? <View style={{ position: 'absolute', bottom: 0, width: 30, height: 3, borderRadius: 2, backgroundColor: C.primary }} /> : null}
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ padding: 10, gap: 8, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              [tab === 'seller' ? 'Ventes' : 'Achats', String(list?.length ?? '…')],
              ['Total', gnf(total)],
              ['Ce mois', gnf(monthTotal)],
            ] as const
          ).map(([k, v]) => (
            <View key={k} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
              <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{k}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.heavy, fontSize: 16, color: C.text, marginTop: 2 }}>{v}</Text>
            </View>
          ))}
        </View>
        {list === null ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
        ) : list.length ? (
          list.map((o, i) => (
            <FadeIn key={o.id} index={i}>
              <Pressable onPress={() => router.push(`/receipt/${o.id}`)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 10, gap: 10 }}>
                <View style={{ width: 50, height: 50, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F2F2F2' }}>
                  {o.items[0]?.photo ? <Image source={marketPhoto(o.items[0].photo)} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>{o.items[0]?.title ?? `Commande ${o.code}`}{o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>N° {o.receiptCode} · {new Date(o.receiptAt ?? o.createdAt).toLocaleDateString('fr-FR')}</Text>
                </View>
                <Text style={{ fontFamily: F.heavy, fontSize: 14.5, color: C.text }}>{gnf(o.totalGnf)}</Text>
                <Ionicons name="chevron-forward" size={16} color={C.text} />
              </Pressable>
            </FadeIn>
          ))
        ) : (
          <View style={{ alignItems: 'center', padding: 30 }}>
            <Ionicons name="receipt-outline" size={46} color="#C4C4C4" />
            <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text, marginTop: 8, textAlign: 'center' }}>Aucun reçu pour l’instant.{'\n'}Il apparaît ici dès qu’une commande est livrée.</Text>
          </View>
        )}
      </ScrollView>
    </BrandScreen>
  );
}
