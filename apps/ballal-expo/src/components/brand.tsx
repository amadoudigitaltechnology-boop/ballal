// Langage visuel Bitiki (comme la maquette d'inscription) : fond bleuté, cartes blanches arrondies,
// pastilles d'icônes bleues, boutons arrondis en dégradé, logo en tête. Partagé par les écrans principaux.
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, type StyleProp, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '@/components/T';
import { F } from '@/lib/theme';

export const NAVY = '#0B1F5C';
export const LINE = '#E3E8F5';
export const BLUE = '#1A47D1';
export const SOFT = '#EAF0FF';
export const INK2 = '#3D4A6B';
type IconName = keyof typeof Ionicons.glyphMap;
const shadow = { shadowColor: '#1A3FB8', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;

/** Drapeau du pays en image (les drapeaux en émoji ne s'affichent pas sur tous les téléphones). */
export function Flag({ code, size = 24 }: { code: string; size?: number }) {
  return (
    <Image
      source={{ uri: `https://flagcdn.com/w80/${code.toLowerCase()}.png` }}
      style={{ width: size * 1.4, height: size, borderRadius: 4, backgroundColor: LINE }}
      contentFit="cover"
      cachePolicy="disk"
    />
  );
}

/** Écran Bitiki : fond dégradé bleuté, en-tête avec retour rond, logo ou titre, et zone à droite. */
export function BrandScreen({ title, subtitle, right, children, footer, logo, onBack, scroll = true }: { title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; footer?: ReactNode; logo?: boolean; onBack?: () => void; scroll?: boolean }) {
  const insets = useSafeAreaInsets();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={{ flex: 1 }}>
      <LinearGradient colors={['#E9F0FF', '#F5F8FF', '#FFFFFF']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50 }}>
          <Pressable onPress={back} hitSlop={10} style={[{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }, shadow]}>
            <Ionicons name="chevron-back" size={22} color={NAVY} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
            {logo ? <Image source={require('../../assets/bitiki-logo-full.webp')} style={{ width: 120, height: 56 }} contentFit="contain" /> : null}
          </View>
          <View style={{ minWidth: 46, alignItems: 'flex-end' }}>{right}</View>
        </View>
        {title ? <Text style={{ fontFamily: F.displayHeavy, fontSize: 28, color: NAVY, letterSpacing: -0.5, marginTop: 12 }}>{title}</Text> : null}
        {subtitle ? <Text style={{ fontFamily: F.medium, fontSize: 15, color: INK2, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 12, gap: 14, paddingBottom: insets.bottom + (footer ? 120 : 40) }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        children
      )}
      {footer ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 14, backgroundColor: 'rgba(255,255,255,0.96)', borderTopWidth: 1, borderTopColor: LINE }}>{footer}</View> : null}
    </View>
  );
}

/** Carte blanche arrondie avec ombre douce. */
export function SoftCard({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const base = [{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: LINE, padding: 16 }, shadow, style];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed ? { transform: [{ scale: 0.985 }] } : null]}>
      {children}
    </Pressable>
  ) : (
    <View style={base}>{children}</View>
  );
}

/** Pastille ronde avec une icône. */
export function Pastille({ icon, size = 40, color = BLUE, bg = SOFT, solid }: { icon: IconName; size?: number; color?: string; bg?: string; solid?: boolean }) {
  if (solid)
    return (
      <LinearGradient colors={['#2F6BFF', '#1A3FB8']} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={size * 0.48} color="#fff" />
      </LinearGradient>
    );
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size * 0.48} color={color} />
    </View>
  );
}

/** Titre de section. */
export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
      <Text style={{ flex: 1, fontFamily: F.displayHeavy, fontSize: 18, color: NAVY }}>{children}</Text>
      {right}
    </View>
  );
}

const TONES = { blue: ['#2F6BFF', '#0B2E9E'], orange: ['#FF9A3D', '#E8590C'], green: ['#16B364', '#0B7A44'] } as const;
/** Grand bouton arrondi en dégradé, bord blanc. */
export function PillButton({ label, icon, onPress, loading, tone = 'blue', style }: { label: string; icon?: IconName; onPress: () => void; loading?: boolean; tone?: keyof typeof TONES; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={loading ? undefined : onPress} style={({ pressed }) => [{ borderRadius: 32, borderWidth: 2, borderColor: '#fff', shadowColor: TONES[tone][1], shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }, pressed ? { transform: [{ scale: 0.98 }] } : null, style]}>
      <LinearGradient colors={TONES[tone]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 58, borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        {loading ? <ActivityIndicator color="#fff" /> : null}
        <Text style={{ fontFamily: F.displayHeavy, fontSize: 17.5, color: '#fff' }}>{label}</Text>
        {icon && !loading ? <Ionicons name={icon} size={21} color="#fff" /> : null}
      </LinearGradient>
    </Pressable>
  );
}

/** Pastille de choix arrondie. */
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 16, paddingVertical: 11, borderRadius: 999, borderWidth: 1.5, borderColor: on ? '#2F6BFF' : LINE, backgroundColor: on ? '#E6EEFF' : '#fff' }}>
      <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: on ? BLUE : NAVY }}>{label}</Text>
    </Pressable>
  );
}

/** Champ du formulaire : pastille d'icône bleue, carte blanche arrondie, libellé au-dessus. */
export function Field({ icon, label, right, secure, style, ...props }: ComponentProps<typeof TextInput> & { icon?: IconName; label?: string; right?: IconName; secure?: boolean }) {
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 8 }}>
      {label ? <Text style={{ fontFamily: F.display, fontSize: 15.5, color: NAVY }}>{label}</Text> : null}
      <View style={[{ flexDirection: 'row', alignItems: 'center', height: 60, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1.5, borderColor: focus ? '#2F6BFF' : LINE, paddingHorizontal: 10, gap: 10, shadowColor: '#1A3FB8', shadowOpacity: focus ? 0.12 : 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }, style]}>
        {icon ? (
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={19} color="#1A47D1" />
          </View>
        ) : <View style={{ width: 4 }} />}
        <TextInput
          {...props}
          secureTextEntry={secure ? hidden : props.secureTextEntry}
          onFocus={(e) => {
            setFocus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            props.onBlur?.(e);
          }}
          placeholderTextColor="#8A94AD"
          style={{ flex: 1, fontFamily: F.semibold, fontSize: 16, color: NAVY, height: '100%' }}
        />
        {secure ? (
          <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color="#8A94AD" />
          </Pressable>
        ) : right ? (
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={right} size={17} color="#1A47D1" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

