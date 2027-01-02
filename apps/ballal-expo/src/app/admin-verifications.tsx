import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';

import { ScreenHeader, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type Doc = {
  id: string;
  user_id: string;
  status: 'pending' | 'approved' | 'rejected';
  storage_path: string | null;
  payment_reference: string | null;
  rejection_reason: string | null;
  company_name: string | null;
  main_trade: string | null;
  quartier: string | null;
  experience_years: number | null;
  rccm: string | null;
  created_at: string;
};
type Account = { user_id: string; name: string; city: string | null; docs: (Doc & { url: string | null })[] };

const STATUS: Record<Doc['status'], { label: string; color: string }> = {
  pending: { label: 'En attente', color: '#D97706' },
  approved: { label: 'Validé', color: C.success },
  rejected: { label: 'Refusé', color: C.danger },
};

/** Admin : chaque compte avec ses pièces d'identité, pour repérer les faux documents. */
export default function AdminVerifications() {
  const [list, setList] = useState<Account[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [zoom, setZoom] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('verification_documents')
      .select('id, user_id, status, storage_path, payment_reference, rejection_reason, company_name, main_trade, quartier, experience_years, rccm, created_at')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) {
      Alert.alert('Bitiki', friendlyError(error));
      setList([]);
      return;
    }
    const docs = (data as Doc[]) ?? [];
    const ids = [...new Set(docs.map((d) => d.user_id))];
    const paths = docs.map((d) => d.storage_path).filter((p): p is string => !!p);
    const [{ data: people }, signed] = await Promise.all([
      ids.length ? supabase.from('profiles').select('id, full_name, city').in('id', ids) : Promise.resolve({ data: [] }),
      paths.length ? supabase.storage.from('verification-docs').createSignedUrls(paths, 3600) : Promise.resolve({ data: [] }),
    ]);
    const urls = new Map(((signed.data as { path: string | null; signedUrl: string }[]) ?? []).map((s) => [s.path ?? '', s.signedUrl]));
    const who = new Map(((people as { id: string; full_name: string | null; city: string | null }[]) ?? []).map((p) => [p.id, p]));
    setList(
      ids.map((id) => ({
        user_id: id,
        name: who.get(id)?.full_name || 'Compte sans nom',
        city: who.get(id)?.city ?? null,
        docs: docs.filter((d) => d.user_id === id).map((d) => ({ ...d, url: d.storage_path ? urls.get(d.storage_path) ?? null : null })),
      })),
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const write = async (user: string) => {
    const { data, error } = await supabase.rpc('admin_start_conversation', { p_user: user });
    if (error || !data) return Alert.alert('Bitiki', friendlyError(error));
    router.push(`/chat/${data as string}`);
  };

  const review = (doc: Doc, ok: boolean) => {
    const run = async (reason: string | null) => {
      const { error } = await supabase.rpc('admin_review_verification', { p_doc: doc.id, p_status: ok ? 'approved' : 'rejected', p_reason: reason });
      if (error) return Alert.alert('Bitiki', friendlyError(error));
      load();
    };
    if (ok) return Alert.alert('Valider la pièce', 'Le badge vérifié sera actif sur ce compte.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Valider', onPress: () => run(null) }]);
    Alert.alert('Refuser la pièce', 'Le badge sera retiré et la personne sera prévenue.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Pièce illisible', onPress: () => run('Votre pièce d’identité est illisible. Renvoyez une photo nette, en entier.') },
      { text: 'Faux document', style: 'destructive', onPress: () => run('Votre pièce d’identité n’a pas pu être acceptée : le document ne semble pas authentique.') },
    ]);
  };

  const shown = (list ?? [])
    .map((a) => ({ ...a, docs: filter === 'all' ? a.docs : a.docs.filter((d) => d.status === filter) }))
    .filter((a) => a.docs.length);
  const pending = (list ?? []).reduce((n, a) => n + a.docs.filter((d) => d.status === 'pending').length, 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Vérifications" subtitle={pending ? `${pending} pièce(s) en attente` : 'Pièces d’identité des comptes'} />
      <View style={[styles.row, { gap: 8, paddingHorizontal: 16, paddingVertical: 10 }]}>
        {(
          [
            ['all', 'Tous'],
            ['pending', 'En attente'],
            ['approved', 'Validés'],
            ['rejected', 'Refusés'],
          ] as const
        ).map(([k, l]) => (
          <Pressable key={k} onPress={() => setFilter(k)} style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', backgroundColor: filter === k ? C.primary : '#fff', borderWidth: 1, borderColor: filter === k ? C.primary : C.border }}>
            <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: filter === k ? '#fff' : C.text }}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {!list ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12, paddingBottom: 60 }}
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
          {!shown.length ? <Text style={[styles.muted, { textAlign: 'center', marginTop: 30 }]}>Aucune pièce ici.</Text> : null}
          {shown.map((a) => (
            <View key={a.user_id} style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border, gap: 12 }}>
              <View style={styles.row}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="person" size={18} color={C.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text numberOfLines={1} style={{ fontFamily: F.heavy, fontSize: 15, color: C.text }}>{a.name}</Text>
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    {a.docs[0]?.main_trade === 'livreur' ? 'Livreur' : 'Vendeur'}
                    {a.city ? ` · ${a.city}` : ''} · {a.docs.length} pièce{a.docs.length > 1 ? 's' : ''}
                  </Text>
                </View>
                <Pressable onPress={() => write(a.user_id)} style={[styles.row, { height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: C.primarySoft, gap: 4 }]}>
                  <Ionicons name="chatbubble-ellipses" size={14} color={C.primary} />
                  <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.primary }}>Écrire</Text>
                </Pressable>
              </View>
              {a.docs.map((d) => (
                <View key={d.id} style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12, gap: 8 }}>
                  {d.url ? (
                    <Pressable onPress={() => setZoom(d.url)} style={{ height: 190, borderRadius: 12, overflow: 'hidden', backgroundColor: C.field }}>
                      <Image source={d.url} style={{ flex: 1 }} contentFit="contain" transition={150} />
                      <View style={[styles.row, { position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,.6)', borderRadius: 12, paddingHorizontal: 8, height: 24 }]}>
                        <Ionicons name="expand" size={12} color="#fff" />
                        <Text style={{ marginLeft: 4, fontFamily: F.bold, fontSize: 11, color: '#fff' }}>Agrandir</Text>
                      </View>
                    </Pressable>
                  ) : (
                    <View style={[styles.row, { height: 44, borderRadius: 12, backgroundColor: C.field, paddingHorizontal: 12 }]}>
                      <Ionicons name="document-outline" size={16} color={C.muted} />
                      <Text style={[styles.muted, { marginLeft: 6, fontSize: 12.5 }]}>Aucune photo envoyée</Text>
                    </View>
                  )}
                  <View style={styles.row}>
                    <View style={{ backgroundColor: `${STATUS[d.status].color}18`, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontFamily: F.heavy, fontSize: 11, color: STATUS[d.status].color }}>{STATUS[d.status].label}</Text>
                    </View>
                    <Text style={[styles.muted, { marginLeft: 8, fontSize: 11.5, flex: 1 }]}>
                      {dayLabel(d.created_at)} · {d.payment_reference ? 'Payé' : 'Non payé'}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: C.text }}>
                    {[d.company_name, d.main_trade, d.quartier, d.experience_years != null ? `${d.experience_years} an(s)` : null, d.rccm ? `RCCM ${d.rccm}` : null].filter(Boolean).join(' · ') || '—'}
                  </Text>
                  {d.rejection_reason ? <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.danger }}>{d.rejection_reason}</Text> : null}
                  <View style={[styles.row, { gap: 8 }]}>
                    {d.status !== 'rejected' ? (
                      <Pressable onPress={() => review(d, false)} style={[styles.row, { flex: 1, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: C.danger, justifyContent: 'center', gap: 6 }]}>
                        <Ionicons name="close-circle" size={16} color={C.danger} />
                        <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.danger }}>Refuser</Text>
                      </Pressable>
                    ) : null}
                    {d.status !== 'approved' ? (
                      <Pressable onPress={() => review(d, true)} style={[styles.row, { flex: 1, height: 40, borderRadius: 20, backgroundColor: C.success, justifyContent: 'center', gap: 6 }]}>
                        <Ionicons name="checkmark-circle" size={16} color="#fff" />
                        <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: '#fff' }}>Valider</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
      <Modal visible={!!zoom} transparent animationType="fade" onRequestClose={() => setZoom(null)}>
        <Pressable onPress={() => setZoom(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.92)', justifyContent: 'center' }}>
          {zoom ? <Image source={zoom} style={{ width: '100%', height: '80%' }} contentFit="contain" /> : null}
          <Text style={{ color: '#fff', textAlign: 'center', marginTop: 12, fontFamily: F.bold }}>Touchez pour fermer</Text>
        </Pressable>
      </Modal>
    </View>
  );
}
