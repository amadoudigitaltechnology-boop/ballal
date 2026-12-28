import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatbotButton } from '@/components/ChatbotButton';
import { ProCardAction } from '@/components/ProTile';
import { styles } from '@/components/ui';
import { families, searchPros, type Category, type ProCard } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

/** Onglet « Pros » : les gens qui ont publié leur métier (plombier, électricien…), à contacter directement. */
export default function Pros() {
  const { profile, session } = useSession();
  const isPro = !!profile?.roles.includes('professional');
  const uid = session?.user.id;
  const [cats, setCats] = useState<Category[]>([]);
  const [pros, setPros] = useState<ProCard[] | null>(null);
  const [error, setError] = useState(false);
  const [myState, setMyState] = useState<'none' | 'draft' | 'published' | 'unverified'>('none');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([families(), searchPros({ sort: 'rating' })])
        .then(([c, p]) => {
          if (!alive) return;
          setCats(c);
          setPros(p);
          setError(false);
        })
        .catch(() => alive && setError(true));
      if (isPro && uid)
        supabase
          .from('professional_profiles')
          .select('is_published, identity_verified, company_verified')
          .eq('user_id', uid)
          .maybeSingle()
          .then(({ data }) => {
            if (!alive) return;
            if (!data?.is_published) setMyState('draft');
            else setMyState(data.identity_verified || data.company_verified ? 'published' : 'unverified');
          });
      return () => {
        alive = false;
      };
    }, [isPro, uid]),
  );

  const header = (
    <View style={{ backgroundColor: '#fff', paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.border, marginBottom: 14 }}>
      <View style={[styles.row, { paddingHorizontal: 18, paddingTop: 14 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.heavy, fontSize: 26, color: C.text, letterSpacing: -0.4 }}>Professionnels</Text>
          <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: C.muted, marginTop: 2 }}>Des artisans près de chez vous</Text>
        </View>
        <ChatbotButton />
      </View>
      <Pressable onPress={() => router.push('/search')} style={[styles.row, { marginHorizontal: 18, marginTop: 12, height: 48, borderRadius: 14, backgroundColor: C.field, paddingHorizontal: 14 }]}>
        <Ionicons name="search" size={18} color="#64748B" />
        <Text style={{ marginLeft: 10, fontFamily: F.body, fontSize: 14, color: '#64748B' }}>Plombier, électricien, coiffeuse…</Text>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 8, paddingTop: 12 }}>
        <View style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, backgroundColor: C.primary }}>
          <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: '#fff' }}>Tous</Text>
        </View>
        {cats.map((c) => (
          <Pressable key={c.id} onPress={() => router.push({ pathname: '/search', params: { category: c.id, name: c.name } })} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.text }}>{c.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {isPro && myState !== 'published' ? (
        <Pressable onPress={() => router.push(myState === 'unverified' ? '/verification' : '/pro-edit')} style={[styles.row, { marginHorizontal: 18, marginTop: 12, borderRadius: 14, padding: 12, backgroundColor: C.primarySoft }]}>
          <Ionicons name={myState === 'unverified' ? 'shield-checkmark-outline' : 'briefcase-outline'} size={18} color={C.primary} />
          <Text numberOfLines={1} style={{ flex: 1, marginLeft: 10, color: '#1E3A8A', fontFamily: F.bold, fontSize: 13 }}>
            {myState === 'unverified' ? 'Faire vérifier mon profil' : 'Publier mon métier'}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={C.primary} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      <FlatList
        style={{ backgroundColor: C.bg }}
        data={pros ?? []}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={header}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110 }}
        ListEmptyComponent={
          pros === null ? (
            error ? (
              <Text style={[styles.muted, { marginLeft: 20 }]}>Connexion impossible. Vérifiez internet.</Text>
            ) : (
              <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
            )
          ) : (
            <Text style={[styles.muted, { marginLeft: 20 }]}>Aucun professionnel publié pour le moment.</Text>
          )
        }
        renderItem={({ item }) => <ProCardAction pro={item} />}
      />
    </SafeAreaView>
  );
}
