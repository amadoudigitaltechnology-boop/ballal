import { Redirect } from 'expo-router';

/** Ancienne adresse : les professionnels sont maintenant dans l'onglet « Pros ». */
export default function Services() {
  return <Redirect href="/pros" />;
}
