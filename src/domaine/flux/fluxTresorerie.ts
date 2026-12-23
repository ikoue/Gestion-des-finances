import { ratioCentiemes } from '../partage/repartitionEntiere'
import type { Centimes } from '../partage/resultat'
import { detecterTensionTresorerie } from '../dettes/dette'
import type { ObjectifAnnuel } from '../objectifs/suggestion'

/**
 * Simulation de flux. Hypothèse affichée à l'utilisateur :
 * l'écart d'épargne du mois est réparti à parts égales sur les objectifs non atteints.
 * Un seul mois est projeté (impact immédiat). Rien n'est persisté ici.
 */
export interface AjustementFlux {
  totalEntrees: Centimes
  totalSortiesFixes: Centimes
  totalImprevus: Centimes
  totalEpargnesFixes: Centimes
}

export interface LienFlux {
  source: string
  cible: string
  montantCentimes: Centimes
}

export interface ProgressionSimulee {
  objectifId: string
  nom: string
  pourcentageActuelCentiemes: number
  pourcentageSimuleCentiemes: number
}

export interface FluxTresorerie {
  totalEntrees: Centimes
  totalSortiesFixes: Centimes
  totalImprevus: Centimes
  totalEpargnesFixes: Centimes
  soldeNetAvantEpargne: Centimes
  resteDisponible: Centimes
  tauxEpargneCentiemes: number
  liens: LienFlux[]
  tensionTresorerie: boolean
  progressions: ProgressionSimulee[]
  hypothese: string
}

export function simulerFluxTresorerie(
  ajustement: AjustementFlux,
  referenceEpargneCentimes: Centimes,
  totalRemboursementsMensuels: Centimes,
  objectifs: readonly ObjectifAnnuel[],
): FluxTresorerie {
  const soldeNetAvantEpargne = ajustement.totalEntrees - (ajustement.totalSortiesFixes + ajustement.totalImprevus)
  const resteDisponible = soldeNetAvantEpargne - ajustement.totalEpargnesFixes
  return {
    totalEntrees: ajustement.totalEntrees,
    totalSortiesFixes: ajustement.totalSortiesFixes,
    totalImprevus: ajustement.totalImprevus,
    totalEpargnesFixes: ajustement.totalEpargnesFixes,
    soldeNetAvantEpargne,
    resteDisponible,
    tauxEpargneCentiemes: ratioCentiemes(ajustement.totalEpargnesFixes, ajustement.totalEntrees),
    liens: liensDuFlux(ajustement, resteDisponible),
    tensionTresorerie: detecterTensionTresorerie(totalRemboursementsMensuels, resteDisponible),
    progressions: projeterObjectifs(objectifs, ajustement.totalEpargnesFixes - referenceEpargneCentimes),
    hypothese:
      "Impact immédiat d'un mois : l'écart entre l'épargne simulée et l'épargne enregistrée est réparti à parts égales entre les objectifs non atteints. Simulation non enregistrée.",
  }
}

function liensDuFlux(ajustement: AjustementFlux, resteDisponible: Centimes): LienFlux[] {
  const liens: LienFlux[] = [
    { source: 'Entrées', cible: 'Sorties fixes', montantCentimes: ajustement.totalSortiesFixes },
    { source: 'Entrées', cible: 'Dépenses courantes', montantCentimes: ajustement.totalImprevus },
    { source: 'Entrées', cible: 'Épargnes fixes', montantCentimes: ajustement.totalEpargnesFixes },
  ]
  if (resteDisponible >= 0) {
    liens.push({ source: 'Entrées', cible: 'Reste disponible', montantCentimes: resteDisponible })
  } else {
    liens.push({ source: 'Déficit', cible: 'Sorties non couvertes', montantCentimes: -resteDisponible })
  }
  return liens.filter((lien) => lien.montantCentimes > 0)
}

function projeterObjectifs(objectifs: readonly ObjectifAnnuel[], ecartEpargneCentimes: Centimes): ProgressionSimulee[] {
  const nonAtteints = objectifs.filter((objectif) => objectif.montantAccumuleCentimes < objectif.montantCibleAnnuelCentimes)
  const part = nonAtteints.length === 0 ? 0 : Math.trunc(ecartEpargneCentimes / nonAtteints.length)
  return objectifs.map((objectif) => {
    const pourcentageActuelCentiemes = ratioCentiemes(objectif.montantAccumuleCentimes, objectif.montantCibleAnnuelCentimes)
    const concerne = objectif.montantAccumuleCentimes < objectif.montantCibleAnnuelCentimes
    const projete = objectif.montantAccumuleCentimes + (concerne ? part : 0)
    return {
      objectifId: objectif.id,
      nom: objectif.nom,
      pourcentageActuelCentiemes,
      pourcentageSimuleCentiemes: ratioCentiemes(Math.max(0, projete), objectif.montantCibleAnnuelCentimes),
    }
  })
}
