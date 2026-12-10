import { isTranslating, LANGS, setLang, t, useLang } from '@/lib/i18n';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { dataSaver, setDataSaver } from '@/lib/images';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text as RNText, View } from 'react-native';
import { Text } from '@/components/T';
import { Flag } from '@/components/brand';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, FadeIn, Logo, Pressy, ScreenHeader, styles } from '@/components/ui';
import { CURRENCIES, setCurrency, usd, useCurrency } from '@/lib/money';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Paramètres : sections regroupées, icônes colorées, déconnexion confirmée en bas. */
export default function Settings() {
  const insets = useSafeAreaInsets();
  const cur = useCurrency();
  const { signOut } = useSession();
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

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Paramètres" />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        <FadeIn>
          <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.muted, marginBottom: 8, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>Devise d’affichage</Text>
          <Card style={{ padding: 6, marginBottom: 18 }}>
            {CURRENCIES.map((c, i) => {
              const on = c.code === cur;
              return (
                <Pressy key={c.code} onPress={() => setCurrency(c.code)} style={[styles.row, { padding: 9, borderRadius: 14, backgroundColor: on ? C.primarySoft : 'transparent', marginTop: i ? 2 : 0 }]}>
                  <View style={{ width: 32, alignItems: 'center' }}>{c.iso ? <Flag code={c.iso} size={18} /> : <Ionicons name="earth" size={20} color={C.primary} />}</View>
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{c.label}</Text>
                    <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.muted }}>Exemple : {usd(88000, c.code)}</Text>
                  </View>
                  <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={21} color={on ? C.primary : '#CBD5E1'} />
                </Pressy>
              );
            })}
          </Card>
        </FadeIn>
        <NotifPrefs />
        <LangRow />
        <DataSaverRow />
        {sections.map((sec, si) => (
          <FadeIn key={sec.title} index={si} style={{ marginTop: si === 0 ? 4 : 16 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.muted, letterSpacing: 0.6, marginLeft: 6, marginBottom: 8 }}>{sec.title.toUpperCase()}</Text>
            <Card style={{ padding: 6 }}>
              {sec.rows.map((r, i) => (
                <View key={r.label}>
                  <Pressy onPress={r.onPress} style={[styles.row, { padding: 8, borderRadius: 14 }]}>
                    <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: r.color + '18', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={r.icon} size={20} color={r.color} />
                    </View>
                    <Text style={{ flex: 1, marginLeft: 12, fontFamily: F.semibold, fontSize: 14.5, color: C.text }}>{r.label}</Text>
                    <Ionicons name="chevron-forward" size={18} color={C.border} />
                  </Pressy>
                  {i < sec.rows.length - 1 ? <View style={{ height: 1, backgroundColor: C.border, marginLeft: 62, opacity: 0.6 }} /> : null}
                </View>
              ))}
            </Card>
          </FadeIn>
        ))}

        <Pressy onPress={logout} style={[styles.row, { marginTop: 24, justifyContent: 'center', backgroundColor: '#FEF2F2', borderRadius: 18, paddingVertical: 12, borderWidth: 1, borderColor: '#FECACA' }]}>
          <Ionicons name="log-out-outline" size={20} color={C.danger} />
          <Text style={{ marginLeft: 8, fontFamily: F.bold, fontSize: 15, color: C.danger }}>Se déconnecter</Text>
        </Pressy>
        <Pressable onPress={deleteAccount} style={{ alignSelf: 'center', marginTop: 14, padding: 8 }}>
          <Text style={{ fontFamily: F.semibold, fontSize: 12, color: '#94A3B8', textDecorationLine: 'underline' }}>Supprimer mon compte</Text>
        </Pressable>

        <View style={{ alignItems: 'center', marginTop: 28, opacity: 0.8 }}>
          <Logo height={22} />
          <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>Version {Constants.expoConfig?.version ?? '1.0.0'} · Amadou Technology</Text>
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
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: r.color + '18', alignItems: 'center', justifyContent: 'center' }}>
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
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: '#0E9F6E18', alignItems: 'center', justifyContent: 'center' }}>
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
