import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, View } from 'react-native';

import { Text } from '@/components/T';
import { Logo } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F } from '@/lib/theme';

export const BIO_KEY = 'bitiki_bio_lock';
const AWAY_MS = 60_000; // verrouille si l'app est restée plus d'une minute en arrière-plan

/** L'appareil sait-il déverrouiller par Face ID / empreinte ? */
export async function bioAvailable() {
  if (Platform.OS === 'web') return false;
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

export async function bioName() {
  try {
    const t = await LocalAuthentication.supportedAuthenticationTypesAsync();
    return t.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) ? 'Face ID' : 'l’empreinte digitale';
  } catch {
    return 'l’empreinte digitale';
  }
}

export async function bioCheck(promptMessage = 'Déverrouiller Bitiki') {
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Annuler', disableDeviceFallback: false });
    return r.success;
  } catch {
    return false;
  }
}

/** Écran de verrouillage Bitiki : Face ID ou empreinte à l'ouverture, si l'option est activée. */
export function BioLock() {
  const { session } = useSession();
  const [locked, setLocked] = useState(false);
  const away = useRef(0);
  const busy = useRef(false);

  const unlock = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const ok = await bioCheck();
    busy.current = false;
    if (ok) setLocked(false);
  }, []);

  const lockIfNeeded = useCallback(async () => {
    if (!session) return;
    const on = (await AsyncStorage.getItem(BIO_KEY).catch(() => null)) === '1';
    if (on && (await bioAvailable())) {
      setLocked(true);
      unlock();
    }
  }, [session, unlock]);

  // À l'ouverture de l'app.
  useEffect(() => {
    Promise.resolve().then(lockIfNeeded);
  }, [lockIfNeeded]);

  // Au retour après plus d'une minute.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now();
      if (s === 'active' && away.current && Date.now() - away.current > AWAY_MS) lockIfNeeded();
    });
    return () => sub.remove();
  }, [lockIfNeeded]);

  if (!locked || !session) return null;
  return (
    <Modal visible animationType="fade" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 40 }}>
          <Logo height={30} />
        </View>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="finger-print" size={56} color="#fff" />
        </View>
        <Text style={{ fontFamily: F.heavy, fontSize: 22, color: '#fff', marginTop: 20 }}>Bitiki est verrouillé</Text>
        <Text style={{ fontFamily: F.medium, fontSize: 14, color: '#FFE4E8', marginTop: 6, textAlign: 'center' }}>Utilisez Face ID ou votre empreinte pour continuer.</Text>
        <Pressable onPress={unlock} style={{ alignSelf: 'stretch', height: 52, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 32 }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.primary }}>Déverrouiller</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
