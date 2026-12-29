import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProPhoto } from '@/components/ProTile';
import { Button, FadeIn, ScreenHeader, styles } from '@/components/ui';
import { intlPhone } from '@/lib/geo';
import { IMMUTABLE_CACHE, optimizePhoto } from '@/lib/images';
import { useSession } from '@/lib/session';
import { friendlyError, publicUrl, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

const AVAIL = [
  { key: 'available', label: 'Disponible', color: C.success },
  { key: 'by_appointment', label: 'Sur rendez-vous', color: C.primary },
  { key: 'busy', label: 'Occupé', color: '#E8213B' },
  { key: 'unavailable', label: 'Indisponible', color: C.muted },
] as const;
const MAX_PHOTOS = 8;
type Cat = { id: string; name: string; parent_id: string | null; icon: string | null; sort_order: number };
const MAX_BYTES = 5 * 1024 * 1024;

type Shot = { id?: string; path?: string; uri?: string; mime?: string | null };

async function upload(uid: string, rawUri: string, _mime?: string | null) {
  const { uri, mime: type } = await optimizePhoto(rawUri);
  const body = await (await fetch(uri)).arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new Error('photo_too_big');
  const path = `${uid}/${Crypto.randomUUID()}.${type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await supabase.storage.from('pro-media').upload(path, body, { contentType: type, upsert: false, cacheControl: IMMUTABLE_CACHE });
  if (error) throw error;
  return path;
}

/** Mon profil professionnel : métier, présentation, photos de réalisations, contacts — visible dans l'onglet « Pros ». */
export default function ProEdit() {
  const insets = useSafeAreaInsets();
  const { session, profile } = useSession();
  const uid = session?.user.id ?? '';
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<Cat[]>([]);
  const [other, setOther] = useState('');
  const [showOther, setShowOther] = useState(false);
  const [country, setCountry] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [about, setAbout] = useState('');
  const [writing, setWriting] = useState(false);
  const [years, setYears] = useState('');
  const [jobQ, setJobQ] = useState('');
  const [jobFocus, setJobFocus] = useState(false);
  const [price, setPrice] = useState('');
  const [avail, setAvail] = useState<string>('available');
  const [chosen, setChosen] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [showPhone, setShowPhone] = useState(true);
  const [published, setPublished] = useState(true);
  const [logo, setLogo] = useState<Shot | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [removed, setRemoved] = useState<Shot[]>([]);

  useEffect(() => {
    if (!uid) return;
    (async () => {
      const [{ data: c }, { data: p }, { data: pc }, { data: ct }, { data: pf }, { data: me }] = await Promise.all([
        supabase.from('categories').select('id, name, parent_id, icon, sort_order').eq('is_active', true).order('sort_order'),
        supabase.from('professional_profiles').select('display_name, headline, description, experience_years, price_hint, availability, is_published, logo_path, skills').eq('user_id', uid).maybeSingle(),
        supabase.from('professional_categories').select('category_id, is_primary').eq('professional_id', uid),
        supabase.from('professional_contacts').select('phone, whatsapp, show_phone').eq('user_id', uid).maybeSingle(),
        supabase.from('portfolio_items').select('id, storage_path').eq('professional_id', uid).order('created_at'),
        supabase.from('profiles').select('country_code').eq('id', uid).maybeSingle(),
      ]);
      setCats((c ?? []) as Cat[]);
      setCountry(me?.country_code ?? null);
      const sk = ((p?.skills as string[] | null) ?? [])[0] ?? '';
      setOther(sk);
      setShowOther(!!sk);
      setName(p?.display_name || profile?.fullName || '');
      setHeadline(p?.headline ?? '');
      setAbout(p?.description ?? '');
      setYears(p?.experience_years ? String(p.experience_years) : '');
      setPrice(p?.price_hint ?? '');
      setAvail(p?.availability ?? 'available');
      setPublished(p ? !!p.is_published : true);
      setLogo(p?.logo_path ? { path: p.logo_path } : null);
      setChosen(((pc ?? []) as { category_id: string; is_primary: boolean }[]).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map((x) => x.category_id));
      setPhone(ct?.phone ?? '');
      setWhatsapp(ct?.whatsapp ?? '');
      setShowPhone(ct ? !!ct.show_phone : true);
      setShots(((pf ?? []) as { id: string; storage_path: string }[]).map((x) => ({ id: x.id, path: x.storage_path })));
      setLoading(false);
    })().catch(() => setLoading(false));
  }, [uid, profile?.fullName]);

  const pick = async (multiple: boolean) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photos', 'Autorisez l’accès à vos photos.');
      return [];
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: multiple,
      selectionLimit: multiple ? Math.max(1, MAX_PHOTOS - shots.length) : 1,
      allowsEditing: !multiple,
      aspect: [1, 1],
      quality: 0.7,
    });
    return res.canceled ? [] : res.assets;
  };

  const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const jobHits = cats.filter((c) => c.parent_id && (!jobQ.trim() || norm(c.name).includes(norm(jobQ.trim())))).slice(0, jobQ.trim() ? 8 : 6);
  const toggleCat = (id: string) =>
    setChosen((v) => (v.includes(id) ? v.filter((x) => x !== id) : v.length >= 3 ? (Alert.alert('Métiers', '3 métiers maximum.'), v) : [...v, id]));

  const save = async () => {
    if (name.trim().length < 2) return Alert.alert('Profil', 'Indiquez votre nom ou celui de votre entreprise.');
    const otherTrade = showOther ? other.trim().slice(0, 60) : '';
    if (!chosen.length && otherTrade.length < 2) return Alert.alert('Profil', 'Choisissez votre métier ou écrivez-le dans « Autre métier ».');
    const tel = intlPhone(phone, country);
    const wa = intlPhone(whatsapp, country);
    if (phone.trim() && !tel) return Alert.alert('Profil', 'Le numéro de téléphone ne semble pas valide.');
    if (whatsapp.trim() && !wa) return Alert.alert('Profil', 'Le numéro WhatsApp ne semble pas valide.');
    setBusy(true);
    try {
      let logoPath = logo?.path ?? null;
      if (logo?.uri) logoPath = await upload(uid, logo.uri, logo.mime);
      const row = {
        user_id: uid,
        display_name: name.trim(),
        headline: (headline.trim() || otherTrade).slice(0, 80),
        skills: otherTrade ? [otherTrade] : [],
        description: about.trim().slice(0, 1500) || null,
        experience_years: Math.min(60, Number(years.replace(/\D/g, '')) || 0) || null,
        price_hint: price.trim().slice(0, 60) || null,
        availability: avail,
        logo_path: logoPath,
      };
      const { error: e0 } = await supabase.from('professional_profiles').upsert(row, { onConflict: 'user_id' });
      if (e0) throw e0;
      await supabase.from('professional_categories').delete().eq('professional_id', uid);
      if (chosen.length) {
        const { error: e1 } = await supabase
          .from('professional_categories')
          .insert(chosen.map((id, i) => ({ professional_id: uid, category_id: id, is_primary: i === 0 })));
        if (e1) throw e1;
      }
      const { error: e2 } = await supabase
        .from('professional_contacts')
        .upsert({ user_id: uid, phone: tel || null, whatsapp: wa || null, show_phone: showPhone, show_whatsapp: !!wa }, { onConflict: 'user_id' });
      if (e2) throw e2;
      for (const r of removed) {
        if (r.id) await supabase.from('portfolio_items').delete().eq('id', r.id);
        if (r.path) await supabase.storage.from('pro-media').remove([r.path]);
      }
      for (const s of shots.filter((x) => x.uri)) {
        const path = await upload(uid, s.uri!, s.mime);
        await supabase.from('portfolio_items').insert({ professional_id: uid, storage_path: path, media_type: 'image', title: headline.trim() || null });
      }
      // Publication en dernier : les métiers mettent à jour la recherche.
      const { error: e3 } = await supabase.from('professional_profiles').update({ is_published: published }).eq('user_id', uid);
      if (e3) throw e3;
      Alert.alert('Profil enregistré', published ? 'Votre profil est visible dans l’onglet « Pros ».' : 'Votre profil est enregistré mais masqué.', [
        { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/pros')) },
      ]);
    } catch (e) {
      Alert.alert('Bitiki', String((e as Error)?.message) === 'photo_too_big' ? 'Une photo dépasse 5 Mo.' : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading)
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScreenHeader title="Mon profil professionnel" />
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      </View>
    );

  /** L'IA rédige la présentation à partir du métier et du titre ; le professionnel la modifie ensuite. */
  const writeAbout = async () => {
    const jobs = cats.filter((c) => chosen.includes(c.id)).map((c) => c.name).join(', ') || other.trim();
    if (!jobs && !headline.trim()) return Alert.alert('Présentation', 'Choisissez d’abord votre métier ou écrivez un titre.');
    setWriting(true);
    const { data, error } = await supabase.functions.invoke('assistant', {
      body: { mode: 'describe', title: headline.trim() || jobs, category: jobs, condition: 'service', notes: [about.trim(), years ? `${years} ans d'expérience` : '', price.trim()].filter(Boolean).join(' · ') },
    });
    setWriting(false);
    if (error || typeof data?.reply !== 'string') return Alert.alert('Présentation', 'La rédaction automatique est indisponible pour le moment.');
    setAbout(String(data.reply).slice(0, 1500));
  };
  const logoUri = logo?.uri ?? publicUrl('pro-media', logo?.path);
  const done = Math.round(([!!logoUri, !!name.trim(), chosen.length > 0 || !!other.trim(), !!headline.trim(), about.trim().length > 20, shots.length > 0, !!phone.trim()].filter(Boolean).length / 7) * 100);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Mon profil professionnel" subtitle="Visible par les clients dans « Pros »" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingTop: 8, paddingBottom: insets.bottom + 100 }} keyboardShouldPersistTaps="handled">
        {/* Progression du profil */}
        <View style={{ backgroundColor: '#fff', padding: 16 }}>
          <View style={styles.row}>
            <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 16, color: C.text }}>Profil complété à {done} %</Text>
            <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: done >= 100 ? C.green : C.primary }}>{done >= 100 ? 'Parfait' : 'Plus de clients si complet'}</Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#F0F0F0', marginTop: 10, overflow: 'hidden' }}>
            <View style={{ width: `${done}%`, height: 6, borderRadius: 3, backgroundColor: done >= 100 ? C.green : C.primary }} />
          </View>
        </View>
        <FadeIn>
          <Box title="Identité" icon="person-circle-outline">
            <View style={styles.row}>
              <Pressable
                onPress={async () => {
                  const [a] = await pick(false);
                  if (a) setLogo({ uri: a.uri, mime: a.mimeType });
                }}>
                {logoUri ? (
                  <Image source={logoUri} cachePolicy="memory-disk" style={{ width: 72, height: 72, borderRadius: 36 }} contentFit="cover" />
                ) : (
                  <ProPhoto path={null} name={name || 'Pro'} size={72} radius={36} />
                )}
                <View style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' }}>
                  <Ionicons name="camera" size={13} color="#fff" />
                </View>
              </Pressable>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Label text="Nom affiché" />
                <Field value={name} onChangeText={setName} placeholder="Ex. Diallo Plomberie" maxLength={60} />
              </View>
            </View>
            <View style={[styles.row, { marginTop: 12, justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>Visible dans « Pros »</Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>Les clients peuvent vous trouver et vous contacter</Text>
              </View>
              <Switch value={published} onValueChange={setPublished} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
            </View>
          </Box>
        </FadeIn>

        <FadeIn index={1}>
          <Box title="Votre métier" icon="briefcase-outline">
            <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted, marginBottom: 10 }}>Tapez votre métier : Bitiki vous propose les bons choix (3 maximum).</Text>
            {chosen.length || (showOther && other.trim()) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {cats.filter((c) => chosen.includes(c.id)).map((c) => (
                  <Pressable key={c.id} onPress={() => toggleCat(c.id)} style={[styles.row, { height: 32, paddingLeft: 12, paddingRight: 8, borderRadius: 16, backgroundColor: C.primary }]}>
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: '#fff' }}>{c.name}</Text>
                    <Ionicons name="close" size={15} color="#fff" style={{ marginLeft: 4 }} />
                  </Pressable>
                ))}
                {showOther && other.trim() ? (
                  <Pressable onPress={() => { setShowOther(false); setOther(''); }} style={[styles.row, { height: 32, paddingLeft: 12, paddingRight: 8, borderRadius: 16, backgroundColor: C.text }]}>
                    <Text style={{ fontFamily: F.bold, fontSize: 13, color: '#fff' }}>{other.trim()}</Text>
                    <Ionicons name="close" size={15} color="#fff" style={{ marginLeft: 4 }} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View style={[styles.row, { height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: jobFocus ? C.primary : '#DADADA', paddingHorizontal: 14, backgroundColor: '#fff' }]}>
              <Ionicons name="search" size={18} color={C.muted} />
              <TextInput value={jobQ} onChangeText={setJobQ} onFocus={() => setJobFocus(true)} onBlur={() => setTimeout(() => setJobFocus(false), 150)} placeholder="Ex. plombier, coiffeuse, mécanicien…" placeholderTextColor="#999" style={{ flex: 1, marginLeft: 8, fontFamily: F.body, fontSize: 15, color: C.text }} />
            </View>
            {jobFocus || jobQ ? (
              <View style={{ marginTop: 6, borderRadius: 12, borderWidth: 1, borderColor: '#EEE', overflow: 'hidden' }}>
                {jobHits.map((c) => {
                  const on = chosen.includes(c.id);
                  return (
                    <Pressable key={c.id} onPress={() => { toggleCat(c.id); setJobQ(''); }} style={[styles.row, { minHeight: 46, paddingHorizontal: 14, backgroundColor: on ? C.primarySoft : '#fff', borderTopWidth: 0.5, borderTopColor: '#F0F0F0' }]}>
                      <Text style={{ flex: 1, fontFamily: on ? F.bold : F.body, fontSize: 14.5, color: on ? C.primary : C.text }}>{c.name}</Text>
                      <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginRight: 8 }}>{cats.find((f) => f.id === c.parent_id)?.name ?? ''}</Text>
                      <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={20} color={on ? C.primary : C.muted} />
                    </Pressable>
                  );
                })}
                {jobQ.trim().length >= 2 && !jobHits.some((c) => c.name.toLowerCase() === jobQ.trim().toLowerCase()) ? (
                  <Pressable onPress={() => { setOther(jobQ.trim().slice(0, 60)); setShowOther(true); setJobQ(''); }} style={[styles.row, { minHeight: 46, paddingHorizontal: 14, backgroundColor: '#FAFAFA', borderTopWidth: 0.5, borderTopColor: '#F0F0F0' }]}>
                    <Ionicons name="create-outline" size={18} color={C.primary} />
                    <Text style={{ flex: 1, marginLeft: 8, fontFamily: F.semibold, fontSize: 14, color: C.primary }}>Ajouter « {jobQ.trim()} » comme métier</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Label text="Titre" />
            <Field value={headline} onChangeText={setHeadline} placeholder="Ex. Plombier depuis 10 ans, dépannage rapide" maxLength={80} />
            <View style={[styles.row, { marginTop: 12, marginBottom: 6 }]}>
              <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 13.5, color: C.text }}>Présentation</Text>
              <Pressable onPress={writeAbout} disabled={writing} style={[styles.row, { backgroundColor: C.primarySoft, borderRadius: 14, paddingHorizontal: 10, height: 28 }]}>
                {writing ? <ActivityIndicator size="small" color={C.primary} /> : <Ionicons name="sparkles" size={13} color={C.primary} />}
                <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.primary, marginLeft: 5 }}>{writing ? 'L’IA écrit…' : 'Rédiger avec l’IA'}</Text>
              </Pressable>
            </View>
            <Field value={about} onChangeText={setAbout} placeholder="Vos services, votre zone, vos horaires…" multiline maxLength={1500} />
            <Label text="Expérience" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(
                [
                  ['0', 'Débutant'],
                  ['2', '1 à 3 ans'],
                  ['4', '3 à 5 ans'],
                  ['7', '5 à 10 ans'],
                  ['12', 'Plus de 10 ans'],
                ] as const
              ).map(([v, l]) => {
                const on = years === v;
                return (
                  <Pressable key={v} onPress={() => setYears(v)} style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1.5, borderColor: on ? C.primary : '#E0E0E0', backgroundColor: on ? C.primarySoft : '#fff', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: on ? F.bold : F.medium, fontSize: 13, color: on ? C.primary : C.text }}>{l}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Label text="Tarif indicatif" />
            <View style={[styles.row, { height: 48, borderRadius: 8, borderWidth: 1, borderColor: '#DADADA', paddingHorizontal: 12, backgroundColor: '#fff' }]}>
              <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.muted }}>À partir de</Text>
              <TextInput value={price} onChangeText={setPrice} placeholder="ex. 10 $ la journée" placeholderTextColor="#999" maxLength={60} style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 15, color: C.text }} />
            </View>
            <Label text="Disponibilité" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {AVAIL.map((a) => {
                const on = avail === a.key;
                return (
                  <Pressable key={a.key} onPress={() => setAvail(a.key)} style={[styles.row, { paddingHorizontal: 11, height: 32, borderRadius: 999, borderWidth: 1.5, borderColor: on ? a.color : C.border, backgroundColor: on ? `${a.color}14` : '#fff' }]}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: a.color }} />
                    <Text style={{ marginLeft: 6, fontFamily: F.bold, fontSize: 12, color: C.text }}>{a.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Box>
        </FadeIn>

        <FadeIn index={2}>
          <Box title="Photos de vos réalisations" icon="images-outline">
            <View style={styles.row}>
              <Text style={{ flex: 1, fontFamily: F.body, fontSize: 12.5, color: C.muted }}>Les clients choisissent d’abord sur photos</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>{shots.length}/{MAX_PHOTOS}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
              {shots.length < MAX_PHOTOS ? (
                <Pressable
                  onPress={async () => {
                    const assets = await pick(true);
                    setShots((v) => [...v, ...assets.map((a) => ({ uri: a.uri, mime: a.mimeType }))].slice(0, MAX_PHOTOS));
                  }}
                  style={{ width: 84, height: 84, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft }}>
                  <Ionicons name="images-outline" size={22} color={C.primary} />
                  <Text style={{ fontFamily: F.bold, fontSize: 11, color: C.primary, marginTop: 3 }}>Ajouter</Text>
                </Pressable>
              ) : null}
              {shots.map((s, i) => (
                <View key={s.id ?? s.uri ?? i}>
                  <Image source={s.uri ?? publicUrl('pro-media', s.path)} style={{ width: 84, height: 84, borderRadius: 14 }} contentFit="cover" />
                  <Pressable
                    hitSlop={6}
                    onPress={() => {
                      setShots((v) => v.filter((x) => x !== s));
                      if (s.id) setRemoved((v) => [...v, s]);
                    }}
                    style={{ position: 'absolute', right: 4, top: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(15,23,42,0.65)', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </Box>
        </FadeIn>

        <FadeIn index={3}>
          <Box title="Contacts" icon="call-outline">
            <Label text="Téléphone" />
            <Field value={phone} onChangeText={setPhone} placeholder="+224 6xx xx xx xx" keyboardType="phone-pad" maxLength={20} />
            <Label text="WhatsApp (facultatif)" />
            <Field value={whatsapp} onChangeText={setWhatsapp} placeholder="+224 6xx xx xx xx" keyboardType="phone-pad" maxLength={20} />
            <View style={[styles.row, { marginTop: 10, justifyContent: 'space-between' }]}>
              <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 13, color: C.text }}>Afficher mon numéro aux clients</Text>
              <Switch value={showPhone} onValueChange={setShowPhone} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
            </View>
          </Box>
        </FadeIn>

      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 0.5, borderTopColor: '#E5E5E5' }}>
        <Button label="Enregistrer mon profil" icon="checkmark-circle" variant="accent" onPress={save} loading={busy} />
      </View>
    </View>
  );
}

function Box({ children, title, icon }: { children: React.ReactNode; title?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 16 }}>
      {title ? (
        <View style={[styles.row, { marginBottom: 6 }]}>
          {icon ? <Ionicons name={icon} size={19} color={C.primary} /> : null}
          <Text style={{ marginLeft: icon ? 8 : 0, fontFamily: F.heavy, fontSize: 17, color: C.text }}>{title}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Label({ text }: { text: string }) {
  return <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: C.text, marginTop: 12, marginBottom: 6 }}>{text}</Text>;
}

function Field(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      placeholderTextColor="#94A3B8"
      {...props}
      style={{
        backgroundColor: '#fff',
        borderWidth: 1,
        borderColor: '#DADADA',
        borderRadius: 8,
        paddingHorizontal: 12,
        minHeight: 46,
        paddingVertical: props.multiline ? 10 : 0,
        textAlignVertical: props.multiline ? 'top' : 'center',
        height: props.multiline ? 110 : 46,
        fontFamily: F.body,
        fontSize: 14,
        color: C.text,
      }}
    />
  );
}
