import { dateIsoValide, moisDeLaDate, moisValide } from '../domaine/partage/calendrier'
import type { Resultat } from '../domaine/partage/resultat'
import { echoue } from '../domaine/partage/resultat'

export function montantPositif(montantCentimes: number): string | null {
  if (!Number.isInteger(montantCentimes) || montantCentimes <= 0) {
    return 'Le montant doit être un entier de centimes, supérieur à zéro.'
  }
  return null
}

export function montantPositifOuNul(montantCentimes: number): string | null {
  if (!Number.isInteger(montantCentimes) || montantCentimes < 0) {
    return 'Le montant doit être un entier de centimes, positif ou nul.'
  }
  return null
}

export function texteObligatoire(valeur: string, champ: string): string | null {
  if (valeur.trim().length === 0) return `${champ} est obligatoire.`
  return null
}

export function moisObligatoire(mois: string): string | null {
  if (!moisValide(mois)) return 'Le mois doit être au format AAAA-MM.'
  return null
}

export function dateDansLeMois(date: string, mois: string): string | null {
  if (!dateIsoValide(date)) return 'La date est invalide.'
  if (moisDeLaDate(date) !== mois) return 'La date doit appartenir au mois saisi.'
  return null
}

export function premiereErreur(controles: Array<string | null>): Resultat<never> | null {
  const message = controles.find((controle) => controle !== null)
  return message ? echoue(message) : null
}
