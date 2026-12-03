import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C, F, brandGradient, logo, people, radius, shadow } from '@/lib/theme';

export function Logo({ height = 32 }: { height?: number }) {
  return <Image source={logo} style={{ height, width: height * 2.09 }} contentFit="contain" accessibilityLabel="Bitiki Marketplace" />;
}

/** Apparition douce : fondu + léger glissement vers le haut, décalé selon l'index. */
export function FadeIn({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    // Ressort doux : apparition plus vivante, sans à-coup.
    Animated.spring(v, { toValue: 1, delay: Math.min(index, 8) * 60, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, [v, index]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
          ],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

/** Zone tactile qui s'enfonce légèrement au toucher. */
export function Pressy({
  children,
  onPress,
  style,
  disabled,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const s = useState(() => new Animated.Value(1))[0];
  const to = (v: number) => Animated.spring(s, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  // Le placement (position absolue, marges, flex…) va sur la zone tactile : sinon, sur Android,
  // un bouton flottant est dessiné hors de sa zone et ne réagit pas au toucher.
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle & Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    if (/^(position|top|left|right|bottom|zIndex|elevation|alignSelf|flex|flexGrow|flexShrink|flexBasis|width|minWidth|maxWidth|margin.*)$/.test(k)) outer[k] = v;
    else inner[k] = v;
  }
  return (
    <Pressable
      style={outer as ViewStyle}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress?.();
      }}
      onPressIn={() => to(0.94)}
      onPressOut={() => to(1)}>
      <Animated.View style={[inner as ViewStyle, flat.flex != null ? { flexGrow: 1 } : null, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressy onPress={onPress} disabled={!onPress} style={[styles.card, style]}>
      {children}
    </Pressy>
  );
}

export function Button({
  label,
  onPress,
  loading,
  variant = 'primary',
  icon,
  style,
  size = 'md',
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'outline' | 'accent' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  /** « sm » : bouton compact (barres d'actions, deux boutons côte à côte). */
  size?: 'md' | 'sm';
}) {
  const sm = size === 'sm';
  const content = (color: string) =>
    loading ? (
      <ActivityIndicator color={color} />
    ) : (
      <View style={styles.row}>
        {sm && icon ? <Ionicons name={icon} size={17} color={color} style={{ marginRight: 6 }} /> : null}
        <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.btnText, { color }, sm && { fontSize: 14 }]}>
          {label}
        </Text>
        {!sm && icon ? <Ionicons name={icon} size={19} color={color} style={{ marginLeft: 8 }} /> : null}
      </View>
    );
  const dims = sm ? { height: 40, paddingHorizontal: 14 } : null;
  if (variant === 'outline' || variant === 'danger') {
    const color = variant === 'danger' ? C.danger : C.text;
    return (
      <Pressy onPress={onPress} disabled={loading} style={[styles.btn, styles.outline, dims, variant === 'danger' && { borderColor: C.danger }, style]}>
        {content(color)}
      </Pressy>
    );
  }
  const colors = variant === 'accent' ? (['#FF9A3D', C.accent, '#FF5A00'] as const) : brandGradient;
  return (
    <Pressy onPress={onPress} disabled={loading} style={style}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.btn, dims, sm ? null : styles.btnShadow]}>
        {content('#fff')}
      </LinearGradient>
    </Pressy>
  );
}

export function Input({
  icon,
  secure,
  style,
  label,
  hint,
  ...props
}: TextInputProps & { icon?: keyof typeof Ionicons.glyphMap; secure?: boolean; label?: string; hint?: string }) {
  const [hidden, setHidden] = useState(true);
  const [focus, setFocus] = useState(false);
  const field = (
    <View
      style={[
        styles.input,
        props.multiline && { height: undefined, minHeight: 84, alignItems: 'flex-start', paddingVertical: 12 },
        // Au focus, seule la couleur de bordure change : modifier l'ombre (elevation) fait perdre le clavier sur Android.
        focus && { borderColor: C.primary },
        style as StyleProp<ViewStyle>,
      ]}>
      {icon ? <Ionicons name={icon} size={19} color={focus ? C.primary : C.muted} style={{ marginRight: 10, marginTop: props.multiline ? 2 : 0 }} /> : null}
      <TextInput
        {...props}
        secureTextEntry={secure && hidden}
        onFocus={(e) => {
          setFocus(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          props.onBlur?.(e);
        }}
        placeholderTextColor="#94A3B8"
        style={[styles.inputText, props.multiline && { textAlignVertical: 'top', minHeight: 60 }]}
      />
      {secure ? (
        <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
          <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={C.muted} />
        </Pressable>
      ) : null}
    </View>
  );
  if (!label && !hint) return field;
  return (
    <View>
      {label ? <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: focus ? C.primary : '#475569', marginBottom: 6, marginLeft: 2 }}>{label}</Text> : null}
      {field}
      {hint ? <Text style={{ fontFamily: F.medium, fontSize: 11.5, color: C.muted, marginTop: 5, marginLeft: 2 }}>{hint}</Text> : null}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={[styles.row, { paddingHorizontal: 16, marginTop: 22, marginBottom: 10 }]}>
      <LinearGradient colors={brandGradient} style={{ width: 4, height: 18, borderRadius: 4, marginRight: 8 }} />
      <Text style={[styles.h3, { flex: 1 }]}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ color: C.primary, fontFamily: F.bold }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Stars({ rating, count }: { rating: number; count: number }) {
  return (
    <View style={styles.row}>
      <Ionicons name="star" size={14} color={C.star} />
      <Text style={{ fontFamily: F.bold, marginLeft: 4, color: C.text }}>{count > 0 ? rating.toFixed(1) : '—'}</Text>
      <Text style={{ color: C.muted, marginLeft: 4, fontFamily: F.body }}>({count} avis)</Text>
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 32 }}>
      <View style={{ backgroundColor: C.primarySoft, padding: 18, borderRadius: 40 }}>
        <Ionicons name={icon} size={34} color={C.primary} />
      </View>
      <Text style={[styles.h3, { marginTop: 14, textAlign: 'center' }]}>{title}</Text>
      {text ? <Text style={{ color: C.muted, textAlign: 'center', marginTop: 6, fontFamily: F.body }}>{text}</Text> : null}
    </View>
  );
}

/** Vibration légère (retour tactile natif). */
export const tap = () => Haptics.selectionAsync().catch(() => undefined);

/**
 * Personnages détourés (sans fond) posés sur une arche dégradée bleu → orange,
 * comme dans la première version. Les photos ne sont jamais rognées (contain).
 */
export function PeopleStage({ names, arch = true }: { names: (keyof typeof people)[]; arch?: boolean }) {
  const n = names.length;
  const h = n === 1 ? '96%' : n === 2 ? '88%' : '66%';
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
      {arch ? (
        <LinearGradient
          colors={[C.primarySoft, '#FFE7D3']}
          style={{ position: 'absolute', bottom: 0, width: '94%', height: '80%', borderTopLeftRadius: 400, borderTopRightRadius: 400 }}
        />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', height: '100%', width: '100%' }}>
        {names.map((name, i) => (
          <Rise key={name} index={i} style={{ flex: 1, height: h }}>
            <Image source={people[name]} style={{ flex: 1 }} contentFit="contain" contentPosition="bottom" transition={300} />
          </Rise>
        ))}
      </View>
    </View>
  );
}

/** Montée depuis le bas avec rebond (personnages, cartes). */
export function Rise({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay: 120 + index * 110, useNativeDriver: true, speed: 9, bounciness: 7 }).start();
  }, [v, index]);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [50, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** En-tête des écrans secondaires : retour, titre, sous-titre et action à droite. Fin et blanc. */
export function ScreenHeader({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 10, paddingBottom: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.border }}>
      <View style={[styles.row, { minHeight: 44 }]}>
        <Pressy onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </Pressy>
        <View style={{ flex: 1, marginLeft: 2 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: 18, color: C.text, letterSpacing: -0.2 }}>{title}</Text>
          {subtitle ? <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: C.muted }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { backgroundColor: C.white, borderRadius: radius, padding: 14, ...shadow },
  btn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  btnShadow: { shadowColor: C.primary, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  outline: { borderWidth: 1.2, borderColor: C.border, backgroundColor: C.white },
  btnText: { fontFamily: F.bold, fontSize: 15 },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingHorizontal: 16,
    height: 48,
  },
  inputText: { flex: 1, fontFamily: F.body, fontSize: 15, color: C.text },
  h1: { fontFamily: F.displayHeavy, fontSize: 28, color: C.primaryDark, letterSpacing: -0.5 },
  h2: { fontFamily: F.display, fontSize: 22, color: C.text, letterSpacing: -0.3 },
  h3: { fontFamily: F.display, fontSize: 17, color: C.text, letterSpacing: -0.2 },
  body: { fontFamily: F.body, fontSize: 15, color: C.text },
  muted: { fontFamily: F.body, fontSize: 14, color: C.muted },
});
