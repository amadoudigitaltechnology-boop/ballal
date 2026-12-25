import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { styles } from '@/components/ui';
import { families, type Category } from '@/lib/api';
import { MARKET_CATEGORIES } from '@/lib/market';
import { C, F } from '@/lib/theme';

/** Catégories : produits du Marketplace, puis métiers des professionnels. */
export default function Categories() {
  const [jobs, setJobs] = useState<Category[]>([]);
  useEffect(() => {
    families().then(setJobs).catch(() => undefined);
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 16, height: 52, borderBottomWidth: 1, borderBottomColor: C.border }]}>
        <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 18, color: C.text }}>Catégories</Text>
        <Pressable onPress={() => router.push('/market')} hitSlop={8}>
          <Ionicons name="search" size={21} color={C.text} />
        </Pressable>
      </View>
      <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <Label text="Produits" />
        <View style={{ backgroundColor: '#fff' }}>
          {MARKET_CATEGORIES.map((c, i) => (
            <Row key={c.key} label={c.label} first={i === 0} onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} />
          ))}
        </View>

        <Label text="Professionnels" />
        <View style={{ backgroundColor: '#fff' }}>
          <Row label="Tous les professionnels" first bold onPress={() => router.navigate('/pros')} />
          {jobs.map((j) => (
            <Row key={j.id} label={j.name} onPress={() => router.push({ pathname: '/search', params: { category: j.id, name: j.name } })} />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, onPress, first, bold }: { label: string; onPress: () => void; first?: boolean; bold?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { paddingHorizontal: 16, height: 50, borderTopWidth: first ? 0 : 1, borderTopColor: '#F0F0F2', backgroundColor: pressed ? '#F7F7F8' : '#fff' }]}>
      <Text style={{ flex: 1, fontFamily: bold ? F.semibold : F.body, fontSize: 14.5, color: C.text }}>{label}</Text>
      <Ionicons name="chevron-forward" size={17} color="#A1A1AA" />
    </Pressable>
  );
}

function Label({ text }: { text: string }) {
  return <Text style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, fontFamily: F.semibold, fontSize: 12.5, color: C.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>{text}</Text>;
}
