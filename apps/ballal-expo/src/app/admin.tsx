import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { CountUp, Tilt3D } from '@/components/Stats';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FadeIn, ScreenHeader, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { flag } from '@/lib/geo';
import { gnfPerUsd, loadRates, usd, useCurrency } from '@/lib/money';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Dash = {
  users: number;
  users_7d: number;
  users_today: number;
  clients: number;
  sellers: number;
  pros_published: number;
  verified: number;
  listings_active: number;
  listings_boosted: number;
  pros_sponsored: number;
  orders: number;
  orders_pending: number;
  orders_delivered: number;
  orders_cancelled: number;
  sales_gnf: number;
  income_gnf: number;
  income_month_gnf: number;
  payments_ok: number;
  recommendations_7d: number;
  countries: { code: string; n: number }[];
  top_sellers: { id: string; name: string | null; orders: number; sales: number }[];
  recent_users: { id: string; name: string | null; country: string | null; city: string | null; district: string | null; created_at: string; pro: boolean; verified: boolean }[];
  recent_payments: { id: string; name: string | null; purpose: string; status: string; amount_gnf: number; created_at: string }[];
};

const PURPOSE: Record<string, string> = { boost: 'Sponsorisation', listing_boost: 'Boost d’article', verification: 'Badge vérifié' };
const PAY_COLOR: Record<string, string> = { success: C.success, pending: '#E8213B', failed: C.danger };

/** Tableau de bord de l'administrateur : utilisateurs, ventes, revenus, boosts, vérifications, recommandations. */
export default function Admin() {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Dash | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'users' | 'payments' | 'sellers'>('users');
  const [rate, setRate] = useState(String(gnfPerUsd()));

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_dashboard');
    if (error) setErr(friendlyError(error));
    else setD(data as Dash);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const saveRate = async () => {
    const v = Number(rate.replace(/\s/g, '').replace(',', '.'));
    if (!(v >= 1000 && v <= 100000)) return Alert.alert('Taux', 'Indiquez un taux entre 1 000 et 100 000 GNF pour 1 $.');
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'gnf_per_usd', p_value: v });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    await loadRates();
    Alert.alert('Taux enregistré', `1 $ = ${v.toLocaleString('fr-FR')} GNF`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Tableau de bord" subtitle="Administration Bitiki" />
      {!d ? (
        err ? (
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }]}>{err}</Text>
        ) : (
          <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: insets.bottom + 30 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }>
          <Pressable onPress={() => router.push('/admin-verifications')} style={[box, styles.row, { gap: 10 }]}>
            <Ionicons name="id-card" size={22} color={C.success} />
            <View style={{ flex: 1 }}>
              <Text style={title}>Vérifications des comptes</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>Voir les pièces d’identité, valider ou refuser</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
          <ResetPassword />
          <FadeIn style={{ flexDirection: 'row', gap: 10 }}>
            <Big index={0} label="Revenus Bitiki" amount={d.income_gnf} sub={`Ce mois : ${usd(d.income_month_gnf)}`} color={C.success} icon="wallet" />
            <Big index={1} label="Ventes livrées" amount={d.sales_gnf} sub={`${d.orders_delivered} commande(s)`} color={C.accent} icon="bag-check" />
          </FadeIn>

          <Group title="Utilisateurs">
            <Stat n={d.users} l="Inscrits" />
            <Stat n={d.users_today} l="Aujourd’hui" />
            <Stat n={d.users_7d} l="7 jours" />
            <Stat n={d.clients} l="Clients" />
            <Stat n={d.sellers} l="Vendeurs / pros" />
            <Stat n={d.pros_published} l="Pros visibles" />
          </Group>

          <Group title="Commandes">
            <Stat n={d.orders} l="Total" />
            <Stat n={d.orders_pending} l="En cours" />
            <Stat n={d.orders_delivered} l="Livrées" />
            <Stat n={d.orders_cancelled} l="Annulées" />
            <Stat n={d.listings_active} l="Articles en ligne" />
            <Stat n={d.payments_ok} l="Paiements réussis" />
          </Group>

          <WriteToUser />
          <OrdersByMonth />
          <Activity />

          <Group title="Boosts, badges et recommandations">
            <Stat n={d.listings_boosted} l="Articles boostés" />
            <Stat n={d.pros_sponsored} l="Pros sponsorisés" />
            <Stat n={d.verified} l="Profils vérifiés" />
            <Stat n={d.recommendations_7d} l="Recommandations 7 j" />
          </Group>

          {d.countries.length ? (
            <View style={box}>
              <Text style={title}>Pays des utilisateurs</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {d.countries.map((c) => (
                  <View key={c.code} style={[styles.row, { backgroundColor: C.field, borderRadius: 999, paddingHorizontal: 10, height: 30 }]}>
                    <Text style={{ fontSize: 15 }}>{flag(c.code)}</Text>
                    <Text style={{ marginLeft: 6, fontFamily: F.bold, fontSize: 12.5, color: C.text }}>{c.n}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Campaign />
          <Reports />
          <Referrals />

          <View style={box}>
            <Text style={title}>Taux du dollar</Text>
            <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>Tous les prix de l’application sont affichés en dollars avec ce taux.</Text>
            <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
              <Text style={{ fontFamily: F.bold, color: C.text }}>1 $ =</Text>
              <TextInput value={rate} onChangeText={setRate} keyboardType="decimal-pad" style={{ flex: 1, height: 40, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 15, color: C.text }} />
              <Text style={{ fontFamily: F.bold, color: C.text }}>GNF</Text>
              <Pressable onPress={saveRate} style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.primary, justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 13 }}>Enregistrer</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.row, { backgroundColor: '#E6ECF8', borderRadius: 999, padding: 3 }]}>
            {([
              ['users', 'Utilisateurs'],
              ['payments', 'Paiements'],
              ['sellers', 'Vendeurs'],
            ] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? '#fff' : 'transparent' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: tab === k ? C.text : C.muted }}>{l}</Text>
              </Pressable>
            ))}
          </View>

          <View style={[box, { padding: 0, overflow: 'hidden' }]}>
            {tab === 'users'
              ? d.recent_users.map((u, i) => (
                  <Line key={u.id} first={!i}>
                    <Text style={{ fontSize: 18, width: 28 }}>{u.country ? flag(u.country) : ''}</Text>
                    <View style={{ flex: 1 }}>
                      <View style={styles.row}>
                        <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text, flexShrink: 1 }}>{u.name || 'Sans nom'}</Text>
                        {u.verified ? <Ionicons name="checkmark-circle" size={14} color={C.primary} style={{ marginLeft: 4 }} /> : null}
                      </View>
                      <Text numberOfLines={1} style={[styles.muted, { fontSize: 11.5 }]}>
                        {[u.district, u.city].filter(Boolean).join(', ') || '—'} · {dayLabel(u.created_at)}
                      </Text>
                    </View>
                    <Chip text={u.pro ? 'Pro' : 'Client'} color={u.pro ? C.accent : C.primary} />
                  </Line>
                ))
              : tab === 'payments'
                ? d.recent_payments.length
                  ? d.recent_payments.map((p, i) => (
                      <Line key={p.id} first={!i}>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{p.name || '—'}</Text>
                          <Text numberOfLines={1} style={[styles.muted, { fontSize: 11.5 }]}>{PURPOSE[p.purpose] ?? p.purpose} · {dayLabel(p.created_at)}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontFamily: F.display, fontSize: 13.5, color: C.text }}>{usd(p.amount_gnf)}</Text>
                          <Text style={{ fontFamily: F.bold, fontSize: 11, color: PAY_COLOR[p.status] ?? C.muted }}>{p.status === 'success' ? 'Payé' : p.status === 'pending' ? 'En attente' : 'Échoué'}</Text>
                        </View>
                      </Line>
                    ))
                  : <Text style={[styles.muted, { padding: 14 }]}>Aucun paiement.</Text>
                : d.top_sellers.length
                  ? d.top_sellers.map((s, i) => (
                      <Line key={s.id} first={!i}>
                        <Text style={{ width: 24, fontFamily: F.heavy, color: i < 3 ? C.accent : C.muted }}>{i + 1}</Text>
                        <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{s.name || '—'}</Text>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontFamily: F.display, fontSize: 13.5, color: C.success }}>{usd(s.sales)}</Text>
                          <Text style={[styles.muted, { fontSize: 11 }]}>{s.orders} commande(s)</Text>
                        </View>
                      </Line>
                    ))
                  : <Text style={[styles.muted, { padding: 14 }]}>Aucune vente pour le moment.</Text>}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const box = { backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border };
const title = { fontFamily: F.display, fontSize: 14.5, color: C.text };

function Big({ label, amount, sub, color, icon, index }: { label: string; amount: number; sub: string; color: string; icon: keyof typeof Ionicons.glyphMap; index: number }) {
  return (
    <Tilt3D index={index} style={[box, { flex: 1 }]}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <Text style={[styles.muted, { fontSize: 12, marginTop: 8 }]}>{label}</Text>
      <CountUp value={amount} format={usd} style={{ fontFamily: F.displayHeavy, fontSize: 19, color: C.text }} />
      <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 11.5, color }}>{sub}</Text>
    </Tilt3D>
  );
}

function Group({ title: t, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={box}>
      <Text style={title}>{t}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>{children}</View>
    </View>
  );
}

function Stat({ n, l }: { n: number; l: string }) {
  return (
    <View style={{ width: '33.33%', paddingVertical: 8 }}>
      <CountUp value={Number(n)} style={{ fontFamily: F.displayHeavy, fontSize: 18, color: C.text }} />
      <Text numberOfLines={1} style={[styles.muted, { fontSize: 11.5 }]}>{l}</Text>
    </View>
  );
}

function Line({ children, first }: { children: React.ReactNode; first: boolean }) {
  return <View style={[styles.row, { paddingHorizontal: 12, paddingVertical: 10, gap: 8, borderTopWidth: first ? 0 : 1, borderTopColor: C.border }]}>{children}</View>;
}

function Chip({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ backgroundColor: `${color}18`, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Text style={{ fontFamily: F.heavy, fontSize: 11, color }}>{text}</Text>
    </View>
  );
}

/** L'admin écrit à n'importe quel utilisateur : la discussion s'affiche « Administration Bitiki ». */
function WriteToUser() {
  const [q, setQ] = useState('');
  const [list, setList] = useState<{ id: string; full_name: string | null; email: string | null; pro_name: string | null }[]>([]);
  const search = async () => {
    const { data, error } = await supabase.rpc('admin_list_users', { p_search: q.trim() || null, p_limit: 20, p_offset: 0 });
    if (error) return Alert.alert('Bitiki', friendlyError(error));
    setList((data as never) ?? []);
  };
  const write = async (user: string) => {
    const { data, error } = await supabase.rpc('admin_start_conversation', { p_user: user });
    if (error || !data) return Alert.alert('Bitiki', friendlyError(error));
    router.push(`/chat/${data as string}`);
  };
  return (
    <View style={box}>
      <Text style={title}>Écrire à un utilisateur</Text>
      <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>Il verra le message de « Administration Bitiki », avec le badge bleu.</Text>
      <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={search}
          placeholder="Nom, e-mail ou boutique"
          placeholderTextColor="#94A3B8"
          returnKeyType="search"
          style={{ flex: 1, height: 42, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.medium, fontSize: 14, color: C.text }}
        />
        <Pressable onPress={search} style={{ height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.primary, justifyContent: 'center' }}>
          <Ionicons name="search" size={18} color="#fff" />
        </Pressable>
      </View>
      {list.map((u) => (
        <View key={u.id} style={[styles.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border, marginTop: 6 }]}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{u.pro_name || u.full_name || 'Compte'}</Text>
            <Text numberOfLines={1} style={[styles.muted, { fontSize: 11.5 }]}>{u.email ?? ''}</Text>
          </View>
          <Pressable onPress={() => write(u.id)} style={[styles.row, { height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: C.primarySoft, gap: 4 }]}>
            <Ionicons name="chatbubble-ellipses" size={14} color={C.primary} />
            <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.primary }}>Écrire</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Nombre de commandes sur 1, 2 et 3 mois, puis mois par mois. */
function OrdersByMonth() {
  const [s, setS] = useState<{ m1: number; m2: number; m3: number; months: { month: string; orders: number; delivered: number }[] } | null>(null);
  useFocusEffect(
    useCallback(() => {
      supabase.rpc('admin_orders_stats').then(({ data }) => setS((data as never) ?? null));
    }, []),
  );
  const max = Math.max(1, ...(s?.months ?? []).map((m) => m.orders));
  return (
    <View style={box}>
      <Text style={title}>Commandes par période</Text>
      {!s ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 10 }} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            <Stat n={s.m1} l="1 mois" />
            <Stat n={s.m2} l="2 mois" />
            <Stat n={s.m3} l="3 mois" />
          </View>
          {s.months.map((m) => {
            const [y, mo] = m.month.split('-');
            return (
              <View key={m.month} style={[styles.row, { marginTop: 8, gap: 8 }]}>
                <Text style={{ width: 74, fontFamily: F.semibold, fontSize: 12, color: C.text }}>
                  {MONTHS[Number(mo) - 1]} {y}
                </Text>
                <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: C.field, overflow: 'hidden' }}>
                  <View style={{ width: `${(m.orders / max) * 100}%`, height: 10, borderRadius: 5, backgroundColor: C.primary }} />
                </View>
                <Text style={{ width: 70, textAlign: 'right', fontFamily: F.bold, fontSize: 12, color: C.text }}>
                  {m.orders} · {m.delivered} livr.
                </Text>
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}

const ACT: Record<string, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  signup: { icon: 'person-add', color: '#0A84FF' },
  order: { icon: 'receipt', color: C.primary },
  payment: { icon: 'card', color: C.success },
  listing: { icon: 'pricetag', color: '#7C3AED' },
  verification: { icon: 'id-card', color: '#D97706' },
};

/** Tout ce que font les utilisateurs, du plus récent au plus ancien. */
function Activity() {
  const [list, setList] = useState<{ at: string; kind: string; who: string; what: string; ref: string }[] | null>(null);
  const [all, setAll] = useState(false);
  useFocusEffect(
    useCallback(() => {
      supabase.rpc('admin_activity', { p_limit: 100 }).then(({ data }) => setList((data as never) ?? []));
    }, []),
  );
  const shown = (list ?? []).slice(0, all ? 100 : 12);
  return (
    <View style={box}>
      <Text style={title}>Activité des utilisateurs</Text>
      {!list ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 10 }} />
      ) : (
        shown.map((a, i) => {
          const k = ACT[a.kind] ?? ACT.signup;
          return (
            <View key={`${a.kind}-${a.ref}-${i}`} style={[styles.row, { paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border, marginTop: i ? 0 : 6 }]}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: `${k.color}18`, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={k.icon} size={15} color={k.color} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>{a.who}</Text>
                <Text numberOfLines={1} style={[styles.muted, { fontSize: 11.5 }]}>{a.what}</Text>
              </View>
              <Text style={[styles.muted, { fontSize: 11 }]}>{dayLabel(a.at)}</Text>
            </View>
          );
        })
      )}
      {list && list.length > 12 ? (
        <Pressable onPress={() => setAll((v) => !v)} style={{ alignSelf: 'center', marginTop: 6 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>{all ? 'Voir moins' : 'Voir toute l’activité'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Envoyer une notification (promo, nouvelle collection) à tous les utilisateurs qui les acceptent. */
function Campaign() {
  const [t, setT] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const send = () =>
    Alert.alert('Envoyer à tous', 'Cette notification sera envoyée à tous les utilisateurs qui acceptent les promos.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Envoyer',
        onPress: async () => {
          setBusy(true);
          const { data, error } = await supabase.rpc('admin_send_campaign', { p_title: t, p_body: b });
          setBusy(false);
          if (error) return Alert.alert('Bitiki', String(error.message).includes('rate') ? '3 envois par jour au maximum.' : friendlyError(error));
          setT('');
          setB('');
          Alert.alert('Envoyé', `${Number(data).toLocaleString('fr-FR')} personnes vont recevoir la notification.`);
        },
      },
    ]);
  const field = { height: 42, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12, fontFamily: F.semibold, fontSize: 14, color: C.text } as const;
  return (
    <View style={box}>
      <Text style={title}>Envoyer une notification</Text>
      <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>Nouvelle collection, promo du week-end… Une promo automatique part aussi chaque jour à 18 h s’il y a des nouveautés.</Text>
      <TextInput value={t} onChangeText={setT} placeholder="Titre, ex. Soldes du week-end" placeholderTextColor="#94A3B8" maxLength={80} style={[field, { marginTop: 10 }]} />
      <TextInput value={b} onChangeText={setB} placeholder="Message, ex. Jusqu’à -40 % sur la mode" placeholderTextColor="#94A3B8" maxLength={200} multiline style={[field, { marginTop: 8, height: 70, paddingTop: 10, textAlignVertical: 'top' }]} />
      <Pressable onPress={send} disabled={busy || t.trim().length < 3 || b.trim().length < 3} style={{ marginTop: 10, height: 42, borderRadius: 12, backgroundColor: t.trim().length >= 3 && b.trim().length >= 3 ? C.accent : '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontFamily: F.bold }}>Envoyer à tous</Text>}
      </Pressable>
    </View>
  );
}

const REASON: Record<string, string> = { fraud: 'Arnaque', inappropriate: 'Contenu choquant', spam: 'Spam / doublon', harassment: 'Harcèlement', fake_profile: 'Faux profil', other: 'Autre' };

/** Signalements ouverts : classer ou suspendre le compte signalé. */
function Reports() {
  const [list, setList] = useState<{ id: string; reason: string; description: string | null; created_at: string; target_id: string; reporter: string | null; target: string | null }[] | null>(null);
  const load = useCallback(() => {
    supabase.rpc('admin_reports').then(({ data }) => setList((data ?? []) as never));
  }, []);
  useFocusEffect(load);
  const act = (r: { id: string; target_id: string; target: string | null }) =>
    Alert.alert('Signalement', r.target ?? 'Compte signalé', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Classer sans suite',
        onPress: async () => {
          await supabase.rpc('admin_resolve_report', { p_report: r.id, p_status: 'rejected', p_resolution: 'Classé sans suite' });
          load();
        },
      },
      {
        text: 'Suspendre le compte',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.rpc('admin_set_user_status', { p_user: r.target_id, p_status: 'suspended', p_reason: 'Signalement confirmé' });
          if (error) return Alert.alert('Bitiki', friendlyError(error));
          await supabase.rpc('admin_resolve_report', { p_report: r.id, p_status: 'resolved', p_resolution: 'Compte suspendu' });
          load();
        },
      },
    ]);
  return (
    <View style={box}>
      <Text style={title}>Signalements {list?.length ? `(${list.length})` : ''}</Text>
      {!list ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 10 }} />
      ) : !list.length ? (
        <Text style={[styles.muted, { fontSize: 12.5, marginTop: 4 }]}>Aucun signalement en attente.</Text>
      ) : (
        list.map((r) => (
          <Pressable key={r.id} onPress={() => act(r)} style={[styles.row, { paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.border, marginTop: 6 }]}>
            <Ionicons name="flag" size={16} color={C.danger} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>{REASON[r.reason] ?? r.reason} · {r.target ?? '—'}</Text>
              <Text numberOfLines={2} style={[styles.muted, { fontSize: 11.5 }]}>{r.description ?? ''} · par {r.reporter ?? '—'} · {dayLabel(r.created_at)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.muted} />
          </Pressable>
        ))
      )}
    </View>
  );
}

/** Classement des parrains : vous décidez de la récompense (jours de boost offerts). */
function Referrals() {
  const [list, setList] = useState<{ id: string; name: string | null; code: string | null; total: number; month: number; credit: number }[] | null>(null);
  const load = useCallback(() => {
    supabase.rpc('admin_referral_leaders').then(({ data }) => setList((data ?? []) as never));
  }, []);
  useFocusEffect(load);
  const reward = (p: { id: string; name: string | null }) =>
    Alert.alert('Récompenser', `Offrir des jours de boost à ${p.name ?? 'ce parrain'} ?`, [
      { text: 'Annuler', style: 'cancel' },
      ...[7, 15, 30].map((d) => ({
        text: `${d} jours`,
        onPress: async () => {
          const { error } = await supabase.rpc('admin_grant_boost_days', { p_user: p.id, p_days: d });
          if (error) return Alert.alert('Bitiki', friendlyError(error));
          Alert.alert('Envoyé', `${d} jours de boost offerts, avec une notification.`);
          load();
        },
      })),
    ]);
  return (
    <View style={box}>
      <Text style={title}>Meilleurs parrains</Text>
      {!list ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 10 }} />
      ) : !list.length ? (
        <Text style={[styles.muted, { fontSize: 12.5, marginTop: 4 }]}>Aucun parrainage pour le moment.</Text>
      ) : (
        list.map((p, i) => (
          <View key={p.id} style={[styles.row, { paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.border, marginTop: 6 }]}>
            <Text style={{ width: 22, fontFamily: F.heavy, color: i < 3 ? C.accent : C.muted }}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>{p.name ?? '—'} · {p.code ?? ''}</Text>
              <Text style={[styles.muted, { fontSize: 11.5 }]}>{p.total} filleuls · {p.month} ce mois · {p.credit} j offerts</Text>
            </View>
            <Pressable onPress={() => reward(p)} style={{ paddingHorizontal: 10, height: 32, borderRadius: 10, backgroundColor: C.accentSoft, justifyContent: 'center' }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.accent }}>Récompenser</Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

/** Remettre le mot de passe d'un client qui a écrit sur WhatsApp (comptes par téléphone). */
function ResetPassword() {
  const [phone, setPhone] = useState('');
  const [pwd, setPwd] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('admin-reset-password', { body: { phone, password: pwd } });
    setBusy(false);
    if (error || !data?.ok) {
      let code = '';
      try {
        code = (await (error as { context?: Response })?.context?.json())?.error ?? '';
      } catch {
        // rien
      }
      return Alert.alert('Mot de passe', code === 'not_found' ? 'Aucun compte avec ce numéro.' : code === 'weak_password' ? '8 caractères minimum, avec au moins une lettre et un chiffre.' : code === 'bad_phone' ? 'Numéro complet avec l’indicatif, ex. 224620000000.' : 'Échec de la réinitialisation.');
    }
    Alert.alert('Mot de passe changé', `Donnez ce nouveau mot de passe à ${data.name || 'ce client'} sur WhatsApp. Il pourra le modifier dans Compte.`);
    setPhone('');
    setPwd('');
  };
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 8 }}>
      <Text style={{ fontFamily: F.heavy, fontSize: 16, color: C.text }}>Mot de passe oublié d’un client</Text>
      <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.muted }}>Le client vous écrit sur WhatsApp : vérifiez que c’est bien lui, puis donnez-lui un nouveau mot de passe.</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="Numéro avec indicatif (ex. 224620000000)" keyboardType="phone-pad" placeholderTextColor="#999" style={{ height: 44, borderWidth: 1, borderColor: '#DADADA', borderRadius: 8, paddingHorizontal: 12, color: C.text }} />
      <TextInput value={pwd} onChangeText={setPwd} placeholder="Nouveau mot de passe" autoCapitalize="none" placeholderTextColor="#999" style={{ height: 44, borderWidth: 1, borderColor: '#DADADA', borderRadius: 8, paddingHorizontal: 12, color: C.text }} />
      <Pressable onPress={busy ? undefined : go} style={{ height: 44, borderRadius: 22, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: '#fff' }}>{busy ? 'Un instant…' : 'Remettre le mot de passe'}</Text>
      </Pressable>
    </View>
  );
}
