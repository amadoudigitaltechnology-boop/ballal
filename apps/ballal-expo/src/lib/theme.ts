/** Palette et typographie BITIKI (identiques à l'application Flutter). */
export const C = {
  primary: '#1A56DB',
  primaryDark: '#0B2A6F',
  primarySoft: '#E8F0FF',
  accent: '#F68B1E',
  accentSoft: '#FEF3E7',
  bg: '#F1F1F2',
  field: '#F5F5F5',
  white: '#FFFFFF',
  text: '#1F1F1F',
  muted: '#75757A',
  border: '#E4E4E7',
  success: '#16A34A',
  danger: '#DC2626',
  star: '#F5A623',
} as const;

export const brandGradient = ['#2F6BFF', '#1A56DB', '#0B2A6F'] as const;

export const F = {
  display: 'Jakarta-700',
  displayHeavy: 'Jakarta-800',
  body: 'Jakarta-400',
  medium: 'Jakarta-500',
  semibold: 'Jakarta-600',
  bold: 'Jakarta-700',
  heavy: 'Jakarta-800',
} as const;

export const fontAssets = {
  'Sora-400': require('../../assets/fonts/Sora-400.ttf'),
  'Sora-600': require('../../assets/fonts/Sora-600.ttf'),
  'Sora-700': require('../../assets/fonts/Sora-700.ttf'),
  'Sora-800': require('../../assets/fonts/Sora-800.ttf'),
  'Jakarta-400': require('../../assets/fonts/PlusJakartaSans-400.ttf'),
  'Jakarta-500': require('../../assets/fonts/PlusJakartaSans-500.ttf'),
  'Jakarta-600': require('../../assets/fonts/PlusJakartaSans-600.ttf'),
  'Jakarta-700': require('../../assets/fonts/PlusJakartaSans-700.ttf'),
  'Jakarta-800': require('../../assets/fonts/PlusJakartaSans-800.ttf'),
};

export const radius = 10;

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.04,
  shadowRadius: 4,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

export const people = {
  woman_phone: require('../../assets/people/woman_phone.png'),
  business: require('../../assets/people/business.png'),
  builder: require('../../assets/people/builder.png'),
  beauty: require('../../assets/people/beauty.png'),
  chef: require('../../assets/people/chef.png'),
  doctor: require('../../assets/people/doctor.png'),
  delivery: require('../../assets/people/delivery.png'),
  /** Femme au sac Bitiki, détourée (fond transparent). */
  bitiki_woman: require('../../assets/people/bitiki_woman.webp'),
};

/** Visuels publicitaires Bitiki avec leur propre fond : toujours affichés en entier, jamais rognés. */
export const promo = {
  cart: { src: require('../../assets/people/bitiki_cart.webp'), ratio: 820 / 855 },
  jump: { src: require('../../assets/people/bitiki_jump.webp'), ratio: 1 },
};

export const logo = require('../../assets/bitiki-logo.webp');
