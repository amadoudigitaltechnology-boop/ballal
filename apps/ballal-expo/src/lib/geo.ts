/** Drapeau d'un pays à partir de son code ISO (GN → drapeau de la Guinée). */
export function flag(code: string): string {
  if (!/^[A-Z]{2}$/i.test(code)) return '';
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 127397 + c.charCodeAt(0)));
}

/** Grandes villes proposées en un toucher ; toute autre ville peut être saisie à la main. */
export const CITIES: Record<string, string[]> = {
  GN: ['Conakry', 'Kankan', 'Nzérékoré', 'Kindia', 'Labé', 'Kamsar', 'Boké', 'Mamou'],
  CD: ['Kinshasa', 'Lubumbashi', 'Mbuji-Mayi', 'Goma', 'Kisangani', 'Bukavu'],
  SN: ['Dakar', 'Thiès', 'Touba', 'Saint-Louis', 'Kaolack', 'Ziguinchor'],
  CI: ['Abidjan', 'Bouaké', 'Yamoussoukro', 'San-Pédro', 'Daloa', 'Korhogo'],
  AO: ['Luanda', 'Huambo', 'Lobito', 'Benguela', 'Lubango'],
  ML: ['Bamako', 'Sikasso', 'Kayes', 'Ségou', 'Mopti'],
  CM: ['Douala', 'Yaoundé', 'Bafoussam', 'Garoua', 'Bamenda'],
  BF: ['Ouagadougou', 'Bobo-Dioulasso', 'Koudougou', 'Banfora'],
  TG: ['Lomé', 'Sokodé', 'Kara', 'Kpalimé'],
  BJ: ['Cotonou', 'Porto-Novo', 'Parakou', 'Abomey-Calavi'],
  GA: ['Libreville', 'Port-Gentil', 'Franceville', 'Oyem'],
  CG: ['Brazzaville', 'Pointe-Noire', 'Dolisie'],
  NG: ['Lagos', 'Abuja', 'Kano', 'Ibadan', 'Port Harcourt'],
  GH: ['Accra', 'Kumasi', 'Tamale', 'Takoradi'],
  NE: ['Niamey', 'Zinder', 'Maradi', 'Agadez'],
  SL: ['Freetown', 'Bo', 'Kenema', 'Makeni'],
  LR: ['Monrovia', 'Gbarnga', 'Buchanan'],
  GM: ['Banjul', 'Serekunda', 'Brikama'],
  GW: ['Bissau', 'Bafatá', 'Gabú'],
  CV: ['Praia', 'Mindelo', 'Santa Maria'],
};

/** Indicatifs téléphoniques des pays couverts. */
export const DIAL: Record<string, string> = {
  GN: '224', SN: '221', CI: '225', ML: '223', BF: '226', CD: '243', CG: '242', CM: '237', GA: '241', BJ: '229',
  TG: '228', NE: '227', NG: '234', GH: '233', SL: '232', LR: '231', GM: '220', GW: '245', CV: '238', AO: '244',
  MA: '212', FR: '33', BE: '32', US: '1', CA: '1',
};

/** « 620 65 76 93 » → « +224620657693 » (format international exigé par la base). Vide si invalide. */
export function intlPhone(raw: string, country?: string | null): string {
  const t = raw.trim();
  if (!t) return '';
  let d = t.replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  if (!d.startsWith('+')) d = `+${DIAL[country ?? 'GN'] ?? '224'}${d.replace(/^0+/, '')}`;
  d = `+${d.slice(1).replace(/\D/g, '')}`;
  return /^\+\d{8,15}$/.test(d) ? d : '';
}
