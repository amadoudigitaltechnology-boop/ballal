/** Palette et typographie BITIKI (identiques à l'application Flutter). */
export const C = {
  primary: '#E8213B',
  primaryDark: '#B8001F',
  primarySoft: '#FFEDEF',
  accent: '#E8213B',
  accentSoft: '#FFF1F2',
  bg: '#F5F5F5',
  field: '#F2F2F2',
  white: '#FFFFFF',
  text: '#191919',
  navy: '#191919',
  muted: '#757575',
  border: '#EBEBEB',
  success: '#00A650',
  danger: '#E8213B',
  star: '#191919',
  green: '#00A650',
  gold: '#FFE45C',
  goldSoft: '#FFF2B3',
} as const;

export const brandGradient = ['#FF4D5E', '#E8213B', '#B8001F'] as const;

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

export const radius = 18;

export const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.05,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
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
  /** Conseillère IA au casque-micro, pour le bouton de l'assistant. */
  aicha_ai: require('../../assets/people/aicha_ai.webp'),
};

/** Visuels publicitaires Bitiki avec leur propre fond : toujours affichés en entier, jamais rognés. */
export const promo = {
  cart: { src: require('../../assets/people/bitiki_cart.webp'), ratio: 820 / 855 },
  jump: { src: require('../../assets/people/bitiki_jump.webp'), ratio: 1 },
};

export const logo = require('../../assets/bitiki-logo.webp');
