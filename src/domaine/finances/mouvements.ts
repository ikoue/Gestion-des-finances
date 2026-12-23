/** Mouvements du mois. Les quatre natures restent des types distincts : on ne les additionne pas par erreur. */

export const TYPES_ENTREE = ['Paie', 'Don', 'Remboursement', 'Autre'] as const
export type TypeEntree = (typeof TYPES_ENTREE)[number]

export interface Entree {
  id: string
  mois: string
  date: string
  type: TypeEntree
  libelle: string
  montantCentimes: number
  /** Présent quand la paie confirme une date calculée du rythme. */
  rythmePaieId?: string
  datePrevue?: string
}

/** Affiche le type quand le libellé d'entrée est laissé vide. */
export function libelleEntreeAffiche(entree: Pick<Entree, 'type' | 'libelle'>): string {
  return entree.libelle.trim() || entree.type
}

/** Affiche le type quand le libellé de dépense courante est laissé vide. */
export function libelleDepenseAffiche(depense: Pick<DepenseImprevue, 'categorie' | 'libelle'>): string {
  return depense.libelle.trim() || depense.categorie.trim() || 'Dépense'
}

/** Une paie sans nom suit le cycle nommé Paie. */
export function libellePaie(libelle: string): string {
  return libelle.trim() || 'Paie'
}

export interface SortieFixe {
  id: string
  mois: string
  categorie: string
  libelle: string
  /** Montant compté dans le budget de ce mois. Un rabais ne change que cette valeur. */
  montantCentimes: number
  /** Montant repris lors de la reconduction. Absent : le montant du mois sert de référence. */
  montantHabituelCentimes?: number
  /** Premier mois où la sortie entre dans le budget. Absent : le mois de la ligne. */
  depuisMois?: string
  /** Jour habituel, de 1 à 31. Absent sur les lignes déjà enregistrées. */
  jourEcheance?: number | null
  /** Vrai seulement après confirmation de l'utilisateur pour ce mois. */
  payee?: boolean
}

export function montantHabituelSortie(sortie: Pick<SortieFixe, 'montantCentimes' | 'montantHabituelCentimes'>): number {
  return sortie.montantHabituelCentimes ?? sortie.montantCentimes
}

export function debutSortieFixe(sortie: Pick<SortieFixe, 'mois' | 'depuisMois'>): string {
  return sortie.depuisMois ?? sortie.mois
}

/** La sortie n'entre dans le budget qu'à partir de son mois de début. */
export function sortiePriseEnCompte(sortie: Pick<SortieFixe, 'mois' | 'depuisMois'>, mois: string): boolean {
  return sortie.mois === mois && debutSortieFixe(sortie) <= mois
}

export interface DepenseImprevue {
  id: string
  mois: string
  date: string
  categorie: string
  tag: string
  libelle: string
  montantCentimes: number
}

export interface EpargneFixe {
  id: string
  mois: string
  nom: string
  montantCentimes: number
}

export function cleSortieFixe(sortie: Pick<SortieFixe, 'categorie' | 'libelle'>): string {
  return `${sortie.categorie.trim().toLocaleLowerCase('fr-FR')}|${sortie.libelle.trim().toLocaleLowerCase('fr-FR')}`
}

export function cleEpargneFixe(epargne: Pick<EpargneFixe, 'nom'>): string {
  return epargne.nom.trim().toLocaleLowerCase('fr-FR')
}
