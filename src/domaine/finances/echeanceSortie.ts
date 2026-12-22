import { dateEcheanceEffective, decomposerMois, joursEntre } from '../partage/calendrier'
import type { Centimes } from '../partage/resultat'
import { montantHabituelSortie, sortiePriseEnCompte, type SortieFixe } from './mouvements'

export const SEUIL_RAPPEL_SORTIE_JOURS = 5

export type StatutSortieFixe = 'À venir' | 'Aujourd\'hui' | 'En retard' | 'Payé' | 'Date à préciser'

export interface EcheanceSortieFixe {
  sortieId: string
  libelle: string
  categorie: string
  date: string | null
  montantCentimes: Centimes
  montantHabituelCentimes: Centimes
  statut: StatutSortieFixe
  rappel: boolean
}

export function jourEcheanceValide(jour: number | null | undefined): jour is number {
  return typeof jour === 'number' && Number.isInteger(jour) && jour >= 1 && jour <= 31
}

/**
 * Échéancier des sorties fixes du mois. Le montant reste celui de la fiche :
 * confirmer un paiement ne retire rien des entrées.
 */
export function etablirEcheancesSorties(
  sorties: readonly SortieFixe[],
  mois: string,
  aujourdhuiIso: string,
): EcheanceSortieFixe[] {
  const { annee, mois: numero } = decomposerMois(mois)
  return sorties
    .filter((sortie) => sortiePriseEnCompte(sortie, mois))
    .map((sortie) => {
      if (!jourEcheanceValide(sortie.jourEcheance)) {
        return {
          sortieId: sortie.id,
          libelle: sortie.libelle,
          categorie: sortie.categorie,
          date: null,
          montantCentimes: sortie.montantCentimes,
          montantHabituelCentimes: montantHabituelSortie(sortie),
          statut: sortie.payee ? 'Payé' as const : 'Date à préciser' as const,
          rappel: false,
        }
      }
      const date = dateEcheanceEffective(annee, numero, sortie.jourEcheance)
      const jours = joursEntre(aujourdhuiIso, date)
      const statut: StatutSortieFixe = sortie.payee
        ? 'Payé'
        : jours < 0 ? 'En retard' : jours === 0 ? 'Aujourd\'hui' : 'À venir'
      return {
        sortieId: sortie.id,
        libelle: sortie.libelle,
        categorie: sortie.categorie,
        date,
        montantCentimes: sortie.montantCentimes,
        montantHabituelCentimes: montantHabituelSortie(sortie),
        statut,
        rappel: !sortie.payee && jours <= SEUIL_RAPPEL_SORTIE_JOURS,
      }
    })
    .sort((gauche, droite) => {
      if (gauche.date && droite.date) return gauche.date.localeCompare(droite.date) || gauche.libelle.localeCompare(droite.libelle, 'fr')
      if (gauche.date) return -1
      if (droite.date) return 1
      return gauche.libelle.localeCompare(droite.libelle, 'fr')
    })
}

export function messageRappelSortie(echeance: EcheanceSortieFixe, formater: (centimes: number) => string): string | null {
  if (!echeance.rappel || !echeance.date) return null
  const montant = formater(echeance.montantCentimes)
  if (echeance.statut === 'En retard') {
    return `${echeance.libelle} de ${montant} était prévu. Confirme si c'est payé.`
  }
  if (echeance.statut === 'Aujourd\'hui') {
    return `${echeance.libelle} de ${montant} est prévu aujourd'hui. Confirme si c'est payé.`
  }
  return `${echeance.libelle} de ${montant} est prévu bientôt. Confirme quand c'est payé.`
}
