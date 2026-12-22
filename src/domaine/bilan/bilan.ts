import { pourcentagesCentiemes, ratioCentiemes } from '../partage/repartitionEntiere'
import type { Centimes } from '../partage/resultat'
import type { Dette, RappelEcheance } from '../dettes/dette'
import { etablirRappelEcheance } from '../dettes/dette'
import type { ObjectifAnnuel } from '../objectifs/suggestion'
import { pourcentageAtteint } from '../objectifs/suggestion'

export interface TrancheBilan {
  cle: string
  libelle: string
  montantCentimes: Centimes
  pourcentageCentiemes: number
}

export interface LigneDetteBilan {
  detteId: string
  nom: string
  creancier: string
  categorie: string
  soldeRestantDuCentimes: Centimes
  pourcentageCentiemes: number
  jourEcheance: number | null
  tauxInteretAnnuelPourcent: number | null
  typeRappel: RappelEcheance['type']
  messageRappel: string
}

/** Bilan des dettes calculé dans le domaine. L'application le recopie dans BilanDettesDTO. */
export interface BilanDettes {
  totalRestantDuCentimes: Centimes
  tranches: TrancheBilan[]
  lignes: LigneDetteBilan[]
  rappels: RappelEcheance[]
}

export interface ProgressionObjectif {
  objectifId: string
  nom: string
  categorie: string
  priorite: ObjectifAnnuel['priorite']
  cibleCentimes: Centimes
  accumuleCentimes: Centimes
  pourcentageCentiemes: number
}

/** Bilan épargne / objectifs. Les tranches sont la part de chaque objectif dans le cumul. */
export interface BilanObjectifs {
  totalCibleCentimes: Centimes
  totalAccumuleCentimes: Centimes
  pourcentageAtteinteCentiemes: number
  tranches: TrancheBilan[]
  progressions: ProgressionObjectif[]
}

export function etablirBilanDettes(
  dettes: readonly Dette[],
  aujourdhuiIso: string,
  sommeAppliqueeDuMois: (detteId: string, mois: string) => Centimes,
): BilanDettes {
  const ouvertes = dettes.filter((dette) => dette.statut !== 'Soldée' && dette.soldeRestantDuCentimes > 0)
  const parCategorie = new Map<string, Centimes>()
  for (const dette of ouvertes) {
    const groupe = groupeBilanDette(dette.categorie)
    parCategorie.set(groupe, (parCategorie.get(groupe) ?? 0) + dette.soldeRestantDuCentimes)
  }
  const cles = [...parCategorie.keys()].sort((gauche, droite) => gauche.localeCompare(droite, 'fr'))
  const montants = cles.map((cle) => parCategorie.get(cle) ?? 0)
  const pourcentages = pourcentagesCentiemes(montants)
  const rappels = dettes.map((dette) => etablirRappelEcheance(dette, aujourdhuiIso, (mois) => sommeAppliqueeDuMois(dette.id, mois)))
  const rappelParDette = new Map(rappels.map((rappel) => [rappel.detteId, rappel]))
  const partsLignes = pourcentagesCentiemes(ouvertes.map((dette) => dette.soldeRestantDuCentimes))
  return {
    totalRestantDuCentimes: montants.reduce((somme, montant) => somme + montant, 0),
    tranches: cles.map((cle, index) => ({
      cle,
      libelle: cle,
      montantCentimes: montants[index],
      pourcentageCentiemes: pourcentages[index] ?? 0,
    })),
    lignes: ouvertes.map((dette, index) => ({
      detteId: dette.id,
      nom: dette.nom,
      creancier: dette.creancier,
      categorie: dette.categorie,
      soldeRestantDuCentimes: dette.soldeRestantDuCentimes,
      pourcentageCentiemes: partsLignes[index] ?? 0,
      jourEcheance: dette.jourEcheance,
      tauxInteretAnnuelPourcent: dette.tauxInteretAnnuelPourcent,
      typeRappel: rappelParDette.get(dette.id)?.type ?? 'Aucun',
      messageRappel: rappelParDette.get(dette.id)?.message ?? '',
    })),
    rappels,
  }
}

/** Regroupe les catégories de dette pour le donut du bilan. */
export function groupeBilanDette(categorie: string): string {
  const normalise = categorie.trim().toLocaleLowerCase('fr')
  if (normalise.includes('étudiant') || normalise.includes('etudiant') || normalise.includes('scolar')) {
    return 'Scolarité & prêts étudiants'
  }
  if (normalise.includes('personnel')) return 'Prêts personnels'
  if (normalise.includes('financement') || normalise.includes('affirm')) return 'Financement & paiements fractionnés'
  return 'Cartes de crédit & divers'
}

export function etablirBilanObjectifs(objectifs: readonly ObjectifAnnuel[]): BilanObjectifs {
  const progressions = objectifs.map((objectif) => ({
    objectifId: objectif.id,
    nom: objectif.nom,
    categorie: objectif.categorie,
    priorite: objectif.priorite,
    cibleCentimes: objectif.montantCibleAnnuelCentimes,
    accumuleCentimes: objectif.montantAccumuleCentimes,
    pourcentageCentiemes: pourcentageAtteint(objectif),
  }))
  const totalCibleCentimes = progressions.reduce((somme, ligne) => somme + ligne.cibleCentimes, 0)
  const totalAccumuleCentimes = progressions.reduce((somme, ligne) => somme + ligne.accumuleCentimes, 0)
  const pourcentages = pourcentagesCentiemes(progressions.map((ligne) => ligne.accumuleCentimes))
  return {
    totalCibleCentimes,
    totalAccumuleCentimes,
    pourcentageAtteinteCentiemes: ratioCentiemes(totalAccumuleCentimes, totalCibleCentimes),
    tranches: progressions.map((ligne, index) => ({
      cle: ligne.objectifId,
      libelle: ligne.nom,
      montantCentimes: ligne.accumuleCentimes,
      pourcentageCentiemes: pourcentages[index] ?? 0,
    })),
    progressions,
  }
}
