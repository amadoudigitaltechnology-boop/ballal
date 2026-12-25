import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from '@/components/Flat';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatbotButton } from '@/components/ChatbotButton';
import { ProTile } from '@/components/ProTile';
import { FadeIn, Pressy, styles } from '@/components/ui';
import { categoryIcon, families, searchPros, type Category, type ProCard } from '@/lib/api';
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
    <>
      {/* Recherche */}
      <Pressy onPress={() => router.push('/search')} style={{ marginHorizontal: 16, marginTop: 4 }}>
        <View style={[styles.row, { backgroundColor: '#fff', height: 42, borderRadius: 6, paddingLeft: 12, borderWidth: 1, borderColor: '#D4D4D8', overflow: 'hidden' }]}>
          <Ionicons name="search" size={17} color="#8A8A90" />
          <Text style={{ flex: 1, marginLeft: 8, color: '#8A8A90', fontFamily: F.body, fontSize: 14 }}>Plombier, coiffeuse, électricien…</Text>
          <View style={{ height: '100%', paddingHorizontal: 16, backgroundColor: C.accent, justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 13 }}>Rechercher</Text>
          </View>
        </View>
      </Pressy>

      {/* Pro : publier ou compléter son métier */}
      {isPro && myState !== 'published' ? (
        <Pressy onPress={() => router.push(myState === 'unverified' ? '/verification' : '/pro-edit')} style={{ marginHorizontal: 16, marginTop: 10 }}>
          <LinearGradient
            colors={['#EFF4FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.row, { borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#C7D7FE' }]}>
            <Ionicons name={myState === 'unverified' ? 'shield-checkmark-outline' : 'briefcase-outline'} size={18} color="#1E40AF" />
            <Text numberOfLines={1} style={{ flex: 1, marginLeft: 10, color: '#1E3A8A', fontFamily: F.semibold, fontSize: 13 }}>
              {myState === 'unverified' ? 'Faire vérifier mon profil' : 'Publier mon métier'}
            </Text>
            <Ionicons name="chevron-forward" size={17} color="#1E40AF" />
          </LinearGradient>
        </Pressy>
      ) : null}

      {/* Métiers */}
      <SectionTitle title="Métiers" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }} style={{ flexGrow: 0 }}>
        {cats.map((c, i) => (
          <FadeIn key={c.id} index={i} style={{ width: 72, alignItems: 'center' }}>
            <Pressy onPress={() => router.push({ pathname: '/search', params: { category: c.id, name: c.name } })} style={{ alignItems: 'center' }}>
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={categoryIcon(c.icon) as keyof typeof Ionicons.glyphMap} size={22} color={i % 2 ? C.accent : C.primary} />
              </View>
              <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 11, marginTop: 5, color: C.text, maxWidth: 68 }}>
                {c.name}
              </Text>
            </Pressy>
          </FadeIn>
        ))}
      </ScrollView>
      <SectionTitle title="Professionnels" action="Voir tout" onAction={() => router.push('/search')} />
    </>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 16, height: 52 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.displayHeavy, color: C.text, fontSize: 19 }}>Pros près de vous</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.medium, color: C.muted, fontSize: 12 }}>Artisans et prestataires</Text>
        </View>
        <ChatbotButton />
      </View>
      <FlatList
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
        renderItem={({ item, index }) => <ProTile pro={item} index={index} compact />}
      />
    </SafeAreaView>
  );
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={[styles.row, { paddingHorizontal: 18, marginTop: 14, marginBottom: 8 }]}>
      <Text style={{ flex: 1, fontFamily: F.display, fontSize: 16, color: C.text }}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} style={styles.row}>
          <Text style={{ color: C.primary, fontFamily: F.bold, fontSize: 12.5 }}>{action}</Text>
          <Ionicons name="chevron-forward" size={14} color={C.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}
