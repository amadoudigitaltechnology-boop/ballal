import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Animated, Easing, FlatList, Modal, Platform, Pressable, Text as RNText, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from '@/components/Flat';
import { Text } from '@/components/T';
import { celebrate } from '@/components/WelcomeDone';
import { Field, Flag, LINE, NAVY } from '@/components/brand';

import { Input, styles } from '@/components/ui';
import { optimizePhoto } from '@/lib/images';
import { localDigits, PHONE_COUNTRIES, type PhoneCountry, phoneValid, searchCountries } from '@/lib/phones';
import { useSession } from '@/lib/session';
import { friendlyError, strongPassword, supabase } from '@/lib/supabase';
import { C, F, people } from '@/lib/theme';

type Role = 'client' | 'seller' | 'courier';
const ROLES: { k: Role; label: string; sub: string; icon: keyof typeof MaterialCommunityIcons.glyphMap; tint: string }[] = [
  { k: 'client', label: 'Client', sub: 'Acheter et contacter des pros', icon: 'account', tint: '#E8213B' },
  { k: 'seller', label: 'Vendeur', sub: 'Vous complétez votre boutique après', icon: 'briefcase-variant', tint: '#E8213B' },
  { k: 'courier', label: 'Livreur', sub: 'Vous complétez votre véhicule après', icon: 'moped', tint: '#E8213B' },
];
type StepKey = 'role' | 'quick' | 'identity' | 'shop' | 'contact' | 'address' | 'logo' | 'vehicle' | 'id' | 'password';
const FLOWS: Record<Role, StepKey[]> = {
  client: ['quick'],
  // Même inscription courte pour tous : le vendeur et le livreur complètent leur boutique ou leur véhicule ensuite, dans leur espace.
  seller: ['quick'],
  courier: ['quick'],
};
const TITLES: Record<StepKey, [string, string]> = {
  role: ['Créer un compte', 'Quel est votre profil ?'],
  quick: ['Créer un compte', 'Une seule étape : votre numéro sert à vous connecter.'],
  identity: ['Qui êtes-vous ?', 'Votre nom et votre date de naissance.'],
  shop: ['Votre boutique', 'Présentez votre activité.'],
  contact: ['Vos coordonnées', 'Votre numéro devient votre identifiant.'],
  address: ['Votre adresse', 'Où vous trouver.'],
  logo: ['Image de la boutique', 'Votre logo ou une photo de votre boutique.'],
  vehicle: ['Votre véhicule', 'Type et immatriculation.'],
  id: ['Pièce d’identité', 'Obligatoire pour livrer sur Bitiki.'],
  password: ['Mot de passe', 'Pour sécuriser votre compte.'],
};

/** Date JJ/MM/AAAA tapée → AAAA-MM-JJ (ou chaîne vide si invalide). */
function isoBirth(t: string): string {
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}
function ageOf(iso: string): number {
  const b = new Date(iso);
  const n = new Date();
  return n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0);
}
/** Saisie guidée de la date : les barres se placent toutes seules. */
const maskBirth = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

/** Transition propre à chaque étape : glissement, montée avec zoom, ou bascule 3D. */
function StepAnim({ k, back, children }: { k: string; back: boolean; children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(0));
  const variant = k.length % 3;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, k]);
  const transform =
    back || variant === 0
      ? [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [back ? -60 : 60, 0] }) }]
      : variant === 1
        ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }]
        : [{ perspective: 900 }, { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['-24deg', '0deg'] }) }, { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }];
  return <Animated.View style={{ opacity: v, transform, gap: 12 }}>{children}</Animated.View>;
}


const SECTORS = ['Mode et beauté', 'Téléphones et électronique', 'Maison et électroménager', 'Alimentation', 'Véhicules et pièces', 'Santé', 'Services', 'Autre'];
const VEHICLES = [
  { k: 'moto', l: 'Moto' },
  { k: 'tricycle', l: 'Tricycle' },
  { k: 'voiture', l: 'Voiture' },
  { k: 'velo', l: 'Vélo' },
];
const DOCS = ['Carte d’identité', 'Carte d’étudiant', 'Passeport'];
const TERMS_VERSION = '2026-11';
const isEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e.trim());

async function uploadImage(bucket: string, uid: string, uri: string) {
  const opt = await optimizePhoto(uri, 1600);
  const body = await (await fetch(opt.uri)).arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw new Error('photo_too_big');
  const path = `${uid}/${Crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}


/** Création de compte en plusieurs étapes, selon le profil : client (court), vendeur ou livreur (détaillé). */
export default function Signup() {
  const insets = useSafeAreaInsets();
  const { refresh } = useSession();
  const params = useLocalSearchParams<{ role?: Role; ref?: string }>();
  const [role, setRole] = useState<Role>(params.role === 'seller' || params.role === 'courier' ? params.role : 'client');
  // Guinée par défaut (le pays du téléphone est souvent réglé sur la France) ; modifiable en un toucher.
  const [country, setCountry] = useState<PhoneCountry>(() => PHONE_COUNTRIES.find((x) => x.code === 'GN') ?? PHONE_COUNTRIES[0]);
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ gender: '', name: '', birth: '', business: '', phone: '', email: '', password: '', city: '', address: '', sector: '', products: '', plate: '', vehicle: 'moto', doc: DOCS[0] });
  const [refCode, setRefCode] = useState(() => (typeof params.ref === 'string' ? params.ref.toUpperCase().slice(0, 16) : ''));
  const [logo, setLogo] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const steps = FLOWS[role];
  const key = steps[step];
  const last = step === steps.length - 1;

  const pick = async (setter: (u: string) => void, camera = false) => {
    const r = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: true, aspect: [1, 1] })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled && r.assets[0]) setter(r.assets[0].uri);
  };

  /** Contrôle des étapes jusqu'à `upTo` incluse ; renvoie le premier problème trouvé. */
  const checkStep = (upTo: number): string | null => {
    for (const k of steps.slice(0, upTo + 1)) {
      if (k === 'quick') {
        if (f.name.trim().length < 2) return 'Indiquez votre nom.';
        if (!f.gender) return 'Choisissez Homme ou Femme.';
        if (!phoneValid(country, f.phone)) return `Numéro invalide pour ${country.name}. Exemple : ${country.example}`;
        if (!strongPassword(f.password)) return 'Mot de passe : au moins 8 caractères, avec une lettre et un chiffre.';
      }
      if (k === 'identity') {
        if (f.name.trim().length < 2) return 'Indiquez votre nom complet.';
        if (!f.gender) return 'Choisissez Homme ou Femme.';
        const iso = isoBirth(f.birth);
        if (!iso) return 'Indiquez votre date de naissance au format JJ/MM/AAAA.';
        const age = ageOf(iso);
        if (age > 110 || age < 0) return 'Vérifiez votre date de naissance.';
        if (role !== 'client' && age < 18) return 'Il faut avoir au moins 18 ans pour vendre ou livrer sur Bitiki.';
        if (age < 13) return 'Il faut avoir au moins 13 ans pour utiliser Bitiki.';
        if (role === 'courier' && !photo) return 'Ajoutez votre photo de profil.';
      }
      if (k === 'shop') {
        if (f.business.trim().length < 2) return 'Indiquez le nom de votre entreprise ou boutique.';
        if (!f.sector) return 'Choisissez votre secteur d’activité.';
        if (f.products.trim().length < 2) return 'Indiquez le type de produits que vous vendez.';
      }
      if (k === 'contact') {
        if (!phoneValid(country, f.phone)) return `Numéro invalide pour ${country.name}. Exemple : ${country.example}`;
        if (role !== 'client' && !isEmail(f.email)) return 'Indiquez une adresse e-mail valide.';
      }
      if (k === 'address') {
        if (f.city.trim().length < 2) return 'Indiquez votre ville.';
        if (f.address.trim().length < 3) return role === 'seller' ? 'Indiquez l’adresse de votre boutique.' : 'Indiquez votre adresse.';
      }
      if (k === 'logo' && !logo) return 'Ajoutez le logo ou une photo de votre boutique.';
      if (k === 'vehicle' && f.vehicle !== 'velo' && f.plate.trim().length < 3) return 'Indiquez le numéro d’immatriculation de votre véhicule.';
      if (k === 'id' && !idDoc) return 'Ajoutez la photo de votre pièce d’identité.';
      if (k === 'password') {
        if (!strongPassword(f.password)) return 'Mot de passe : au moins 8 caractères, avec une lettre et un chiffre.';
      }
    }
    return null;
  };

  const next = () => {
    const err = checkStep(step);
    if (err) return Alert.alert(TITLES[key][0], err);
    if (last) return submit();
    setBack(false);
    setStep(step + 1);
  };
  const prev = () => {
    if (step === 0) return router.back();
    setBack(true);
    setStep(step - 1);
  };

  const submit = async () => {
    const err = checkStep(steps.length - 1);
    if (err) return Alert.alert('Inscription', err);
    const digits = (country.dial + localDigits(country, f.phone)).slice(0, 15);
    const login = `${digits}@tel.bitiki.app`;
    try {
      setBusy('Création du compte…');
      const profile = {
        role,
        full_name: f.name.trim(),
        country: country.code,
        city: f.city.trim(),
        address: f.address.trim(),
        email: role === 'client' ? '' : f.email.trim(),
        business_name: f.business.trim() || f.name.trim(),
        sector: f.sector,
        product_types: f.products.trim(),
        vehicle: f.vehicle,
        plate: f.plate.trim(),
        birth_date: isoBirth(f.birth),
        terms_version: TERMS_VERSION,
      };
      const { data, error } = await supabase.functions.invoke('signup-phone', { body: { phone: digits, password: f.password, profile } });
      const code = (data as { error?: string } | null)?.error ?? (error ? await (error as { context?: Response }).context?.json?.().then((b: { error?: string }) => b?.error).catch(() => '') : '');
      if (code === 'phone_taken') return Alert.alert('Numéro déjà utilisé', 'Ce numéro a déjà un compte Bitiki. Connectez-vous avec son mot de passe.', [{ text: 'Se connecter', onPress: () => router.replace('/login') }]);
      if (code === 'rate_limited') return Alert.alert('Bitiki', 'Trop de comptes créés depuis ce réseau. Réessayez dans une heure.');
      if (code === 'bad_phone') return Alert.alert('Numéro invalide', 'Vérifiez le pays et le numéro.');
      if (error || code) throw error ?? new Error(code);
      await AsyncStorage.setItem('last_phone', `${country.code}|${f.phone}`);
      const { data: s, error: e2 } = await supabase.auth.signInWithPassword({ email: login, password: f.password });
      if (e2 || !s.user) throw e2 ?? new Error('login');
      const uid = s.user.id;
      // Code de parrainage facultatif : un code erroné ne bloque jamais l'inscription.
      if (refCode.trim()) {
        const r = await supabase.rpc('apply_referral_code', { p_code: refCode.trim() });
        if (r.error) Alert.alert('Code de parrainage', 'Ce code n’est pas valide. Vous pourrez le saisir plus tard dans Compte > Inviter des amis.');
      }
      await supabase.from('profiles').update({ gender: f.gender || null }).eq('id', uid);
      // Date de naissance et e-mail de contact gardés dans le compte.
      await supabase.auth.updateUser({ data: { birth_date: isoBirth(f.birth), contact_email: f.email.trim() || null, role } }).catch(() => undefined);
      // Photos : envoyées après la connexion (stockage réservé au propriétaire du compte).
      setBusy('Envoi des photos…');
      try {
        if (role === 'seller' && logo) {
          const path = await uploadImage('pro-media', uid, logo);
          await supabase.from('professional_profiles').update({ logo_path: path }).eq('user_id', uid);
        }
        if (role === 'courier') {
          if (photo) {
            const path = await uploadImage('avatars', uid, photo);
            await supabase.from('profiles').update({ avatar_path: path }).eq('id', uid);
          }
          if (idDoc) {
            const path = await uploadImage('verification-docs', uid, idDoc);
            await supabase.from('verification_documents').insert({ user_id: uid, doc_type: 'identity', storage_path: path, company_name: `Livreur · ${f.doc}`, main_trade: 'livreur', quartier: f.city.trim() });
          }
        }
      } catch {
        Alert.alert('Photos', 'Votre compte est créé, mais une photo n’a pas pu être envoyée. Vous pourrez l’ajouter depuis votre profil.');
      }
      celebrate(f.name, role);
      await refresh();
      router.replace(role === 'seller' ? '/dashboard' : role === 'courier' ? '/courses' : '/');
    } catch (e) {
      Alert.alert('Bitiki', friendlyError(e));
    } finally {
      setBusy('');
    }
  };

  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 6, borderWidth: 1, borderColor: on ? '#E8213B' : '#D4D4D8', backgroundColor: on ? '#FFF1F2' : '#fff' });
  const chipText = (on: boolean) => ({ fontFamily: F.medium, fontSize: 13.5, color: on ? '#B8001F' : NAVY });
  const label = (t: string) => <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: '#3F3F46', marginTop: 4 }}>{t}</Text>;
  const photoBox = (uri: string | null, text: string, onPress: () => void, round = false) => (
    <Pressable onPress={onPress} style={{ alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: uri ? C.success : C.border, backgroundColor: C.field, paddingVertical: 22, gap: 10 }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: 120, height: 120, borderRadius: round ? 60 : 18 }} contentFit="cover" />
      ) : (
        <View style={{ width: 64, height: 64, borderRadius: round ? 32 : 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="camera-outline" size={28} color={C.primary} />
        </View>
      )}
      <Text style={{ fontFamily: F.bold, fontSize: 14, color: uri ? C.success : C.text }}>{uri ? 'Photo ajoutée · toucher pour changer' : text}</Text>
    </Pressable>
  );
  const countryBtn = (wide = false) => (
    <Pressable onPress={() => setPicker(true)} style={[styles.row, { height: 50, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D4D4D8', gap: 8 }, wide ? { alignSelf: 'stretch' } : null]}>
      <Flag code={country.code} size={26} />
      <RNText style={{ fontFamily: F.bold, fontSize: 16, color: NAVY, flexShrink: 1 }} numberOfLines={1}>{wide ? country.name : `+${country.dial}`}</RNText>
      <Ionicons name="chevron-down" size={16} color={NAVY} />
    </Pressable>
  );

  const phoneRow = () => (
    <>
      {label('Numéro de téléphone')}
      <View style={[styles.row, { gap: 8 }]}>
        {countryBtn()}
        <View style={{ flex: 1 }}>
          <Field placeholder={country.example || 'Numéro'} value={f.phone} onChangeText={(v) => set('phone')(v.replace(/[^\d ]/g, '').slice(0, 18))} keyboardType="phone-pad" />
        </View>
      </View>
    </>
  );
  const rule = (ok: boolean, t: string) => (
    <View key={t} style={[styles.row, { gap: 6 }]}>
      <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={ok ? C.success : '#A1A1AA'} />
      <Text style={{ fontFamily: F.body, fontSize: 12.5, color: ok ? '#166534' : '#6B6B70' }}>{t}</Text>
    </View>
  );
  const pwField = () => (
    <>
      <Field icon="lock-closed" label="Mot de passe" placeholder="Ex. bitiki2026" value={f.password} onChangeText={set('password')} secure />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        {rule(f.password.length >= 8, '8 caractères')}
        {rule(/[A-Za-zÀ-ÿ]/.test(f.password), 'une lettre')}
        {rule(/[0-9]/.test(f.password), 'un chiffre')}
      </View>
      <Field icon="gift" label="Code de parrainage (facultatif)" placeholder="Ex. BITIKI123" value={refCode} onChangeText={(v) => setRefCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))} autoCapitalize="characters" />
    </>
  );

  const content = () => {
    switch (key) {
      case 'role':
        return ROLES.map((r) => {
          const on = role === r.k;
          return (
            <Pressable key={r.k} onPress={() => setRole(r.k)} style={[styles.row, { padding: 14, borderRadius: 8, borderWidth: on ? 1.5 : 1, borderColor: on ? '#E8213B' : '#D4D4D8', backgroundColor: on ? '#FFF1F2' : '#fff' }]}>
              <MaterialCommunityIcons name={r.icon} size={28} color={on ? '#B8001F' : '#52525B'} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 16, color: NAVY }}>{r.label}</Text>
                <Text style={{ fontFamily: F.body, fontSize: 13, color: '#6B6B70', marginTop: 2 }}>{r.sub}</Text>
              </View>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? '#E8213B' : '#A1A1AA'} />
            </Pressable>
          );
        });
      case 'quick':
        return (
          <>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: NAVY, marginBottom: 8 }}>S’inscrire en tant que</Text>
            <View style={[styles.row, { backgroundColor: '#F5F5F5', borderRadius: 22, padding: 3 }]}>
              {(
                [
                  ['client', 'Client'],
                  ['seller', 'Vendeur'],
                  ['courier', 'Livreur'],
                ] as const
              ).map(([k, l]) => (
                <Pressable key={k} onPress={() => setRole(k)} style={{ flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: role === k ? '#fff' : 'transparent', shadowColor: '#000', shadowOpacity: role === k ? 0.08 : 0, shadowRadius: 4, elevation: role === k ? 2 : 0 }}>
                  <Text style={{ fontFamily: role === k ? F.bold : F.medium, fontSize: 14, color: role === k ? '#E8213B' : NAVY }}>{l}</Text>
                </Pressable>
              ))}
            </View>
            <Field icon="person" label="Nom complet" placeholder="Ex : Mamadou Diallo" value={f.name} onChangeText={set('name')} autoCapitalize="words" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(
                [
                  ['homme', 'Homme', 'man'],
                  ['femme', 'Femme', 'woman'],
                ] as const
              ).map(([k, l, ic]) => {
                const on = f.gender === k;
                return (
                  <Pressable key={k} onPress={() => set('gender')(k)} style={[styles.row, { flex: 1, height: 46, borderRadius: 12, justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: on ? '#E8213B' : C.border, backgroundColor: on ? '#FFF1F2' : '#fff' }]}>
                    <Ionicons name={ic} size={18} color={on ? '#E8213B' : C.muted} />
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: on ? '#E8213B' : C.text }}>{l}</Text>
                  </Pressable>
                );
              })}
            </View>
            {phoneRow()}
            {pwField()}
            <Text style={[styles.muted, { fontSize: 11.5 }]}>En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité de Bitiki.</Text>
          </>
        );
      case 'identity':
        return (
          <>
            {role === 'courier' ? photoBox(photo, 'Ajouter ma photo de profil', () => pick(setPhoto, true), true) : null}
            <Field icon="person" label="Nom complet" placeholder="Ex : Mamadou Diallo" value={f.name} onChangeText={set('name')} autoCapitalize="words" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(
                [
                  ['homme', 'Homme', 'man'],
                  ['femme', 'Femme', 'woman'],
                ] as const
              ).map(([k, l, ic]) => {
                const on = f.gender === k;
                return (
                  <Pressable key={k} onPress={() => set('gender')(k)} style={[styles.row, { flex: 1, height: 46, borderRadius: 12, justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: on ? '#E8213B' : C.border, backgroundColor: on ? '#FFF1F2' : '#fff' }]}>
                    <Ionicons name={ic} size={18} color={on ? '#E8213B' : C.muted} />
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: on ? '#E8213B' : C.text }}>{l}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Field icon="calendar" right="calendar-outline" label="Date de naissance" placeholder="JJ/MM/AAAA" value={f.birth} onChangeText={(v) => set('birth')(maskBirth(v))} keyboardType="number-pad" maxLength={10} />
          </>
        );
      case 'shop':
        return (
          <>
            <Field icon="storefront" label="Nom de l’entreprise ou de la boutique" placeholder="Ex : Boutique Diallo" value={f.business} onChangeText={set('business')} autoCapitalize="words" />
            {label('Secteur d’activité')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {SECTORS.map((s) => (
                <Pressable key={s} onPress={() => set('sector')(s)} style={chip(f.sector === s)}>
                  <Text style={chipText(f.sector === s)}>{s}</Text>
                </Pressable>
              ))}
            </View>
            <Field icon="pricetags" label="Types de produits vendus" placeholder="Ex. chaussures, sacs, montres" value={f.products} onChangeText={set('products')} />
          </>
        );
      case 'contact':
        return (
          <>
            {label('Numéro de téléphone')}
            <View style={[styles.row, { gap: 8 }]}>
              {countryBtn()}
              <View style={{ flex: 1 }}>
                <Field placeholder={country.example || 'Numéro'} value={f.phone} onChangeText={(v) => set('phone')(v.replace(/[^\d ]/g, '').slice(0, 18))} keyboardType="phone-pad" />
              </View>
            </View>
            {role !== 'client' ? <Field icon="mail" label="Adresse e-mail" placeholder="nom@exemple.com" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" /> : null}
            <View style={[styles.row, { gap: 8, marginTop: 4 }]}>
              <Ionicons name="lock-closed-outline" size={15} color="#6B6B70" />
              <Text style={{ flex: 1, fontFamily: F.body, fontSize: 12.5, color: '#6B6B70' }}>Votre numéro sert à vous connecter. Il n’est pas affiché publiquement.</Text>
            </View>
          </>
        );
      case 'address':
        return (
          <>
            {label('Pays')}
            {countryBtn(true)}
            <Field icon="business" label="Ville" placeholder="Ex. Conakry" value={f.city} onChangeText={set('city')} autoCapitalize="words" />
            <Field icon="location" label={role === 'seller' ? 'Adresse professionnelle' : 'Adresse'} placeholder="Quartier, rue, repère" value={f.address} onChangeText={set('address')} />
          </>
        );
      case 'logo':
        return photoBox(logo, 'Ajouter le logo ou une photo', () => pick(setLogo));
      case 'vehicle':
        return (
          <>
            {label('Type de véhicule')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {VEHICLES.map((v) => (
                <Pressable key={v.k} onPress={() => set('vehicle')(v.k)} style={[chip(f.vehicle === v.k), { minWidth: '47%', alignItems: 'center' }]}>
                  <Text style={chipText(f.vehicle === v.k)}>{v.l}</Text>
                </Pressable>
              ))}
            </View>
            {f.vehicle !== 'velo' ? <Field icon="car" label="Numéro d’immatriculation" placeholder="Ex. RC 1234 A" value={f.plate} onChangeText={(v) => set('plate')(v.toUpperCase())} autoCapitalize="characters" /> : null}
          </>
        );
      case 'id':
        return (
          <>
            {label('Type de pièce')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {DOCS.map((d) => (
                <Pressable key={d} onPress={() => set('doc')(d)} style={chip(f.doc === d)}>
                  <Text style={chipText(f.doc === d)}>{d}</Text>
                </Pressable>
              ))}
            </View>
            {photoBox(idDoc, 'Photographier la pièce', () => pick(setIdDoc))}
            <Text style={[styles.muted, { fontSize: 12.5 }]}>Premier mois gratuit. Ensuite, le badge vérifié (6 $) est obligatoire pour continuer à recevoir des courses.</Text>
          </>
        );
      case 'password':
        return (
          <>
            {pwField()}
            <Text style={[styles.muted, { fontSize: 11.5 }]}>En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité de Bitiki.</Text>
          </>
        );
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#fff' }} />
      {/* Vagues bleu et orange avec la silhouette de la ville, en bas de l'écran */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <View style={styles.row}>
          <Pressable onPress={prev} hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={NAVY} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 26, color: '#E8213B', letterSpacing: -1 }}>Bitiki</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 14, paddingBottom: 150 }} keyboardShouldPersistTaps="handled">
        <StepAnim k={`${role}-${key}`} back={back}>
          {step === 0 ? (
            <View style={{ height: 150, marginBottom: 10, alignItems: 'center', justifyContent: 'flex-end' }}>
              <View style={{ position: 'absolute', bottom: 0, width: 140, height: 140, borderRadius: 70, backgroundColor: '#FFEDEF', borderWidth: 3, borderColor: '#fff' }} />
              <Image source={people.woman_phone} style={{ width: 170, height: 150 }} contentFit="contain" contentPosition="bottom" />
            </View>
          ) : null}
          <Text style={{ fontFamily: F.heavy, fontSize: 22, color: NAVY }}>{TITLES[key][0]}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 14.5, color: '#6B6B70', marginTop: -6, marginBottom: 8 }}>{TITLES[key][1]}</Text>
          {content()}
        </StepAnim>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 14, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: LINE }}>
        <Pressable onPress={busy ? undefined : next} style={({ pressed }) => ({ height: 50, borderRadius: 8, backgroundColor: '#E8213B', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontFamily: F.bold, fontSize: 16, color: '#fff' }}>{busy || (last ? 'Créer mon compte' : 'Continuer')}</Text>
        </Pressable>
        <View style={[styles.row, { justifyContent: 'center', gap: 14, paddingTop: 10 }]}>
          {['Gratuit', '30 secondes', 'Sans e-mail'].map((t) => (
            <View key={t} style={[styles.row, { gap: 4 }]}>
              <Ionicons name="checkmark-circle" size={14} color="#00A650" />
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: '#52525B' }}>{t}</Text>
            </View>
          ))}
        </View>
        {step === 0 ? (
          <Pressable onPress={() => router.replace('/login')} style={{ alignSelf: 'center', paddingTop: 12 }}>
            <Text style={{ fontFamily: F.body, color: '#52525B', fontSize: 14 }}>
              Déjà un compte ? <Text style={{ color: '#B8001F', fontFamily: F.semibold }}>Se connecter</Text>
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <Pressable onPress={() => setPicker(false)} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' }} />
        <View style={{ height: '80%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: insets.bottom + 8 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.border, marginBottom: 8 }} />
          <Text style={{ fontFamily: F.display, fontSize: 17, color: C.text, paddingHorizontal: 20, marginBottom: 6 }}>Votre pays</Text>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <Input icon="search" placeholder="Rechercher un pays ou un indicatif" value={q} onChangeText={setQ} autoCorrect={false} />
          </View>
          <FlatList
            data={searchCountries(q)}
            keyExtractor={(c) => c.code}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item: c }) => (
              <Pressable
                onPress={() => {
                  setCountry(c);
                  setPicker(false);
                  setQ('');
                }}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, backgroundColor: c.code === country.code ? C.primarySoft : '#fff' }}>
                <Flag code={c.code} size={24} />
                <RNText style={{ flex: 1, marginLeft: 12, fontFamily: F.semibold, fontSize: 15, color: C.text }}>{c.name}</RNText>
                <RNText style={{ fontFamily: F.bold, fontSize: 14, color: C.muted }}>+{c.dial}</RNText>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}
