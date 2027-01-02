import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

/** Image par défaut tant que la personne n'a pas mis sa photo : homme ou femme, selon son inscription. */
export function GenderAvatar({ gender, size }: { gender?: string | null; size: number }) {
  const woman = gender === 'femme';
  const man = gender === 'homme';
  const bg = woman ? '#FCE7F3' : man ? '#E0EDFF' : '#F1F5F9';
  const fg = woman ? '#DB2777' : man ? '#1D6FE8' : '#64748B';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <Ionicons name={woman ? 'woman' : man ? 'man' : 'person'} size={size * 0.78} color={fg} style={{ marginBottom: -size * 0.06 }} />
    </View>
  );
}
