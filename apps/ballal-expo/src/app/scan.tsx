import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/T';
import { receiptFromScan } from '@/lib/codes';
import { gnf } from '@/lib/market';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Result = { ok: boolean; code?: string; receipt?: string; date?: string; total_gnf?: number; items?: number; first_item?: string; seller?: string; buyer?: string };

/** Vérifier un reçu : scan du QR code ou du code-barres, ou saisie du numéro ; Bitiki dit s'il est authentique. */
export default function Scan() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ code?: string }>();
  const [perm, ask] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const lock = useRef(false);

  const check = async (raw: string) => {
    const code = receiptFromScan(raw);
    if (!code) {
      setRes({ ok: false });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc('verify_receipt', { p_code: code });
    setBusy(false);
    setRes(error ? { ok: false } : (data as Result));
  };
  useEffect(() => {
    const c = params.code;
    if (c) Promise.resolve().then(() => check(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  return (
    <View style={{ flex: 1, backgroundColor: '#F5F5F5' }}>
      <View style={{ paddingTop: insets.top, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', height: insets.top + 52, paddingHorizontal: 6 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-back" size={24} color={C.text} />
        </Pressable>
        <Text style={{ flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 17, color: C.text, marginRight: 44 }}>Vérifier un reçu</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        {res ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden' }}>
            <View style={{ backgroundColor: res.ok ? C.green : C.primary, padding: 18, alignItems: 'center' }}>
              <Ionicons name={res.ok ? 'shield-checkmark' : 'warning'} size={44} color="#fff" />
              <Text style={{ fontFamily: F.heavy, fontSize: 20, color: '#fff', marginTop: 6 }}>{res.ok ? 'Reçu authentique' : 'Reçu non reconnu'}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: '#fff', marginTop: 2, textAlign: 'center' }}>
                {res.ok ? 'Généré par Bitiki pour une commande livrée.' : 'Ce reçu n’existe pas chez Bitiki : il est faux ou a été modifié.'}
              </Text>
            </View>
            {res.ok ? (
              <View style={{ padding: 16, gap: 6 }}>
                <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.muted }}>Comparez avec le reçu présenté :</Text>
                {(
                  [
                    ['N° de reçu', res.receipt],
                    ['Commande', res.code],
                    ['Date', res.date ? new Date(res.date).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''],
                    ['Montant total', gnf(Number(res.total_gnf ?? 0))],
                    ['Article', `${res.first_item ?? ''}${(res.items ?? 0) > 1 ? ` (+${(res.items ?? 1) - 1})` : ''}`],
                    ['Vendeur', res.seller],
                    ['Client', res.buyer],
                  ] as const
                ).map(([k, v]) => (
                  <View key={k} style={{ flexDirection: 'row' }}>
                    <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, color: C.muted }}>{k}</Text>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text, flexShrink: 1, textAlign: 'right' }}>{v || '—'}</Text>
                  </View>
                ))}
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.primary, marginTop: 6 }}>Si un montant ou un nom ne correspond pas, le reçu a été truqué.</Text>
              </View>
            ) : null}
            <Pressable onPress={() => { setRes(null); lock.current = false; }} style={{ margin: 14, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#D4D4D8', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.text }}>Vérifier un autre reçu</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
              {perm?.granted ? (
                <CameraView
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
                  barcodeScannerSettings={{ barcodeTypes: ['qr', 'code39'] }}
                  onBarcodeScanned={({ data }) => {
                    if (lock.current) return;
                    lock.current = true;
                    check(data);
                  }}
                />
              ) : (
                <Pressable onPress={ask} style={{ alignItems: 'center', padding: 20 }}>
                  <Ionicons name="camera" size={38} color="#fff" />
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff', marginTop: 8 }}>Autoriser l’appareil photo</Text>
                </Pressable>
              )}
              <View pointerEvents="none" style={{ width: 200, height: 200, borderWidth: 3, borderColor: '#fff', borderRadius: 18, opacity: 0.9 }} />
              {busy ? <ActivityIndicator color="#fff" style={{ position: 'absolute' }} size="large" /> : null}
            </View>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.muted, textAlign: 'center' }}>Visez le QR code ou le code-barres du reçu.</Text>
            <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12, gap: 8 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text }}>Ou tapez le numéro du reçu</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput value={manual} onChangeText={(v) => setManual(v.toUpperCase())} placeholder="Ex. 3F9A1C72B0D4" autoCapitalize="characters" maxLength={12} placeholderTextColor="#999" style={{ flex: 1, height: 44, borderWidth: 1, borderColor: '#DADADA', borderRadius: 8, paddingHorizontal: 12, fontSize: 15, letterSpacing: 2, color: C.text }} />
                <Pressable onPress={() => check(manual)} style={{ height: 44, paddingHorizontal: 16, borderRadius: 8, backgroundColor: C.primary, justifyContent: 'center' }}>
                  <Text style={{ fontFamily: F.bold, color: '#fff' }}>Vérifier</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
