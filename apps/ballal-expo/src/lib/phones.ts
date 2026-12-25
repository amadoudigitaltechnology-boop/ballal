// Pays proposés à l'inscription : drapeau, indicatif, longueur du numéro local et exemple.
export type PhoneCountry = { code: string; name: string; flag: string; dial: string; len: number[]; example: string };

import ALL from './countries.json';

/** Tous les pays du monde (245), l'Afrique de l'Ouest et centrale en premier, puis par ordre alphabétique. */
export const PHONE_COUNTRIES: PhoneCountry[] = ALL as PhoneCountry[];

/** Recherche d'un pays par nom, code ou indicatif. */
export function searchCountries(q: string): PhoneCountry[] {
  const t = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\+/, '');
  if (!t) return PHONE_COUNTRIES;
  return PHONE_COUNTRIES.filter((c) => c.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(t) || c.code.toLowerCase() === t || c.dial.startsWith(t));
}

/** Chiffres du numéro local, sans le 0 de tête (sauf pays où il fait partie du numéro, comme la Côte d’Ivoire). */
export function localDigits(c: PhoneCountry, raw: string): string {
  let d = raw.replace(/\D/g, '');
  // Numéro tapé avec l'indicatif (+224…, 00224…, 224…) : on retire l'indicatif.
  if (raw.trim().startsWith('+') || d.startsWith('00' + c.dial)) d = d.replace(/^00/, '');
  if (d.startsWith(c.dial) && !c.len.includes(d.length) && c.len.includes(d.length - c.dial.length)) d = d.slice(c.dial.length);
  // Le 0 de tête fait partie du numéro dans certains pays (Côte d’Ivoire, Bénin…) : on le garde si la longueur l'exige.
  if (c.len.includes(d.length)) return d;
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

/** Identifiants possibles pour un même numéro (avec ou sans le 0 de tête), pour retrouver les comptes créés avant. */
export function loginCandidates(c: PhoneCountry, raw: string): string[] {
  const local = localDigits(c, raw);
  const out = [c.dial + local];
  const raw0 = raw.replace(/\D/g, '');
  if (local.startsWith('0')) out.push(c.dial + local.replace(/^0+/, ''));
  else if (raw0.startsWith('0')) out.push(c.dial + raw0);
  return [...new Set(out.map((d) => d.slice(0, 15)))];
}
