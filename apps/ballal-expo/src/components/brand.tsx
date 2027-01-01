// Langage visuel Bitiki (comme la maquette d'inscription) : fond bleuté, cartes blanches arrondies,
// pastilles d'icônes bleues, boutons arrondis en dégradé, logo en tête. Partagé par les écrans principaux.
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { logo as brandLogo } from '@/lib/theme';
import { router } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, type StyleProp, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '@/components/T';
import { F } from '@/lib/theme';

export const NAVY = '#1F1F1F';
export const LINE = '#E4E4E7';
export const BLUE = '#E8213B';
export const SOFT = '#F4F4F5';
export const INK2 = '#6B6B70';
type IconName = keyof typeof Ionicons.glyphMap;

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
export function BrandScreen({ title, subtitle, right, children, footer, logo, onBack, noBack, scroll = true }: { title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; footer?: ReactNode; logo?: boolean; onBack?: () => void; noBack?: boolean; scroll?: boolean }) {
  const insets = useSafeAreaInsets();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={{ flex: 1 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#F5F5F5' }} />
      <View style={{ paddingTop: insets.top, paddingHorizontal: 6, paddingBottom: subtitle ? 8 : 0, backgroundColor: '#fff', borderBottomWidth: 0.5, borderBottomColor: '#E5E5E5' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 52 }}>
          {noBack ? <View style={{ width: 44 }} /> : (
          <Pressable onPress={back} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-back" size={24} color={NAVY} />
          </Pressable>
          )}
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }}>
            {title ? (
              <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 17, color: NAVY }}>{title}</Text>
            ) : logo ? (
              <Image source={brandLogo} tintColor="#E8213B" style={{ height: 30, width: 30 * 2.09 }} contentFit="contain" accessibilityLabel="Bitiki" />
            ) : null}
          </View>
          <View style={{ minWidth: 44, alignItems: 'flex-end', paddingRight: 6 }}>{right}</View>
        </View>
        {subtitle ? <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 13, color: INK2, textAlign: 'center', marginTop: -6 }}>{subtitle}</Text> : null}
      </View>
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: 10, paddingTop: 10, gap: 10, paddingBottom: insets.bottom + (footer ? 120 : noBack ? 110 : 40) }} keyboardShouldPersistTaps="handled">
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
  const base = [{ backgroundColor: '#fff', borderRadius: 12, padding: 16 }, style];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed ? { transform: [{ scale: 0.985 }] } : null]}>
      {children}
    </Pressable>
  ) : (
    <View style={base}>{children}</View>
  );
}

/** Pastille ronde avec une icône. */
export function Pastille({ icon, size = 40, color = BLUE }: { icon: IconName; size?: number; color?: string; bg?: string; solid?: boolean }) {
  return (
    <View style={{ width: size * 0.7, height: size * 0.7, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size * 0.55} color={color === '#fff' ? NAVY : color} />
    </View>
  );
}

/** Titre de section. */
export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
      <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 16, color: NAVY }}>{children}</Text>
      {right}
    </View>
  );
}

const TONES = { blue: '#E8213B', orange: '#E8213B', green: '#16A34A' } as const;
/** Bouton principal plein, coins légèrement arrondis. */
export function PillButton({ label, icon, onPress, loading, tone = 'orange', style }: { label: string; icon?: IconName; onPress: () => void; loading?: boolean; tone?: keyof typeof TONES; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={loading ? undefined : onPress} style={({ pressed }) => [{ height: 50, borderRadius: 8, backgroundColor: TONES[tone], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.85 : 1 }, style]}>
      {loading ? <ActivityIndicator color="#fff" /> : null}
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: '#fff' }}>{label}</Text>
      {icon && !loading ? <Ionicons name={icon} size={18} color="#fff" /> : null}
    </Pressable>
  );
}

/** Pastille de choix arrondie. */
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 6, borderWidth: 1, borderColor: on ? '#E8213B' : LINE, backgroundColor: on ? '#FFF1F2' : '#fff' }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: on ? '#B8001F' : NAVY }}>{label}</Text>
    </Pressable>
  );
}

/** Champ du formulaire : pastille d'icône bleue, carte blanche arrondie, libellé au-dessus. */
export function Field({ icon, label, right, secure, style, ...props }: ComponentProps<typeof TextInput> & { icon?: IconName; label?: string; right?: IconName; secure?: boolean }) {
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 8 }}>
      {label ? <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: '#3F3F46' }}>{label}</Text> : null}
      <View style={[{ flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: focus ? '#E8213B' : '#D4D4D8', paddingHorizontal: 12, gap: 10 }, style]}>
        {icon ? (
          <Ionicons name={icon} size={18} color="#8A8A90" />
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
          placeholderTextColor="#A1A1AA"
          style={{ flex: 1, fontFamily: F.body, fontSize: 15, color: NAVY, height: '100%' }}
        />
        {secure ? (
          <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color="#8A94AD" />
          </Pressable>
        ) : right ? (
          <Ionicons name={right} size={18} color="#8A8A90" />
        ) : null}
      </View>
    </View>
  );
}

