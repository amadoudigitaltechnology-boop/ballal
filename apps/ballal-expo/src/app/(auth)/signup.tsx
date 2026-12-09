import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text as RNText, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/T';

import { Button, FadeIn, Input, styles } from '@/components/ui';
import { optimizePhoto } from '@/lib/images';
import { localDigits, PHONE_COUNTRIES, type PhoneCountry, passwordScore, phoneValid, searchCountries } from '@/lib/phones';
import { useSession } from '@/lib/session';
import { friendlyError, strongPassword, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Role = 'client' | 'seller' | 'courier';
const ROLES: { k: Role; label: string; sub: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { k: 'client', label: 'Client', sub: 'J’achète', icon: 'bag-handle-outline' },
  { k: 'seller', label: 'Vendeur', sub: 'Je vends', icon: 'storefront-outline' },
  { k: 'courier', label: 'Livreur', sub: 'Je livre', icon: 'bicycle-outline' },
];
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

/** Création de compte selon le profil : client (court), vendeur ou livreur (détaillé). */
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
  const [f, setF] = useState({ name: '', business: '', phone: '', email: '', password: '', city: '', address: '', sector: '', products: '', plate: '', vehicle: 'moto', doc: DOCS[0] });
  const [logo, setLogo] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const score = passwordScore(f.password);

  const pick = async (setter: (u: string) => void, camera = false) => {
    const r = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: true, aspect: [1, 1] })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled && r.assets[0]) setter(r.assets[0].uri);
  };

  const check = (): string | null => {
    if (f.name.trim().length < 2) return 'Indiquez votre nom complet.';
    if (!phoneValid(country, f.phone)) return `Numéro invalide pour ${country.name}. Exemple : ${country.example}`;
    if (!strongPassword(f.password)) return 'Mot de passe : 8 caractères minimum, avec au moins une lettre et un chiffre.';
    if (role === 'client') return null;
    if (!isEmail(f.email)) return 'Indiquez une adresse e-mail valide.';
    if (f.city.trim().length < 2) return 'Indiquez votre ville.';
    if (f.address.trim().length < 3) return role === 'seller' ? 'Indiquez l’adresse de votre boutique.' : 'Indiquez votre adresse.';
    if (role === 'seller') {
      if (f.business.trim().length < 2) return 'Indiquez le nom de votre entreprise ou boutique.';
      if (!f.sector) return 'Choisissez votre secteur d’activité.';
      if (f.products.trim().length < 2) return 'Indiquez le type de produits que vous vendez.';
      if (!logo) return 'Ajoutez le logo ou une photo de votre boutique.';
    } else {
      if (f.plate.trim().length < 3 && f.vehicle !== 'velo') return 'Indiquez le numéro d’immatriculation de votre véhicule.';
      if (!photo) return 'Ajoutez votre photo de profil.';
      if (!idDoc) return 'Ajoutez la photo de votre pièce d’identité.';
    }
    return null;
  };

  const submit = async () => {
    const err = check();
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

  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: on ? C.primary : C.field });
  const label = (t: string) => <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text, marginTop: 6 }}>{t}</Text>;
  const photoBox = (uri: string | null, text: string, onPress: () => void, round = false) => (
    <Pressable onPress={onPress} style={[styles.row, { backgroundColor: C.field, borderRadius: 14, padding: 10, gap: 12 }]}>
      {uri ? (
        <Image source={{ uri }} style={{ width: 52, height: 52, borderRadius: round ? 26 : 12 }} contentFit="cover" />
      ) : (
        <View style={{ width: 52, height: 52, borderRadius: round ? 26 : 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="camera-outline" size={22} color={C.primary} />
        </View>
      )}
      <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{uri ? `${text} : ajoutée` : text}</Text>
      {uri ? <Ionicons name="checkmark-circle" size={20} color={C.success} /> : null}
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30, gap: 10 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ alignSelf: 'flex-start' }}>
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <Text style={[styles.h1, { fontSize: 28 }]}>Créer un compte</Text>
        <Text style={[styles.muted, { marginBottom: 6 }]}>Choisissez votre profil.</Text>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {ROLES.map((r) => {
            const on = role === r.k;
            return (
              <Pressable key={r.k} onPress={() => setRole(r.k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 16, borderWidth: 1.5, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primarySoft : '#fff' }}>
                <Ionicons name={r.icon} size={24} color={on ? C.primary : C.muted} />
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: on ? C.primary : C.text, marginTop: 4 }}>{r.label}</Text>
                <Text style={{ fontFamily: F.semibold, fontSize: 11.5, color: C.muted }}>{r.sub}</Text>
              </Pressable>
            );
          })}
        </View>

        <FadeIn key={role} style={{ gap: 10, marginTop: 6 }}>
          <Input icon="person-outline" placeholder="Nom complet" value={f.name} onChangeText={set('name')} autoCapitalize="words" />
          {role === 'seller' ? <Input icon="storefront-outline" placeholder="Nom de l’entreprise ou de la boutique" value={f.business} onChangeText={set('business')} autoCapitalize="words" /> : null}

          <View style={[styles.row, { gap: 8 }]}>
            <Pressable onPress={() => setPicker(true)} style={[styles.row, { height: 54, paddingHorizontal: 12, borderRadius: 16, backgroundColor: C.field, gap: 6 }]}>
              <RNText style={{ fontSize: 22 }}>{country.flag}</RNText>
              <RNText style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>+{country.dial}</RNText>
              <Ionicons name="chevron-down" size={14} color={C.muted} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Input icon="call-outline" placeholder={country.example || 'Numéro de téléphone'} value={f.phone} onChangeText={(v) => set('phone')(v.replace(/[^\d ]/g, '').slice(0, 18))} keyboardType="phone-pad" />
            </View>
          </View>
          {role !== 'client' ? <Input icon="mail-outline" placeholder="Adresse e-mail" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" /> : null}
          <Input icon="lock-closed-outline" placeholder="Mot de passe (8 caractères min.)" value={f.password} onChangeText={set('password')} secure />
          {f.password ? (
            <View style={[styles.row, { gap: 6 }]}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < score ? (score >= 3 ? C.success : score === 2 ? C.accent : '#DC2626') : C.border }} />
              ))}
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.muted, marginLeft: 4 }}>{score >= 3 ? 'Fort' : score === 2 ? 'Moyen' : 'Faible'}</Text>
            </View>
          ) : null}

          {role !== 'client' ? (
            <>
              {label('Pays et ville')}
              <View style={[styles.row, { gap: 8 }]}>
                <Pressable onPress={() => setPicker(true)} style={[styles.row, { height: 54, paddingHorizontal: 12, borderRadius: 16, backgroundColor: C.field, gap: 6, maxWidth: '50%' }]}>
                  <RNText style={{ fontSize: 20 }}>{country.flag}</RNText>
                  <RNText style={{ fontFamily: F.bold, fontSize: 14, color: C.text }} numberOfLines={1}>{country.name}</RNText>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Input icon="business-outline" placeholder="Ville" value={f.city} onChangeText={set('city')} autoCapitalize="words" />
                </View>
              </View>
              <Input icon="location-outline" placeholder={role === 'seller' ? 'Adresse professionnelle' : 'Adresse (quartier, rue)'} value={f.address} onChangeText={set('address')} />
            </>
          ) : null}

          {role === 'seller' ? (
            <>
              {label('Secteur d’activité')}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SECTORS.map((s) => (
                  <Pressable key={s} onPress={() => set('sector')(s)} style={chip(f.sector === s)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: f.sector === s ? '#fff' : C.text }}>{s}</Text>
                  </Pressable>
                ))}
              </View>
              <Input icon="pricetags-outline" placeholder="Types de produits vendus (ex. chaussures, sacs)" value={f.products} onChangeText={set('products')} />
              {label('Logo ou photo de la boutique')}
              {photoBox(logo, 'Logo de la boutique', () => pick(setLogo))}
            </>
          ) : null}

          {role === 'courier' ? (
            <>
              {label('Type de véhicule')}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {VEHICLES.map((v) => (
                  <Pressable key={v.k} onPress={() => set('vehicle')(v.k)} style={chip(f.vehicle === v.k)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: f.vehicle === v.k ? '#fff' : C.text }}>{v.l}</Text>
                  </Pressable>
                ))}
              </View>
              {f.vehicle !== 'velo' ? <Input icon="car-outline" placeholder="Numéro d’immatriculation" value={f.plate} onChangeText={(v) => set('plate')(v.toUpperCase())} autoCapitalize="characters" /> : null}
              {label('Photo de profil')}
              {photoBox(photo, 'Photo de profil', () => pick(setPhoto, true), true)}
              {label('Pièce d’identité')}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {DOCS.map((d) => (
                  <Pressable key={d} onPress={() => set('doc')(d)} style={chip(f.doc === d)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: f.doc === d ? '#fff' : C.text }}>{d}</Text>
                  </Pressable>
                ))}
              </View>
              {photoBox(idDoc, 'Photo de la pièce', () => pick(setIdDoc))}
              <Text style={[styles.muted, { fontSize: 12 }]}>Premier mois gratuit. Ensuite, le badge vérifié (6 $) est obligatoire pour continuer à recevoir des courses.</Text>
            </>
          ) : null}

          <Button label={busy || 'Créer mon compte'} icon="arrow-forward" onPress={submit} loading={!!busy} style={{ marginTop: 10 }} />
          <Pressable onPress={() => router.replace('/login')} style={{ alignSelf: 'center', paddingVertical: 12 }}>
            <Text style={{ fontFamily: F.medium, color: C.muted, fontSize: 14 }}>
              Déjà un compte ? <Text style={{ color: C.primary, fontFamily: F.heavy }}>Se connecter</Text>
            </Text>
          </Pressable>
          <Text style={[styles.muted, { fontSize: 11.5, textAlign: 'center' }]}>En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité de Bitiki.</Text>
        </FadeIn>
      </ScrollView>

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
