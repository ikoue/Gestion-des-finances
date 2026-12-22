import type { FicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import { formaterEuros } from '../../domaine/partage/argent'
import { EVENEMENT_ALERTE_EPARGNE } from '../../domaine/finances/ficheMensuelle'
import type { BilanDettes, BilanObjectifs } from '../../domaine/bilan/bilan'
import type { FluxTresorerie } from '../../domaine/flux/fluxTresorerie'
import type { Suggestion } from '../../domaine/objectifs/suggestion'
import type { RappelEcheance } from '../../domaine/dettes/dette'
import type { RepartitionHebdomadaire, Chevauchement, CreneauHoraire } from '../../domaine/temps/creneauHoraire'

export interface LigneMontantDTO {
  id: string
  libelle: string
  montantCentimes: number
  detail: string
}

export interface FicheMensuelleDTO {
  mois: string
  entreesParType: Array<{ type: string; totalCentimes: number; lignes: LigneMontantDTO[] }>
  totalEntrees: number
  lignesSortiesFixes: LigneMontantDTO[]
  totalSortiesFixes: number
  lignesImprevus: LigneMontantDTO[]
  totalImprevus: number
  soldeNetAvantEpargne: number
  lignesEpargnesFixes: LigneMontantDTO[]
  totalEpargnesFixes: number
  resteDisponible: number
  alerteDepassementEpargneFixe: boolean
  ecartDepassementEpargne: number
  messageAlerte: string | null
  evenement: typeof EVENEMENT_ALERTE_EPARGNE | null
}

export interface BilanDettesDTO {
  totalRestantDuCentimes: number
  tranches: Array<{ cle: string; libelle: string; montantCentimes: number; pourcentageCentiemes: number }>
  lignes: BilanDettes['lignes']
  rappelsActifs: RappelEcheanceDTO[]
}

export interface BilanObjectifsDTO {
  totalCibleCentimes: number
  totalAccumuleCentimes: number
  pourcentageAtteinteCentiemes: number
  tranches: BilanObjectifs['tranches']
  progressions: BilanObjectifs['progressions']
}

export interface FluxTresorerieDTO extends FluxTresorerie {}

export interface SuggestionDTO extends Suggestion {}

export interface RappelEcheanceDTO extends RappelEcheance {}

export interface SemaineDTO {
  creneaux: CreneauHoraire[]
  chevauchements: Chevauchement[]
  repartition: RepartitionHebdomadaire
  evenements: string[]
}

export function versFicheMensuelleDTO(fiche: FicheMensuelle): FicheMensuelleDTO {
  return {
    mois: fiche.mois,
    entreesParType: fiche.entreesParType.map((groupe) => ({
      type: groupe.type,
      totalCentimes: groupe.totalCentimes,
      lignes: groupe.lignes.map((ligne) => ({ ...ligne })),
    })),
    totalEntrees: fiche.totalEntrees,
    lignesSortiesFixes: fiche.lignesSortiesFixes.map((ligne) => ({ ...ligne })),
    totalSortiesFixes: fiche.totalSortiesFixes,
    lignesImprevus: fiche.lignesImprevus.map((ligne) => ({ ...ligne })),
    totalImprevus: fiche.totalImprevus,
    soldeNetAvantEpargne: fiche.soldeNetAvantEpargne,
    lignesEpargnesFixes: fiche.lignesEpargnesFixes.map((ligne) => ({ ...ligne })),
    totalEpargnesFixes: fiche.totalEpargnesFixes,
    resteDisponible: fiche.resteDisponible,
    alerteDepassementEpargneFixe: fiche.alerteDepassementEpargneFixe,
    ecartDepassementEpargne: fiche.ecartDepassementEpargne,
    messageAlerte: fiche.alerteDepassementEpargneFixe
      ? `Les épargnes fixes dépassent le solde avant épargne de ${formaterEuros(fiche.ecartDepassementEpargne)}.`
      : null,
    evenement: fiche.alerteDepassementEpargneFixe ? EVENEMENT_ALERTE_EPARGNE : null,
  }
}

export function versBilanDettesDTO(bilan: BilanDettes): BilanDettesDTO {
  return {
    totalRestantDuCentimes: bilan.totalRestantDuCentimes,
    tranches: bilan.tranches.map((tranche) => ({ ...tranche })),
    lignes: bilan.lignes.map((ligne) => ({ ...ligne })),
    rappelsActifs: bilan.rappels.filter((rappel) => rappel.type !== 'Aucun').map((rappel) => ({ ...rappel })),
  }
}

export function versBilanObjectifsDTO(bilan: BilanObjectifs): BilanObjectifsDTO {
  return {
    totalCibleCentimes: bilan.totalCibleCentimes,
    totalAccumuleCentimes: bilan.totalAccumuleCentimes,
    pourcentageAtteinteCentiemes: bilan.pourcentageAtteinteCentiemes,
    tranches: bilan.tranches.map((tranche) => ({ ...tranche })),
    progressions: bilan.progressions.map((progression) => ({ ...progression })),
  }
}
