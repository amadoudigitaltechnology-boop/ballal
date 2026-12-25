import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, FadeIn, ScreenHeader, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Promo = { id: string; code: string; percent: number; ends_at: string | null; active: boolean; uses: number };
const DURATIONS = [
  { days: 3, label: '3 jours' },
  { days: 7, label: '7 jours' },
  { days: 30, label: '30 jours' },
  { days: 0, label: 'Sans fin' },
];

/** Codes promo du vendeur (ex. TABASKI10 : -10 % sur ses articles). */
export default function Promos() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [list, setList] = useState<Promo[] | null>(null);
  const [code, setCode] = useState('');
  const [percent, setPercent] = useState('10');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    supabase
      .from('promo_codes')
      .select('id, code, percent, ends_at, active, uses')
      .order('created_at', { ascending: false })
      .then(({ data }) => setList((data ?? []) as Promo[]));
  }, []);
  useFocusEffect(load);

  const create = async () => {
    const p = Number(percent);
    if (code.length < 3) return Alert.alert('Code promo', 'Le code doit faire au moins 3 caractères.');
    if (!(p >= 5 && p <= 90)) return Alert.alert('Code promo', 'La réduction doit être entre 5 et 90 %.');
    setBusy(true);
    const { error } = await supabase.from('promo_codes').insert({
      seller_id: session!.user.id,
      code,
      percent: p,
      ends_at: days ? new Date(Date.now() + days * 86400000).toISOString() : null,
    });
    setBusy(false);
    if (error) return Alert.alert('Bitiki', String(error.message).includes('duplicate') ? 'Vous avez déjà ce code.' : friendlyError(error));
    setCode('');
    load();
  };
  const toggle = async (p: Promo) => {
    setList((v) => (v ?? []).map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)));
    await supabase.from('promo_codes').update({ active: !p.active }).eq('id', p.id);
  };
  const remove = (p: Promo) =>
    Alert.alert('Supprimer', `Supprimer le code ${p.code} ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('promo_codes').delete().eq('id', p.id);
          load();
        },
      },
    ]);

  const field = { height: 44, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 15, color: C.text } as const;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Codes promo" subtitle="Réductions sur vos articles" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        <FadeIn>
          <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border, gap: 10 }}>
            <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>Nouveau code</Text>
            <View style={[styles.row, { gap: 8 }]}>
              <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))} placeholder="Ex. TABASKI10" placeholderTextColor="#94A3B8" autoCapitalize="characters" style={[field, { flex: 1 }]} />
              <View style={[styles.row, field, { width: 96 }]}>
                <TextInput value={percent} onChangeText={(t) => setPercent(t.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: C.text }} />
                <Text style={{ fontFamily: F.bold, color: C.muted }}>%</Text>
              </View>
            </View>
            <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
              {DURATIONS.map((d) => (
                <Pressable key={d.days} onPress={() => setDays(d.days)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 999, justifyContent: 'center', backgroundColor: days === d.days ? C.primary : C.field }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: days === d.days ? '#fff' : C.text }}>{d.label}</Text>
                </Pressable>
              ))}
            </View>
            <Button label="Créer le code" icon="pricetag" variant="accent" loading={busy} onPress={create} />
          </View>
        </FadeIn>
        {list === null ? (
          <ActivityIndicator color={C.primary} />
        ) : (
          list.map((p, i) => {
            const expired = !!p.ends_at && new Date(p.ends_at) < new Date();
            return (
              <FadeIn key={p.id} index={i % 6}>
                <View style={[styles.row, { backgroundColor: '#fff', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.border }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="pricetag" size={19} color={C.accent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ fontFamily: F.displayHeavy, fontSize: 15, color: C.text, letterSpacing: 1 }}>{p.code} · -{p.percent} %</Text>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {p.uses} utilisation{p.uses > 1 ? 's' : ''} · {expired ? 'expiré' : p.ends_at ? `jusqu’au ${new Date(p.ends_at).toLocaleDateString('fr-FR')}` : 'sans fin'}
                    </Text>
                  </View>
                  <Switch value={p.active && !expired} disabled={expired} onValueChange={() => toggle(p)} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
                  <Pressable onPress={() => remove(p)} hitSlop={8} style={{ marginLeft: 6 }}>
                    <Ionicons name="trash-outline" size={19} color={C.muted} />
                  </Pressable>
                </View>
              </FadeIn>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}
