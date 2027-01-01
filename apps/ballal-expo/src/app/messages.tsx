import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/T';

import { ProPhoto } from '@/components/ProTile';
import { Empty, FadeIn, Pressy, ScreenHeader, styles } from '@/components/ui';
import { clearConversations, conversations, timeAgo, type Conversation } from '@/lib/api';
import { gnf, marketPhoto } from '@/lib/market';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

function openChat(c: Conversation) {
  router.push({
    pathname: '/chat/[id]',
    params: { id: c.id, name: c.otherName, avatar: c.otherAvatar ?? '', pro: c.otherIsPro ? '1' : '0', other: c.otherUserId },
  });
}

/** Avatar entouré d'un anneau dégradé (orange si message non lu). */
function RingAvatar({ c, size = 54 }: { c: Conversation; size?: number }) {
  return <ProPhoto path={c.otherAvatar} name={c.otherName} size={size} radius={size / 2} />;
}

/** Aperçu lisible du dernier message (sans émoji). */
function previewText(p: string | null | undefined) {
  if (!p) return 'Démarrez la discussion';
  return p.replace(/^📷\s*/, 'Photo').replace(/^🎤\s*/, '').trim();
}

/** Messagerie : recherche, contacts récents, conversations en temps réel. */
export default function Messages({ inTab }: { inTab?: boolean } = {}) {
  useCurrency(); // re-rend quand la devise change
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'shop' | 'pro'>('all');
  // Sélection multiple : appui long sur une discussion, puis « Supprimer ».
  const [sel, setSel] = useState<string[]>([]);
  const selecting = sel.length > 0;
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const removeSelected = () =>
    Alert.alert(`Supprimer ${sel.length} discussion${sel.length > 1 ? 's' : ''} ?`, 'Elles disparaissent de votre liste. Elles reviendront seulement si la personne vous écrit à nouveau.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          const ids = sel;
          setItems((v) => (v ?? []).filter((c) => !ids.includes(c.id)));
          setSel([]);
          try {
            await clearConversations(ids);
          } catch {
            reload();
            Alert.alert('Bitiki', 'La suppression n’a pas pu être enregistrée. Réessayez.');
          }
        },
      },
    ]);

  const reload = useCallback(() => {
    conversations().then(setItems).catch(() => setItems((v) => v ?? []));
  }, []);

  useFocusEffect(reload);

  // Mise à jour instantanée à chaque nouveau message
  useEffect(() => {
    const ch = supabase
      .channel(`inbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [reload]);

  const list = (items ?? [])
    .filter((c) => c.otherName.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((c) => (filter === 'unread' ? c.unread > 0 : filter === 'shop' ? !!c.listingId : filter === 'pro' ? c.otherIsPro && !c.listingId : true));
  const unreadTotal = (items ?? []).reduce((n, c) => n + c.unread, 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {selecting ? (
        <View style={[styles.row, { paddingTop: insets.top + 8, paddingBottom: 10, paddingHorizontal: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.border, gap: 10 }]}>
          <Pressable onPress={() => setSel([])} hitSlop={10} accessibilityLabel="Annuler la sélection">
            <Ionicons name="close" size={24} color={C.text} />
          </Pressable>
          <Text style={{ flex: 1, fontFamily: F.heavy, fontSize: 17, color: C.text }}>{sel.length} sélectionnée{sel.length > 1 ? 's' : ''}</Text>
          <Pressable onPress={() => setSel(sel.length === list.length ? [] : list.map((c) => c.id))} hitSlop={8}>
            <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.primary }}>{sel.length === list.length ? 'Aucune' : 'Tout'}</Text>
          </Pressable>
          <Pressable onPress={removeSelected} hitSlop={8} accessibilityLabel="Supprimer" style={{ marginLeft: 8 }}>
            <Ionicons name="trash" size={22} color={C.danger} />
          </Pressable>
        </View>
      ) : (
        <ScreenHeader
          noBack={inTab}
          title="Messages"
          subtitle={unreadTotal ? `${unreadTotal} message${unreadTotal > 1 ? 's' : ''} non lu${unreadTotal > 1 ? 's' : ''}` : 'Vous êtes à jour'}
        />
      )}
      <View style={{ backgroundColor: '#fff', paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <View style={[styles.row, { marginHorizontal: 16, backgroundColor: C.field, borderRadius: 20, height: 40, paddingHorizontal: 14 }]}>
          <Ionicons name="search" size={17} color={C.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Rechercher une discussion"
            placeholderTextColor="#94A3B8"
            style={{ flex: 1, marginLeft: 8, fontFamily: F.body, fontSize: 14, color: C.text }}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingTop: 10 }}>
          {([
            ['all', 'Toutes'],
            ['unread', `Non lues${unreadTotal ? ` (${unreadTotal})` : ''}`],
            ['shop', 'Achats'],
            ['pro', 'Professionnels'],
          ] as const).map(([k, label]) => {
            const on = filter === k;
            return (
              <Pressable key={k} onPress={() => setFilter(k)} style={{ paddingHorizontal: 13, height: 30, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? C.primary : C.field }}>
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: on ? '#fff' : C.text }}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {items === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          overScrollMode="never"
          contentContainerStyle={{ paddingBottom: inTab ? 120 : 40 }}
          style={{ backgroundColor: '#fff' }}
          ListHeaderComponent={
            items.length > 1 && !q && filter === 'all' ? (
              <View>
                <Text style={[styles.h3, { fontSize: 15, marginLeft: 20, marginTop: 14, marginBottom: 10 }]}>Récents</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} overScrollMode="never" contentContainerStyle={{ paddingHorizontal: 14, gap: 12 }}>
                  {items.slice(0, 10).map((c, i) => (
                    <FadeIn key={c.id} index={i}>
                      <Pressy onPress={() => openChat(c)} style={{ alignItems: 'center', width: 66 }}>
                        <RingAvatar c={c} size={54} />
                        <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 11.5, color: C.text, marginTop: 5 }}>
                          {c.otherName.split(' ')[0]}
                        </Text>
                      </Pressy>
                    </FadeIn>
                  ))}
                </ScrollView>
                <Text style={[styles.h3, { fontSize: 15, marginLeft: 20, marginTop: 18, marginBottom: 4 }]}>Discussions</Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <Empty icon="chatbubbles-outline" title={q ? 'Aucun résultat' : 'Aucune conversation'} text={q || filter !== 'all' ? undefined : 'Écrivez à un vendeur depuis un article, ou à un pro depuis sa fiche.'} />
          }
          renderItem={({ item, index }) => (
            <FadeIn index={index}>
              <Pressy
                onPress={() => (selecting ? toggle(item.id) : openChat(item))}
                onLongPress={() => toggle(item.id)}
                style={[styles.row, { paddingHorizontal: 16, paddingVertical: 11, backgroundColor: sel.includes(item.id) ? C.primarySoft : '#fff', borderBottomWidth: 1, borderBottomColor: '#F0F1F4' }]}>
                {selecting ? (
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: sel.includes(item.id) ? C.primary : '#CBD5E1', backgroundColor: sel.includes(item.id) ? C.primary : '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                    {sel.includes(item.id) ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                  </View>
                ) : null}
                <RingAvatar c={item} size={50} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.row}>
                    <Text numberOfLines={1} style={{ fontFamily: item.unread ? F.bold : F.semibold, fontSize: 15, color: C.text, flexShrink: 1 }}>
                      {item.otherName}
                    </Text>
                    {item.otherIsPro ? (
                      <View style={{ backgroundColor: C.primarySoft, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, marginLeft: 6 }}>
                        <Text style={{ color: C.primary, fontFamily: F.heavy, fontSize: 9.5 }}>PRO</Text>
                      </View>
                    ) : null}
                  </View>
                  {item.listingId ? (
                    <View style={[styles.row, { marginTop: 3 }]}>
                      {item.listingPhoto ? (
                        <Image source={marketPhoto(item.listingPhoto)} style={{ width: 18, height: 18, borderRadius: 5, marginRight: 5 }} contentFit="cover" />
                      ) : (
                        <Ionicons name="pricetag" size={13} color={C.accent} style={{ marginRight: 4 }} />
                      )}
                      <Text numberOfLines={1} style={{ fontFamily: F.semibold, fontSize: 12, color: C.accent, flexShrink: 1 }}>
                        {item.listingTitle ?? 'Article'}{item.listingPrice != null ? ` · ${gnf(item.listingPrice)}` : ''}
                      </Text>
                    </View>
                  ) : null}
                  <Text numberOfLines={1} style={{ fontFamily: item.unread ? F.bold : F.body, fontSize: 13, color: item.unread ? C.text : C.muted, marginTop: 2 }}>
                    {previewText(item.preview)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6, marginLeft: 8 }}>
                  <Text style={{ fontFamily: item.unread ? F.bold : F.medium, fontSize: 11.5, color: item.unread ? C.accent : C.muted }}>
                    {timeAgo(item.lastMessageAt)}
                  </Text>
                  {item.unread ? (
                    <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                      <Text style={{ color: '#fff', fontSize: 11, fontFamily: F.bold }}>{item.unread}</Text>
                    </View>
                  ) : null}
                </View>
              </Pressy>
            </FadeIn>
          )}
        />
      )}
    </View>
  );
}
