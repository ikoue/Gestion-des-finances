import { joursEntre } from '../partage/calendrier'
import type { Centimes } from '../partage/resultat'
import {
  echeancesDettePourMois,
  moisHonore,
  periodePaiementDette,
  premiereEcheanceDette,
  type Dette,
} from './dette'

export type StatutPrelevement = 'À venir' | 'Aujourd\'hui' | 'En retard' | 'Payé' | 'Date à préciser'

export interface PrelevementMensuel {
  detteId: string
  nom: string
  creancier: string
  date: string | null
  periode: string
  montantCentimes: Centimes
  modePaiement: 'Débit' | 'Crédit' | null
  statut: StatutPrelevement
}

const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

/**
 * Échéancier du mois demandé. Une dette soldée, ou pas encore suivie, n'y figure pas.
 * Le montant est le minimum, plafonné au solde restant.
 * Un financement aux 2 semaines peut apparaître plusieurs fois dans le même mois.
 */
export function etablirPrelevements(
  dettes: readonly Dette[],
  mois: string,
  aujourdhuiIso: string,
  sommeAppliquee: (detteId: string, periode: string) => Centimes,
): PrelevementMensuel[] {
  return dettes
    .filter((dette) => {
      if (dette.statut === 'Soldée' || dette.soldeRestantDuCentimes <= 0 || dette.depuisMois > mois) return false
      const premiere = premiereEcheanceDette(dette)
      return !premiere || mois >= premiere.slice(0, 7)
    })
    .flatMap((dette) => {
      const dates = echeancesDettePourMois(dette, mois)
      if (dates.length === 0) {
        if (premiereEcheanceDette(dette)) return []
        return [lignePrelevement(dette, mois, null, mois, aujourdhuiIso, sommeAppliquee(dette.id, mois))]
      }
      return dates.map((date) => {
        const periode = periodePaiementDette(dette, date)
        return lignePrelevement(dette, mois, date, periode, aujourdhuiIso, sommeAppliquee(dette.id, periode))
      })
    })
    .sort((gauche, droite) => {
      if (gauche.date && droite.date) return gauche.date.localeCompare(droite.date) || gauche.nom.localeCompare(droite.nom, 'fr')
      if (gauche.date) return -1
      if (droite.date) return 1
      return gauche.nom.localeCompare(droite.nom, 'fr')
    })
}

export function libelleDateCourte(iso: string): string {
  const jour = Number(iso.slice(8, 10))
  const mois = Number(iso.slice(5, 7))
  return `${jour} ${MOIS_COURTS[mois - 1] ?? ''}`.trim()
}

function lignePrelevement(
  dette: Dette,
  mois: string,
  date: string | null,
  periode: string,
  aujourdhuiIso: string,
  somme: Centimes,
): PrelevementMensuel {
  const paye = moisHonore(dette, somme)
  const jours = date ? joursEntre(aujourdhuiIso, date) : 0
  const statut: StatutPrelevement = paye
    ? 'Payé'
    : !date
      ? 'Date à préciser'
      : jours < 0 ? 'En retard' : jours === 0 ? 'Aujourd\'hui' : 'À venir'
  return {
    detteId: dette.id,
    nom: dette.nom,
    creancier: dette.creancier,
    date,
    periode: periode || mois,
    montantCentimes: Math.min(dette.paiementMinimumMensuelCentimes, dette.soldeRestantDuCentimes),
    modePaiement: dette.modePaiement === 'Débit' || dette.modePaiement === 'Crédit' ? dette.modePaiement : null,
    statut,
  }
}
