'use client';
// Écran affiché si une page plante : le client peut réessayer sans perdre le fil.
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return <main className="wrap"><section className="oops"><h1>La page ne s’est pas chargée</h1><p>Vérifiez votre connexion, puis réessayez. Votre commande n’est pas perdue si elle était déjà confirmée.</p><div><button type="button" className="btn primary" onClick={reset}>Réessayer</button><a className="btn" href="/">Retour à l’accueil</a></div></section></main>;
}
