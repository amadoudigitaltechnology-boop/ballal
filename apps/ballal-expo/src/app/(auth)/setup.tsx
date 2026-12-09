import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Animated, Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FadeIn, Input, styles } from '@/components/ui';
import { flag } from '@/lib/geo';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const TERMS_VERSION = '2026-11';

/** « Où avez-vous entendu parler de Bitiki ? » */
type Country = { code: string; name: string; dial_code: string };

const SOURCES: { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
  { key: 'facebook', label: 'Facebook', icon: 'logo-facebook', color: '#1877F2' },
  { key: 'tiktok', label: 'TikTok', icon: 'logo-tiktok', color: '#111111' },
  { key: 'instagram', label: 'Instagram', icon: 'logo-instagram', color: '#E1306C' },
  { key: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp', color: '#25D366' },
  { key: 'youtube', label: 'YouTube', icon: 'logo-youtube', color: '#FF0000' },
  { key: 'snapchat', label: 'Snapchat', icon: 'logo-snapchat', color: '#F7C600' },
  { key: 'linkedin', label: 'LinkedIn', icon: 'logo-linkedin', color: '#0A66C2' },
  { key: 'x', label: 'X (Twitter)', icon: 'logo-twitter', color: '#111111' },
  { key: 'friend', label: 'Un proche', icon: 'people', color: C.primary },
  { key: 'other', label: 'Autre', icon: 'ellipsis-horizontal-circle', color: C.muted },
];

/** Première connexion : nom, client ou professionnel, conditions — puis « Compte créé avec succès ». */
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export default function Setup() {
  const { session, profile, refresh } = useSession();
  const [name, setName] = useState(profile?.fullName ?? (session?.user.user_metadata?.full_name as string) ?? '');
  const [role, setRole] = useState<'client' | 'professional' | 'courier' | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [refCode, setRefCode] = useState('');
  const [source, setSource] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countryQ, setCountryQ] = useState('');
  const [country, setCountry] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [picker, setPicker] = useState(false);

  useEffect(() => {
    supabase
      .from('countries')
      .select('code, name, dial_code')
      .order('sort')
      .then(({ data }) => setCountries((data as Country[]) ?? []));
  }, []);
  const current = countries.find((c) => c.code === country);
  const scale = useState(() => new Animated.Value(0))[0];

  const step1Ok = name.trim().length >= 2 && !!country && city.trim().length >= 2 && district.trim().length >= 2;
  const step2Ok = !!role;
  const valid = step1Ok && step2Ok && accepted && !!source;

  const submit = async () => {
    if (!valid || !session) return;
    setLoading(true);
    try {
      const uid = session.user.id;
      const patch: Record<string, unknown> = {
        full_name: name.trim(),
        referral_source: source,
        country_code: country,
        city: city.trim(),
        district: district.trim(),
      };
      const e1 = (await supabase.from('profiles').update(patch).eq('id', uid)).error;
      if (e1) throw e1;
      await supabase.from('user_consents').insert([
        { user_id: uid, consent_type: 'terms', policy_version: TERMS_VERSION, granted: true },
        { user_id: uid, consent_type: 'privacy', policy_version: TERMS_VERSION, granted: true },
      ]);
      const e3 = (await supabase.rpc('activate_role', { p_role: role === 'courier' ? 'client' : role })).error;
      if (e3) throw e3;
      // Code de parrainage (facultatif) : un code erroné ne bloque pas l'inscription.
      if (refCode.trim()) {
        const r = await supabase.rpc('apply_referral_code', { p_code: refCode.trim() });
        if (r.error) Alert.alert('Code de parrainage', 'Ce code n’est pas valide. Vous pourrez le saisir plus tard dans Compte > Inviter des amis.');
      }
      setDone(true);
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, bounciness: 12 }).start();
      // On ferme la fenêtre de succès AVANT de changer d'écran (sinon plantage Android).
      setTimeout(() => setDone(false), 2000);
      setTimeout(async () => {
        await refresh();
        // Pro : on lui propose tout de suite de sponsoriser son profil (bouton « Plus tard » disponible).
        if (role === 'professional') setTimeout(() => router.replace({ pathname: '/boost', params: { welcome: '1' } }), 400);
        // Livreur : on l'emmène directement à son inscription de livreur.
        if (role === 'courier') setTimeout(() => router.replace('/courier'), 400);
      }, 2400);
    } catch (e) {
      Alert.alert('BITIKI', friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        {/* Barre de progression : étape 1 sur 2 */}
        <View style={[styles.row, { gap: 8 }]}>
          {step > 1 ? (
            <Pressable onPress={() => setStep(step === 3 ? 2 : 1)} hitSlop={10} style={{ marginRight: 4 }}>
              <Ionicons name="chevron-back" size={24} color={C.text} />
            </Pressable>
          ) : null}
          {[1, 2, 3].map((n) => (
            <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= step ? C.primary : C.border }} />
          ))}
          <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 12.5, marginLeft: 4 }}>{step}/3</Text>
        </View>

        {step === 1 ? (
          <FadeIn key="s1" style={{ gap: 12 }}>
            <View>
              <Text style={[styles.h1, { fontSize: 28 }]}>Bienvenue sur Bitiki</Text>
              <Text style={[styles.muted, { marginTop: 6 }]}>Quelques infos pour vous montrer les produits et les pros près de chez vous.</Text>
            </View>
            <Text style={{ fontFamily: F.bold, marginTop: 4 }}>Nom complet</Text>
            <Input icon="person-outline" placeholder="Ex. : Mamadou Diallo" value={name} onChangeText={setName} autoCapitalize="words" />
            <Text style={{ fontFamily: F.bold, marginTop: 4 }}>Pays</Text>
            <Pressable
              onPress={() => setPicker(true)}
              style={[styles.row, { backgroundColor: C.field, borderRadius: 18, height: 56, paddingHorizontal: 16, borderWidth: 1.5, borderColor: country ? C.primary : 'transparent' }]}>
              <Text style={{ fontSize: 26 }}>{current ? flag(current.code) : ''}</Text>
              {!current ? <Ionicons name="earth-outline" size={22} color={C.muted} /> : null}
              <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, fontSize: 15, color: current ? C.text : C.muted }}>
                {current ? current.name : 'Choisissez votre pays'}
              </Text>
              {current ? <Text style={[styles.muted, { marginRight: 8 }]}>{current.dial_code}</Text> : null}
              <Ionicons name="chevron-down" size={18} color={C.muted} />
            </Pressable>
            {country ? (
              <FadeIn style={{ gap: 10 }}>
                <Text style={{ fontFamily: F.bold, marginTop: 4 }}>Mentionnez votre ville</Text>
                <Input icon="business-outline" placeholder="Votre ville" value={city} onChangeText={setCity} autoCapitalize="words" />
                <Text style={{ fontFamily: F.bold, marginTop: 4 }}>Mentionnez votre quartier</Text>
                <Input icon="location-outline" placeholder="Votre quartier" value={district} onChangeText={setDistrict} autoCapitalize="words" />
              </FadeIn>
            ) : null}
            <Button label="Continuer" icon="arrow-forward" onPress={() => step1Ok && setStep(2)} style={{ marginTop: 8, opacity: step1Ok ? 1 : 0.5 }} />
          </FadeIn>
        ) : step === 2 ? (
          <FadeIn key="s2r" style={{ gap: 14 }}>
            <View>
              <Text style={[styles.h1, { fontSize: 28 }]}>Vous êtes…</Text>
              <Text style={[styles.muted, { marginTop: 6 }]}>Vous pourrez changer plus tard.</Text>
            </View>
            <RoleCard role={role} setRole={setRole} value="client" icon="bag-handle" title="Je suis client" text="J’achète des produits et je trouve des professionnels" />
            <RoleCard role={role} setRole={setRole} value="professional" icon="storefront" title="Je suis vendeur ou professionnel" text="Je vends mes produits ou je propose mes services" />
            <RoleCard role={role} setRole={setRole} value="courier" icon="bicycle" title="Je suis livreur" text="J’ai une moto ou un véhicule et je livre les commandes" />
            <Button label="Continuer" icon="arrow-forward" onPress={() => step2Ok && setStep(3)} style={{ marginTop: 8, opacity: step2Ok ? 1 : 0.5 }} />
          </FadeIn>
        ) : (
          <FadeIn key="s2" style={{ gap: 14 }}>
            <View>
              <Text style={[styles.h1, { fontSize: 28 }]}>Dernière étape</Text>
              <Text style={[styles.muted, { marginTop: 6 }]}>Où avez-vous entendu parler de Bitiki ?</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {SOURCES.map((o) => {
                const on = source === o.key;
                return (
                  <Pressable
                    key={o.key}
                    onPress={() => setSource(o.key)}
                    style={[styles.row, { width: '47.5%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 12, borderWidth: 1.5, borderColor: on ? o.color : C.border, backgroundColor: on ? o.color + '14' : '#fff' }]}>
                    <Ionicons name={o.icon} size={20} color={o.color} />
                    <Text style={{ marginLeft: 8, flex: 1, fontFamily: on ? F.bold : F.semibold, fontSize: 13.5, color: C.text }}>{o.label}</Text>
                    {on ? <Ionicons name="checkmark-circle" size={18} color={o.color} /> : null}
                  </Pressable>
                );
              })}
            </View>
            <View>
              <Text style={{ fontFamily: F.bold, marginBottom: 6 }}>Code de parrainage (facultatif)</Text>
              <Input icon="gift-outline" placeholder="Ex. BTK7F2A9" value={refCode} onChangeText={(t) => setRefCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} autoCapitalize="characters" />
            </View>
            <Pressable onPress={() => setAccepted(!accepted)} style={[styles.row, { marginTop: 6 }]}>
              <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: accepted ? C.primary : C.border, backgroundColor: accepted ? C.primary : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                {accepted ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
              </View>
              <Text style={[styles.muted, { flex: 1, marginLeft: 10 }]}>
                J’accepte les{' '}
                <Text style={{ color: C.primary, fontFamily: F.bold }} onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })}>
                  conditions générales
                </Text>{' '}
                et la{' '}
                <Text style={{ color: C.primary, fontFamily: F.bold }} onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })}>
                  politique de confidentialité
                </Text>
                .
              </Text>
            </Pressable>
            <Button label="Continuer" icon="arrow-forward" onPress={submit} loading={loading} style={{ marginTop: 8, opacity: valid ? 1 : 0.5 }} />
          </FadeIn>
        )}
      </ScrollView>

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' }} onPress={() => setPicker(false)} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, height: '85%', paddingTop: 10 }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.border, marginBottom: 8 }} />
          <Text style={[styles.h3, { marginLeft: 20, marginBottom: 6 }]}>Choisissez votre pays</Text>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <Input icon="search" placeholder="Rechercher un pays" value={countryQ} onChangeText={setCountryQ} autoCorrect={false} />
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
            {countries.filter((c) => !countryQ.trim() || norm(c.name).includes(norm(countryQ)) || c.dial_code.includes(countryQ.trim())).map((c) => {
              const on = c.code === country;
              return (
                <Pressable
                  key={c.code}
                  onPress={() => {
                    if (c.code !== country) setCity('');
                    setCountry(c.code);
                    setPicker(false);
                    setCountryQ('');
                  }}
                  style={[styles.row, { paddingHorizontal: 20, paddingVertical: 14, backgroundColor: on ? C.primarySoft : '#fff' }]}>
                  <Text style={{ fontSize: 28, width: 40 }}>{flag(c.code)}</Text>
                  <Text style={{ flex: 1, marginLeft: 12, fontFamily: on ? F.bold : F.semibold, fontSize: 15, color: C.text }}>{c.name}</Text>
                  <Text style={[styles.muted, { fontSize: 13 }]}>{c.dial_code}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={done} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(11,42,111,0.55)', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Animated.View style={{ backgroundColor: '#fff', borderRadius: 32, padding: 28, alignItems: 'center', width: '100%', transform: [{ scale }] }}>
            <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark-circle" size={96} color={C.success} />
            </View>
            <Text style={[styles.h2, { textAlign: 'center', marginTop: 16 }]}>Votre compte a été créé avec succès</Text>
            <Text style={[styles.muted, { textAlign: 'center', marginTop: 8 }]}>Bienvenue sur Bitiki, {name.split(' ')[0]} ! Tout est prêt.</Text>
          </Animated.View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function RoleCard({
  value,
  icon,
  title,
  text,
  role,
  setRole,
}: {
  value: 'client' | 'professional' | 'courier';
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  role: 'client' | 'professional' | 'courier' | null;
  setRole: (r: 'client' | 'professional' | 'courier') => void;
}) {
    const sel = role === value;
    return (
      <Pressable onPress={() => setRole(value)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 20, borderWidth: 2, borderColor: sel ? C.primary : C.border, backgroundColor: sel ? C.primarySoft : '#fff' }}>
          <View style={{ backgroundColor: sel ? C.primary : C.field, padding: 10, borderRadius: 14 }}>
            <Ionicons name={icon} size={24} color={sel ? '#fff' : C.muted} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ fontFamily: F.heavy, color: C.text }}>{title}</Text>
            <Text style={styles.muted}>{text}</Text>
          </View>
          <Ionicons name={sel ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={sel ? C.primary : C.border} />
        </View>
      </Pressable>
    );
  }
