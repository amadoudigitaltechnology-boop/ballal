// Pays proposés à l'inscription : drapeau, indicatif, longueur du numéro local et exemple.
export type PhoneCountry = { code: string; name: string; flag: string; dial: string; len: number[]; example: string };

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'GN', name: 'Guinée', flag: '🇬🇳', dial: '224', len: [9], example: '620 00 00 00' },
  { code: 'SN', name: 'Sénégal', flag: '🇸🇳', dial: '221', len: [9], example: '77 000 00 00' },
  { code: 'CI', name: 'Côte d’Ivoire', flag: '🇨🇮', dial: '225', len: [10], example: '07 00 00 00 00' },
  { code: 'ML', name: 'Mali', flag: '🇲🇱', dial: '223', len: [8], example: '70 00 00 00' },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', dial: '226', len: [8], example: '70 00 00 00' },
  { code: 'NE', name: 'Niger', flag: '🇳🇪', dial: '227', len: [8], example: '90 00 00 00' },
  { code: 'BJ', name: 'Bénin', flag: '🇧🇯', dial: '229', len: [8, 10], example: '01 90 00 00 00' },
  { code: 'TG', name: 'Togo', flag: '🇹🇬', dial: '228', len: [8], example: '90 00 00 00' },
  { code: 'SL', name: 'Sierra Leone', flag: '🇸🇱', dial: '232', len: [8], example: '76 000 000' },
  { code: 'LR', name: 'Liberia', flag: '🇱🇷', dial: '231', len: [7, 8, 9], example: '77 000 0000' },
  { code: 'GM', name: 'Gambie', flag: '🇬🇲', dial: '220', len: [7], example: '300 0000' },
  { code: 'GW', name: 'Guinée-Bissau', flag: '🇬🇼', dial: '245', len: [7, 9], example: '955 000 000' },
  { code: 'CV', name: 'Cap-Vert', flag: '🇨🇻', dial: '238', len: [7], example: '991 00 00' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬', dial: '234', len: [10], example: '803 000 0000' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭', dial: '233', len: [9], example: '24 000 0000' },
  { code: 'CM', name: 'Cameroun', flag: '🇨🇲', dial: '237', len: [9], example: '6 70 00 00 00' },
  { code: 'GA', name: 'Gabon', flag: '🇬🇦', dial: '241', len: [7, 8], example: '06 00 00 00' },
  { code: 'CG', name: 'Congo', flag: '🇨🇬', dial: '242', len: [9], example: '06 000 0000' },
  { code: 'CD', name: 'RD Congo', flag: '🇨🇩', dial: '243', len: [9], example: '81 000 0000' },
  { code: 'AO', name: 'Angola', flag: '🇦🇴', dial: '244', len: [9], example: '923 000 000' },
  { code: 'MA', name: 'Maroc', flag: '🇲🇦', dial: '212', len: [9], example: '6 00 00 00 00' },
  { code: 'FR', name: 'France', flag: '🇫🇷', dial: '33', len: [9], example: '6 00 00 00 00' },
  { code: 'BE', name: 'Belgique', flag: '🇧🇪', dial: '32', len: [9], example: '470 00 00 00' },
  { code: 'US', name: 'États-Unis', flag: '🇺🇸', dial: '1', len: [10], example: '202 555 0100' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', dial: '1', len: [10], example: '514 555 0100' },
];

/** Chiffres du numéro local, sans le 0 de tête (sauf pays où il fait partie du numéro, comme la Côte d’Ivoire). */
export function localDigits(c: PhoneCountry, raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (c.code === 'CI' || c.code === 'BJ' && d.length === 10) return d;
  return d.replace(/^0+/, '');
}

export function phoneValid(c: PhoneCountry, raw: string): boolean {
  return c.len.includes(localDigits(c, raw).length);
}

/** Force du mot de passe : 0 (faible) à 3 (fort). */
export function passwordScore(p: string): number {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[A-Za-zÀ-ÿ]/.test(p) && /\d/.test(p)) s++;
  if (p.length >= 11 && (/[^A-Za-z0-9]/.test(p) || /[A-Z]/.test(p))) s++;
  return s;
}
