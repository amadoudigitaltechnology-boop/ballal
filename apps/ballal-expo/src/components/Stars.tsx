import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { styles } from '@/components/ui';
import { C } from '@/lib/theme';

/** Étoiles de 1 à 5 ; cliquables si onPick est fourni. */
export function Stars({ value, size = 16, onPick }: { value: number; size?: number; onPick?: (n: number) => void }) {
  return (
    <View style={[styles.row, { gap: 2, marginTop: 4 }]}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onPick} onPress={() => onPick?.(n)} hitSlop={4}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={C.star} />
        </Pressable>
      ))}
    </View>
  );
}
