import { formaterEuros } from '../partage/argent'
import { ratioCentiemes } from '../partage/repartitionEntiere'
import type { Centimes } from '../partage/resultat'
import type { Dette } from '../dettes/dette'

export const PRIORITES = ['Haute', 'Moyenne', 'Basse'] as const
export type PrioriteObjectif = (typeof PRIORITES)[number]

export const TYPES_OBJECTIF = ['Épargne', 'Achat', 'Dette'] as const
export type TypeObjectif = (typeof TYPES_OBJECTIF)[number]

export const NOMS_EPARGNE = ['Fonds d\'urgence', 'Voyage', 'Études', 'Maison', 'Autre'] as const

export interface ObjectifAnnuel {
  id: string
  annee: number
  nom: string
  categorie: string
  montantCibleAnnuelCentimes: Centimes
  montantAccumuleCentimes: Centimes
  echeance: string
  priorite: PrioriteObjectif
  /** Absent sur les objectifs déjà enregistrés : ils restent des objectifs d'épargne. */
  type?: TypeObjectif
  /** Présent pour un objectif de remboursement. */
  detteId?: string | null
  /** Achat réalisé. L'objectif ne demande plus de versement. */
  realise?: boolean
}

export function typeObjectif(objectif: Pick<ObjectifAnnuel, 'type'>): TypeObjectif {
  return objectif.type === 'Achat' || objectif.type === 'Dette' ? objectif.type : 'Épargne'
}

export const SUGGESTION_RETARD = 'RETARD_RYTHME_EPARGNE' as const
export const SUGGESTION_IMPREVUS = 'IMPREVUS_GREVENT_RESTE' as const
export const SUGGESTION_ARBITRAGE = 'ARBITRAGE_EPARGNE_DETTE' as const

export type CodeSuggestion = typeof SUGGESTION_RETARD | typeof SUGGESTION_IMPREVUS | typeof SUGGESTION_ARBITRAGE

/** Suggestion explicable. Elle décrit un chiffre ; elle n'écrit rien dans les référentiels. */
export interface Suggestion {
  code: CodeSuggestion
  cibleId: string
  titre: string
  explication: string
  chiffreCleCentimes: Centimes
  details: Record<string, number>
}

export function suggererRythmeObjectif(objectif: ObjectifAnnuel, moisCourant: number, anneeCourante = objectif.annee): Suggestion | null {
  if (typeObjectif(objectif) === 'Dette' || objectif.realise) return null
  if (moisCourant < 1 || moisCourant > 12) return null
  const anneeEcheance = Number(objectif.echeance.slice(0, 4))
  const moisEcheance = Number(objectif.echeance.slice(5, 7))
  if (!Number.isInteger(anneeEcheance) || moisEcheance < 1 || moisEcheance > 12) return null
  const debut = Math.min(objectif.annee, anneeEcheance) * 12 + 1
  const fin = anneeEcheance * 12 + moisEcheance
  const courant = anneeCourante * 12 + moisCourant
  const horizon = Math.max(1, fin - debut + 1)
  const ecoules = Math.min(horizon, Math.max(0, courant - debut + 1))
  const attenduCentimes = Math.round((objectif.montantCibleAnnuelCentimes * ecoules) / horizon)
  const retardCentimes = attenduCentimes - objectif.montantAccumuleCentimes
  if (retardCentimes <= 0) return null

  const moisRestants = courant > fin ? 1 : fin - courant + 1
  const supplementMensuelCentimes = Math.ceil(retardCentimes / moisRestants)
  return {
    code: SUGGESTION_RETARD,
    cibleId: objectif.id,
    titre: `Rythme en retard — ${objectif.nom}`,
    explication:
      `À la fin du mois ${moisCourant}, « ${objectif.nom} » devrait avoir atteint ${formaterEuros(attenduCentimes)}. ` +
      `Le retard est de ${formaterEuros(retardCentimes)}. ` +
      `Un effort supplémentaire de ${formaterEuros(supplementMensuelCentimes)} par mois, sur les ${moisRestants} mois restants (mois courant inclus), le rattrape. ` +
      `Aucune épargne n'est modifiée sans validation.`,
    chiffreCleCentimes: supplementMensuelCentimes,
    details: { attenduCentimes, retardCentimes, moisRestants, supplementMensuelCentimes },
  }
}

/**
 * Les imprévus grèvent le reste disponible lorsqu'il reste strictement moins
 * que le total des imprévus (le coussin après épargne ne les couvre plus).
 */
export function suggererSurImprevus(totalImprevus: Centimes, resteDisponible: Centimes): Suggestion | null {
  if (totalImprevus <= 0 || resteDisponible >= totalImprevus) return null
  const manqueCentimes = totalImprevus - resteDisponible
  return {
    code: SUGGESTION_IMPREVUS,
    cibleId: 'imprevus',
    titre: 'Dépenses imprévues trop lourdes pour le reste disponible',
    explication:
      `Les dépenses imprévues (${formaterEuros(totalImprevus)}) dépassent le reste disponible (${formaterEuros(resteDisponible)}) de ${formaterEuros(manqueCentimes)}. ` +
      `La suggestion est un arbitrage de dépenses, pas une écriture automatique.`,
    chiffreCleCentimes: totalImprevus,
    details: { totalImprevus, resteDisponible, manqueCentimes },
  }
}

/**
 * Arbitrage : réallouer l'épargne fixe vers la dette au taux le plus élevé.
 * Intérêt évité ≈ montant × taux annuel / 12 (intérêt simple, volontairement lisible).
 */
export function suggererArbitrageEpargneDette(epargneFixeCentimes: Centimes, dettes: readonly Dette[]): Suggestion | null {
  if (epargneFixeCentimes <= 0) return null
  const cible = detteLaPlusCouteuse(dettes)
  if (!cible || cible.tauxInteretAnnuelPourcent === null || cible.tauxInteretAnnuelPourcent <= 0) return null

  const reallocationCentimes = Math.min(epargneFixeCentimes, cible.soldeRestantDuCentimes)
  if (reallocationCentimes <= 0) return null
  const interetMensuelEviteCentimes = Math.round((reallocationCentimes * cible.tauxInteretAnnuelPourcent) / 100 / 12)
  return {
    code: SUGGESTION_ARBITRAGE,
    cibleId: cible.id,
    titre: `Arbitrage épargne / dette — ${cible.nom}`,
    explication:
      `« ${cible.nom} » porte le taux le plus élevé (${cible.tauxInteretAnnuelPourcent} % par an). ` +
      `Réallouer ${formaterEuros(reallocationCentimes)} d'épargne fixe vers cette dette éviterait environ ${formaterEuros(interetMensuelEviteCentimes)} d'intérêts sur le mois (intérêt simple). ` +
      `Le versement reste à enregistrer explicitement.`,
    chiffreCleCentimes: reallocationCentimes,
    details: {
      reallocationCentimes,
      interetMensuelEviteCentimes,
      tauxPourcent: cible.tauxInteretAnnuelPourcent,
    },
  }
}

export function pourcentageAtteint(objectif: ObjectifAnnuel): number {
  return ratioCentiemes(objectif.montantAccumuleCentimes, objectif.montantCibleAnnuelCentimes)
}

function detteLaPlusCouteuse(dettes: readonly Dette[]): Dette | undefined {
  const ouvertes = dettes.filter(
    (dette) => dette.statut !== 'Soldée' && dette.soldeRestantDuCentimes > 0 && (dette.tauxInteretAnnuelPourcent ?? 0) > 0,
  )
  return [...ouvertes].sort((gauche, droite) => {
    const ecartTaux = (droite.tauxInteretAnnuelPourcent ?? 0) - (gauche.tauxInteretAnnuelPourcent ?? 0)
    if (ecartTaux !== 0) return ecartTaux
    return droite.soldeRestantDuCentimes - gauche.soldeRestantDuCentimes
  })[0]
}
