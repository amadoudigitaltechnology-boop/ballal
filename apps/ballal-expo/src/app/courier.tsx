import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';

import { Button, Card, FadeIn, Input, ScreenHeader, styles } from '@/components/ui';
import { LiveMap } from '@/components/LiveMap';

import { startPayment } from '@/lib/api';
import { optimizePhoto } from '@/lib/images';
import { gnf } from '@/lib/market';
import { useMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { openOrderChat } from './order/[id]';

const RETURN_URL = 'com.amadoutechnology.ballal://payment-return';
type Courier = { full_name: string; phone: string; city: string; vehicle: string; active: boolean; verified: boolean };
type Offer = { id: string; order_id: string; fee_gnf: number; counter_fee_gnf: number | null; status: string; created_at: string; address: string | null; pickup: string | null; eta_minutes: number | null; habitual: number };
type Job = { id: string; buyer_id: string; seller_id: string; delivery_address: string; delivery_phone: string; delivery_fee_gnf: number; status: string; courier_delivered_at: string | null; updated_at: string };
const VEHICLES = [
  { k: 'moto', l: 'Moto' },
  { k: 'tricycle', l: 'Tricycle' },
  { k: 'voiture', l: 'Voiture' },
  { k: 'velo', l: 'Vélo' },
];
const DOCS = ['Carte d’identité', 'Carte d’étudiant', 'Passeport'];

/** Tableau de bord du livreur : inscription, vérification (badge payant), disponibilité, offres de course,
 *  course en cours (carte, appel, messagerie, « Livré »), historique et gains. */
export default function CourierHome({ inTab }: { inTab?: boolean } = {}) {
  const money = useMoney();
  const { session, profile } = useSession();
  const uid = session?.user.id;
  const [me, setMe] = useState<Courier | null | undefined>(undefined);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [counter, setCounter] = useState<Record<string, string>>({});
  const open = offers.filter((x) => x.status === 'pending' || x.status === 'countered');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [form, setForm] = useState({ full_name: '', phone: '', city: '', vehicle: 'moto' });
  const [docType, setDocType] = useState(DOCS[0]);
  const [docPhoto, setDocPhoto] = useState<string | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [eligible, setEligible] = useState(false);
  const [pendingDoc, setPendingDoc] = useState<string | null>(null);
  const [showVerify, setShowVerify] = useState(false);
  const [showHist, setShowHist] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    const c = await supabase.from('couriers').select('full_name, phone, city, vehicle, active, verified').eq('user_id', uid).maybeSingle();
    setMe((c.data as Courier) ?? null);
    // Nom et numéro déjà connus : pré-remplis pour s'inscrire en un toucher.
    if (!c.data) {
      const mail = session?.user.email ?? '';
      const tel = mail.endsWith('@tel.bitiki.app') ? '+' + mail.split('@')[0] : '';
      setForm((f) => ({ ...f, full_name: f.full_name || profile?.fullName || '', phone: f.phone || tel }));
    }
    const [p, d] = await Promise.all([
      supabase.from('profiles').select('trial_until').eq('id', uid).maybeSingle(),
      supabase.from('verification_documents').select('id, status, payment_reference, main_trade').eq('user_id', uid).eq('main_trade', 'livreur').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const trial = p.data?.trial_until ? new Date(p.data.trial_until as string).getTime() + 7 * 86400000 : 0;
    // Vérifié, ou encore dans le mois gratuit + 7 jours de grâce.
    setEligible(!!(c.data as Courier | null)?.verified || trial > Date.now());
    setPendingDoc(d.data && d.data.status === 'pending' && !d.data.payment_reference ? (d.data.id as string) : null);
    const [o, j] = await Promise.all([
      supabase.rpc('my_delivery_offers'),
      supabase
        .from('orders')
        .select('id, buyer_id, seller_id, delivery_address, delivery_phone, delivery_fee_gnf, status, courier_delivered_at, updated_at')
        .eq('courier_id', uid)
        .order('updated_at', { ascending: false })
        .limit(50),
    ]);
    setOffers((o.data as Offer[]) ?? []);
    setJobs((j.data as Job[]) ?? []);
  }, [uid, session, profile]);
  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 15000);
      return () => clearInterval(t);
    }, [load]),
  );
  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'verification_fee_gnf').maybeSingle().then(({ data }) => setFee(Number(data?.value) || null));
  }, []);

  const current = jobs.filter((j) => j.status === 'shipping');
  const done = jobs.filter((j) => j.status === 'delivered');
  const earned = done.reduce((n, j) => n + (j.delivery_fee_gnf || 0), 0);
  const startDay = new Date(new Date().toDateString()).getTime();
  const startWeek = startDay - ((new Date().getDay() + 6) % 7) * 86400000;
  const sumSince = (t: number) => done.filter((j) => new Date(j.updated_at).getTime() >= t).reduce((n, j) => n + (j.delivery_fee_gnf || 0), 0);
  const today = sumSince(startDay);
  const week = sumSince(startWeek);

  // Position GPS : affichée sur la carte du livreur, et envoyée au serveur pendant une course
  // (le client et le vendeur la voient alors en direct), toutes les 10 secondes environ.
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [msgs, setMsgs] = useState<{ conversation_id: string; other_name: string; last_message_preview: string | null; unread_count: number; last_message_at: string }[]>([]);
  const onJob = current.length > 0;
  const tracking = !!me && eligible;
  useEffect(() => {
    if (!tracking) return;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return Alert.alert('Position', 'Activez la localisation pour voir votre position et être suivi pendant les courses.');
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 15 }, (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
        if (onJob) supabase.rpc('courier_location', { p_lat: p.coords.latitude, p_lng: p.coords.longitude }).then(() => undefined);
      });
    })();
    return () => sub?.remove();
  }, [tracking, onJob]);
  // Messages reçus (clients et vendeurs), directement dans l'espace livreur.
  useFocusEffect(
    useCallback(() => {
      if (!tracking) return;
      const get = () => supabase.rpc('list_my_conversations', { p_limit: 5 }).then(({ data }) => setMsgs((data as typeof msgs) ?? []));
      get();
      const t = setInterval(get, 20000);
      return () => clearInterval(t);
    }, [tracking]),
  );
  const unread = msgs.reduce((n, m) => n + (m.unread_count || 0), 0);

  /** Envoie la photo de la pièce (gratuit) et crée la demande de vérification, payée plus tard. */
  const sendDoc = async (u: string, city: string | null): Promise<string> => {
    if (!docPhoto) throw new Error('Ajoutez la photo de votre pièce : carte d’identité, carte d’étudiant ou passeport.');
    const opt = await optimizePhoto(docPhoto, 1600);
    const body = await (await fetch(opt.uri)).arrayBuffer();
    if (body.byteLength > 5 * 1024 * 1024) throw new Error('Photo trop lourde (5 Mo maximum).');
    const path = `${u}/${Crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from('verification-docs').upload(path, body, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const ins = await supabase
      .from('verification_documents')
      .insert({ user_id: u, doc_type: 'identity', storage_path: path, company_name: `Livreur · ${docType}`, main_trade: 'livreur', quartier: city })
      .select('id')
      .single();
    if (ins.error) throw ins.error;
    return ins.data.id as string;
  };

  const register = async () => {
    if (!uid) return;
    const phone = form.phone.replace(/[^\d+ ]/g, '');
    if (form.full_name.trim().length < 2 || phone.length < 8 || form.city.trim().length < 2) return Alert.alert('Livreur', 'Remplissez nom, téléphone et ville.');
    if (!docPhoto) return Alert.alert('Livreur', 'La photo d’une pièce est obligatoire : carte d’identité, carte d’étudiant ou passeport.');
    setBusy('Inscription…');
    try {
      const { error } = await supabase.from('couriers').insert({ user_id: uid, full_name: form.full_name.trim(), phone, city: form.city.trim(), vehicle: form.vehicle });
      if (error) throw error;
      await sendDoc(uid, form.city.trim());
      setDocPhoto(null);
      Alert.alert('Bienvenue', 'Vous avez un mois gratuit pour recevoir des courses. Pensez à obtenir votre badge vérifié avant la fin.');
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy('');
      load();
    }
  };

  const pickDoc = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled && r.assets[0]) setDocPhoto(r.assets[0].uri);
  };

  const verify = async () => {
    if (!uid) return;
    if (!pendingDoc && !docPhoto) return Alert.alert('Vérification', 'Ajoutez la photo de votre pièce : carte d’identité, carte d’étudiant ou passeport.');
    try {
      setBusy('Préparation…');
      const docId = pendingDoc ?? (await sendDoc(uid, me?.city ?? null));
      setBusy('Ouverture du paiement…');
      const pay = await startPayment({ verification_id: docId });
      setBusy('Paiement en cours…');
      await WebBrowser.openAuthSessionAsync(pay.redirect_url, RETURN_URL);
      setBusy('Vérification du paiement…');
      for (let i = 0; i < 6; i++) {
        const { data: p } = await supabase.from('payments').select('status').eq('id', pay.payment_id).maybeSingle();
        if (p?.status === 'success') {
          await load();
          return Alert.alert('Livreur vérifié', 'Paiement reçu. Votre badge est actif : les vendeurs peuvent maintenant vous proposer des courses.');
        }
        if (p?.status === 'failed' || p?.status === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      Alert.alert('Bitiki', 'Paiement non confirmé pour le moment. Si vous avez payé, votre badge s’activera dans quelques minutes.');
    } catch (e) {
      Alert.alert('Bitiki', e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
    } finally {
      setBusy('');
      load();
    }
  };

  /** Inscrit à la création du compte : il reste à donner sa ville et son véhicule. */
  const needsInfo = !!me && (me.city === 'Ville' || !me.city);
  const saveInfo = async () => {
    if (!uid) return;
    if (form.city.trim().length < 2) return Alert.alert('Livreur', 'Indiquez votre ville.');
    const { error } = await supabase.from('couriers').update({ city: form.city.trim(), vehicle: form.vehicle }).eq('user_id', uid);
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    load();
  };

  const toggle = async () => {
    if (!uid || !me) return;
    await supabase.from('couriers').update({ active: !me.active }).eq('user_id', uid);
    load();
  };

  const respond = async (offer: string, accept: boolean) => {
    const { data, error } = await supabase.rpc('respond_offer', { p_offer: offer, p_accept: accept });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    if (data === 'taken') Alert.alert('Course déjà prise', 'Un autre livreur a accepté cette course avant vous.');
    else if (data === 'accepted') Alert.alert('Course acceptée', 'Allez récupérer la commande chez le vendeur. Votre position est partagée pendant la course.');
    load();
  };

  const sendCounter = async (offer: string) => {
    const v = Math.round(Number((counter[offer] ?? '').replace(/\s/g, '')) || 0);
    if (v < 1000) return Alert.alert('Votre prix', 'Indiquez votre prix en GNF (1 000 GNF minimum).');
    const { data, error } = await supabase.rpc('counter_offer', { p_offer: offer, p_fee: v });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    if (data === 'taken') Alert.alert('Course déjà prise', 'Un autre livreur a pris cette course avant vous.');
    else Alert.alert('Prix envoyé', 'Le vendeur a reçu votre prix. Vous serez prévenu s’il accepte.');
    setCounter((c) => {
      const n = { ...c };
      delete n[offer];
      return n;
    });
    load();
  };

  const delivered = async (order: string) => {
    const { error } = await supabase.rpc('courier_delivered', { p_order: order });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    Alert.alert('Merci', 'Le vendeur et le client sont prévenus. Le vendeur va confirmer la livraison.');
    load();
  };

  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: on ? C.accent : C.border, backgroundColor: on ? C.accentSoft : '#fff' });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader noBack={inTab} title="Espace livreur" subtitle={me?.verified ? 'Livreur vérifié' : me ? 'Mois gratuit' : 'Livrez les commandes Bitiki'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: inTab ? 120 : 40 }}>
        {me === null ? (
          <FadeIn index={0}>
            <Card style={{ gap: 10 }}>
              <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>Devenir livreur</Text>
              <Text style={[styles.muted, { fontSize: 12.5 }]}>Les vendeurs vous proposent des courses avec leur prix. Vous acceptez celles qui vous conviennent.</Text>
              <Input icon="person-outline" value={form.full_name} onChangeText={(t) => setForm({ ...form, full_name: t })} placeholder="Nom complet" />
              <Input icon="call-outline" value={form.phone} onChangeText={(t) => setForm({ ...form, phone: t })} placeholder="Téléphone" keyboardType="phone-pad" />
              <Input icon="location-outline" value={form.city} onChangeText={(t) => setForm({ ...form, city: t })} placeholder="Ville" />
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                {VEHICLES.map((v) => (
                  <Pressable key={v.k} onPress={() => setForm({ ...form, vehicle: v.k })} style={chip(form.vehicle === v.k)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: form.vehicle === v.k ? '#B8001F' : C.text }}>{v.l}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text, marginTop: 4 }}>Pièce obligatoire (gratuit)</Text>
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                {DOCS.map((d) => (
                  <Pressable key={d} onPress={() => setDocType(d)} style={chip(docType === d)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: docType === d ? '#B8001F' : C.text }}>{d}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={pickDoc} style={[styles.row, { backgroundColor: C.field, borderRadius: 14, padding: 12 }]}>
                <Ionicons name={docPhoto ? 'checkmark-circle' : 'camera-outline'} size={22} color={docPhoto ? C.success : C.primary} />
                <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{docPhoto ? 'Photo de la pièce ajoutée' : 'Ajouter la photo de la pièce'}</Text>
              </Pressable>
              <Text style={[styles.muted, { fontSize: 12 }]}>Premier mois gratuit. Ensuite, le badge vérifié est obligatoire pour continuer à recevoir des courses.</Text>
              <Button label="M’inscrire comme livreur" icon="checkmark" onPress={register} loading={busy === 'Inscription…'} />
            </Card>
          </FadeIn>
        ) : null}
        {needsInfo ? (
          <Card style={{ gap: 10 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.text }}>Complétez votre profil</Text>
            <Input icon="location-outline" value={form.city} onChangeText={(t) => setForm({ ...form, city: t })} placeholder="Ville" />
            <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
              {VEHICLES.map((v) => (
                <Pressable key={v.k} onPress={() => setForm({ ...form, vehicle: v.k })} style={chip(form.vehicle === v.k)}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 13, color: form.vehicle === v.k ? '#B8001F' : C.text }}>{v.l}</Text>
                </Pressable>
              ))}
            </View>
            <Button label="Enregistrer" onPress={saveInfo} />
          </Card>
        ) : null}
        {me && !me.verified && eligible ? (
          <Pressable onPress={() => setShowVerify((v) => !v)} style={[styles.row, { backgroundColor: '#FFF1F2', borderRadius: 6, padding: 12, borderWidth: 1, borderColor: '#C7D7FE' }]}>
            <Ionicons name="time-outline" size={18} color="#B8001F" />
            <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.semibold, fontSize: 13, color: '#B8001F' }}>Mois gratuit en cours · badge vérifié à prévoir</Text>
            <Ionicons name={showVerify ? 'chevron-up' : 'chevron-down'} size={17} color="#B8001F" />
          </Pressable>
        ) : null}
        {me && !me.verified && (!eligible || showVerify) ? (
          <FadeIn index={0}>
            <Card style={{ gap: 10 }}>
              <View style={styles.row}>
                <Ionicons name="shield-checkmark-outline" size={22} color={C.primary} />
                <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.display, fontSize: 16, color: C.text }}>Faites-vous vérifier</Text>
              </View>
              <Text style={[styles.muted, { fontSize: 12.5 }]}>
                {eligible ? 'Pendant votre mois gratuit, vous recevez déjà des courses. ' : 'Votre période gratuite est terminée : vous ne recevez plus de courses. '}Payez {fee ? money(fee) : '6 $'} pour obtenir votre badge de livreur de confiance.
              </Text>
              {pendingDoc ? (
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.success }}>Pièce déjà envoyée.</Text>
              ) : (
                <>
                  <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                    {DOCS.map((d) => (
                      <Pressable key={d} onPress={() => setDocType(d)} style={chip(docType === d)}>
                        <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: docType === d ? '#B8001F' : C.text }}>{d}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable onPress={pickDoc} style={[styles.row, { backgroundColor: C.field, borderRadius: 14, padding: 12 }]}>
                    <Ionicons name={docPhoto ? 'checkmark-circle' : 'camera-outline'} size={22} color={docPhoto ? C.success : C.primary} />
                    <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{docPhoto ? 'Photo de la pièce ajoutée' : 'Ajouter la photo de la pièce'}</Text>
                  </Pressable>
                </>
              )}
              <Button label={busy || 'Payer et obtenir mon badge'} icon="card" variant="accent" onPress={verify} loading={!!busy} />
            </Card>
          </FadeIn>
        ) : null}

        {me && eligible ? (
          <>
            {/* Disponibilité en un toucher */}
            <Pressable onPress={toggle} style={[styles.row, { backgroundColor: '#fff', borderRadius: 8, padding: 14, borderWidth: 1, borderColor: me.active ? '#86EFAC' : C.border }]}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: me.active ? '#16A34A' : '#A1A1AA' }} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{me.active ? 'Disponible' : 'En pause'}</Text>
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>{done.length} livrée{done.length > 1 ? 's' : ''} · {gnf(earned)} gagnés</Text>
              </View>
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.accent }}>{me.active ? 'Mettre en pause' : 'Reprendre'}</Text>
            </Pressable>

            {/* Mes gains */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([['Aujourd’hui', today], ['Cette semaine', week], ['Total', earned]] as const).map(([l, v]) => (
                <View key={l} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border }}>
                  <Text style={{ fontFamily: F.medium, fontSize: 11.5, color: C.muted }}>{l}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.heavy, fontSize: 15, color: C.primary, marginTop: 3 }}>{gnf(v)}</Text>
                </View>
              ))}
            </View>

            {/* Carte : ma position, toujours visible hors course */}
            {!onJob ? (
              <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: C.border }}>
                <LiveMap lat={pos?.lat} lng={pos?.lng} height={200} />
                <View style={[styles.row, { padding: 12 }]}>
                  <Ionicons name="navigate" size={16} color={C.primary} />
                  <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.semibold, fontSize: 13, color: C.text }}>{pos ? 'Ma position en direct' : 'Recherche de votre position…'}</Text>
                  {pos ? (
                    <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${pos.lat},${pos.lng}`)} hitSlop={8}>
                      <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Google Maps</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}
            {/* Course en cours : grande carte du trajet, puis la feuille de la course */}
            {current.map((j) => (
              <View key={j.id} style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: C.border }}>
                <LiveMap lat={pos?.lat} lng={pos?.lng} dest={j.delivery_address} height={260} />
                <View style={{ padding: 16, gap: 12 }}>
                  <View style={[styles.row, { alignItems: 'flex-start' }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>Course en cours</Text>
                      <Text style={{ fontFamily: F.heavy, fontSize: 20, color: C.text, marginTop: 2 }}>{j.courier_delivered_at ? 'Livraison signalée' : 'Vers le client'}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>Gain</Text>
                      <Text style={{ fontFamily: F.heavy, fontSize: 18, color: C.primary }}>{gnf(j.delivery_fee_gnf)}</Text>
                    </View>
                  </View>
                  <View style={[styles.row, { alignItems: 'flex-start', gap: 12 }]}>
                    <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: C.primary, marginTop: 4 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>Livraison</Text>
                      <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{j.delivery_address}</Text>
                    </View>
                  </View>
                  <View style={[styles.row, { gap: 8 }]}>
                    {(
                      [
                        ['call-outline', 'Appeler', () => Linking.openURL(`tel:${j.delivery_phone}`)],
                        ['chatbubble-outline', 'Client', () => openOrderChat(j.id, j.buyer_id)],
                        ['storefront-outline', 'Vendeur', () => openOrderChat(j.id, j.seller_id)],
                      ] as const
                    ).map(([icon, label, fn]) => (
                      <Pressable key={label} onPress={fn} style={[styles.row, { flex: 1, height: 44, borderRadius: 14, borderWidth: 1, borderColor: '#C9D6F5', justifyContent: 'center', gap: 6 }]}>
                        <Ionicons name={icon} size={17} color={C.primary} />
                        <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(j.delivery_address)}`)} style={[styles.row, { justifyContent: 'center', gap: 6 }]}>
                    <Ionicons name="navigate-outline" size={16} color={C.primary} />
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Itinéraire dans Google Maps</Text>
                  </Pressable>
                  {j.courier_delivered_at ? (
                    <View style={{ backgroundColor: '#DCFCE7', borderRadius: 14, padding: 12 }}>
                      <Text style={{ fontFamily: F.bold, color: C.success, fontSize: 13 }}>En attente de la confirmation du vendeur.</Text>
                    </View>
                  ) : (
                    <Pressable onPress={() => delivered(j.id)} style={[styles.row, { height: 54, borderRadius: 16, backgroundColor: C.primary, justifyContent: 'center', gap: 8 }]}>
                      <Ionicons name="checkmark" size={20} color="#fff" />
                      <Text style={{ fontFamily: F.bold, fontSize: 16, color: '#fff' }}>Marquer comme livrée</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))}

            <View style={styles.row}>
              <Text style={{ flex: 1, fontFamily: F.display, fontSize: 16, color: C.text }}>Courses près de vous</Text>
              {open.length ? <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.accent }}>{open.length} disponible{open.length > 1 ? 's' : ''}</Text> : null}
            </View>
            {offers.length ? (
              offers.map((f) => {
                const live = f.status === 'pending' || f.status === 'countered';
                const editing = f.id in counter;
                return (
                  <View key={f.id}>
                    <Card style={{ gap: 10, opacity: live ? 1 : 0.55 }}>
                      {f.habitual > 0 && live ? (
                        <View style={[styles.row, { alignSelf: 'flex-start', backgroundColor: '#FEF3C7', borderRadius: 12, paddingHorizontal: 9, height: 24 }]}>
                          <Ionicons name="star" size={12} color="#B45309" />
                          <Text style={{ marginLeft: 4, fontFamily: F.bold, fontSize: 11.5, color: '#B45309' }}>Client habituel · déjà livré {f.habitual} fois</Text>
                        </View>
                      ) : null}
                      <View style={[styles.row, { alignItems: 'flex-start' }]}>
                        <View style={{ alignItems: 'center', marginTop: 3 }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.success }} />
                          <View style={{ width: 2, height: 24, backgroundColor: C.border, marginVertical: 2 }} />
                          <Ionicons name="location" size={14} color={C.accent} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 10, gap: 10 }}>
                          <View>
                            <Text style={[styles.muted, { fontSize: 11 }]}>Départ (vendeur)</Text>
                            <Text style={{ fontFamily: F.bold, color: C.text }} numberOfLines={1}>{f.pickup ?? 'Boutique du vendeur'}</Text>
                          </View>
                          <View>
                            <Text style={[styles.muted, { fontSize: 11 }]}>Arrivée (client)</Text>
                            <Text style={{ fontFamily: F.bold, color: C.text }} numberOfLines={2}>{live ? f.address ?? 'Adresse du client' : 'Course déjà prise par un autre livreur'}</Text>
                          </View>
                        </View>
                      </View>
                      <View style={styles.row}>
                        <Text style={{ flex: 1, fontFamily: F.displayHeavy, fontSize: 22, color: live ? C.accent : C.muted }}>{gnf(f.fee_gnf)}</Text>
                        {f.eta_minutes ? (
                          <View style={[styles.row, { backgroundColor: C.field, borderRadius: 12, paddingHorizontal: 10, height: 28 }]}>
                            <Ionicons name="time-outline" size={14} color={C.text} />
                            <Text style={{ marginLeft: 4, fontFamily: F.bold, fontSize: 12.5, color: C.text }}>≈ {f.eta_minutes} min</Text>
                          </View>
                        ) : null}
                      </View>
                      {!live ? (
                        <View style={[styles.row, { backgroundColor: C.field, borderRadius: 10, padding: 8 }]}>
                          <Ionicons name="lock-closed" size={14} color={C.muted} />
                          <Text style={[styles.muted, { marginLeft: 6, fontSize: 12.5 }]}>Déjà prise</Text>
                        </View>
                      ) : f.status === 'countered' ? (
                        <View style={[styles.row, { backgroundColor: C.primarySoft, borderRadius: 10, padding: 8 }]}>
                          <Ionicons name="hourglass-outline" size={14} color={C.primary} />
                          <Text style={{ marginLeft: 6, flex: 1, fontFamily: F.semibold, fontSize: 12.5, color: C.primary }}>
                            Votre prix {gnf(f.counter_fee_gnf ?? 0)} est envoyé au vendeur. Vous pouvez aussi accepter son prix.
                          </Text>
                        </View>
                      ) : null}
                      {live && editing ? (
                        <View style={[styles.row, { gap: 8 }]}>
                          <View style={{ flex: 1 }}>
                            <Input
                              placeholder="Votre prix (GNF)"
                              keyboardType="number-pad"
                              value={counter[f.id]}
                              onChangeText={(t) => setCounter((c) => ({ ...c, [f.id]: t.replace(/[^0-9]/g, '') }))}
                            />
                          </View>
                          <Button label="Envoyer" icon="send" variant="accent" size="sm" onPress={() => sendCounter(f.id)} />
                        </View>
                      ) : null}
                      {live ? (
                        <View style={[styles.row, { gap: 8 }]}>
                          <Button
                            label={editing ? 'Annuler' : 'Mon prix'}
                            icon={editing ? 'close' : 'pricetag-outline'}
                            variant="outline"
                            size="sm"
                            onPress={() =>
                              setCounter((c) => {
                                const n = { ...c };
                                if (f.id in n) delete n[f.id];
                                else n[f.id] = '';
                                return n;
                              })
                            }
                            style={{ flex: 1 }}
                          />
                          <Button label="Accepter" icon="checkmark" variant="accent" size="sm" onPress={() => respond(f.id, true)} style={{ flex: 1.4 }} />
                        </View>
                      ) : null}
                    </Card>
                  </View>
                );
              })
            ) : (
              <View style={{ alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.border }}>
                <Ionicons name="notifications-outline" size={26} color={C.muted} />
                <Text style={[styles.muted, { fontSize: 12.5, textAlign: 'center', marginTop: 6 }]}>
                  {me.active ? 'Aucune course pour le moment. Vous serez notifié dès qu’un vendeur de votre zone publie une course.' : 'Vous êtes en pause : touchez « Reprendre » pour recevoir des courses.'}
                </Text>
              </View>
            )}

            <View style={{ backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
              <Pressable onPress={() => router.push('/messages')} style={[styles.row, { padding: 14 }]}>
                <Ionicons name="chatbubble-outline" size={19} color="#52525B" />
                <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, fontSize: 14.5, color: C.text }}>Messages</Text>
                {unread ? (
                  <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginRight: 6 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: '#fff' }}>{unread}</Text>
                  </View>
                ) : null}
                <Ionicons name="chevron-forward" size={17} color="#A1A1AA" />
              </Pressable>
              {done.length ? (
                <Pressable onPress={() => setShowHist((v) => !v)} style={[styles.row, { padding: 14, borderTopWidth: 1, borderTopColor: C.border }]}>
                  <Ionicons name="time-outline" size={19} color="#52525B" />
                  <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, fontSize: 14.5, color: C.text }}>Historique ({done.length})</Text>
                  <Ionicons name={showHist ? 'chevron-up' : 'chevron-down'} size={17} color="#A1A1AA" />
                </Pressable>
              ) : null}
              {showHist
                ? done.slice(0, 30).map((j) => (
                    <Pressable key={j.id} onPress={() => router.push(`/order/${j.id}`)} style={[styles.row, { paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.border }]}>
                      <Text style={{ flex: 1, fontFamily: F.body, color: C.text, fontSize: 13 }} numberOfLines={1}>{j.delivery_address}</Text>
                      <Text style={{ fontFamily: F.semibold, color: C.text, fontSize: 13 }}>{gnf(j.delivery_fee_gnf)}</Text>
                    </Pressable>
                  ))
                : null}
            </View>
          </>
        ) : null}

      </ScrollView>
    </View>
  );
}
