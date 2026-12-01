import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';

import { Button, Card, FadeIn, ScreenHeader, styles } from '@/components/ui';
import { VerifyBanner } from '@/components/VerifyBanner';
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
type Offer = { id: string; order_id: string; fee_gnf: number; status: string; created_at: string };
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
export default function CourierHome() {
  const money = useMoney();
  const { session } = useSession();
  const uid = session?.user.id;
  const [me, setMe] = useState<Courier | null | undefined>(undefined);
  const [offers, setOffers] = useState<(Offer & { address?: string })[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [form, setForm] = useState({ full_name: '', phone: '', city: '', vehicle: 'moto' });
  const [docType, setDocType] = useState(DOCS[0]);
  const [docPhoto, setDocPhoto] = useState<string | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [eligible, setEligible] = useState(false);
  const [pendingDoc, setPendingDoc] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!uid) return;
    const c = await supabase.from('couriers').select('full_name, phone, city, vehicle, active, verified').eq('user_id', uid).maybeSingle();
    setMe((c.data as Courier) ?? null);
    const [p, d] = await Promise.all([
      supabase.from('profiles').select('trial_until').eq('id', uid).maybeSingle(),
      supabase.from('verification_documents').select('id, status, payment_reference, main_trade').eq('user_id', uid).eq('main_trade', 'livreur').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const trial = p.data?.trial_until ? new Date(p.data.trial_until as string).getTime() + 7 * 86400000 : 0;
    // Vérifié, ou encore dans le mois gratuit + 7 jours de grâce.
    setEligible(!!(c.data as Courier | null)?.verified || trial > Date.now());
    setPendingDoc(d.data && d.data.status === 'pending' && !d.data.payment_reference ? (d.data.id as string) : null);
    const [o, j] = await Promise.all([
      supabase.from('delivery_offers').select('id, order_id, fee_gnf, status, created_at').eq('courier_id', uid).eq('status', 'pending').order('created_at', { ascending: false }),
      supabase
        .from('orders')
        .select('id, buyer_id, seller_id, delivery_address, delivery_phone, delivery_fee_gnf, status, courier_delivered_at, updated_at')
        .eq('courier_id', uid)
        .order('updated_at', { ascending: false })
        .limit(50),
    ]);
    const list = (o.data as Offer[]) ?? [];
    const ids = list.map((x) => x.order_id);
    const addr = ids.length ? await supabase.from('orders').select('id, delivery_address').in('id', ids) : { data: [] };
    const map = new Map(((addr.data as { id: string; delivery_address: string }[]) ?? []).map((r) => [r.id, r.delivery_address]));
    setOffers(list.map((x) => ({ ...x, address: map.get(x.order_id) })));
    setJobs((j.data as Job[]) ?? []);
  }, [uid]);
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

  // Position GPS envoyée pendant une course en cours (toutes les 10 secondes environ).
  useEffect(() => {
    if (!current.length) return;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return Alert.alert('Position', 'Activez la localisation pour que le client et le vendeur vous suivent sur la carte.');
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 15 }, (p) => {
        supabase.rpc('courier_location', { p_lat: p.coords.latitude, p_lng: p.coords.longitude }).then(() => undefined);
      });
    })();
    return () => sub?.remove();
  }, [current.length]);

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

  const delivered = async (order: string) => {
    const { error } = await supabase.rpc('courier_delivered', { p_order: order });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    Alert.alert('Merci', 'Le vendeur et le client sont prévenus. Le vendeur va confirmer la livraison.');
    load();
  };

  const field = { height: 46, borderRadius: 14, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 14, color: C.text } as const;
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: on ? C.primary : C.field });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Espace livreur" subtitle={me?.verified ? 'Livreur vérifié' : me ? 'Mois gratuit' : 'Livrez les commandes Bitiki'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        {me === null ? (
          <FadeIn index={0}>
            <Card style={{ gap: 10 }}>
              <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>Devenir livreur</Text>
              <Text style={[styles.muted, { fontSize: 12.5 }]}>Les vendeurs vous proposent des courses avec leur prix. Vous acceptez celles qui vous conviennent.</Text>
              <TextInput value={form.full_name} onChangeText={(t) => setForm({ ...form, full_name: t })} placeholder="Nom complet" placeholderTextColor="#94A3B8" style={field} />
              <TextInput value={form.phone} onChangeText={(t) => setForm({ ...form, phone: t })} placeholder="Téléphone" placeholderTextColor="#94A3B8" keyboardType="phone-pad" style={field} />
              <TextInput value={form.city} onChangeText={(t) => setForm({ ...form, city: t })} placeholder="Ville" placeholderTextColor="#94A3B8" style={field} />
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                {VEHICLES.map((v) => (
                  <Pressable key={v.k} onPress={() => setForm({ ...form, vehicle: v.k })} style={chip(form.vehicle === v.k)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: form.vehicle === v.k ? '#fff' : C.text }}>{v.l}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text, marginTop: 4 }}>Pièce obligatoire (gratuit)</Text>
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                {DOCS.map((d) => (
                  <Pressable key={d} onPress={() => setDocType(d)} style={chip(docType === d)}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: docType === d ? '#fff' : C.text }}>{d}</Text>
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
        {me && !me.verified ? <VerifyBanner only="courier" /> : null}
        {me && !me.verified ? (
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
                        <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: docType === d ? '#fff' : C.text }}>{d}</Text>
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
            <FadeIn index={0}>
              <Card style={{ gap: 10 }}>
                <View style={styles.row}>
                  <Ionicons name={me.verified ? 'shield-checkmark' : 'bicycle'} size={22} color={me.verified ? C.success : C.primary} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>{me.full_name}</Text>
                    <Text style={[styles.muted, { fontSize: 12 }]}>{me.city} · {VEHICLES.find((v) => v.k === me.vehicle)?.l}</Text>
                  </View>
                  <Pressable onPress={toggle} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: me.active ? '#DCFCE7' : C.field }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: me.active ? C.success : C.muted }}>{me.active ? 'Disponible' : 'En pause'}</Text>
                  </Pressable>
                </View>
                <View style={[styles.row, { gap: 10 }]}>
                  <View style={{ flex: 1, backgroundColor: C.field, borderRadius: 12, padding: 10 }}>
                    <Text style={[styles.muted, { fontSize: 11.5 }]}>Courses livrées</Text>
                    <Text style={{ fontFamily: F.display, fontSize: 18, color: C.text }}>{done.length}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: C.field, borderRadius: 12, padding: 10 }}>
                    <Text style={[styles.muted, { fontSize: 11.5 }]}>Gains</Text>
                    <Text style={{ fontFamily: F.display, fontSize: 18, color: C.text }}>{gnf(earned)}</Text>
                  </View>
                </View>
              </Card>
            </FadeIn>

            <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>Offres reçues</Text>
            {offers.length ? (
              offers.map((f) => (
                <Card key={f.id} style={{ gap: 8 }}>
                  <View style={styles.row}>
                    <Ionicons name="location" size={18} color={C.accent} />
                    <Text style={{ flex: 1, marginLeft: 6, fontFamily: F.bold, color: C.text }} numberOfLines={2}>{f.address ?? 'Adresse de livraison'}</Text>
                  </View>
                  <Text style={{ fontFamily: F.display, fontSize: 18, color: C.accent }}>{gnf(f.fee_gnf)}</Text>
                  <View style={[styles.row, { gap: 8 }]}>
                    <Button label="Refuser" icon="close" variant="outline" size="sm" onPress={() => respond(f.id, false)} style={{ flex: 1 }} />
                    <Button label="Accepter" icon="checkmark" variant="accent" size="sm" onPress={() => respond(f.id, true)} style={{ flex: 1 }} />
                  </View>
                </Card>
              ))
            ) : (
              <Text style={[styles.muted, { fontSize: 12.5 }]}>{me.active ? 'Aucune offre pour le moment. Vous serez notifié dès qu’un vendeur vous propose une course.' : 'Vous êtes en pause : passez en « Disponible » pour recevoir des courses.'}</Text>
            )}

            {current.length ? <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>Course en cours</Text> : null}
            {current.map((j) => (
              <Card key={j.id} style={{ gap: 8, borderWidth: 1.5, borderColor: C.primary }}>
                <Text style={{ fontFamily: F.bold, color: C.text }}>{j.delivery_address}</Text>
                <Text style={[styles.muted, { fontSize: 12.5 }]}>Course : {gnf(j.delivery_fee_gnf)} · Votre position est partagée avec le client et le vendeur.</Text>
                <View style={[styles.row, { gap: 8 }]}>
                  <Button label="Itinéraire" icon="navigate" variant="outline" size="sm" onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.delivery_address)}`)} style={{ flex: 1 }} />
                  <Button label="Appeler" icon="call" variant="outline" size="sm" onPress={() => Linking.openURL(`tel:${j.delivery_phone}`)} style={{ flex: 1 }} />
                </View>
                <View style={[styles.row, { gap: 8 }]}>
                  <Button label="Client" icon="chatbubble-ellipses" variant="outline" size="sm" onPress={() => openOrderChat(j.id, j.buyer_id)} style={{ flex: 1 }} />
                  <Button label="Vendeur" icon="storefront" variant="outline" size="sm" onPress={() => openOrderChat(j.id, j.seller_id)} style={{ flex: 1 }} />
                </View>
                {j.courier_delivered_at ? (
                  <Text style={{ fontFamily: F.bold, color: C.success, fontSize: 13 }}>Livraison signalée. En attente de la confirmation du vendeur.</Text>
                ) : (
                  <Button label="J’ai livré la commande" icon="checkmark-done" variant="accent" onPress={() => delivered(j.id)} />
                )}
                <Button label="Voir la commande" icon="receipt" size="sm" variant="outline" onPress={() => router.push(`/order/${j.id}`)} />
              </Card>
            ))}

            {done.length ? <Text style={{ fontFamily: F.display, fontSize: 16, color: C.text }}>Historique</Text> : null}
            {done.slice(0, 20).map((j) => (
              <Pressable key={j.id} onPress={() => router.push(`/order/${j.id}`)} style={[styles.row, { backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.border }]}>
                <Ionicons name="checkmark-circle" size={18} color={C.success} />
                <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.semibold, color: C.text, fontSize: 13 }} numberOfLines={1}>{j.delivery_address}</Text>
                <Text style={{ fontFamily: F.bold, color: C.text, fontSize: 13 }}>{gnf(j.delivery_fee_gnf)}</Text>
              </Pressable>
            ))}
          </>
        ) : null}

        <Button label="Mes points de fidélité" icon="star-outline" variant="outline" onPress={() => router.push('/rewards')} />
      </ScrollView>
    </View>
  );
}
