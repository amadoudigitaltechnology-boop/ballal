import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatbotButton } from '@/components/ChatbotButton';
import { ProTile } from '@/components/ProTile';
import { FadeIn, Pressy, Rise, styles } from '@/components/ui';
import { categoryIcon, families, searchPros, type Category, type ProCard } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F, brandGradient, people } from '@/lib/theme';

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
        <View style={[styles.row, { backgroundColor: '#fff', height: 44, borderRadius: 22, paddingLeft: 16, paddingRight: 4, borderWidth: 1, borderColor: C.border }]}>
          <Ionicons name="search" size={18} color={C.muted} />
          <Text style={{ flex: 1, marginLeft: 10, color: '#94A3B8', fontFamily: F.body, fontSize: 14 }}>Plombier, coiffeuse, électricien…</Text>
          <LinearGradient colors={brandGradient} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-forward" size={17} color="#fff" />
          </LinearGradient>
        </View>
      </Pressy>

      {/* Pro : publier ou compléter son métier */}
      {isPro && myState !== 'published' ? (
        <Pressy onPress={() => router.push(myState === 'unverified' ? '/verification' : '/pro-edit')} style={{ marginHorizontal: 16, marginTop: 10 }}>
          <LinearGradient
            colors={myState === 'unverified' ? ['#10B981', '#057A55'] : ['#FF9A3D', C.accent]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.row, { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 }]}>
            <Ionicons name={myState === 'unverified' ? 'shield-checkmark' : 'briefcase'} size={18} color="#fff" />
            <Text numberOfLines={1} style={{ flex: 1, marginLeft: 10, color: '#fff', fontFamily: F.bold, fontSize: 13 }}>
              {myState === 'unverified' ? 'Faites vérifier votre profil pour être recommandé' : 'Publiez votre métier pour recevoir des clients'}
            </Text>
            <Ionicons name="chevron-forward" size={17} color="#fff" />
          </LinearGradient>
        </Pressy>
      ) : null}

      {/* Bannière fine */}
      <FadeIn index={1}>
        <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 112, marginHorizontal: 16, marginTop: 12, borderRadius: 20, overflow: 'hidden', paddingLeft: 16, justifyContent: 'center' }}>
          <View style={{ position: 'absolute', right: -24, bottom: -60, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.12)' }} />
          <Rise style={{ position: 'absolute', right: 6, top: 6, bottom: 0, width: '40%' }}>
            <Image source={people.builder} style={{ flex: 1 }} contentFit="contain" contentPosition="bottom" />
          </Rise>
          <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 16, lineHeight: 21, width: '60%' }}>Le bon pro, près de chez vous</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontFamily: F.medium, fontSize: 12, marginTop: 4, width: '60%' }}>Contactez-le par message ou par appel.</Text>
        </LinearGradient>
      </FadeIn>

      {/* Métiers */}
      <SectionTitle title="Métiers" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }} style={{ flexGrow: 0 }}>
        {cats.map((c, i) => (
          <FadeIn key={c.id} index={i} style={{ width: 72, alignItems: 'center' }}>
            <Pressy onPress={() => router.push({ pathname: '/search', params: { category: c.id, name: c.name } })} style={{ alignItems: 'center' }}>
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: i % 2 ? C.accentSoft : C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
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
          <Text numberOfLines={1} style={{ fontFamily: F.medium, color: C.muted, fontSize: 12 }}>Artisans et prestataires de confiance</Text>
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
