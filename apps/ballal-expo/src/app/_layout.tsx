import { useFonts } from 'expo-font';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View, KeyboardAvoidingView } from 'react-native';
import { Text } from '@/components/T';
import { WelcomeHost } from '@/components/WelcomeDone';
import { BioLock } from '@/components/BioLock';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadRates } from '@/lib/money';
import { usePush } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { useRole } from '@/lib/role';
import { needsPassword } from '@/lib/supabase';
import { C, fontAssets } from '@/lib/theme';

// Garde l'écran de démarrage natif affiché pendant le chargement des polices.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 400, fade: true });

/** Garde de navigation : compte obligatoire, profil à compléter, sinon l'accueil. */
function Guard() {
  const { ready, session, needsSetup, onboardingSeen, profile } = useSession();
  const segments = useSegments() as string[];
  const router = useRouter();
  const nav = useRootNavigationState();
  const navReady = !!nav?.key;
  const homed = useRef(false);
  const role = useRole();
  // Notifications push : seulement une fois connecté et l'inscription terminée.
  usePush(ready && navReady && session && !needsSetup ? session.user.id : undefined);

  useEffect(() => {
    // On attend que la navigation soit montée avant toute redirection.
    if (!ready || !navReady) return;
    const group = segments[0];
    const inAuth = group === '(auth)';
    // Retour de Google : l'écran login-callback finalise la connexion lui-même.
    // Conditions générales : consultables à tout moment, même avant la création du compte.
    if (group === 'login-callback' || group === 'payment-return' || group === 'legal') return;
    if (!session) {
      const target = onboardingSeen ? '/login' : '/welcome';
      if (!inAuth) router.replace(target);
      return;
    }
    if (!profile) return; // profil en cours de chargement
    if (needsSetup) {
      if (segments[1] !== 'setup') router.replace('/setup');
      return;
    }
    // Compte Google sans mot de passe : création du mot de passe obligatoire.
    if (needsPassword(session.user)) {
      if (segments[1] !== 'new-password') router.replace('/new-password');
      return;
    }
    // Livreur ou vendeur : son espace s'ouvre directement après la connexion et à l'ouverture de l'app.
    if (!role) return; // rôle en cours de chargement
    const home = role === 'courier' ? '/courses' : role === 'seller' ? '/dashboard' : '/';
    if (inAuth && segments[1] !== 'new-password') {
      homed.current = true;
      router.replace(home);
      return;
    }
    if (!homed.current) {
      homed.current = true;
      const atHome = group === '(tabs)' && (!segments[1] || segments[1] === 'index');
      if (atHome && home !== '/') router.replace(home);
    }
  }, [ready, navReady, session, needsSetup, onboardingSeen, profile, segments, router, role]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: C.bg },
        animation: 'slide_from_right',
      }}>
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      <Stack.Screen name="pro/[id]" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="market/[id]" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="market/new" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="legal" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="assistant" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="boost" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="admin" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="invite" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="chat/[id]" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: '#EEF3FC' } }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts(fontAssets);
  const [rates, setRates] = useState(false);
  useEffect(() => {
    // Taux du dollar chargé avant l'affichage (au plus 2,5 s d'attente).
    const t = setTimeout(() => setRates(true), 2500);
    loadRates()
      .catch(() => undefined)
      .finally(() => setRates(true));
    return () => clearTimeout(t);
  }, []);
  const ok = (loaded || !!fontError) && rates;
  useEffect(() => {
    if (ok) SplashScreen.hide();
  }, [ok]);
  if (!ok) return null;
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        {/* Clavier : tout l'écran remonte au-dessus du clavier, partout dans l'app. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <Guard />
        </KeyboardAvoidingView>
        <WelcomeHost />
        <BioLock />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

/** Filet de sécurité : une erreur affiche cet écran au lieu de fermer l'application. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#fff' }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: '#0F172A', textAlign: 'center' }}>Oups, un souci est survenu</Text>
      <Text style={{ marginTop: 10, color: '#64748B', textAlign: 'center' }}>Touchez « Réessayer ». Si le problème revient, envoyez une capture de cet écran au support.</Text>
      <Text selectable style={{ marginTop: 14, color: '#94A3B8', fontSize: 12, textAlign: 'center' }}>{String(error?.message ?? error).slice(0, 300)}</Text>
      <Pressable onPress={retry} style={{ marginTop: 22, backgroundColor: '#E8213B', paddingHorizontal: 28, paddingVertical: 14, borderRadius: 24 }}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>Réessayer</Text>
      </Pressable>
    </View>
  );
}
