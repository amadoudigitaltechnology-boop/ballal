import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from '@/components/Flat';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, View } from 'react-native';
import { Text } from '@/components/T';
import { BLUE, BrandScreen, Field, INK2, LINE, NAVY, Pastille, PillButton, SoftCard } from '@/components/brand';

import { Card, FadeIn, styles } from '@/components/ui';
import { startPayment } from '@/lib/api';
import { optimizePhoto } from '@/lib/images';
import { useMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const RETURN_URL = 'com.amadoutechnology.ballal://payment-return';

type Doc = { id: string; status: 'pending' | 'approved' | 'rejected'; payment_reference: string | null; rejection_reason: string | null; doc_type: string };


/** Vérification du compte : informations sur l'entreprise (RCCM et pièce d'identité facultatifs) + paiement GeniusPay. */
export default function Verification() {
  const gnf = useMoney();
  const { session, profile } = useSession();
  const uid = session?.user.id ?? '';
  const [doc, setDoc] = useState<Doc | null | undefined>(undefined);
  const [fee, setFee] = useState<number | null>(null);
  const docType = 'identity' as const;
  const [photo, setPhoto] = useState<{ uri: string; mime?: string | null } | null>(null);
  const [busy, setBusy] = useState('');
  const [company, setCompany] = useState('');
  const [trade, setTrade] = useState('');
  const [quartier, setQuartier] = useState('');
  const [years, setYears] = useState('');
  const [rccm, setRccm] = useState('');
  const [until, setUntil] = useState<string | null>(null);
  const [daysLeft, setDaysLeft] = useState(0);
  const [agree, setAgree] = useState(false);

  const load = useCallback(async () => {
    const [{ data: d }, { data: s }, { data: me }] = await Promise.all([
      supabase.from('verification_documents').select('id, status, payment_reference, rejection_reason, doc_type').eq('user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', 'verification_fee_gnf').maybeSingle(),
      supabase.from('profiles').select('badge_until').eq('id', uid).maybeSingle(),
    ]);
    const u = ((me as { badge_until?: string | null } | null)?.badge_until as string | null) ?? null;
    setUntil(u);
    setDaysLeft(u ? Math.max(0, Math.ceil((new Date(u).getTime() - Date.now()) / 86400000)) : 0);
    setDoc((d as Doc) ?? null);
    setFee(Number(s?.value) || null);
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => setDoc(null));
    }, [load]),
  );

  const pick = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Bitiki', 'Autorisez l’accès pour ajouter la photo de votre document.');
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!res.canceled) setPhoto({ uri: res.assets[0].uri, mime: res.assets[0].mimeType });
  };

  /** Envoie le document, puis ouvre le paiement GeniusPay. */
  const submitAndPay = async () => {
    if (!agree) return Alert.alert('Conditions', 'Cochez « J’accepte les conditions de Bitiki » pour continuer.');
    try {
      let current = doc;
      if (!current || current.status === 'rejected') {
        if (company.trim().length < 2 || trade.trim().length < 2)
          return Alert.alert('Bitiki', 'Indiquez le nom de votre entreprise et votre métier principal.');
        const rc = rccm.trim();
        if (rc && !/^[A-Za-z0-9 ./-]{4,40}$/.test(rc)) return Alert.alert('Bitiki', 'Le numéro RCCM ne semble pas valide.');
        setBusy('Envoi de votre demande…');
        // Photo de la pièce d'identité : facultative.
        let path: string | null = null;
        if (photo) {
          const opt = await optimizePhoto(photo.uri, 1600);
          const body = await (await fetch(opt.uri)).arrayBuffer();
          if (body.byteLength > 5 * 1024 * 1024) throw new Error('Photo trop lourde (5 Mo maximum).');
          const type = 'image/jpeg';
          path = `${uid}/${Crypto.randomUUID()}.jpg`;
          const up = await supabase.storage.from('verification-docs').upload(path, body, { contentType: type });
          if (up.error) throw up.error;
        }
        const yrs = parseInt(years, 10);
        const ins = await supabase
          .from('verification_documents')
          .insert({
            user_id: uid,
            doc_type: rc ? 'company' : docType,
            storage_path: path,
            company_name: company.trim().slice(0, 120),
            main_trade: trade.trim().slice(0, 80),
            quartier: quartier.trim() ? quartier.trim().slice(0, 80) : null,
            experience_years: Number.isFinite(yrs) ? Math.min(Math.max(yrs, 0), 70) : null,
            rccm: rc || null,
          })
          .select('id, status, payment_reference, rejection_reason, doc_type')
          .single();
        if (ins.error) throw ins.error;
        current = ins.data as Doc;
        setDoc(current);
      }
      setBusy('Ouverture du paiement…');
      const data = await startPayment({ verification_id: current.id });
      setBusy('Paiement en cours…');
      await WebBrowser.openAuthSessionAsync(data.redirect_url as string, RETURN_URL);
      setBusy('Vérification du paiement…');
      // La confirmation vient du prestataire de paiement (serveur) : on attend qu'elle soit enregistrée.
      for (let i = 0; i < 6; i++) {
        const { data: p } = await supabase.from('payments').select('status').eq('id', data.payment_id).maybeSingle();
        if (p?.status === 'success') {
          await load();
          return Alert.alert('Profil vérifié', 'Paiement reçu. Votre badge vérifié est actif : votre profil est maintenant recommandé en priorité aux clients.');
        }
        if (p?.status === 'failed' || p?.status === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      await load();
      Alert.alert('Bitiki', 'Paiement non confirmé pour le moment. Si vous avez payé, la confirmation arrivera dans quelques minutes.');
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy('');
    }
  };

  const paid = !!doc?.payment_reference;

  /** Renouvellement du badge pour un mois (identité déjà vérifiée). */
  const renew = async () => {
    try {
      setBusy('Ouverture du paiement…');
      const data = await startPayment({ purpose: 'badge_renewal' });
      setBusy('Paiement en cours…');
      await WebBrowser.openAuthSessionAsync(data.redirect_url as string, RETURN_URL);
      setBusy('Vérification du paiement…');
      for (let i = 0; i < 6; i++) {
        const { data: p } = await supabase.from('payments').select('status').eq('id', data.payment_id).maybeSingle();
        if (p?.status === 'success') {
          await load();
          return Alert.alert('Badge renouvelé', 'Merci ! Votre badge vérifié est actif pour un mois de plus.');
        }
        if (p?.status === 'failed' || p?.status === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      await load();
      Alert.alert('Bitiki', 'Paiement non confirmé pour le moment. Si vous avez payé, la confirmation arrivera dans quelques minutes.');
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy('');
    }
  };
  const untilMs = until ? new Date(until).getTime() : 0;
  const active = daysLeft > 0;

  const stepHead = (n: number, title: string, sub: string, done?: boolean) => (
    <View style={[styles.row, { marginBottom: 14 }]}>
      {done ? (
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#12A150', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="checkmark" size={18} color="#fff" />
        </View>
      ) : (
        <LinearGradient colors={['#E8213B']} style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.bold, color: '#fff', fontSize: 13 }}>{n}</Text>
        </LinearGradient>
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 16, color: NAVY }}>{title}</Text>
        <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: INK2 }}>{sub}</Text>
      </View>
    </View>
  );
  const editing = !doc || doc.status === 'rejected';

  return (
    <BrandScreen
      title="Vérification du compte"
      subtitle="Badge vérifié sur votre profil"
      right={<Pastille icon="shield-checkmark" size={46} solid />}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/account'))}
      footer={
        doc?.status === 'approved' ? (
          <PillButton label={busy || `${active ? 'Renouveler' : 'Réactiver'} · ${fee ? gnf(fee) : ''} / mois`} icon="refresh" onPress={renew} loading={!!busy} />
        ) : doc && doc.status !== 'rejected' && paid ? undefined : (
          <View style={{ gap: 10 }}>
            <Pressable onPress={() => setAgree((a) => !a)} style={[styles.row, { alignItems: 'flex-start' }]}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: agree ? '#E8213B' : '#94A3B8', backgroundColor: agree ? '#E8213B' : '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                {agree ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
              </View>
              <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.medium, fontSize: 13, color: NAVY }}>
                J’accepte les{' '}
                <Text onPress={() => router.push('/legal')} style={{ fontFamily: F.bold, color: '#E8213B', textDecorationLine: 'underline' }}>
                  conditions de Bitiki
                </Text>{' '}
                et je certifie que ma pièce d’identité est authentique.
              </Text>
            </Pressable>
            <PillButton label={busy || `Payer ${fee ? gnf(fee) : ''}`} icon="lock-closed" onPress={submitAndPay} loading={!!busy} />
          </View>
        )
      }>
      {doc === undefined ? (
        <ActivityIndicator color={BLUE} style={{ marginTop: 40 }} />
      ) : doc?.status === 'approved' ? (
        <FadeIn>
          <SoftCard style={{ alignItems: 'center', padding: 28 }}>
            <Pastille icon="checkmark-circle" size={84} color="#12A150" bg="#E8F8EE" />
            <Text style={{ fontFamily: F.displayHeavy, fontSize: 21, color: NAVY, marginTop: 14 }}>{active || !until ? 'Votre compte est vérifié' : 'Votre badge a expiré'}</Text>
            <Text style={{ fontFamily: F.medium, color: INK2, textAlign: 'center', marginTop: 6 }}>
              {active
                ? `Badge actif jusqu’au ${new Date(untilMs).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} (${daysLeft} jour${daysLeft > 1 ? 's' : ''}).`
                : 'Votre identité est déjà vérifiée : renouvelez le badge pour le retrouver tout de suite.'}
            </Text>
            <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: INK2, textAlign: 'center', marginTop: 10 }}>Le badge se renouvelle chaque mois. Vous recevez un rappel 3 jours avant et le jour même.</Text>
          </SoftCard>
        </FadeIn>
      ) : doc?.status === 'pending' && paid ? (
        <FadeIn>
          <SoftCard style={{ alignItems: 'center', padding: 28 }}>
            <Pastille icon="time" size={84} color="#E8213B" bg="#FFF1F2" />
            <Text style={{ fontFamily: F.displayHeavy, fontSize: 20, color: NAVY, marginTop: 14, textAlign: 'center' }}>Paiement reçu, activation du badge</Text>
            <Text style={{ fontFamily: F.medium, color: INK2, textAlign: 'center', marginTop: 6 }}>Votre badge vérifié s’active dans quelques instants. Vous recevrez une notification.</Text>
          </SoftCard>
        </FadeIn>
      ) : (
        <>
          <FadeIn>
            <BadgePreview name={profile?.fullName ?? 'Votre nom'} />
          </FadeIn>
          <FadeIn index={1}>
            <SoftCard>
              {[
                ['shield-checkmark', 'Badge « Vérifié » sur votre profil'],
                ['trending-up', 'Placé avant les profils non vérifiés'],
                ['people', 'Affiché sur vos annonces'],
              ].map(([icon, label]) => (
                <View key={label} style={[styles.row, { marginBottom: 12 }]}>
                  <Pastille icon={icon as keyof typeof Ionicons.glyphMap} size={34} color="#12A150" bg="#E8F8EE" />
                  <Text style={{ marginLeft: 12, fontFamily: F.semibold, fontSize: 14.5, color: NAVY, flex: 1 }}>{label}</Text>
                </View>
              ))}
              <View style={[styles.row, { marginTop: 4, paddingTop: 14, borderTopWidth: 1, borderTopColor: LINE, justifyContent: 'space-between' }]}>
                <Text style={{ fontFamily: F.semibold, color: INK2 }}>Par mois</Text>
                <Text style={{ fontFamily: F.displayHeavy, fontSize: 22, color: '#E8213B' }}>{fee ? gnf(fee) : '…'}</Text>
              </View>
            </SoftCard>
          </FadeIn>

          {doc?.status === 'rejected' ? (
            <View style={[styles.row, { backgroundColor: '#FEF2F2', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#FECACA', gap: 12 }]}>
              <Ionicons name="alert-circle" size={26} color="#DC2626" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, color: '#B91C1C' }}>Demande refusée</Text>
                <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#7F1D1D', marginTop: 2 }}>{doc.rejection_reason || 'Corrigez vos informations et renvoyez votre demande.'}</Text>
              </View>
            </View>
          ) : null}

          {editing ? (
            <>
              <FadeIn index={2}>
                <SoftCard style={{ gap: 14 }}>
                  {stepHead(1, 'Votre entreprise', 'Informations affichées sur votre badge')}
                  <Field icon="business" label="Entreprise ou nom commercial" placeholder="Ex. Amadou Technology" value={company} onChangeText={setCompany} maxLength={120} />
                  <Field icon="construct" label="Activité principale" placeholder="Ex. électricien, création de sites web" value={trade} onChangeText={setTrade} maxLength={80} />
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1.4 }}>
                      <Field icon="location" label="Quartier" placeholder="Ex. Kipé" value={quartier} onChangeText={setQuartier} maxLength={80} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field icon="time" label="Expérience" placeholder="Années" value={years} onChangeText={(v) => setYears(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" />
                    </View>
                  </View>
                  <Field icon="document-text" label="Numéro RCCM (facultatif)" placeholder="Ex. GN.TCC.2024.A.12345" value={rccm} onChangeText={setRccm} maxLength={40} autoCapitalize="characters" />
                </SoftCard>
              </FadeIn>
              <FadeIn index={3}>
                <SoftCard style={{ gap: 12 }}>
                  {stepHead(2, 'Pièce d’identité', 'Facultatif, mais la vérification est plus rapide', !!photo)}
                  <View style={{ aspectRatio: 1.586, borderRadius: 14, backgroundColor: photo ? '#000' : '#F7F7F7', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {photo ? (
                      <Image source={photo.uri} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" />
                    ) : (
                      <>
                        <Ionicons name="card-outline" size={40} color="#BDBDBD" />
                        <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: '#757575', marginTop: 6 }}>Carte d’identité, passeport ou permis</Text>
                      </>
                    )}
                    {(['tl', 'tr', 'bl', 'br'] as const).map((k) => (
                      <View
                        key={k}
                        style={{
                          position: 'absolute', width: 26, height: 26, borderColor: photo ? '#00A650' : '#E8213B',
                          top: k[0] === 't' ? 10 : undefined, bottom: k[0] === 'b' ? 10 : undefined, left: k[1] === 'l' ? 10 : undefined, right: k[1] === 'r' ? 10 : undefined,
                          borderTopWidth: k[0] === 't' ? 3 : 0, borderBottomWidth: k[0] === 'b' ? 3 : 0, borderLeftWidth: k[1] === 'l' ? 3 : 0, borderRightWidth: k[1] === 'r' ? 3 : 0,
                          borderTopLeftRadius: k === 'tl' ? 8 : 0, borderTopRightRadius: k === 'tr' ? 8 : 0, borderBottomLeftRadius: k === 'bl' ? 8 : 0, borderBottomRightRadius: k === 'br' ? 8 : 0,
                        }}
                      />
                    ))}
                    {photo ? (
                      <View style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: '#00A650', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Ionicons name="checkmark-circle" size={14} color="#fff" />
                        <Text style={{ fontFamily: F.bold, fontSize: 12, color: '#fff', marginLeft: 4 }}>Pièce ajoutée</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ gap: 4 }}>
                    {['Les 4 coins de la pièce bien visibles', 'Photo nette, sans reflet ni flash', 'Nom et photo lisibles'].map((t) => (
                      <View key={t} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Ionicons name="checkmark" size={15} color="#00A650" />
                        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#52525B', marginLeft: 6 }}>{t}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable onPress={() => pick(true)} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: '#E8213B', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Ionicons name="camera" size={17} color="#fff" />
                      <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>{photo ? 'Reprendre' : 'Photographier'}</Text>
                    </Pressable>
                    <Pressable onPress={() => pick(false)} style={{ flex: 1, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#D4D4D8', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Ionicons name="images-outline" size={17} color={NAVY} />
                      <Text style={{ fontFamily: F.bold, fontSize: 14, color: NAVY }}>Galerie</Text>
                    </Pressable>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F7F7F7', borderRadius: 8, padding: 10 }}>
                    <Ionicons name="lock-closed" size={14} color="#00A650" />
                    <Text style={{ flex: 1, fontFamily: F.body, fontSize: 12, color: '#52525B', marginLeft: 6 }}>Votre pièce sert uniquement à vérifier votre compte.</Text>
                  </View>
                </SoftCard>
              </FadeIn>
            </>
          ) : (
            <SoftCard style={[styles.row, { gap: 12 }]}>
              <Pastille icon="checkmark-done" size={40} color="#12A150" bg="#E8F8EE" />
              <Text style={{ flex: 1, fontFamily: F.bold, color: NAVY }}>Demande reçue. Il reste le paiement.</Text>
            </SoftCard>
          )}

          <SoftCard style={{ gap: 12 }}>
            {stepHead(editing ? 3 : 2, 'Paiement sécurisé', 'Carte bancaire ou mobile money')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(profile?.countryCode === 'GN' || !profile?.countryCode ? ['Orange Money', 'MTN MoMo', 'Carte'] : ['Carte', 'Wave', 'Orange Money', 'MTN']).map((m) => (
                <View key={m} style={{ backgroundColor: '#F7F7F7', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: LINE }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: NAVY }}>{m}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.row, { gap: 8 }]}>
              <Ionicons name="lock-closed" size={14} color="#12A150" />
              <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 12, color: INK2 }}>Paiement sécurisé par {profile?.countryCode === 'GN' || !profile?.countryCode ? 'GnakryPay' : 'GeniusPay'}. Bitiki ne voit jamais vos codes.</Text>
            </View>
          </SoftCard>
        </>
      )}
    </BrandScreen>
  );
}

/** Aperçu de la carte du pro avec le badge vérifié, avant le paiement. */
function BadgePreview({ name }: { name: string }) {
  const glow = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [glow]);
  return (
    <View>
      <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 12.5, marginBottom: 8, marginLeft: 4 }}>APERÇU DE VOTRE PROFIL APRÈS PAIEMENT</Text>
      <Card style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderWidth: 1, borderColor: '#E4E4E7' }}>
        <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.displayHeavy, fontSize: 22, color: C.primary }}>{name.trim().charAt(0).toUpperCase() || 'B'}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={styles.row}>
            <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: 16, color: C.text, flexShrink: 1 }}>{name}</Text>
            <Animated.View style={{ marginLeft: 6, transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }] }}>
              <Ionicons name="checkmark-circle" size={20} color={C.primary} />
            </Animated.View>
          </View>
          <View style={[styles.row, { marginTop: 6, gap: 6 }]}>
            <View style={[styles.row, { backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }]}>
              <Ionicons name="shield-checkmark" size={12} color={C.primary} />
              <Text style={{ marginLeft: 4, fontFamily: F.heavy, fontSize: 11, color: C.primary }}>VÉRIFIÉ</Text>
            </View>
            <View style={[styles.row, { backgroundColor: '#DCFCE7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }]}>
              <Ionicons name="trending-up" size={12} color={C.success} />
              <Text style={{ marginLeft: 4, fontFamily: F.heavy, fontSize: 11, color: C.success }}>RECOMMANDÉ</Text>
            </View>
          </View>
        </View>
      </Card>
    </View>
  );
}
