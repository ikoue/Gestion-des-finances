import type { Centimes } from '../partage/resultat'

export const LIBELLE_RESTE_PRECEDENT = 'Reste du mois précédent'

export type ChoixRestePrecedent = 'epargne' | 'budget' | 'reporte'

/** Décision déjà prise pour un mois. L'identifiant est le mois cible (`AAAA-MM`). */
export interface DecisionRestePrecedent {
  id: string
  moisPrecedent: string
  montantCentimes: Centimes
  choix: ChoixRestePrecedent
}

export function restePrecedentADecider(restePrecedentCentimes: Centimes, decision: DecisionRestePrecedent | undefined): boolean {
  return restePrecedentCentimes > 0 && decision === undefined
}

/** Montant déjà proposé pour un mois, qu'il ait été repris, épargné ou reporté. */
export function montantResteDejaTraite(decision: DecisionRestePrecedent | undefined): Centimes {
  return decision?.montantCentimes ?? 0
}

/** Part du reste d'un mois qui n'a pas encore été proposée au mois suivant. */
export function resteNonReconduit(resteCentimes: Centimes, decisionMoisSuivant: DecisionRestePrecedent | undefined): Centimes {
  return Math.max(0, resteCentimes - montantResteDejaTraite(decisionMoisSuivant))
}
