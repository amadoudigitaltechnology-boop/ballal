// Text et TextInput traduits automatiquement dans la langue choisie.
import { Children, type ComponentProps, type ReactNode } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';

import { tr, useLang } from '@/lib/i18n';

function translate(children: ReactNode): ReactNode {
  if (typeof children === 'string') return tr(children);
  if (Array.isArray(children)) {
    if (children.every((c) => typeof c === 'string' || typeof c === 'number')) return tr(children.join(''));
    return Children.map(children, (c) => (typeof c === 'string' ? tr(c) : c));
  }
  return children;
}

export function Text({ children, style, ...rest }: ComponentProps<typeof RNText>) {
  const lang = useLang();
  if (lang === 'fr') return <RNText style={style} {...rest}>{children}</RNText>;
  return (
    <RNText style={lang === 'ar' ? [style, { writingDirection: 'rtl' }] : style} {...rest}>
      {translate(children)}
    </RNText>
  );
}

export function TextInput({ placeholder, ...rest }: ComponentProps<typeof RNTextInput>) {
  const lang = useLang();
  return <RNTextInput placeholder={placeholder && lang !== 'fr' ? tr(placeholder) : placeholder} {...rest} />;
}
