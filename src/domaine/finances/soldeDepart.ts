import type { Centimes } from '../partage/resultat'

export const ID_SOLDE_DEPART = 'solde-depart'
export const LIBELLE_SOLDE_DEPART = 'Solde de départ'

/** Réponse unique : le montant déjà disponible avant le suivi dans l'application. */
export interface SoldeDepart {
  id: typeof ID_SOLDE_DEPART
  montantCentimes: Centimes
  mois: string
  entreeId: string | null
}
