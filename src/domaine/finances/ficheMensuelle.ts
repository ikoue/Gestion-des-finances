import type { Centimes } from '../partage/resultat'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe, TypeEntree } from './mouvements'
import { TYPES_ENTREE, libelleDepenseAffiche, libelleEntreeAffiche, sortiePriseEnCompte } from './mouvements'

/**
 * FicheMensuelle — formules imposées, calculées ici et nulle part dans l'interface.
 *
 * TotalEntrées = somme des entrées du mois
 * TotalSortiesFixes = somme des sorties fixes du mois
 * TotalImprévus = somme des dépenses imprévues du mois
 * SoldeNetAvantÉpargne = TotalEntrées - (TotalSortiesFixes + TotalImprévus)
 * TotalÉpargnesFixes = somme des épargnes fixes mensuelles
 * ResteDisponible = SoldeNetAvantÉpargne - TotalÉpargnesFixes
 *
 * AlerteDépassementÉpargneFixe si TotalÉpargnesFixes > SoldeNetAvantÉpargne.
 */

export interface LigneFiche {
  id: string
  libelle: string
  montantCentimes: Centimes
  detail: string
}

export interface GroupeEntrees {
  type: TypeEntree
  totalCentimes: Centimes
  lignes: LigneFiche[]
}

export interface FicheMensuelle {
  mois: string
  entreesParType: GroupeEntrees[]
  totalEntrees: Centimes
  lignesSortiesFixes: LigneFiche[]
  totalSortiesFixes: Centimes
  lignesImprevus: LigneFiche[]
  totalImprevus: Centimes
  soldeNetAvantEpargne: Centimes
  lignesEpargnesFixes: LigneFiche[]
  totalEpargnesFixes: Centimes
  resteDisponible: Centimes
  alerteDepassementEpargneFixe: boolean
  ecartDepassementEpargne: Centimes
}

export const EVENEMENT_ALERTE_EPARGNE = 'AlerteDépassementÉpargneFixe' as const

export function etablirFicheMensuelle(
  mois: string,
  entrees: readonly Entree[],
  sortiesFixes: readonly SortieFixe[],
  imprevus: readonly DepenseImprevue[],
  epargnes: readonly EpargneFixe[],
): FicheMensuelle {
  const entreesDuMois = entrees.filter((entree) => entree.mois === mois)
  const sortiesDuMois = sortiesFixes.filter((sortie) => sortiePriseEnCompte(sortie, mois))
  const imprevusDuMois = imprevus.filter((depense) => depense.mois === mois)
  const epargnesDuMois = epargnes.filter((epargne) => epargne.mois === mois)

  const entreesParType = TYPES_ENTREE.map((type) => groupeEntrees(type, entreesDuMois)).filter(
    (groupe) => groupe.lignes.length > 0,
  )
  const totalEntrees = sommer(entreesDuMois)
  const totalSortiesFixes = sommer(sortiesDuMois)
  const totalImprevus = sommer(imprevusDuMois)
  const totalEpargnesFixes = sommer(epargnesDuMois)
  const soldeNetAvantEpargne = totalEntrees - (totalSortiesFixes + totalImprevus)
  const resteDisponible = soldeNetAvantEpargne - totalEpargnesFixes
  const alerteDepassementEpargneFixe = totalEpargnesFixes > soldeNetAvantEpargne

  return {
    mois,
    entreesParType,
    totalEntrees,
    lignesSortiesFixes: sortiesDuMois.map((sortie) => ({
      id: sortie.id,
      libelle: sortie.libelle,
      montantCentimes: sortie.montantCentimes,
      detail: sortie.categorie,
    })),
    totalSortiesFixes,
    lignesImprevus: imprevusDuMois.map((depense) => ({
      id: depense.id,
      libelle: libelleDepenseAffiche(depense),
      montantCentimes: depense.montantCentimes,
      detail: depense.tag || depense.categorie,
    })),
    totalImprevus,
    soldeNetAvantEpargne,
    lignesEpargnesFixes: epargnesDuMois.map((epargne) => ({
      id: epargne.id,
      libelle: epargne.nom,
      montantCentimes: epargne.montantCentimes,
      detail: 'Épargne fixe',
    })),
    totalEpargnesFixes,
    resteDisponible,
    alerteDepassementEpargneFixe,
    ecartDepassementEpargne: alerteDepassementEpargneFixe ? totalEpargnesFixes - soldeNetAvantEpargne : 0,
  }
}

function groupeEntrees(type: TypeEntree, entrees: readonly Entree[]): GroupeEntrees {
  const lignesSources = entrees.filter((entree) => entree.type === type)
  return {
    type,
    totalCentimes: sommer(lignesSources),
    lignes: lignesSources.map((entree) => ({
      id: entree.id,
      libelle: libelleEntreeAffiche(entree),
      montantCentimes: entree.montantCentimes,
      detail: entree.date,
    })),
  }
}

function sommer(lignes: readonly { montantCentimes: number }[]): number {
  return lignes.reduce((somme, ligne) => somme + ligne.montantCentimes, 0)
}
