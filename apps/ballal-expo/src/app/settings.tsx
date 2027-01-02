import { isTranslating, LANGS, setLang, t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { dataSaver, setDataSaver } from '@/lib/images';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text as RNText, View } from 'react-native';
import { Text } from '@/components/T';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Flag } from '@/components/brand';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, FadeIn, Logo, Pressy, ScreenHeader, styles } from '@/components/ui';
import { CURRENCIES, setCurrency, usd, useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { BIO_KEY, bioAvailable, bioCheck, bioName } from '@/components/BioLock';

type IconName = keyof typeof Ionicons.glyphMap;

/** Paramètres : sections regroupées, icônes colorées, déconnexion confirmée en bas. */
export default function Settings() {
  const insets = useSafeAreaInsets();
  const cur = useCurrency();
  const { signOut } = useSession();
  const lang = useLang();
  const [open, setOpen] = useState('');
  const sections: { title: string; rows: { icon: IconName; color: string; label: string; onPress: () => void }[] }[] = [
    {
      title: 'Aide',
      rows: [{ icon: 'help-buoy-outline', color: '#0E9F6E', label: 'Aide & questions fréquentes', onPress: () => router.push('/support') }],
    },
    {
      title: 'Informations légales',
      rows: [
        { icon: 'document-text-outline', color: '#475569', label: 'Conditions générales', onPress: () => router.push({ pathname: '/legal', params: { doc: 'terms' } }) },
        { icon: 'shield-checkmark-outline', color: C.primary, label: 'Politique de confidentialité', onPress: () => router.push({ pathname: '/legal', params: { doc: 'privacy' } }) },
        { icon: 'people-outline', color: '#0E9F6E', label: 'Règles de la communauté', onPress: () => router.push({ pathname: '/legal', params: { doc: 'rules' } }) },
      ],
    },
  ];

  const logout = () =>
    Alert.alert('Déconnexion', 'Voulez-vous vous déconnecter ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Se déconnecter', style: 'destructive', onPress: signOut },
    ]);

  // Suppression définitive du compte (exigée par Google Play et l'App Store) : double confirmation.
  const deleteAccount = () =>
    Alert.alert('Supprimer mon compte', 'Votre profil, vos messages, vos annonces et vos photos seront effacés définitivement. Cette action est irréversible.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Continuer',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Dernière confirmation', 'Supprimer définitivement votre compte Bitiki ?', [
            { text: 'Annuler', style: 'cancel' },
            {
              text: 'Supprimer',
              style: 'destructive',
              onPress: async () => {
                const { error } = await supabase.rpc('delete_my_account');
                if (error) return Alert.alert('Erreur', 'La suppression a échoué. Réessayez ou contactez le support.');
                await supabase.functions.invoke('delete-account', { body: {} });
                Alert.alert('Compte supprimé', 'Votre compte Bitiki a été supprimé.');
                signOut();
              },
            },
          ]),
      },
    ]);

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const toggle = (k: string) => setOpen((v) => (v === k ? '' : k));
  const clearCache = async () => {
    await Promise.all([Image.clearDiskCache().catch(() => undefined), Image.clearMemoryCache().catch(() => undefined), AsyncStorage.removeItem('bitiki_feed_v1').catch(() => undefined)]);
    Alert.alert('Cache vidé', 'Les images seront rechargées à la prochaine ouverture.');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F5F5F5' }}>
      <View style={[styles.row, { paddingTop: insets.top, height: insets.top + 52, backgroundColor: '#fff', paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: '#E5E5E5' }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-back" size={24} color="#191919" />
        </Pressable>
        <Text style={{ flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 17, color: '#191919' }}>Paramètres</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        <Row label="Profil" onPress={() => router.push('/profile')} />
        <Row label="Adresse de livraison" onPress={() => router.push('/profile')} />
        <Gap />
        <Row label="Expédier vers" flag="gn" onPress={() => Alert.alert('Expédier vers', 'Vos commandes sont livrées dans votre ville par un livreur Bitiki. Le vendeur indique le prix de la livraison avant qu’elle parte.')} />
        <Row label="Devise" value={cur} open={open === 'cur'} onPress={() => toggle('cur')} />
        {open === 'cur' ? (
          <View style={{ backgroundColor: '#FAFAFA', paddingVertical: 4 }}>
            {CURRENCIES.map((c) => {
              const on = c.code === cur;
              return (
                <Pressable key={c.code} onPress={() => setCurrency(c.code)} style={[styles.row, { paddingHorizontal: 20, paddingVertical: 11 }]}>
                  <View style={{ width: 28 }}>{c.iso ? <Flag code={c.iso} size={18} /> : <Ionicons name="earth" size={18} color={C.text} />}</View>
                  <Text style={{ flex: 1, fontFamily: on ? F.bold : F.body, fontSize: 14.5, color: C.text }}>{c.label}</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#757575', marginRight: 10 }}>{usd(88000, c.code)}</Text>
                  {on ? <Ionicons name="checkmark" size={19} color={C.primary} /> : <View style={{ width: 19 }} />}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Row label="Langue" value={LANGS.find((o) => o.k === lang)?.label} open={open === 'lang'} onPress={() => toggle('lang')} />
        {open === 'lang' ? (
          <View style={{ backgroundColor: '#FAFAFA', paddingVertical: 4 }}>
            {LANGS.map((o) => (
              <Pressable key={o.k} onPress={() => setLang(o.k)} style={[styles.row, { paddingHorizontal: 20, paddingVertical: 11 }]}>
                <View style={{ width: 28 }}>
                  <Flag code={o.iso} size={18} />
                </View>
                <RNText style={{ flex: 1, fontFamily: lang === o.k ? F.bold : F.body, fontSize: 14.5, color: C.text }}>{o.label}</RNText>
                {isTranslating() && lang === o.k ? <ActivityIndicator size="small" color={C.primary} /> : lang === o.k ? <Ionicons name="checkmark" size={19} color={C.primary} /> : null}
              </Pressable>
            ))}
          </View>
        ) : null}
        <Gap />
        <Row label="Paramètres des notifications" open={open === 'notif'} onPress={() => toggle('notif')} />
        {open === 'notif' ? (
          <View style={{ backgroundColor: '#FAFAFA', padding: 10 }}>
            <NotifPrefs />
          </View>
        ) : null}
        <BioRow />
        <Row label="Alertes WhatsApp et e-mail" onPress={() => router.push('/alerts')} />
        <Row label="Qualité de l’image" value={dataSaver() ? 'Économie de données' : 'Standard'} open={open === 'img'} onPress={() => toggle('img')} />
        {open === 'img' ? (
          <View style={{ backgroundColor: '#FAFAFA', padding: 10 }}>
            <DataSaverRow />
          </View>
        ) : null}
        <Row label="Vider le cache" onPress={clearCache} />
        <Gap />
        <Row label="Suggestion de l’App" onPress={() => router.push('/feedback')} />
        <Row label="Aide et questions fréquentes" onPress={() => router.push('/support')} />
        <Row label="Conditions générales" onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
        <Row label="Politique de confidentialité" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
        <Row label="Règles de la communauté" onPress={() => router.push({ pathname: '/legal', params: { doc: 'rules' } })} />
        <View style={[styles.row, { minHeight: 52, paddingHorizontal: 16, backgroundColor: '#fff' }]}>
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, color: C.text }}>Version</Text>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: '#757575' }}>{version}</Text>
        </View>
        <Gap />
        <Row label="Supprimer le compte" onPress={deleteAccount} />

        <Pressable onPress={logout} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: 16, height: 46, borderRadius: 4, backgroundColor: pressed ? '#E63C3C' : '#FF4747', alignItems: 'center', justifyContent: 'center' })}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff' }}>Déconnexion</Text>
        </Pressable>

        <View style={{ alignItems: 'center', marginTop: 22 }}>
          <Logo height={26} />
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#999', marginTop: 4 }}>Version {version}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#191919', marginTop: 8, textAlign: 'center' }}>Powered by Amadou Technology{'\n'}© 2025-{new Date().getFullYear()} Bitiki. Tous droits réservés.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

/** Notifications : promos et nouveautés, messages, commandes et compte. */
function NotifPrefs() {
  const { session } = useSession();
  const uid = session?.user.id;
  const [p, setP] = useState<{ notify_product: boolean; notify_messages: boolean; notify_account: boolean } | null>(null);
  useEffect(() => {
    if (!uid) return;
    supabase
      .from('user_preferences')
      .select('notify_product, notify_messages, notify_account')
      .eq('user_id', uid)
      .maybeSingle()
      .then(({ data }) => setP(data ?? { notify_product: true, notify_messages: true, notify_account: true }));
  }, [uid]);
  if (!p || !uid) return null;
  const toggle = (k: keyof typeof p) => {
    const next = { ...p, [k]: !p[k] };
    setP(next);
    supabase.from('user_preferences').update({ [k]: next[k] }).eq('user_id', uid).then(() => undefined);
  };
  const rows: { k: keyof typeof p; label: string; sub: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
    { k: 'notify_product', label: 'Promos et nouveautés', sub: 'Nouvelles collections, réductions', icon: 'pricetags-outline', color: C.accent },
    { k: 'notify_messages', label: 'Messages', sub: 'Vendeurs et professionnels', icon: 'chatbubble-ellipses-outline', color: '#0E9F6E' },
    { k: 'notify_account', label: 'Commandes et compte', sub: 'Suivi, parrainage, sécurité', icon: 'receipt-outline', color: C.primary },
  ];
  return (
    <FadeIn>
      <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.muted, marginBottom: 8, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>Notifications</Text>
      <Card style={{ padding: 6, marginBottom: 18 }}>
        {rows.map((r, i) => (
          <View key={r.k} style={[styles.row, { padding: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }]}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={r.icon} size={19} color={r.color} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{r.label}</Text>
              <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>{r.sub}</Text>
            </View>
            <Switch value={p[r.k]} onValueChange={() => toggle(r.k)} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
          </View>
        ))}
      </Card>
    </FadeIn>
  );
}

/** Mode économie de données : moins de téléchargements quand internet est lent ou cher. */
function DataSaverRow() {
  const [on, setOn] = useState(dataSaver());
  return (
    <FadeIn>
      <Card style={[styles.row, { padding: 14, marginBottom: 18 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="cellular-outline" size={19} color="#0E9F6E" />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>Économie de données</Text>
          <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>Photos chargées seulement quand vous les regardez</Text>
        </View>
        <Switch
          value={on}
          onValueChange={(v) => {
            setOn(v);
            setDataSaver(v);
          }}
          trackColor={{ true: C.primary, false: C.border }}
          thumbColor="#fff"
        />
      </Card>
    </FadeIn>
  );
}

/** Langue de toute l'interface, avec drapeau. */
function LangRow() {
  const lang = useLang();
  return (
    <FadeIn>
      <Card style={{ padding: 14, marginBottom: 12, gap: 10 }}>
        <View style={styles.row}>
          <Ionicons name="language-outline" size={19} color={C.primary} />
          <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, fontSize: 14, color: C.text }}>{t('language')}</Text>
          {isTranslating() ? <ActivityIndicator size="small" color={C.primary} /> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {LANGS.map((o) => (
            <Pressy
              key={o.k}
              onPress={() => setLang(o.k)}
              style={{ width: '31%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, borderColor: lang === o.k ? C.primary : C.border, backgroundColor: lang === o.k ? C.primary + '12' : '#fff' }}
            >
              <Flag code={o.iso} size={16} />
              <RNText style={{ fontFamily: F.bold, fontSize: 12.5, color: lang === o.k ? C.primary : C.text }}>{o.label}</RNText>
            </Pressy>
          ))}
        </View>
      </Card>
    </FadeIn>
  );
}

function Row({ label, value, flag, onPress, open, danger }: { label: string; value?: string; flag?: string; onPress: () => void; open?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { minHeight: 52, paddingHorizontal: 16, backgroundColor: pressed ? '#F7F7F7' : '#fff', borderBottomWidth: 0.5, borderBottomColor: '#EEEEEE' }]}>
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, color: danger ? C.danger : C.text }}>{label}</Text>
      {flag ? <Flag code={flag} size={20} /> : null}
      {value ? <Text style={{ fontFamily: F.body, fontSize: 14, color: '#757575', marginLeft: 6 }}>{value}</Text> : null}
      <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={17} color="#191919" style={{ marginLeft: 4 }} />
    </Pressable>
  );
}
function Gap() {
  return <View style={{ height: 8, backgroundColor: '#F5F5F5' }} />;
}

/** Déverrouillage par Face ID / empreinte (facultatif). */
function BioRow() {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(false);
  const [name, setName] = useState('Face ID / empreinte');
  useEffect(() => {
    bioAvailable().then(async (a) => {
      setOk(a);
      if (a) setName(await bioName());
      setOn((await AsyncStorage.getItem(BIO_KEY).catch(() => null)) === '1');
    });
  }, []);
  if (!ok) return null;
  const change = async (v: boolean) => {
    // On vérifie l'identité avant d'activer comme de désactiver.
    if (!(await bioCheck(v ? `Activer ${name}` : `Désactiver ${name}`))) return;
    await AsyncStorage.setItem(BIO_KEY, v ? '1' : '0').catch(() => undefined);
    setOn(v);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: '#EEE' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.medium, fontSize: 15, color: C.text }}>Déverrouiller avec {name}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginTop: 2 }}>Demandé à chaque ouverture de Bitiki</Text>
      </View>
      <Switch value={on} onValueChange={change} trackColor={{ true: C.primary }} />
    </View>
  );
}
