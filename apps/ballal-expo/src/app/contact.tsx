import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';

import { Button, Input, ScreenHeader, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const EMAIL = 'amadoudigitaltechnology@gmail.com';
const SUBJECTS = ['Devenir vendeur', 'Devenir livreur', 'Une commande', 'Un paiement', 'Un problème', 'Autre'];

/** Contacter Bitiki : le message arrive à l'équipe (notification + e-mail). */
export default function Contact() {
  const { sujet } = useLocalSearchParams<{ sujet?: string }>();
  const { profile, session } = useSession();
  const [subject, setSubject] = useState(sujet === 'vendeur' ? 'Devenir vendeur' : sujet === 'livreur' ? 'Devenir livreur' : '');
  const [name, setName] = useState(profile?.fullName ?? '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const seller = subject === 'Devenir vendeur';

  const send = async () => {
    if (!subject) return Alert.alert('Contact', 'Choisissez le sujet de votre message.');
    if (name.trim().length < 2) return Alert.alert('Contact', 'Indiquez votre nom.');
    if (!phone.trim() && !email.trim()) return Alert.alert('Contact', 'Indiquez un téléphone ou un e-mail pour qu’on vous réponde.');
    if (message.trim().length < 5) return Alert.alert('Contact', seller ? 'Décrivez votre boutique : ce que vous vendez et où.' : 'Écrivez votre message.');
    setBusy(true);
    const { error } = await supabase.rpc('send_contact', { p_subject: subject, p_name: name, p_phone: phone, p_email: email, p_message: message });
    setBusy(false);
    const body = `${message.trim()}\n\n${name.trim()}${phone.trim() ? ` · ${phone.trim()}` : ''}${email.trim() ? ` · ${email.trim()}` : ''}`;
    const mail = `mailto:${EMAIL}?subject=${encodeURIComponent(`Bitiki · ${subject}`)}&body=${encodeURIComponent(body)}`;
    if (error) {
      // Sans connexion au serveur, le message part par e-mail.
      Linking.openURL(mail).catch(() => Alert.alert('Contact', `Écrivez-nous à ${EMAIL}`));
      return;
    }
    Alert.alert('Message envoyé', seller ? 'Merci ! L’équipe Bitiki vous contacte très vite pour ouvrir votre boutique.' : 'Merci ! L’équipe Bitiki vous répond très vite.', [
      { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Contacter Bitiki" subtitle="On vous répond très vite" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
            <Text style={{ fontFamily: F.display, fontSize: 15, color: C.text }}>Sujet</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {SUBJECTS.map((x) => {
                const on = subject === x;
                return (
                  <Pressable key={x} onPress={() => setSubject(x)} style={[styles.row, { height: 34, borderRadius: 17, paddingHorizontal: 12, backgroundColor: on ? C.primary : C.field }]}>
                    {on ? <Ionicons name="checkmark" size={14} color="#fff" style={{ marginRight: 4 }} /> : null}
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: on ? '#fff' : C.text }}>{x}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border }}>
            <Input label="Votre nom" icon="person-outline" value={name} onChangeText={setName} placeholder="Nom et prénom" />
            <Input label="Téléphone" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Ex. 620 00 00 00" />
            <Input label="E-mail" icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="vous@exemple.com" />
            <Input
              label={seller ? 'Votre boutique' : 'Message'}
              value={message}
              onChangeText={setMessage}
              multiline
              placeholder={seller ? 'Ce que vous vendez, votre quartier et votre ville…' : 'Écrivez votre message…'}
              style={{ minHeight: 110, textAlignVertical: 'top' }}
              maxLength={2000}
            />
          </View>
          <Button label="Envoyer" icon="send" variant="accent" onPress={send} loading={busy} />
          <Text style={[styles.muted, { fontSize: 12, textAlign: 'center' }]}>Vous pouvez aussi écrire à {EMAIL}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
