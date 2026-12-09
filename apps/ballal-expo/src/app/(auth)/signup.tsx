import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentProps, useEffect, useState } from 'react';
import { Alert, Animated, Easing, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text as RNText, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, TextInput } from '@/components/T';

import { Button, Input, styles } from '@/components/ui';
import { optimizePhoto } from '@/lib/images';
import { localDigits, PHONE_COUNTRIES, type PhoneCountry, passwordScore, phoneValid, searchCountries } from '@/lib/phones';
import { useSession } from '@/lib/session';
import { friendlyError, strongPassword, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Role = 'client' | 'seller' | 'courier';
const ROLES: { k: Role; label: string; sub: string; icon: keyof typeof Ionicons.glyphMap; tint: string }[] = [
  { k: 'client', label: 'Client', sub: 'Achetez facilement sur Bitiki', icon: 'person', tint: '#1A56DB' },
  { k: 'seller', label: 'Vendeur professionnel', sub: 'Vendez vos produits avec votre boutique', icon: 'briefcase', tint: '#1A56DB' },
  { k: 'courier', label: 'Livreur', sub: 'Livrez les commandes avec votre véhicule', icon: 'bicycle', tint: '#1A56DB' },
];
type StepKey = 'role' | 'identity' | 'shop' | 'contact' | 'address' | 'logo' | 'vehicle' | 'id' | 'password';
const FLOWS: Record<Role, StepKey[]> = {
  client: ['role', 'identity', 'contact', 'password'],
  seller: ['role', 'identity', 'shop', 'contact', 'address', 'logo', 'password'],
  courier: ['role', 'identity', 'contact', 'address', 'vehicle', 'id', 'password'],
};
const TITLES: Record<StepKey, [string, string]> = {
  role: ['Créer un compte', 'Quel est votre profil ?'],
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


const NAVY = '#0B1F5C';
const LINE = '#E3E8F5';
type IconName = keyof typeof Ionicons.glyphMap;
/** Champ du formulaire : pastille d'icône bleue, carte blanche arrondie, libellé au-dessus. */
function Field({ icon, label, right, secure, style, ...props }: ComponentProps<typeof TextInput> & { icon?: IconName; label?: string; right?: IconName; secure?: boolean }) {
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 8 }}>
      {label ? <Text style={{ fontFamily: F.display, fontSize: 15.5, color: NAVY }}>{label}</Text> : null}
      <View style={[{ flexDirection: 'row', alignItems: 'center', height: 60, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1.5, borderColor: focus ? '#2F6BFF' : LINE, paddingHorizontal: 10, gap: 10, shadowColor: '#1A3FB8', shadowOpacity: focus ? 0.12 : 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }, style]}>
        {icon ? (
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={19} color="#1A47D1" />
          </View>
        ) : <View style={{ width: 4 }} />}
        <TextInput
          {...props}
          secureTextEntry={secure ? hidden : props.secureTextEntry}
          onFocus={(e) => {
            setFocus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            props.onBlur?.(e);
          }}
          placeholderTextColor="#8A94AD"
          style={{ flex: 1, fontFamily: F.semibold, fontSize: 16, color: NAVY, height: '100%' }}
        />
        {secure ? (
          <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color="#8A94AD" />
          </Pressable>
        ) : right ? (
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={right} size={17} color="#1A47D1" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Création de compte en plusieurs étapes, selon le profil : client (court), vendeur ou livreur (détaillé). */
export default function Signup() {
  const insets = useSafeAreaInsets();
  const { refresh } = useSession();
  const params = useLocalSearchParams<{ role?: Role }>();
  const [role, setRole] = useState<Role>(params.role === 'seller' || params.role === 'courier' ? params.role : 'client');
  const [country, setCountry] = useState<PhoneCountry>(() => {
    const region = (Intl.DateTimeFormat().resolvedOptions().locale ?? '').split('-')[1]?.toUpperCase();
    return PHONE_COUNTRIES.find((x) => x.code === region) ?? PHONE_COUNTRIES[0];
  });
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ name: '', birth: '', business: '', phone: '', email: '', password: '', password2: '', city: '', address: '', sector: '', products: '', plate: '', vehicle: 'moto', doc: DOCS[0] });
  const [logo, setLogo] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const score = passwordScore(f.password);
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
      if (k === 'identity') {
        if (f.name.trim().length < 2) return 'Indiquez votre nom complet.';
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
        if (!strongPassword(f.password)) return 'Mot de passe : 8 caractères minimum, avec au moins une lettre et un chiffre.';
        if (f.password !== f.password2) return 'Les deux mots de passe ne sont pas identiques.';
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
        business_name: f.business.trim(),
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
      await refresh();
      router.replace(role === 'seller' ? '/seller' : role === 'courier' ? '/courier' : '/');
    } catch (e) {
      Alert.alert('Bitiki', friendlyError(e));
    } finally {
      setBusy('');
    }
  };

  const chip = (on: boolean) => ({ paddingHorizontal: 16, paddingVertical: 11, borderRadius: 999, borderWidth: 1.5, borderColor: on ? '#2F6BFF' : LINE, backgroundColor: on ? '#E6EEFF' : '#fff' });
  const chipText = (on: boolean) => ({ fontFamily: F.bold, fontSize: 13.5, color: on ? '#1A47D1' : NAVY });
  const label = (t: string) => <Text style={{ fontFamily: F.display, fontSize: 15.5, color: NAVY, marginTop: 4 }}>{t}</Text>;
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
    <Pressable onPress={() => setPicker(true)} style={[styles.row, { height: 60, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1.5, borderColor: LINE, gap: 8, shadowColor: '#1A3FB8', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }, wide ? { alignSelf: 'stretch' } : null]}>
      <RNText style={{ fontSize: 24 }}>{country.flag}</RNText>
      <RNText style={{ fontFamily: F.bold, fontSize: 16, color: NAVY, flexShrink: 1 }} numberOfLines={1}>{wide ? country.name : `+${country.dial}`}</RNText>
      <Ionicons name="chevron-down" size={16} color={NAVY} />
    </Pressable>
  );

  const content = () => {
    switch (key) {
      case 'role':
        return ROLES.map((r) => {
          const on = role === r.k;
          return (
            <Pressable key={r.k} onPress={() => setRole(r.k)} style={[styles.row, { padding: 16, borderRadius: 22, borderWidth: on ? 2 : 1.5, borderColor: on ? '#2F6BFF' : LINE, backgroundColor: on ? '#EEF3FF' : '#fff', shadowColor: '#1A3FB8', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }]}>
              {on ? (
                <LinearGradient colors={['#2F6BFF', '#1A3FB8']} style={{ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={r.icon} size={27} color="#fff" />
                </LinearGradient>
              ) : (
                <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#EEF2FA', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={r.icon} size={27} color="#1A47D1" />
                </View>
              )}
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={{ fontFamily: F.displayHeavy, fontSize: 17, color: NAVY }}>{r.label}</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: '#3D4A6B', marginTop: 2 }}>{r.sub}</Text>
              </View>
              {on ? <Ionicons name="checkmark-circle" size={28} color="#1A47D1" /> : <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#B8C2DA' }} />}
            </Pressable>
          );
        });
      case 'identity':
        return (
          <>
            {role === 'courier' ? photoBox(photo, 'Ajouter ma photo de profil', () => pick(setPhoto, true), true) : null}
            <Field icon="person" label="Nom complet" placeholder="Ex : Mamadou Diallo" value={f.name} onChangeText={set('name')} autoCapitalize="words" />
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
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#E8F8EE', borderRadius: 20, padding: 16, marginTop: 10, gap: 14 }}>
              <Ionicons name="shield-checkmark" size={40} color="#12A150" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.displayHeavy, fontSize: 17, color: '#0B6B3A' }}>100 % sécurisé</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#1F5136', marginTop: 2 }}>Vos données sont protégées par notre système de sécurité.</Text>
              </View>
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
            <Field icon="lock-closed" label="Mot de passe" placeholder="8 caractères minimum" value={f.password} onChangeText={set('password')} secure />
            {f.password ? (
              <View style={[styles.row, { gap: 6 }]}>
                {[0, 1, 2].map((i) => (
                  <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < score ? (score >= 3 ? C.success : score === 2 ? C.accent : '#DC2626') : C.border }} />
                ))}
                <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.muted, marginLeft: 4 }}>{score >= 3 ? 'Fort' : score === 2 ? 'Moyen' : 'Faible'}</Text>
              </View>
            ) : null}
            <Field icon="lock-closed" label="Confirmer le mot de passe" placeholder="Retapez le mot de passe" value={f.password2} onChangeText={set('password2')} secure />
            <Text style={[styles.muted, { fontSize: 11.5 }]}>En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité de Bitiki.</Text>
          </>
        );
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={['#E9F0FF', '#F7F9FF', '#FFFFFF']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      {/* Vagues bleu et orange avec la silhouette de la ville, en bas de l'écran */}
      <Image source={require('../../../assets/signup-waves.webp')} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', aspectRatio: 1080 / 760 }} contentFit="cover" pointerEvents="none" />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <View style={styles.row}>
          <Pressable onPress={prev} hitSlop={10} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#1A3FB8', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
            <Ionicons name="chevron-back" size={22} color={NAVY} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Image source={require('../../../assets/bitiki-logo-full.webp')} style={{ width: 128, height: 62 }} contentFit="contain" />
          </View>
          <View style={{ paddingHorizontal: 14, height: 40, borderRadius: 20, backgroundColor: '#fff', justifyContent: 'center', shadowColor: '#1A3FB8', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: NAVY }}>Étape {step + 1} sur {steps.length}</Text>
          </View>
        </View>
        {/* Barre de progression continue */}
        <View style={{ height: 8, borderRadius: 4, backgroundColor: LINE, marginTop: 18, overflow: 'hidden' }}>
          <LinearGradient colors={['#2F6BFF', '#1A3FB8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${((step + 1) / steps.length) * 100}%`, height: 8, borderRadius: 4 }} />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 160 }} keyboardShouldPersistTaps="handled">
        <StepAnim k={`${role}-${key}`} back={back}>
          <Text style={{ fontFamily: F.displayHeavy, fontSize: 30, color: NAVY, letterSpacing: -0.6 }}>{TITLES[key][0]}</Text>
          <Text style={{ fontFamily: F.medium, fontSize: 16, color: '#3D4A6B', marginTop: -4, marginBottom: 10 }}>{TITLES[key][1]}</Text>
          {content()}
        </StepAnim>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, paddingBottom: insets.bottom + 18 }}>
        <Pressable onPress={busy ? undefined : next} style={{ borderRadius: 32, borderWidth: 2, borderColor: '#fff', shadowColor: '#0B2E9E', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
          <LinearGradient colors={['#2F6BFF', '#0B2E9E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 62, borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <Text style={{ fontFamily: F.displayHeavy, fontSize: 19, color: '#fff' }}>{busy || (last ? 'Créer mon compte' : 'Suivant')}</Text>
            {busy ? null : <Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={22} color="#fff" />}
          </LinearGradient>
        </Pressable>
        {step === 0 ? (
          <Pressable onPress={() => router.replace('/login')} style={{ alignSelf: 'center', paddingTop: 12 }}>
            <Text style={{ fontFamily: F.semibold, color: '#fff', fontSize: 14 }}>
              Déjà un compte ? <Text style={{ color: '#fff', fontFamily: F.heavy, textDecorationLine: 'underline' }}>Se connecter</Text>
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
                <RNText style={{ fontSize: 22 }}>{c.flag}</RNText>
                <RNText style={{ flex: 1, marginLeft: 12, fontFamily: F.semibold, fontSize: 15, color: C.text }}>{c.name}</RNText>
                <RNText style={{ fontFamily: F.bold, fontSize: 14, color: C.muted }}>+{c.dial}</RNText>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
