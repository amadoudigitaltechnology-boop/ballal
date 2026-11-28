import { Redirect } from 'expo-router';

/** Retour de la page de paiement GeniusPay : on revient sur l'écran de vérification. */
export default function PaymentReturn() {
  return <Redirect href="/verification" />;
}
