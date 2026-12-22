import { dateIsoValide, joursEntre, moisDeLaDate } from '../partage/calendrier'
import type { Centimes } from '../partage/resultat'
import { libellePaie, type Entree } from './mouvements'

export const INTERVALLE_PAIE_JOURS = 14

export interface RythmePaie {
  id: string
  libelle: string
  dateDepart: string
  /** Indication seulement. Le montant réel est saisi à chaque arrivée. */
  dernierMontantCentimes: Centimes | null
}

export type StatutPaiePrevue = 'À venir' | 'Aujourd\'hui' | 'En retard' | 'Reçue'

export interface PaiePrevue {
  rythmeId: string
  libelle: string
  datePrevue: string
  statut: StatutPaiePrevue
  montantRecuCentimes: Centimes | null
  dernierMontantCentimes: Centimes | null
  entreeId: string | null
}

export function ajouterJours(iso: string, jours: number): string {
  const instant = Date.parse(`${iso}T00:00:00Z`)
  const suivant = new Date(instant + jours * 86_400_000)
  const annee = suivant.getUTCFullYear()
  const mois = String(suivant.getUTCMonth() + 1).padStart(2, '0')
  const jour = String(suivant.getUTCDate()).padStart(2, '0')
  return `${annee}-${mois}-${jour}`
}

export function dateSurRythmePaie(dateDepart: string, date: string): boolean {
  if (!dateIsoValide(dateDepart) || !dateIsoValide(date)) return false
  const ecart = joursEntre(dateDepart, date)
  return ecart >= 0 && ecart % INTERVALLE_PAIE_JOURS === 0
}

/** Dates du mois alignées sur le rythme de 14 jours, à partir de la date de départ. */
export function datesPaieDuMois(dateDepart: string, mois: string): string[] {
  if (!dateIsoValide(dateDepart) || !/^\d{4}-\d{2}$/.test(mois)) return []
  const premier = `${mois}-01`
  const dates: string[] = []
  let curseur = dateDepart
  while (curseur < premier) curseur = ajouterJours(curseur, INTERVALLE_PAIE_JOURS)
  while (moisDeLaDate(curseur) === mois) {
    dates.push(curseur)
    curseur = ajouterJours(curseur, INTERVALLE_PAIE_JOURS)
  }
  return dates
}

export function etablirPaiesPrevues(
  rythme: RythmePaie,
  entrees: readonly Entree[],
  mois: string,
  aujourdhuiIso: string,
): PaiePrevue[] {
  return datesPaieDuMois(rythme.dateDepart, mois).map((datePrevue) => {
    const recue = entrees.find((entree) => entree.type === 'Paie' && libellePaie(entree.libelle) === rythme.libelle && (
      entree.date === datePrevue
      || entree.datePrevue === datePrevue
      || entree.rythmePaieId === rythme.id && entree.datePrevue === datePrevue
    ))
    const jours = joursEntre(aujourdhuiIso, datePrevue)
    const statut: StatutPaiePrevue = recue
      ? 'Reçue'
      : jours < 0 ? 'En retard' : jours === 0 ? 'Aujourd\'hui' : 'À venir'
    return {
      rythmeId: rythme.id,
      libelle: rythme.libelle,
      datePrevue,
      statut,
      montantRecuCentimes: recue?.montantCentimes ?? null,
      dernierMontantCentimes: rythme.dernierMontantCentimes,
      entreeId: recue?.id ?? null,
    }
  })
}

/** Une seule prochaine paie par nom : la plus proche encore à indiquer. */
export function prochainesPaiesDirectes(paies: readonly PaiePrevue[]): PaiePrevue[] {
  const vues = new Set<string>()
  const prochaines: PaiePrevue[] = []
  for (const paie of paies) {
    if (paie.statut === 'Reçue' || vues.has(paie.rythmeId)) continue
    vues.add(paie.rythmeId)
    prochaines.push(paie)
  }
  return prochaines
}

