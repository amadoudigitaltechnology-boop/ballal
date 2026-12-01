import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { Text } from '@/components/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { categoryIcon, families, type Category } from '@/lib/api';
import { MARKET_CATEGORIES } from '@/lib/market';
import { C, F } from '@/lib/theme';

const W = (Dimensions.get('window').width - 16 * 2 - 10) / 2;
const TINTS: [string, string][] = [
  ['#EEF3FF', '#DCE6FF'],
  ['#FFF1E6', '#FFE0C7'],
  ['#ECFDF3', '#D1FAE5'],
  ['#FDF2F8', '#FCE7F3'],
  ['#F5F3FF', '#EDE9FE'],
  ['#FEF9C3', '#FEF08A'],
  ['#E0F2FE', '#BAE6FD'],
  ['#F1F5F9', '#E2E8F0'],
];
const ICON_COLORS = [C.primary, C.accent, '#0E9F6E', '#DB2777', '#7C3AED', '#CA8A04', '#0284C7', '#475569'];

/** Catégories : produits du Marketplace, puis métiers des professionnels. */
export default function Categories() {
  const [jobs, setJobs] = useState<Category[]>([]);
  useEffect(() => {
    families().then(setJobs).catch(() => undefined);
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 16, height: 52 }]}>
        <Text style={{ flex: 1, fontFamily: F.displayHeavy, fontSize: 20, color: C.text }}>Catégories</Text>
        <Pressy onPress={() => router.push('/market')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
          <Ionicons name="search" size={18} color={C.text} />
        </Pressy>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <Label icon="bag-handle" text="Produits" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {MARKET_CATEGORIES.map((c, i) => (
            <FadeIn key={c.key} index={i}>
              <Pressy onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })} style={{ width: W }}>
                <LinearGradient colors={TINTS[i % TINTS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.row, { height: 66, borderRadius: 16, paddingHorizontal: 12 }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={21} color={ICON_COLORS[i % ICON_COLORS.length]} />
                  </View>
                  <Text numberOfLines={2} style={{ flex: 1, marginLeft: 10, fontFamily: F.bold, fontSize: 13, color: C.text }}>{c.label}</Text>
                </LinearGradient>
              </Pressy>
            </FadeIn>
          ))}
        </View>

        <Label icon="construct" text="Professionnels" />
        <Pressy onPress={() => router.navigate('/pros')}>
          <LinearGradient colors={['#FF9A3D', C.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.row, { borderRadius: 16, padding: 12 }]}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="construct" size={21} color="#fff" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 14.5 }}>Tous les pros près de vous</Text>
              <Text style={{ color: 'rgba(255,255,255,0.9)', fontFamily: F.medium, fontSize: 12 }}>Contact direct par message ou appel</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </LinearGradient>
        </Pressy>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {jobs.map((j, i) => (
            <FadeIn key={j.id} index={i % 10}>
              <Pressy
                onPress={() => router.push({ pathname: '/search', params: { category: j.id, name: j.name } })}
                style={[styles.row, { backgroundColor: '#fff', borderRadius: 999, paddingLeft: 6, paddingRight: 12, height: 36, borderWidth: 1, borderColor: C.border }]}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i % 2 ? C.accentSoft : C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={categoryIcon(j.icon) as keyof typeof Ionicons.glyphMap} size={14} color={i % 2 ? C.accent : C.primary} />
                </View>
                <Text style={{ marginLeft: 6, fontFamily: F.semibold, fontSize: 12.5, color: C.text }}>{j.name}</Text>
              </Pressy>
            </FadeIn>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Label({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={[styles.row, { marginTop: 14, marginBottom: 8 }]}>
      <Ionicons name={icon} size={15} color={C.accent} />
      <Text style={{ marginLeft: 6, fontFamily: F.display, fontSize: 15, color: C.text }}>{text}</Text>
    </View>
  );
}
