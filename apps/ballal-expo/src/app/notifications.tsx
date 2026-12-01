import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/T';

import { FadeIn, ScreenHeader, styles } from '@/components/ui';
import { dayLabel } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type N = { id: string; type: string; title: string; body: string | null; entity_type: string | null; entity_id: string | null; read_at: string | null; created_at: string };

const ICON: Record<string, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  order: { icon: 'receipt', color: C.accent },
  listing: { icon: 'pricetag', color: '#DB2777' },
  promo: { icon: 'flame', color: '#DB2777' },
  conversation: { icon: 'chatbubble-ellipses', color: '#0E9F6E' },
  referral: { icon: 'gift', color: C.accent },
  boost: { icon: 'rocket', color: '#7C3AED' },
};

/** Écran ouvert depuis une notification. */
export function routeOf(n: Pick<N, 'entity_type' | 'entity_id'>): string | null {
  if (n.entity_type === 'order' && n.entity_id) return `/order/${n.entity_id}`;
  if (n.entity_type === 'listing' && n.entity_id) return `/market/${n.entity_id}`;
  if (n.entity_type === 'conversation' && n.entity_id) return `/chat/${n.entity_id}`;
  if (n.entity_type === 'promo') return '/';
  if (n.entity_type === 'referral') return '/invite';
  if (n.entity_type === 'boost') return '/boost';
  if (n.entity_type === 'courier') return '/courier';
  if (n.entity_type === 'verification') return '/verification';
  return null;
}

/** Notifications : commandes, messages, promos, parrainage. */
export default function Notifications() {
  const { session } = useSession();
  const [items, setItems] = useState<N[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      supabase
        .from('notifications')
        .select('id, type, title, body, entity_type, entity_id, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(60)
        .then(({ data }) => setItems((data ?? []) as N[]));
    }, [session]),
  );

  const unread = (items ?? []).filter((n) => !n.read_at).length;
  const readAll = async () => {
    if (!session || !unread) return;
    const now = new Date().toISOString();
    setItems((v) => (v ?? []).map((n) => ({ ...n, read_at: n.read_at ?? now })));
    await supabase.from('notifications').update({ read_at: now }).eq('user_id', session.user.id).is('read_at', null);
  };
  const open = (n: N) => {
    if (!n.read_at) {
      setItems((v) => (v ?? []).map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id).then(() => undefined);
    }
    const r = routeOf(n);
    if (r) router.push(r as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader
        title="Notifications"
        subtitle={unread ? `${unread} non lue${unread > 1 ? 's' : ''}` : 'Vous êtes à jour'}
        right={
          unread ? (
            <Pressable onPress={readAll} hitSlop={8} style={{ paddingHorizontal: 8 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.primary }}>Tout lire</Text>
            </Pressable>
          ) : undefined
        }
      />
      {items === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', padding: 40 }}>
              <Ionicons name="notifications-outline" size={44} color={C.muted} />
              <Text style={[styles.muted, { marginTop: 10, textAlign: 'center' }]}>Aucune notification pour le moment.</Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const ic = ICON[item.entity_type ?? ''] ?? { icon: 'notifications' as const, color: C.primary };
            return (
              <FadeIn index={index % 8}>
                <Pressable onPress={() => open(item)} style={[styles.row, { alignItems: 'flex-start', backgroundColor: item.read_at ? '#fff' : '#FFF7ED', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: item.read_at ? C.border : '#FED7AA' }]}>
                  <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: `${ic.color}18`, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={ic.icon} size={19} color={ic.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={styles.row}>
                      <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.bold, fontSize: 14, color: C.text }}>{item.title}</Text>
                      <Text style={[styles.muted, { fontSize: 11 }]}>{dayLabel(item.created_at)}</Text>
                    </View>
                    {item.body ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#475569', marginTop: 2 }}>{item.body}</Text> : null}
                  </View>
                  {!item.read_at ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent, marginLeft: 6, marginTop: 6 }} /> : null}
                </Pressable>
              </FadeIn>
            );
          }}
        />
      )}
    </View>
  );
}
