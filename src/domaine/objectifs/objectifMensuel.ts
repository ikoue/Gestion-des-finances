import { formaterEuros } from '../partage/argent'
import { decomposerMois, identifiantMois, moisValide } from '../partage/calendrier'
import { montantHabituelSortie, sortiePriseEnCompte, type DepenseImprevue, type SortieFixe } from '../finances/mouvements'
import type { Centimes } from '../partage/resultat'

export const TYPES_OBJECTIF_MENSUEL = ['Budget', 'Montant du mois'] as const
export type TypeObjectifMensuel = (typeof TYPES_OBJECTIF_MENSUEL)[number]

export const DUREE_OBJECTIF_MAX_MOIS = 36

export interface ObjectifMensuel {
  id: string
  nom: string
  type: TypeObjectifMensuel
  montantCentimes: Centimes
  /** Type de dépense lié. Toutes les dépenses de ce type comptent pour l'objectif. */
  suivi: string
  /** Premier mois où l'objectif compte. Absent : tous les mois. */
  depuisMois?: string
  /** Durée de la période, en mois. Absent : 1 mois. */
  dureeMois?: number
}

export interface PeriodeObjectif {
  debut: string
  fin: string
}

export interface LigneComparaisonMois {
  id: string
  libelle: string
  nature: 'sortie' | 'objectif' | 'autre'
  prevuCentimes: Centimes
  reelCentimes: Centimes
  detail: string
}

export interface ComparaisonMois {
  mois: string
  lignes: LigneComparaisonMois[]
  totalPrevuCentimes: Centimes
  totalReelCentimes: Centimes
  /** Réel − prévu. Positif : dépensé plus que prévu. */
  ecartCentimes: Centimes
  message: string
}

export function objectifMensuelPrisEnCompte(objectif: Pick<ObjectifMensuel, 'depuisMois'>, mois: string): boolean {
  return !objectif.depuisMois || objectif.depuisMois <= mois
}

export function typeObjectifMensuel(objectif: Pick<ObjectifMensuel, 'type'>): TypeObjectifMensuel {
  return objectif.type === 'Montant du mois' ? 'Montant du mois' : 'Budget'
}

export function dureeObjectifMois(objectif: Pick<ObjectifMensuel, 'dureeMois'>): number {
  const duree = objectif.dureeMois
  if (!Number.isInteger(duree) || (duree ?? 0) < 1) return 1
  return Math.min(duree as number, DUREE_OBJECTIF_MAX_MOIS)
}

export function periodeObjectif(
  objectif: Pick<ObjectifMensuel, 'depuisMois' | 'dureeMois'>,
  mois: string,
): PeriodeObjectif | null {
  if (!moisValide(mois) || !objectifMensuelPrisEnCompte(objectif, mois)) return null
  const duree = objectif.depuisMois ? dureeObjectifMois(objectif) : 1
  const ancre = objectif.depuisMois && moisValide(objectif.depuisMois) ? objectif.depuisMois : mois
  const ecart = indexMois(mois) - indexMois(ancre)
  if (ecart < 0) return null
  const debutIndex = indexMois(ancre) + Math.floor(ecart / duree) * duree
  return {
    debut: moisDepuisIndex(debutIndex),
    fin: moisDepuisIndex(debutIndex + duree - 1),
  }
}

export function moisDansPeriode(periode: PeriodeObjectif, mois: string): boolean {
  return mois >= periode.debut && mois <= periode.fin
}

export function partMensuelleObjectif(objectif: ObjectifMensuel, mois: string): Centimes {
  const periode = periodeObjectif(objectif, mois)
  if (!periode) return 0
  const duree = objectif.depuisMois ? dureeObjectifMois(objectif) : 1
  const rang = indexMois(mois) - indexMois(periode.debut)
  const base = Math.floor(objectif.montantCentimes / duree)
  const reste = objectif.montantCentimes - base * duree
  return rang === duree - 1 ? base + reste : base
}

export function libelleDureeObjectif(objectif: Pick<ObjectifMensuel, 'dureeMois' | 'depuisMois'>): string {
  const duree = objectif.depuisMois ? dureeObjectifMois(objectif) : 1
  if (duree === 1) return 'Chaque mois'
  return `Sur ${duree} mois`
}

export function nomAfficheObjectifMensuel(objectif: Pick<ObjectifMensuel, 'nom' | 'suivi'>): string {
  return objectif.nom.trim() || objectif.suivi.trim()
}

export function messageSuiviObjectifMensuel(objectif: ObjectifMensuel, reelCentimes: Centimes): string {
  const nom = nomAfficheObjectifMensuel(objectif)
  if (typeObjectifMensuel(objectif) === 'Budget') {
    if (reelCentimes < objectif.montantCentimes) {
      return `${nom} : ${formaterEuros(reelCentimes)} sur ${formaterEuros(objectif.montantCentimes)}. Il reste ${formaterEuros(objectif.montantCentimes - reelCentimes)}.`
    }
    if (reelCentimes === objectif.montantCentimes) return `Budget ${nom} atteint.`
    return `Budget ${nom} dépassé de ${formaterEuros(reelCentimes - objectif.montantCentimes)}.`
  }
  if (reelCentimes < objectif.montantCentimes) {
    return `${nom} : ${formaterEuros(reelCentimes)} sur ${formaterEuros(objectif.montantCentimes)}. Il reste ${formaterEuros(objectif.montantCentimes - reelCentimes)}.`
  }
  if (reelCentimes === objectif.montantCentimes) return `Montant ${nom} atteint.`
  return `${nom} : ${formaterEuros(reelCentimes - objectif.montantCentimes)} de plus que le montant prévu.`
}

export function etablirComparaisonMois(
  mois: string,
  sorties: readonly SortieFixe[],
  depenses: readonly DepenseImprevue[],
  objectifs: readonly ObjectifMensuel[],
  aujourdhui: string,
): ComparaisonMois {
  const sortiesDuMois = sorties.filter((sortie) => sortiePriseEnCompte(sortie, mois))
  const depensesDuMois = depenses.filter((depense) => depense.mois === mois)
  const objectifsDuMois = objectifs.filter((objectif) => objectifMensuelPrisEnCompte(objectif, mois))
  const depensesLiees = new Set<string>()

  const lignesSorties: LigneComparaisonMois[] = sortiesDuMois.map((sortie) => ({
    id: sortie.id,
    libelle: sortie.libelle,
    nature: 'sortie',
    prevuCentimes: montantHabituelSortie(sortie),
    reelCentimes: sortie.montantCentimes,
    detail: detailEcart(montantHabituelSortie(sortie), sortie.montantCentimes),
  }))

  const lignesObjectifs: LigneComparaisonMois[] = objectifsDuMois.map((objectif) => {
    const sortiesTrouvees = sortiesDuMois.filter((sortie) => sortieLieeObjectif(objectif, sortie))
    const depensesTrouvees = depensesDuMois.filter((depense) => depenseLieeObjectif(objectif, depense))
    for (const depense of depensesTrouvees) depensesLiees.add(depense.id)
    const reelCentimes = sommer(sortiesTrouvees) + sommer(depensesTrouvees)
    const prevuCentimes = partMensuelleObjectif(objectif, mois)
    return {
      id: objectif.id,
      libelle: nomAfficheObjectifMensuel(objectif),
      nature: 'objectif',
      prevuCentimes,
      reelCentimes,
      detail: `Lié aux dépenses ${objectif.suivi}. ${libelleDureeObjectif(objectif)}. ${messageSuiviObjectifMensuel(objectif, reelPeriode(objectif, mois, sorties, depenses))}`,
    }
  })

  const autresDepenses = depensesDuMois.filter((depense) => !depensesLiees.has(depense.id))
  const totalAutres = sommer(autresDepenses)
  const lignesAutres: LigneComparaisonMois[] = totalAutres > 0
    ? [{
        id: 'autres-depenses',
        libelle: 'Autres dépenses courantes',
        nature: 'autre',
        prevuCentimes: 0,
        reelCentimes: totalAutres,
        detail: 'Hors sorties fixes et hors objectifs liés aux dépenses.',
      }]
    : []

  const objectifsHorsSorties = objectifsDuMois.filter((objectif) => {
    const lieAUneSortie = sortiesDuMois.some((sortie) => sortieLieeObjectif(objectif, sortie))
    return !lieAUneSortie
  })

  const totalPrevuCentimes = lignesSorties.reduce((somme, ligne) => somme + ligne.prevuCentimes, 0)
    + objectifsHorsSorties.reduce((somme, objectif) => somme + partMensuelleObjectif(objectif, mois), 0)
  const totalReelCentimes = lignesSorties.reduce((somme, ligne) => somme + ligne.reelCentimes, 0)
    + sommer(depensesDuMois)
  const ecartCentimes = totalReelCentimes - totalPrevuCentimes

  return {
    mois,
    lignes: [...lignesSorties, ...lignesObjectifs, ...lignesAutres],
    totalPrevuCentimes,
    totalReelCentimes,
    ecartCentimes,
    message: messageComparaison(mois, ecartCentimes, aujourdhui),
  }
}

export function reelPeriode(
  objectif: ObjectifMensuel,
  mois: string,
  sorties: readonly SortieFixe[],
  depenses: readonly DepenseImprevue[],
): Centimes {
  const periode = periodeObjectif(objectif, mois)
  if (!periode) return 0
  const sortiesTrouvees = sorties.filter((sortie) => moisDansPeriode(periode, sortie.mois) && sortiePriseEnCompte(sortie, sortie.mois) && sortieLieeObjectif(objectif, sortie))
  const depensesTrouvees = depenses.filter((depense) => moisDansPeriode(periode, depense.mois) && depenseLieeObjectif(objectif, depense))
  return sommer(sortiesTrouvees) + sommer(depensesTrouvees)
}

export function objectifsMensuelsTouches(
  objectifs: readonly ObjectifMensuel[],
  mois: string,
  typeDepense: string,
): ObjectifMensuel[] {
  return objectifs.filter((objectif) => objectifMensuelPrisEnCompte(objectif, mois) && typeLieObjectif(objectif, typeDepense))
}

export function depenseLieeObjectif(objectif: Pick<ObjectifMensuel, 'suivi'>, depense: Pick<DepenseImprevue, 'categorie'>): boolean {
  return typeLieObjectif(objectif, depense.categorie)
}

export function sortieLieeObjectif(objectif: Pick<ObjectifMensuel, 'suivi'>, sortie: Pick<SortieFixe, 'categorie'>): boolean {
  return typeLieObjectif(objectif, sortie.categorie)
}

export function typeLieObjectif(objectif: Pick<ObjectifMensuel, 'suivi'>, typeDepense: string): boolean {
  const suivi = cleSuivi(objectif.suivi)
  return suivi !== '' && suivi === cleSuivi(typeDepense)
}

function indexMois(mois: string): number {
  const decompose = decomposerMois(mois)
  return decompose.annee * 12 + (decompose.mois - 1)
}

function moisDepuisIndex(index: number): string {
  const annee = Math.floor(index / 12)
  const mois = index - annee * 12 + 1
  return identifiantMois(annee, mois)
}

function cleSuivi(valeur: string): string {
  return valeur.trim().toLocaleLowerCase('fr-FR')
}

function sommer(lignes: readonly { montantCentimes: number }[]): number {
  return lignes.reduce((somme, ligne) => somme + ligne.montantCentimes, 0)
}

function detailEcart(prevuCentimes: number, reelCentimes: number): string {
  if (reelCentimes === prevuCentimes) return 'Comme prévu.'
  if (reelCentimes < prevuCentimes) return `${formaterEuros(prevuCentimes - reelCentimes)} de moins que prévu.`
  return `${formaterEuros(reelCentimes - prevuCentimes)} de plus que prévu.`
}

function messageComparaison(mois: string, ecartCentimes: number, aujourdhui: string): string {
  const termine = aujourdhui.slice(0, 7) > mois
  const prefixe = termine ? 'À la fin du mois' : 'Pour l\'instant'
  if (ecartCentimes === 0) return `${prefixe}, tu as dépensé exactement ce qui était prévu.`
  if (ecartCentimes < 0) return `${prefixe}, tu as dépensé ${formaterEuros(-ecartCentimes)} de moins que prévu.`
  return `${prefixe}, tu as dépensé ${formaterEuros(ecartCentimes)} de plus que prévu.`
}
