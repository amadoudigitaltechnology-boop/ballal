import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';

import { Button, Card, FadeIn, ScreenHeader, styles } from '@/components/ui';
import { gnf } from '@/lib/market';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Courier = { full_name: string; phone: string; city: string; vehicle: string; active: boolean };
type Delivery = { id: string; delivery_address: string; delivery_phone: string; total_gnf: number; delivery_fee_gnf: number; status: string };
const VEHICLES = [
  { k: 'moto', l: 'Moto' },
  { k: 'tricycle', l: 'Tricycle' },
  { k: 'voiture', l: 'Voiture' },
  { k: 'velo', l: 'Vélo' },
];

/** Points de fidélité et espace livreur. */
export default function Rewards() {
  const { session } = useSession();
  const uid = session?.user.id;
  const [points, setPoints] = useState(0);
  const [courier, setCourier] = useState<Courier | null>(null);
  const [jobs, setJobs] = useState<Delivery[]>([]);
  const [form, setForm] = useState({ full_name: '', phone: '', city: '', vehicle: 'moto' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!uid) return;
    supabase.from('profiles').select('loyalty_points').eq('id', uid).maybeSingle().then(({ data }) => setPoints(data?.loyalty_points ?? 0));
    supabase.from('couriers').select('full_name, phone, city, vehicle, active').eq('user_id', uid).maybeSingle().then(({ data }) => setCourier(data));
    supabase
      .from('orders')
      .select('id, delivery_address, delivery_phone, total_gnf, delivery_fee_gnf, status')
      .eq('courier_id', uid)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setJobs((data as Delivery[]) ?? []));
  }, [uid]);
  useFocusEffect(load);

  const redeem = async () => {
    const days = Math.floor(points / 50);
    if (days < 1) return Alert.alert('Points', 'Il faut 50 points pour 1 jour de boost.');
    const { error } = await supabase.rpc('redeem_points', { p_days: days });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    Alert.alert('Converti', `${days} jour${days > 1 ? 's' : ''} de boost ajouté${days > 1 ? 's' : ''}. Utilisez-les depuis « Inviter des amis ».`);
    load();
  };

  const register = async () => {
    if (!uid) return;
    const phone = form.phone.replace(/[^\d+ ]/g, '');
    if (form.full_name.trim().length < 2 || phone.length < 8 || form.city.trim().length < 2) return Alert.alert('Livreur', 'Remplissez nom, téléphone et ville.');
    setBusy(true);
    const { error } = await supabase.from('couriers').insert({ user_id: uid, full_name: form.full_name.trim(), phone, city: form.city.trim(), vehicle: form.vehicle });
    setBusy(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    load();
  };

  const toggle = async () => {
    if (!uid || !courier) return;
    await supabase.from('couriers').update({ active: !courier.active }).eq('user_id', uid);
    load();
  };

  const field = { height: 46, borderRadius: 14, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text } as const;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Livreur et fidélité" subtitle="Espace livreur et points de fidélité" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <FadeIn index={0}>
          <Card style={{ gap: 10 }}>
            <View style={styles.row}>
              <Ionicons name="bicycle" size={22} color={C.primary} />
              <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 16, color: C.text }}>Livreur Bitiki</Text>
              {courier ? (
                <Pressable onPress={toggle} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: courier.active ? '#DCFCE7' : C.field }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 12, color: courier.active ? C.success : C.muted }}>{courier.active ? 'Disponible' : 'En pause'}</Text>
                </Pressable>
              ) : null}
            </View>
            {courier ? (
              <Text style={[styles.muted, { fontSize: 12.5 }]}>
                {courier.full_name} · {courier.city} · {VEHICLES.find((v) => v.k === courier.vehicle)?.l}. Les vendeurs de votre ville peuvent vous confier leurs livraisons.
              </Text>
            ) : (
              <>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>Vous avez une moto ? Inscrivez-vous : les vendeurs vous confient leurs livraisons et vous fixent le prix de la course.</Text>
                <TextInput value={form.full_name} onChangeText={(t) => setForm({ ...form, full_name: t })} placeholder="Nom complet" placeholderTextColor="#94A3B8" style={field} />
                <TextInput value={form.phone} onChangeText={(t) => setForm({ ...form, phone: t })} placeholder="Téléphone (+224…)" placeholderTextColor="#94A3B8" keyboardType="phone-pad" style={field} />
                <TextInput value={form.city} onChangeText={(t) => setForm({ ...form, city: t })} placeholder="Ville" placeholderTextColor="#94A3B8" style={field} />
                <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                  {VEHICLES.map((v) => (
                    <Pressable key={v.k} onPress={() => setForm({ ...form, vehicle: v.k })} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: form.vehicle === v.k ? C.primary : C.field }}>
                      <Text style={{ fontFamily: F.bold, fontSize: 13, color: form.vehicle === v.k ? '#fff' : C.text }}>{v.l}</Text>
                    </Pressable>
                  ))}
                </View>
                <Button label="Devenir livreur" icon="checkmark" onPress={register} loading={busy} />
              </>
            )}
          </Card>
        </FadeIn>

        <FadeIn index={1}>
          <Card style={{ gap: 10 }}>
            <View style={styles.row}>
              <Ionicons name="star" size={22} color={C.accent} />
              <Text style={{ marginLeft: 8, fontFamily: F.display, fontSize: 26, color: C.text }}>{points}</Text>
              <Text style={[styles.muted, { marginLeft: 6 }]}>points</Text>
            </View>
            <Text style={[styles.muted, { fontSize: 12.5 }]}>1 point par dollar dépensé sur une commande livrée. 50 points = 1 jour de boost pour vos annonces.</Text>
            <Button label={`Convertir en ${Math.floor(points / 50)} jour(s) de boost`} icon="flash" variant="accent" onPress={redeem} />
          </Card>
        </FadeIn>

        {jobs.length ? (
          <FadeIn index={2}>
            <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text, marginBottom: 8 }}>Mes livraisons</Text>
            {jobs.map((j) => (
              <Card key={j.id} style={{ gap: 6, marginBottom: 10 }}>
                <Text style={{ fontFamily: F.bold, color: C.text }} numberOfLines={2}>{j.delivery_address}</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>
                  Course : {gnf(j.delivery_fee_gnf)} · {j.status === 'delivered' ? 'Livrée' : j.status === 'cancelled' ? 'Annulée' : 'En cours'}
                </Text>
                <View style={[styles.row, { gap: 8 }]}>
                  <Button label="Appeler" icon="call" variant="outline" size="sm" onPress={() => Linking.openURL(`tel:${j.delivery_phone}`)} style={{ flex: 1 }} />
                  <Button label="Détails" icon="receipt" size="sm" onPress={() => router.push(`/order/${j.id}`)} style={{ flex: 1 }} />
                </View>
              </Card>
            ))}
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}
