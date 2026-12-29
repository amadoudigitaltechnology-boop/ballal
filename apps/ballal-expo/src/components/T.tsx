// Text et TextInput traduits automatiquement dans la langue choisie.
import { Children, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type StyleProp, type TextStyle } from 'react-native';

import { tr, useLang } from '@/lib/i18n';

function translate(children: ReactNode): ReactNode {
  if (typeof children === 'string') return tr(children);
  if (Array.isArray(children)) {
    if (children.every((c) => typeof c === 'string' || typeof c === 'number')) return tr(children.join(''));
    return Children.map(children, (c) => (typeof c === 'string' ? tr(c) : c));
  }
  return children;
}

/** Police système (Roboto / SF), comme AliExpress : « Jakarta-700 » devient la police système en gras 700. */
const SYS: Record<string, TextStyle> = {};
function sys(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const f = StyleSheet.flatten(style);
  const fam = f?.fontFamily;
  if (!fam || !fam.startsWith('Jakarta-')) return style;
  const w = fam.slice(8);
  SYS[w] ??= { fontFamily: undefined, fontWeight: (w === '800' ? '900' : w) as TextStyle['fontWeight'] };
  return [f, SYS[w]];
}

export function Text({ children, style: raw, ...rest }: ComponentProps<typeof RNText>) {
  const lang = useLang();
  const style = sys(raw);
  if (lang === 'fr') return <RNText style={style} {...rest}>{children}</RNText>;
  return (
    <RNText style={lang === 'ar' ? [style, { writingDirection: 'rtl' }] : style} {...rest}>
      {translate(children)}
    </RNText>
  );
}

export function TextInput({ placeholder, style, ...rest }: ComponentProps<typeof RNTextInput>) {
  const lang = useLang();
  return <RNTextInput style={sys(style)} placeholder={placeholder && lang !== 'fr' ? tr(placeholder) : placeholder} {...rest} />;
}
