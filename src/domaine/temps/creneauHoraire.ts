/**
 * CréneauHoraire — langage ubiquitaire du module Temps.
 * Les bornes sont des minutes depuis minuit, sur une même journée :
 * un créneau ne traverse pas minuit (compromis assumé, complexité tenue basse).
 */

export const TYPES_CRENEAU = ['Études', 'Travail', 'Temps personnel', 'Gestion budgétaire'] as const
export type TypeCreneau = (typeof TYPES_CRENEAU)[number]

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const
export type JourSemaine = (typeof JOURS)[number]

export interface CreneauHoraire {
  id: string
  libelle: string
  type: TypeCreneau
  semaine: string
  jour: JourSemaine
  debutMinutes: number
  finMinutes: number
  realiseMinutes: number
}

export interface Chevauchement {
  premierId: string
  secondId: string
  jour: JourSemaine
  semaine: string
}

export interface LigneRepartition {
  type: TypeCreneau
  prevuesMinutes: number
  realiseesMinutes: number
}

export interface RepartitionHebdomadaire {
  semaine: string
  lignes: LigneRepartition[]
  totalPrevuesMinutes: number
  totalRealiseesMinutes: number
  ecartMinutes: number
}

export function dureePrevueMinutes(creneau: CreneauHoraire): number {
  return creneau.finMinutes - creneau.debutMinutes
}

/** Contact bord à bord (10:00-11:00 puis 11:00-12:00) : pas un chevauchement. */
export function intervallesSeChevauchent(debutA: number, finA: number, debutB: number, finB: number): boolean {
  return debutA < finB && debutB < finA
}

export function detecterChevauchements(creneaux: readonly CreneauHoraire[]): Chevauchement[] {
  const chevauchements: Chevauchement[] = []
  for (let gauche = 0; gauche < creneaux.length; gauche += 1) {
    for (let droite = gauche + 1; droite < creneaux.length; droite += 1) {
      const premier = creneaux[gauche]
      const second = creneaux[droite]
      if (premier.semaine !== second.semaine || premier.jour !== second.jour) continue
      if (!intervallesSeChevauchent(premier.debutMinutes, premier.finMinutes, second.debutMinutes, second.finMinutes)) {
        continue
      }
      chevauchements.push({
        premierId: premier.id,
        secondId: second.id,
        jour: premier.jour,
        semaine: premier.semaine,
      })
    }
  }
  return chevauchements
}

export function repartirHeuresHebdomadaires(semaine: string, creneaux: readonly CreneauHoraire[]): RepartitionHebdomadaire {
  const lignes = TYPES_CRENEAU.map((type) => ({ type, prevuesMinutes: 0, realiseesMinutes: 0 }))
  const index = new Map(lignes.map((ligne, position) => [ligne.type, position]))

  for (const creneau of creneaux) {
    if (creneau.semaine !== semaine) continue
    const ligne = lignes[index.get(creneau.type) ?? 0]
    ligne.prevuesMinutes += dureePrevueMinutes(creneau)
    ligne.realiseesMinutes += creneau.realiseMinutes
  }

  const totalPrevuesMinutes = lignes.reduce((somme, ligne) => somme + ligne.prevuesMinutes, 0)
  const totalRealiseesMinutes = lignes.reduce((somme, ligne) => somme + ligne.realiseesMinutes, 0)
  return {
    semaine,
    lignes,
    totalPrevuesMinutes,
    totalRealiseesMinutes,
    ecartMinutes: totalRealiseesMinutes - totalPrevuesMinutes,
  }
}

export function horairesCoherents(debutMinutes: number, finMinutes: number): boolean {
  return Number.isInteger(debutMinutes)
    && Number.isInteger(finMinutes)
    && debutMinutes >= 0
    && finMinutes <= 24 * 60
    && finMinutes > debutMinutes
}
