import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Pressable, Text as RNText, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { Flag } from '@/components/brand';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, FadeIn, Input, Logo, Pressy, styles } from '@/components/ui';
import { localDigits, loginCandidates, PHONE_COUNTRIES, type PhoneCountry, passwordScore, phoneValid, searchCountries } from '@/lib/phones';
import { friendlyError, strongPassword, supabase } from '@/lib/supabase';
import { C, F, people } from '@/lib/theme';

WebBrowser.maybeCompleteAuthSession();

/** Connexion / création de compte : écran fixe qui tient sur l'écran (pas de défilement façon page web). */
export default function Login() {
  const insets = useSafeAreaInsets();
  const [signup, setSignup] = useState(false);
  const [useMail, setUseMail] = useState(false);
  const [country, setCountry] = useState<PhoneCountry>(() => PHONE_COUNTRIES.find((x) => x.code === 'GN') ?? PHONE_COUNTRIES[0]);
  const [picker, setPicker] = useState(false);
  const [countryQ, setCountryQ] = useState('');
  const [confirm, setConfirm] = useState('');
  const dial = '+' + country.dial;
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('last_email').then((e) => e && setEmail(e));
    AsyncStorage.getItem('last_phone').then((p) => {
      if (!p) return;
      const [d, n] = p.split('|');
      const c = PHONE_COUNTRIES.find((x) => x.code === d || '+' + x.dial === d);
      if (c) setCountry(c);
      if (n) setPhone(n);
    });
  }, []);

  /** Numéro complet (indicatif + numéro, sans le 0 du début) → identifiant de connexion interne. */
  const phoneDigits = () => (country.dial + localDigits(country, phone)).slice(0, 15);

  /** Compte au numéro de téléphone : création sans e-mail ni code, puis connexion directe. */
  const submitPhone = async () => {
    const digits = phoneDigits();
    if (!phoneValid(country, phone) || digits.length < 9)
      return Alert.alert('Numéro invalide', `Pour ${country.name}, le numéro a ${country.len.join(' ou ')} chiffres. Exemple : ${country.example}`);
    if (password.length < 8 || (signup && !strongPassword(password)))
      return Alert.alert('Mot de passe', '8 caractères minimum, avec au moins une lettre et un chiffre.');
    if (signup && confirm !== password) return Alert.alert('Mot de passe', 'Les deux mots de passe ne sont pas identiques.');
    setLoading(true);
    try {
      await AsyncStorage.setItem('last_phone', `${country.code}|${phone}`);
      const login = `${digits}@tel.bitiki.app`;
      if (signup) {
        const { data, error } = await supabase.functions.invoke('signup-phone', { body: { phone: digits, password } });
        const code = (data as { error?: string } | null)?.error ?? (error ? await (error as { context?: Response }).context?.json?.().then((b: { error?: string }) => b?.error).catch(() => '') : '');
        if (code === 'phone_taken') {
          // Numéro déjà inscrit : on tente la connexion avec ce mot de passe.
          const { error: e3 } = await supabase.auth.signInWithPassword({ email: login, password });
          if (e3) return Alert.alert('Numéro déjà utilisé', 'Ce numéro a déjà un compte. Connectez-vous avec son mot de passe.');
          return;
        }
        if (code === 'rate_limited') return Alert.alert('Bitiki', 'Trop de comptes créés depuis ce réseau. Réessayez dans une heure.');
        if (code === 'bad_phone') return Alert.alert('Numéro invalide', 'Vérifiez l’indicatif du pays et le numéro.');
        if (error || code) throw error ?? new Error(code);
      }
      // Connexion : le numéro tel qu'enregistré, puis la variante avec ou sans 0 de tête (anciens comptes).
      let error: { message: string } | null = null;
      for (const d of signup ? [digits] : loginCandidates(country, phone)) {
        ({ error } = await supabase.auth.signInWithPassword({ email: `${d}@tel.bitiki.app`, password }));
        if (!error || !/invalid login|invalid credentials/i.test(error.message)) break;
      }
      if (error) {
        if (/invalid login|invalid credentials/i.test(error.message))
          return Alert.alert('Connexion impossible', 'Numéro ou mot de passe incorrect. Si vous avez oublié votre mot de passe, contactez le support Bitiki sur WhatsApp.', [
            { text: 'Support WhatsApp', onPress: () => Linking.openURL('https://wa.me/224620657693') },
            { text: 'Fermer', style: 'cancel' },
          ]);
        throw error;
      }
    } catch (e) {
      Alert.alert('BITIKI', friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  /** Mot de passe oublié (compte au numéro) : le support Bitiki remet un nouveau mot de passe, par WhatsApp. */
  const forgotPhone = () => {
    const n = phone.trim() ? `${dial} ${phone.trim()}` : '';
    Alert.alert(
      'Mot de passe oublié',
      'Écrivez au support Bitiki sur WhatsApp depuis le numéro de votre compte. Nous vous envoyons un nouveau mot de passe.',
      [
        { text: 'Écrire sur WhatsApp', onPress: () => Linking.openURL(`https://wa.me/224620657693?text=${encodeURIComponent(`Bonjour, j'ai oublié mon mot de passe Bitiki. Numéro du compte : ${n}`)}`) },
        { text: 'Annuler', style: 'cancel' },
      ],
    );
  };

  const submit = async () => {
    if (!useMail) return submitPhone();
    const mail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(mail)) return Alert.alert('E-mail invalide', 'Vérifiez votre adresse e-mail.');
    if (password.length < 8 || (signup && !strongPassword(password)))
      return Alert.alert('Mot de passe', '8 caractères minimum, avec au moins une lettre et un chiffre.');
    setLoading(true);
    try {
      await AsyncStorage.setItem('last_email', mail);
      if (signup) {
        const { data, error } = await supabase.auth.signUp({ email: mail, password, options: { data: { password_set: true } } });
        // Adresse déjà inscrite : on tente directement la connexion avec ce mot de passe au lieu de bloquer.
        const exists = (error && /already|registered|exists/i.test(error.message)) || (data?.user && data.user.identities?.length === 0);
        if (exists) {
          const { error: e3 } = await supabase.auth.signInWithPassword({ email: mail, password });
          if (e3) throw new Error('already_registered');
          return;
        }
        if (error) throw error;
        // Comptes confirmés automatiquement par le serveur : on entre directement, sans code e-mail.
        if (!data.session) {
          const { error: e2 } = await supabase.auth.signInWithPassword({ email: mail, password });
          if (e2) throw e2;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (error) {
          throw error;
        }
      }
    } catch (e) {
      const msg = friendlyError(e);
      const m = String((e as { message?: string })?.message ?? '');
      // Mauvais mot de passe ou compte Google : on propose directement les deux sorties au lieu de bloquer.
      if (/invalid login|invalid credentials|already_registered/i.test(m)) {
        Alert.alert('Connexion impossible', `${msg}\n\nSi vous avez créé ce compte avec Google, utilisez « Continuer avec Google ».`, [
          { text: 'Mot de passe oublié', onPress: () => router.push({ pathname: '/forgot', params: { email: mail } }) },
          { text: 'Continuer avec Google', onPress: () => withGoogle() },
          { text: 'Fermer', style: 'cancel' },
        ]);
      } else Alert.alert('BITIKI', msg);
    } finally {
      setLoading(false);
    }
  };

  /** « Continuer avec Google » : navigateur intégré puis retour automatique dans l'application. */
  const withGoogle = async () => {
    setGoogle(true);
    try {
      // Dans l'APK : adresse de retour déjà autorisée dans Supabase (sinon Supabase renvoie vers « localhost »).
      const redirectTo =
        Constants.executionEnvironment === 'storeClient' ? Linking.createURL('login-callback') : 'com.amadoutechnology.ballal://login-callback';
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
      if (error || !data.url) throw error ?? new Error('oauth');
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type === 'success') {
        // Google renvoie soit les jetons après « # » (flux implicite), soit ?code= (flux PKCE), soit une erreur.
        const u = new URL(res.url);
        const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
        const err = hash.get('error_description') || u.searchParams.get('error_description');
        if (err) throw new Error(err.replace(/\+/g, ' '));
        const access_token = hash.get('access_token');
        const refresh_token = hash.get('refresh_token');
        const code = u.searchParams.get('code');
        if (access_token && refresh_token) {
          const { error: e2 } = await supabase.auth.setSession({ access_token, refresh_token });
          if (e2) throw e2;
        } else if (code) {
          const { error: e2 } = await supabase.auth.exchangeCodeForSession(code);
          if (e2 && !(await supabase.auth.getSession()).data.session) throw e2;
        }
        if (!(await supabase.auth.getSession()).data.session) throw new Error('Connexion Google interrompue. Réessayez.');
      }
    } catch (e) {
      Alert.alert('BITIKI', friendlyError(e));
    } finally {
      setGoogle(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }} behavior="padding">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 12 }}>
        {/* Haut d'écran : la dame au téléphone, détourée (sans fond, non rognée), logo à droite */}
        <View style={{ flex: 1, minHeight: 150, maxHeight: 320 }}>
          <View style={{ position: 'absolute', inset: 0, backgroundColor: '#EAF1FF', borderBottomLeftRadius: 40, borderBottomRightRadius: 100 }} />
          <View style={{ position: 'absolute', right: -60, top: -40, width: 220, height: 220, borderRadius: 110, backgroundColor: C.primary }} />
          <View style={{ position: 'absolute', left: 10, bottom: 0, top: insets.top + 30, width: '62%', alignItems: 'center', justifyContent: 'flex-end' }}>
            <View style={{ position: 'absolute', bottom: 0, width: '92%', aspectRatio: 1, maxHeight: '88%', borderRadius: 999, backgroundColor: 'rgba(26,86,219,0.12)', borderWidth: 3, borderColor: '#fff' }} />
            <Image source={people.woman_phone} style={{ width: '100%', height: '100%' }} contentFit="contain" contentPosition="bottom" />
          </View>
          <View style={{ position: 'absolute', right: 16, top: insets.top + 54, backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Logo height={22} />
          </View>
        </View>

        <FadeIn index={1} style={{ paddingHorizontal: 24, paddingTop: 12 }}>
          <Text style={[styles.h1, { fontSize: 24 }]}>{signup ? 'Créer un compte' : 'Connexion'}</Text>
          <Text style={[styles.muted, { fontSize: 14, marginTop: 2 }]}>
            {signup ? 'Inscription gratuite.' : 'Entrez votre numéro et votre mot de passe.'}
          </Text>

          {/* 1 toucher : Google */}
          <Pressy onPress={withGoogle} disabled={google} style={{ marginTop: 16 }}>
            <View style={[styles.row, { justifyContent: 'center', height: 48, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D4D4D8' }]}>
              <Image source={require('../../../assets/google-g.png')} style={{ width: 22, height: 22, marginRight: 12 }} />
              <Text style={{ fontFamily: F.bold, fontSize: 15.5, color: C.text }}>{google ? 'Ouverture…' : 'Continuer avec Google'}</Text>
            </View>
          </Pressy>

          <View style={[styles.row, { marginVertical: 14 }]}>
            <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
            <Text style={[styles.muted, { marginHorizontal: 12, fontSize: 13 }]}>{useMail ? 'ou avec votre e-mail' : 'ou avec votre numéro'}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
          </View>

          <View style={{ gap: 10 }}>
            {!useMail ? (
              <View style={[styles.row, { gap: 8 }]}>
                <Pressable onPress={() => setPicker(true)} style={{ height: 52, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.field, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Flag code={country.code} size={20} />
                  <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>{dial}</Text>
                  <Ionicons name="chevron-down" size={14} color={C.muted} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Input icon="call-outline" placeholder={country.example} value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d ]/g, '').slice(0, 16))} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
                </View>
              </View>
            ) : null}
            {useMail ? <Input
              icon="at"
              placeholder="Adresse e-mail"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="username"
            /> : null}
            <Input
              icon="lock-closed-outline"
              placeholder={signup ? 'Créez un mot de passe (8 caractères min.)' : 'Mot de passe'}
              value={password}
              onChangeText={setPassword}
              secure
              autoComplete={signup ? 'new-password' : 'current-password'}
              textContentType={signup ? 'newPassword' : 'password'}
            />
            {signup ? (
              <>
                {/* Force du mot de passe */}
                <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 4 }}>
                  {[0, 1, 2].map((i) => (
                    <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: passwordScore(password) > i ? ['#EF4444', '#1A56DB', '#16A34A'][passwordScore(password) - 1] : C.border }} />
                  ))}
                </View>
                <Input
                  icon="shield-checkmark-outline"
                  placeholder="Confirmez le mot de passe"
                  value={confirm}
                  onChangeText={setConfirm}
                  secure
                  autoComplete="new-password"
                  textContentType="newPassword"
                />
                {confirm.length > 0 && confirm !== password ? <Text style={{ fontFamily: F.semibold, fontSize: 12, color: '#DC2626', marginLeft: 4 }}>Les mots de passe ne sont pas identiques.</Text> : null}
              </>
            ) : null}
          </View>

          {!signup ? (
            <Pressable onPress={() => (useMail ? router.push({ pathname: '/forgot', params: { email } }) : forgotPhone())} style={{ alignSelf: 'flex-end', paddingVertical: 10 }}>
              <Text style={{ color: C.primary, fontFamily: F.bold }}>Mot de passe oublié ?</Text>
            </Pressable>
          ) : (
            <Text style={[styles.muted, { fontSize: 12, marginTop: 6, marginBottom: 10 }]}>
              {signup ? (useMail ? 'Mot de passe : au moins une lettre et un chiffre.' : `Pas de code ni d’e-mail : votre numéro ${dial} devient votre identifiant.`) : ' '}
            </Text>
          )}

          <Button label={signup ? 'Créer mon compte' : 'Se connecter'} icon="arrow-forward" onPress={submit} loading={loading} />

          <Pressable
            onPress={() => {
              // Création de compte : formulaire par profil (client, vendeur, livreur).
              if (!signup) return router.push('/signup');
              setSignup(false);
            }}
            style={{ alignSelf: 'center', paddingVertical: 14 }}>
            <Text style={{ fontFamily: F.medium, color: C.muted, fontSize: 14 }}>
              {signup ? 'Déjà un compte ? ' : 'Pas encore de compte ? '}
              <Text style={{ color: C.primary, fontFamily: F.heavy }}>{signup ? 'Se connecter' : 'Créer un compte'}</Text>
            </Text>
          </Pressable>

          {!signup || useMail ? (
            <Pressable onPress={() => setUseMail(!useMail)} style={{ alignSelf: 'center', paddingBottom: 10 }}>
              <Text style={{ fontFamily: F.semibold, color: C.muted, fontSize: 13 }}>{useMail ? 'Utiliser mon numéro de téléphone' : 'J’ai un compte avec e-mail'}</Text>
            </Pressable>
          ) : null}

          <Text style={[styles.muted, { fontSize: 11.5, textAlign: 'center' }]}>
            En continuant, vous acceptez les conditions d’utilisation et la politique de confidentialité de Bitiki.
          </Text>
        </FadeIn>
      </ScrollView>

      {/* Choix du pays (indicatif) */}
      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <Pressable onPress={() => setPicker(false)} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' }} />
        <View style={{ height: '80%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: insets.bottom + 8 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.border, marginBottom: 8 }} />
          <Text style={{ fontFamily: F.display, fontSize: 17, color: C.text, paddingHorizontal: 20, marginBottom: 6 }}>Votre pays</Text>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <Input icon="search" placeholder="Rechercher un pays ou un indicatif" value={countryQ} onChangeText={setCountryQ} autoCorrect={false} />
          </View>
          <FlatList
            data={searchCountries(countryQ)}
            keyExtractor={(c) => c.code}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item: c }) => (
              <Pressable
                onPress={() => {
                  setCountry(c);
                  setPicker(false);
                  setCountryQ('');
                }}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, backgroundColor: c.code === country.code ? C.primarySoft : '#fff' }}>
                <Flag code={c.code} size={22} />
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
