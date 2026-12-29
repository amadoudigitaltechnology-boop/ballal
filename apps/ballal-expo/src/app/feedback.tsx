import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';

import { BrandScreen, PillButton, SoftCard } from '@/components/brand';
import { Text } from '@/components/T';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const KINDS = [
  ['idee', 'Une idée'],
  ['bug', 'Un problème'],
  ['avis', 'Mon avis'],
  ['autre', 'Autre'],
] as const;

/** Suggestion de l'App : idées, problèmes et avis des utilisateurs, lus par l'équipe Bitiki. */
export default function Feedback() {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('idee');
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (msg.trim().length < 3) return Alert.alert('Suggestion', 'Écrivez quelques mots.');
    setBusy(true);
    const { error } = await supabase.from('app_feedback').insert({ kind, rating: rating || null, message: msg.trim().slice(0, 2000), app_version: Constants.expoConfig?.version ?? null });
    setBusy(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    Alert.alert('Merci !', 'Votre message a bien été envoyé à l’équipe Bitiki.', [{ text: 'OK', onPress: () => router.back() }]);
  };
  return (
    <BrandScreen title="Suggestion de l’App" subtitle="Aidez-nous à améliorer Bitiki" footer={<PillButton label="Envoyer" icon="send" onPress={send} loading={busy} />}>
      <SoftCard style={{ gap: 12 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>De quoi s’agit-il ?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map(([k, l]) => (
            <Pressable key={k} onPress={() => setKind(k)} style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1.5, borderColor: kind === k ? C.primary : '#E0E0E0', backgroundColor: kind === k ? C.primarySoft : '#fff', justifyContent: 'center' }}>
              <Text style={{ fontFamily: kind === k ? F.bold : F.medium, fontSize: 13.5, color: kind === k ? C.primary : C.text }}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text, marginTop: 4 }}>Votre note de l’application</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} onPress={() => setRating(n)} hitSlop={6}>
              <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={32} color={n <= rating ? '#F5B700' : '#BDBDBD'} />
            </Pressable>
          ))}
        </View>
        <TextInput
          value={msg}
          onChangeText={setMsg}
          placeholder="Écrivez votre idée, le problème rencontré ou votre avis…"
          placeholderTextColor="#999"
          multiline
          maxLength={2000}
          style={{ minHeight: 140, borderWidth: 1, borderColor: '#DADADA', borderRadius: 10, padding: 12, fontSize: 15, color: C.text, textAlignVertical: 'top' }}
        />
      </SoftCard>
    </BrandScreen>
  );
}
