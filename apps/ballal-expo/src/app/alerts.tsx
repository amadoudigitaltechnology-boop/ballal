import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Switch, View } from 'react-native';

import { BrandScreen, Field, PillButton, SoftCard } from '@/components/brand';
import { Text } from '@/components/T';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

/** Alertes d'offres : WhatsApp et e-mail, d'après les articles que la personne regarde (une fois par jour au plus). */
export default function Alerts() {
  const { session } = useSession();
  const uid = session?.user.id;
  const [wa, setWa] = useState('');
  const [mail, setMail] = useState('');
  const [waOn, setWaOn] = useState(true);
  const [mailOn, setMailOn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!uid) return;
    Promise.all([
      supabase.from('marketing_optins').select('whatsapp, email, wa_on, mail_on').eq('user_id', uid).maybeSingle(),
      supabase.from('profiles').select('phone').eq('id', uid).maybeSingle(),
    ]).then(([o, p]) => {
      const email = session?.user.email ?? '';
      if (o.data) {
        setWa(o.data.whatsapp ?? '');
        setMail(o.data.email ?? '');
        setWaOn(o.data.wa_on);
        setMailOn(o.data.mail_on);
      } else {
        setWa((p.data?.phone as string | null) ?? '');
        setMail(email.endsWith('@tel.bitiki.app') ? '' : email);
      }
      setLoading(false);
    });
  }, [uid, session]);

  const save = async () => {
    if (!uid) return;
    const phone = wa.trim() ? '+' + wa.replace(/\D/g, '') : null;
    const email = mail.trim().toLowerCase() || null;
    if (waOn && !phone) return Alert.alert('WhatsApp', 'Indiquez votre numéro WhatsApp avec l’indicatif, ex. +224 620 00 00 00.');
    if (phone && !/^\+[0-9]{7,15}$/.test(phone)) return Alert.alert('WhatsApp', 'Numéro invalide : mettez l’indicatif du pays.');
    if (mailOn && (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return Alert.alert('E-mail', 'Indiquez une adresse e-mail valide.');
    setBusy(true);
    const { error } = await supabase
      .from('marketing_optins')
      .upsert({ user_id: uid, whatsapp: phone, email, wa_on: waOn && !!phone, mail_on: mailOn && !!email, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    Alert.alert('C’est noté', waOn || mailOn ? 'Vous recevrez les meilleures offres sur ce qui vous intéresse, une fois par jour au plus.' : 'Les alertes sont désactivées.', [
      { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) },
    ]);
  };

  return (
    <BrandScreen title="Alertes WhatsApp et e-mail" subtitle="Les offres sur ce qui vous intéresse" footer={<PillButton label="Enregistrer" icon="checkmark-circle" onPress={save} loading={busy} />}>
      {loading ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
      ) : (
        <>
          <SoftCard style={{ backgroundColor: C.goldSoft }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 17, color: C.text }}>Ne ratez plus une bonne affaire</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.text, marginTop: 4, lineHeight: 19 }}>
              Bitiki regarde les articles que vous consultez et vos favoris, puis vous envoie les promotions semblables. Une fois par jour au plus, et vous arrêtez quand vous voulez.
            </Text>
          </SoftCard>

          <SoftCard style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="logo-whatsapp" size={22} color="#fff" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Sur WhatsApp</Text>
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>La meilleure offre du jour pour vous</Text>
              </View>
              <Switch value={waOn} onValueChange={setWaOn} trackColor={{ true: '#25D366', false: C.border }} thumbColor="#fff" />
            </View>
            {waOn ? <Field icon="logo-whatsapp" placeholder="+224 620 00 00 00" value={wa} onChangeText={setWa} keyboardType="phone-pad" /> : null}
          </SoftCard>

          <SoftCard style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="mail" size={20} color="#fff" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Par e-mail</Text>
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>Jusqu’à 3 offres avec les photos</Text>
              </View>
              <Switch value={mailOn} onValueChange={setMailOn} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
            </View>
            {mailOn ? <Field icon="mail" placeholder="nom@exemple.com" value={mail} onChangeText={setMail} keyboardType="email-address" autoCapitalize="none" /> : null}
          </SoftCard>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, textAlign: 'center' }}>En activant, vous acceptez de recevoir des messages promotionnels de Bitiki.</Text>
        </>
      )}
    </BrandScreen>
  );
}
