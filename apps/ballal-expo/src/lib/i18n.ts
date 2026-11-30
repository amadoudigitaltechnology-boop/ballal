import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type Lang = 'fr' | 'en' | 'pt';
const KEY = 'bitiki_lang';

const D = {
  home: { en: 'Home', pt: 'Início' },
  categories: { en: 'Categories', pt: 'Categorias' },
  pros: { en: 'Pros', pt: 'Profissionais' },
  cart: { en: 'Cart', pt: 'Carrinho' },
  account: { en: 'Account', pt: 'Conta' },
  products: { en: 'Products', pt: 'Produtos' },
  professionals: { en: 'Professionals', pt: 'Profissionais' },
  search: { en: 'Search Bitiki…', pt: 'Pesquisar no Bitiki…' },
  seeAll: { en: 'See all', pt: 'Ver tudo' },
  discover: { en: 'Discover', pt: 'Descobrir' },
  invite: { en: 'Invite friends', pt: 'Convidar amigos' },
  inviteSub: { en: 'Earn free boost days', pt: 'Ganhe dias de destaque grátis' },
  rewards: { en: 'Loyalty and delivery', pt: 'Fidelidade e entregas' },
  rewardsSub: { en: 'Points, become a courier', pt: 'Pontos, tornar-se entregador' },
  password: { en: 'Password', pt: 'Senha' },
  settings: { en: 'Settings', pt: 'Definições' },
  settingsSub: { en: 'Help, legal information', pt: 'Ajuda, informações legais' },
  language: { en: 'Language', pt: 'Idioma' },
} as const;
const FR: Record<keyof typeof D, string> = {
  home: 'Accueil',
  categories: 'Catégories',
  pros: 'Pros',
  cart: 'Panier',
  account: 'Compte',
  products: 'Produits',
  professionals: 'Professionnels',
  search: 'Rechercher sur Bitiki…',
  seeAll: 'Voir tout',
  discover: 'Découvrir',
  invite: 'Inviter des amis',
  inviteSub: 'Gagnez des jours de boost offerts',
  rewards: 'Fidélité et livraison',
  rewardsSub: 'Points, devenir livreur',
  password: 'Mot de passe',
  settings: 'Paramètres',
  settingsSub: 'Aide, informations légales',
  language: 'Langue',
};

const device = (Intl.DateTimeFormat().resolvedOptions().locale ?? 'fr').slice(0, 2);
let lang: Lang = device === 'en' || device === 'pt' ? device : 'fr';
const subs = new Set<() => void>();
AsyncStorage.getItem(KEY).then((v) => {
  if (v === 'fr' || v === 'en' || v === 'pt') {
    lang = v;
    subs.forEach((f) => f());
  }
});

export function t(k: keyof typeof D): string {
  return lang === 'fr' ? FR[k] : D[k][lang];
}
export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  AsyncStorage.setItem(KEY, l);
  subs.forEach((f) => f());
}
/** Re-rend le composant quand la langue change. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => lang,
  );
}
