/**
 * Résultat explicite d'un cas d'utilisation.
 * Les règles refusées (montant nul, dette déjà soldée) ne passent pas par une exception :
 * le test assert le message métier, sans dépendre d'une pile d'appels.
 */
export type Resultat<T> =
  | { ok: true; valeur: T }
  | { ok: false; message: string }

export function reussi<T>(valeur: T): Resultat<T> {
  return { ok: true, valeur }
}

export function echoue(message: string): Resultat<never> {
  return { ok: false, message }
}

/** Montants du domaine : entiers en centimes, pour des sommes exactes et des tests déterministes. */
export type Centimes = number

export function nouvelIdentifiant(): string {
  return crypto.randomUUID()
}
