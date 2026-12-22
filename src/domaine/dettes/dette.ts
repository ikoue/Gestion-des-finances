import {
  ajouterJours,
  dateEcheanceEffective,
  dateIsoValide,
  decomposerDate,
  decomposerMois,
  identifiantMois,
  joursEntre,
  moisPrecedent,
  moisSuivant,
} from '../partage/calendrier'
import type { Centimes } from '../partage/resultat'

/** Dette et règles d'échéance. Le taux sert aux suggestions ; il n'est pas capitalisé tout seul. */
export type StatutDette = 'En cours' | 'Soldée'

/** Fréquence d'un financement. Les autres dettes restent mensuelles. */
export type FrequencePaiementDette = 'Mensuel' | 'Bihebdomadaire'

export interface Dette {
  id: string
  nom: string
  creancier: string
  categorie: string
  soldeRestantDuCentimes: Centimes
  tauxInteretAnnuelPourcent: number | null
  paiementMinimumMensuelCentimes: Centimes
  /** Jour du mois, de 1 à 31. `null` si la date n'est pas encore connue. */
  jourEcheance: number | null
  /** Première échéance complète (`AAAA-MM-JJ`). Absente sur les dettes déjà enregistrées. */
  echeance?: string | null
  /** Premier mois concerné (`AAAA-MM`). Les mois antérieurs ne génèrent pas de retard. */
  depuisMois: string
  statut: StatutDette
  /** Absent sur les dettes déjà enregistrées : le prélèvement s'affiche alors sans mode. */
  modePaiement?: 'Débit' | 'Crédit' | null
  /** Uniquement pour un financement. Absente : chaque mois. */
  frequence?: FrequencePaiementDette | null
}

export interface Remboursement {
  id: string
  detteId: string
  mois: string
  montantVerseCentimes: Centimes
  montantAppliqueCentimes: Centimes
  soldeApresCentimes: Centimes
  plafonne: boolean
  /**
   * Période honorée. Mois `AAAA-MM` pour un paiement mensuel,
   * date `AAAA-MM-JJ` pour un financement aux 2 semaines.
   */
  periode?: string | null
}

export const EVENEMENT_PLAFOND = 'RemboursementPlafonné' as const
export const EVENEMENT_SOLDEE = 'DetteSoldée' as const
export const EVENEMENT_TENSION = 'TensionTrésorerie' as const

export interface ResultatRemboursement {
  dette: Dette
  montantAppliqueCentimes: Centimes
  plafonne: boolean
  evenements: Array<typeof EVENEMENT_PLAFOND | typeof EVENEMENT_SOLDEE>
}

/**
 * Si le versement dépasse le solde, on plaque le remboursement sur le solde exact
 * et la dette passe à Soldée. L'égalité solde le contrat sans événement de plafond.
 */
export function appliquerRemboursement(dette: Dette, montantVerseCentimes: Centimes): ResultatRemboursement {
  const montantAppliqueCentimes = Math.min(montantVerseCentimes, dette.soldeRestantDuCentimes)
  const solde = dette.soldeRestantDuCentimes - montantAppliqueCentimes
  const plafonne = montantVerseCentimes > dette.soldeRestantDuCentimes
  const evenements: ResultatRemboursement['evenements'] = []
  if (plafonne) evenements.push(EVENEMENT_PLAFOND)
  if (solde === 0) evenements.push(EVENEMENT_SOLDEE)
  return {
    dette: {
      ...dette,
      soldeRestantDuCentimes: solde,
      statut: solde === 0 ? 'Soldée' : 'En cours',
    },
    montantAppliqueCentimes,
    plafonne,
    evenements,
  }
}

export function restaurerApresAnnulation(dette: Dette, montantAppliqueCentimes: Centimes): Dette {
  const solde = dette.soldeRestantDuCentimes + montantAppliqueCentimes
  return {
    ...dette,
    soldeRestantDuCentimes: solde,
    statut: solde === 0 ? 'Soldée' : 'En cours',
  }
}

/**
 * Tension de trésorerie : les échéances minimales des dettes encore ouvertes
 * dépassent le reste disponible. Aucune dette ouverte → pas de tension,
 * même si le reste est négatif (cette alerte-là appartient à la fiche).
 */
export function detecterTensionTresorerie(totalRemboursementsMensuels: Centimes, resteDisponible: Centimes): boolean {
  if (totalRemboursementsMensuels <= 0) return false
  return totalRemboursementsMensuels > resteDisponible
}

export function totalPaiementsMinimum(dettes: readonly Dette[]): Centimes {
  return dettes
    .filter((dette) => dette.statut !== 'Soldée')
    .reduce((somme, dette) => somme + dette.paiementMinimumMensuelCentimes, 0)
}

export function jourEcheanceDetteConnu(jour: number | null | undefined): jour is number {
  return typeof jour === 'number' && Number.isInteger(jour) && jour >= 1 && jour <= 31
}

/** Affirm et les autres financements à mensualité fixe. */
export function estDetteFinancement(dette: Pick<Dette, 'categorie'>): boolean {
  const categorie = dette.categorie.trim().toLocaleLowerCase('fr')
  return categorie.includes('financement') || categorie.includes('affirm')
}

export function frequencePaiementDette(dette: Pick<Dette, 'categorie' | 'frequence'>): FrequencePaiementDette {
  if (!estDetteFinancement(dette)) return 'Mensuel'
  return dette.frequence === 'Bihebdomadaire' ? 'Bihebdomadaire' : 'Mensuel'
}

export function periodeRemboursement(remboursement: Pick<Remboursement, 'mois' | 'periode'>): string {
  return typeof remboursement.periode === 'string' && remboursement.periode !== '' ? remboursement.periode : remboursement.mois
}

/** Clé de suivi : le mois pour un paiement mensuel, la date d'échéance aux 2 semaines. */
export function periodePaiementDette(dette: Pick<Dette, 'categorie' | 'frequence'>, dateEcheance: string): string {
  return frequencePaiementDette(dette) === 'Bihebdomadaire' ? dateEcheance : dateEcheance.slice(0, 7)
}

/** Date choisie, ou reconstitution à partir du jour et du mois de début pour les dettes déjà enregistrées. */
export function premiereEcheanceDette(dette: Dette): string | null {
  if (typeof dette.echeance === 'string' && dateIsoValide(dette.echeance)) return dette.echeance
  if (!jourEcheanceDetteConnu(dette.jourEcheance) || !/^\d{4}-\d{2}$/.test(dette.depuisMois)) return null
  const { annee, mois } = decomposerMois(dette.depuisMois)
  return dateEcheanceEffective(annee, mois, dette.jourEcheance)
}

/** Échéance du mois demandé. `null` avant la première échéance, ou si aucune date n'est connue. */
export function echeanceDettePourMois(dette: Dette, mois: string): string | null {
  return echeancesDettePourMois(dette, mois)[0] ?? null
}

/** Toutes les échéances du mois. Un financement aux 2 semaines peut en avoir deux ou trois. */
export function echeancesDettePourMois(dette: Dette, mois: string): string[] {
  const premiere = premiereEcheanceDette(dette)
  if (!premiere || mois < premiere.slice(0, 7)) return []
  if (frequencePaiementDette(dette) === 'Bihebdomadaire') {
    return genererEcheancesDette(dette).filter((date) => date.slice(0, 7) === mois)
  }
  if (!jourEcheanceDetteConnu(dette.jourEcheance)) return premiere.slice(0, 7) === mois ? [premiere] : []
  const { annee, mois: numero } = decomposerMois(mois)
  return [dateEcheanceEffective(annee, numero, dette.jourEcheance)]
}

/** Suite des échéances à partir de la première date, selon la fréquence. */
export function genererEcheancesDette(dette: Dette, maximum = 240): string[] {
  const premiere = premiereEcheanceDette(dette)
  if (!premiere) return []
  if (frequencePaiementDette(dette) === 'Bihebdomadaire') {
    const dates: string[] = []
    let date = premiere
    for (let pas = 0; pas < maximum; pas += 1) {
      dates.push(date)
      date = ajouterJours(date, 14)
    }
    return dates
  }
  const dates: string[] = []
  let mois = premiere.slice(0, 7)
  for (let pas = 0; pas < maximum; pas += 1) {
    if (!jourEcheanceDetteConnu(dette.jourEcheance)) {
      if (mois === premiere.slice(0, 7)) dates.push(premiere)
      break
    }
    const { annee, mois: numero } = decomposerMois(mois)
    dates.push(dateEcheanceEffective(annee, numero, dette.jourEcheance))
    mois = moisSuivant(mois)
  }
  return dates
}

/** Montant dû sur le mois : le minimum, multiplié par le nombre d'échéances aux 2 semaines. */
export function obligationDettePourMois(dette: Dette, mois: string): Centimes {
  if (dette.statut === 'Soldée' || dette.soldeRestantDuCentimes <= 0) return 0
  if (frequencePaiementDette(dette) !== 'Bihebdomadaire') return dette.paiementMinimumMensuelCentimes
  return dette.paiementMinimumMensuelCentimes * echeancesDettePourMois(dette, mois).length
}

export const SEUIL_RAPPEL_PREVENTIF_JOURS = 5

export type TypeRappel = 'Aucun' | 'Préventif' | 'Jour J' | 'Retard'

export interface RappelEcheance {
  detteId: string
  nom: string
  creancier: string
  type: TypeRappel
  dateEcheance: string
  /** Positif : jours avant l'échéance. Négatif : jours de retard. Zéro : le jour J. */
  joursAvantEcheance: number
  message: string
}

export function etablirRappelEcheance(
  dette: Dette,
  aujourdhuiIso: string,
  sommeAppliqueeDuMois: (mois: string) => Centimes,
): RappelEcheance {
  if (dette.statut === 'Soldée' || dette.soldeRestantDuCentimes <= 0) {
    return rappel(dette, 'Aucun', '', 0, 'Aucun rappel : la dette est soldée.')
  }
  const premiere = premiereEcheanceDette(dette)
  if (!premiere || !jourEcheanceDetteConnu(dette.jourEcheance)) {
    return rappel(dette, 'Aucun', '', 0, 'Aucun rappel : la date d\'échéance n\'est pas indiquée.')
  }
  if (frequencePaiementDette(dette) === 'Bihebdomadaire') {
    return rappelSelonProchaineEcheance(dette, aujourdhuiIso, sommeAppliqueeDuMois)
  }
  if (aujourdhuiIso < premiere) {
    const joursAvant = joursEntre(aujourdhuiIso, premiere)
    const type = typeSelonDelai(joursAvant)
    return rappel(dette, type, premiere, joursAvant, messageSelonDelai(dette, type, premiere, joursAvant))
  }

  const aujourdhui = decomposerDate(aujourdhuiIso)
  const precedent = moisPrecedent(aujourdhui.annee, aujourdhui.mois)
  const moisPasse = identifiantMois(precedent.annee, precedent.mois)
  const moisPremiere = premiere.slice(0, 7)
  if (moisPasse >= dette.depuisMois && moisPasse >= moisPremiere && !moisHonore(dette, sommeAppliqueeDuMois(moisPasse))) {
    return rappelRetard(dette, precedent.annee, precedent.mois, aujourdhuiIso, dette.jourEcheance)
  }

  const moisCourant = identifiantMois(aujourdhui.annee, aujourdhui.mois)
  if (moisHonore(dette, sommeAppliqueeDuMois(moisCourant))) {
    return rappel(dette, 'Aucun', dateEcheanceEffective(aujourdhui.annee, aujourdhui.mois, dette.jourEcheance), 0, 'Aucun rappel : le mois est honoré.')
  }

  const dateEcheance = dateEcheanceEffective(aujourdhui.annee, aujourdhui.mois, dette.jourEcheance)
  const joursAvant = joursEntre(aujourdhuiIso, dateEcheance)
  const type = typeSelonDelai(joursAvant)
  return rappel(dette, type, dateEcheance, joursAvant, messageSelonDelai(dette, type, dateEcheance, joursAvant))
}

export interface ProchainPaiementDette {
  detteId: string
  nom: string
  creancier: string
  mois: string
  periode: string
  dateEcheance: string
  montantCentimes: Centimes
  /** Vrai dès que la date calculée est atteinte : on propose alors de confirmer le paiement. */
  aConfirmer: boolean
}

/**
 * Première échéance encore due, à partir de la date fixe et de la fréquence.
 * Après confirmation, le calcul passe à l'échéance suivante.
 */
export function prochainPaiementDette(
  dette: Dette,
  aujourdhuiIso: string,
  sommeAppliqueeDuMois: (periode: string) => Centimes,
): ProchainPaiementDette | null {
  if (dette.statut === 'Soldée' || dette.soldeRestantDuCentimes <= 0) return null
  for (const dateEcheance of genererEcheancesDette(dette)) {
    const periode = periodePaiementDette(dette, dateEcheance)
    if (!moisHonore(dette, sommeAppliqueeDuMois(periode))) {
      const montantCentimes = dette.paiementMinimumMensuelCentimes > 0
        ? Math.min(dette.paiementMinimumMensuelCentimes, dette.soldeRestantDuCentimes)
        : dette.soldeRestantDuCentimes
      return {
        detteId: dette.id,
        nom: dette.nom,
        creancier: dette.creancier,
        mois: dateEcheance.slice(0, 7),
        periode,
        dateEcheance,
        montantCentimes,
        aConfirmer: estDetteFinancement(dette) && aujourdhuiIso >= dateEcheance,
      }
    }
  }
  return null
}

/** Le mois est honoré lorsque le versé couvre le minimum, sans exiger plus que le solde d'alors. */
export function moisHonore(dette: Dette, sommeAppliqueeCentimes: Centimes): boolean {
  const soldeAvant = dette.soldeRestantDuCentimes + sommeAppliqueeCentimes
  const seuil = Math.min(dette.paiementMinimumMensuelCentimes, soldeAvant)
  if (seuil <= 0) return sommeAppliqueeCentimes > 0
  return sommeAppliqueeCentimes >= seuil
}

export function typeSelonDelai(joursAvantEcheance: number): TypeRappel {
  if (joursAvantEcheance === 0) return 'Jour J'
  if (joursAvantEcheance < 0) return 'Retard'
  if (joursAvantEcheance <= SEUIL_RAPPEL_PREVENTIF_JOURS) return 'Préventif'
  return 'Aucun'
}

function rappelSelonProchaineEcheance(
  dette: Dette,
  aujourdhuiIso: string,
  sommeAppliquee: (periode: string) => Centimes,
): RappelEcheance {
  const prochain = prochainPaiementDette(dette, aujourdhuiIso, sommeAppliquee)
  if (!prochain) return rappel(dette, 'Aucun', '', 0, 'Aucun rappel : le suivi est à jour.')
  const joursAvant = joursEntre(aujourdhuiIso, prochain.dateEcheance)
  const type = typeSelonDelai(joursAvant)
  return rappel(dette, type, prochain.dateEcheance, joursAvant, messageSelonDelai(dette, type, prochain.dateEcheance, joursAvant))
}

function rappelRetard(dette: Dette, annee: number, mois: number, aujourdhuiIso: string, jourEcheance: number): RappelEcheance {
  const dateEcheance = dateEcheanceEffective(annee, mois, jourEcheance)
  const joursAvant = joursEntre(aujourdhuiIso, dateEcheance)
  return rappel(
    dette,
    'Retard',
    dateEcheance,
    joursAvant,
    `Alerte de retard : « ${dette.nom} » (${dette.creancier}) devait être honorée le ${dateEcheance}.`,
  )
}

function messageSelonDelai(dette: Dette, type: TypeRappel, dateEcheance: string, joursAvant: number): string {
  if (type === 'Jour J') return `Rappel du jour : échéance de « ${dette.nom} » aujourd'hui (${dateEcheance}).`
  if (type === 'Préventif') {
    return `Rappel préventif : échéance de « ${dette.nom} » dans ${joursAvant} jour(s), le ${dateEcheance}.`
  }
  if (type === 'Retard') {
    return `Alerte de retard : échéance de « ${dette.nom} » dépassée de ${Math.abs(joursAvant)} jour(s) (le ${dateEcheance}).`
  }
  return 'Aucun rappel actif.'
}

function rappel(
  dette: Dette,
  type: TypeRappel,
  dateEcheance: string,
  joursAvantEcheance: number,
  message: string,
): RappelEcheance {
  return {
    detteId: dette.id,
    nom: dette.nom,
    creancier: dette.creancier,
    type,
    dateEcheance,
    joursAvantEcheance,
    message,
  }
}
