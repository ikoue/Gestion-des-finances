import { decomposerMois, dernierJourDuMois, identifiantMois } from '../partage/calendrier'
import type { Centimes } from '../partage/resultat'
import type { Dette, Remboursement } from '../dettes/dette'
import { typeObjectif, type ObjectifAnnuel } from './suggestion'

export interface EtapeRemboursement {
  mois: string
  montantAppliqueCentimes: Centimes
  soldeApresCentimes: Centimes
}

export interface EvolutionDette {
  detteId: string
  nom: string
  soldeInitialCentimes: Centimes
  soldeActuelCentimes: Centimes
  rembourseCentimes: Centimes
  etapes: EtapeRemboursement[]
  moisRestants: number
  mensualiteNecessaireCentimes: Centimes
  dansLesTemps: boolean
  soldee: boolean
}

/** Reconstruit le solde de départ à partir du solde actuel et des remboursements appliqués. */
export function etablirEvolutionDette(
  dette: Dette,
  remboursements: readonly Remboursement[],
  echeanceIso: string,
  moisCourant: string,
): EvolutionDette {
  const etapes = remboursements
    .filter((remboursement) => remboursement.detteId === dette.id)
    .map((remboursement) => ({
      mois: remboursement.mois,
      montantAppliqueCentimes: remboursement.montantAppliqueCentimes,
      soldeApresCentimes: remboursement.soldeApresCentimes,
    }))
    .sort((gauche, droite) => gauche.mois.localeCompare(droite.mois))
  const rembourseCentimes = etapes.reduce((somme, etape) => somme + etape.montantAppliqueCentimes, 0)
  const soldeActuelCentimes = dette.soldeRestantDuCentimes
  const soldeInitialCentimes = soldeActuelCentimes + rembourseCentimes
  const moisRestants = moisJusqua(moisCourant, echeanceIso)
  const mensualiteNecessaireCentimes = soldeActuelCentimes <= 0 || moisRestants <= 0
    ? soldeActuelCentimes
    : Math.ceil(soldeActuelCentimes / moisRestants)
  const rythmeMensuel = rythmeObserve(etapes, dette.paiementMinimumMensuelCentimes)
  const soldee = dette.statut === 'Soldée' || soldeActuelCentimes <= 0
  const dansLesTemps = soldee || rythmeMensuel * Math.max(1, moisRestants) >= soldeActuelCentimes
  return {
    detteId: dette.id,
    nom: dette.nom,
    soldeInitialCentimes,
    soldeActuelCentimes,
    rembourseCentimes,
    etapes,
    moisRestants,
    mensualiteNecessaireCentimes,
    dansLesTemps,
    soldee,
  }
}

function moisJusqua(moisCourant: string, echeanceIso: string): number {
  const courant = decomposerMois(moisCourant)
  const echeance = decomposerMois(echeanceIso.slice(0, 7))
  const ecart = (echeance.annee - courant.annee) * 12 + (echeance.mois - courant.mois) + 1
  return Math.max(0, ecart)
}

function rythmeObserve(etapes: readonly EtapeRemboursement[], minimumCentimes: Centimes): Centimes {
  if (etapes.length === 0) return minimumCentimes
  const parMois = new Map<string, number>()
  for (const etape of etapes) parMois.set(etape.mois, (parMois.get(etape.mois) ?? 0) + etape.montantAppliqueCentimes)
  const total = [...parMois.values()].reduce((somme, montant) => somme + montant, 0)
  return Math.round(total / parMois.size)
}

/** Le suivi d'une dette lit le solde et les remboursements. Il n'invente pas un second solde. */
export function suivreObjectifDette(
  objectif: ObjectifAnnuel,
  dette: Dette | undefined,
  remboursements: readonly Remboursement[],
): ObjectifAnnuel {
  if (typeObjectif(objectif) !== 'Dette' || !dette) return objectif
  const evolution = etablirEvolutionDette(dette, remboursements, objectif.echeance, objectif.echeance.slice(0, 7))
  const cible = evolution.soldeInitialCentimes > 0 ? evolution.soldeInitialCentimes : objectif.montantCibleAnnuelCentimes
  return {
    ...objectif,
    nom: dette.nom,
    montantCibleAnnuelCentimes: cible,
    montantAccumuleCentimes: evolution.rembourseCentimes,
  }
}

export function echeanceFinDeMois(mois: string): string {
  const { annee, mois: numero } = decomposerMois(mois)
  return `${identifiantMois(annee, numero)}-${String(dernierJourDuMois(annee, numero)).padStart(2, '0')}`
}
