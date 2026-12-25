// Remplace les dégradés par une couleur unie : interface sobre, sans effet « généré ».
// Même signature que LinearGradient (colors, start, end, style…) pour ne rien casser.
import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewProps, type ViewStyle } from 'react-native';

function lum(c: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Couleur retenue : blanc si tout est très clair, sinon la teinte la plus franche. */
export function solid(colors: readonly string[]) {
  if (!colors.length) return 'transparent';
  if (colors.every((c) => lum(c) > 0.88)) return '#FFFFFF';
  return [...colors].sort((a, b) => Math.abs(lum(a) - 0.42) - Math.abs(lum(b) - 0.42))[0];
}

type Props = ViewProps & { colors: readonly string[]; start?: unknown; end?: unknown; locations?: unknown; style?: StyleProp<ViewStyle>; children?: ReactNode };

export function LinearGradient({ colors, start: _s, end: _e, locations: _l, style, children, ...rest }: Props) {
  return (
    <View {...rest} style={[{ backgroundColor: solid(colors) }, style]}>
      {children}
    </View>
  );
}
