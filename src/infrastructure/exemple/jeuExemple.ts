import type { CreneauHoraire } from '../../domaine/temps/creneauHoraire'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../../domaine/finances/mouvements'
import type { Dette, Remboursement } from '../../domaine/dettes/dette'
import type { DecisionRestePrecedent } from '../../domaine/finances/restePrecedent'
import type { RythmePaie } from '../../domaine/finances/rythmePaie'
import type { ObjectifAnnuel } from '../../domaine/objectifs/suggestion'
import type { ObjectifMensuel } from '../../domaine/objectifs/objectifMensuel'
import type { SoldeDepart } from '../../domaine/finances/soldeDepart'

export interface DocumentBudget {
  creneaux: CreneauHoraire[]
  entrees: Entree[]
  sortiesFixes: SortieFixe[]
  depensesImprevues: DepenseImprevue[]
  epargnesFixes: EpargneFixe[]
  objectifs: ObjectifAnnuel[]
  objectifsMensuels: ObjectifMensuel[]
  dettes: Dette[]
  remboursements: Remboursement[]
  decisionsReste: DecisionRestePrecedent[]
  rythmesPaie: RythmePaie[]
  soldeDepart: SoldeDepart[]
}

export function documentVide(): DocumentBudget {
  return {
    creneaux: [],
    entrees: [],
    sortiesFixes: [],
    depensesImprevues: [],
    epargnesFixes: [],
    objectifs: [],
    objectifsMensuels: [],
    dettes: [],
    remboursements: [],
    decisionsReste: [],
    rythmesPaie: [],
    soldeDepart: [],
  }
}

/**
 * Jeu d'exemple calé sur décembre 2026 (semaine ISO 2026-W50, lundi 7 décembre).
 * Les dettes commencent ce mois-ci : les trois rappels (préventif, jour J, retard)
 * sont donc visibles le 7, sans retard hérité de novembre.
 */
export function jeuExemple(): DocumentBudget {
  return {
    creneaux: [
      {
        id: 'creneau-cours',
        libelle: 'Cours de métriques',
        type: 'Études',
        semaine: '2026-W50',
        jour: 'Lundi',
        debutMinutes: 9 * 60,
        finMinutes: 12 * 60,
        realiseMinutes: 180,
      },
      {
        id: 'creneau-astreinte',
        libelle: 'Astreinte',
        type: 'Travail',
        semaine: '2026-W50',
        jour: 'Lundi',
        debutMinutes: 11 * 60,
        finMinutes: 13 * 60,
        realiseMinutes: 120,
      },
      {
        id: 'creneau-budget',
        libelle: 'Point budget',
        type: 'Gestion budgétaire',
        semaine: '2026-W50',
        jour: 'Mardi',
        debutMinutes: 18 * 60,
        finMinutes: 19 * 60 + 30,
        realiseMinutes: 90,
      },
      {
        id: 'creneau-sport',
        libelle: 'Sport',
        type: 'Temps personnel',
        semaine: '2026-W50',
        jour: 'Mercredi',
        debutMinutes: 14 * 60,
        finMinutes: 17 * 60,
        realiseMinutes: 90,
      },
    ],
    entrees: [
      { id: 'entree-paie', mois: '2026-12', date: '2026-12-01', type: 'Paie', libelle: 'Salaire décembre', montantCentimes: 220_000 },
      { id: 'entree-don', mois: '2026-12', date: '2026-12-03', type: 'Don', libelle: 'Don familial', montantCentimes: 10_000 },
      { id: 'entree-ami', mois: '2026-12', date: '2026-12-05', type: 'Remboursement', libelle: 'Remboursement ami', montantCentimes: 5_000 },
    ],
    sortiesFixes: [
      { id: 'sortie-loyer', mois: '2026-12', categorie: 'Logement', libelle: 'Logement', montantCentimes: 80_000, jourEcheance: 1, payee: false },
      { id: 'sortie-assurance', mois: '2026-12', categorie: 'Assurances', libelle: 'Assurances', montantCentimes: 2_500, jourEcheance: 5, payee: false },
      { id: 'sortie-transport', mois: '2026-12', categorie: 'Transport régulier', libelle: 'Transport régulier', montantCentimes: 4_000, jourEcheance: 3, payee: false },
      { id: 'sortie-energie', mois: '2026-12', categorie: 'Électricité, chauffage & eau', libelle: 'Électricité, chauffage & eau', montantCentimes: 7_000, jourEcheance: 12, payee: false },
    ],
    depensesImprevues: [
      { id: 'imprevu-velo', mois: '2026-12', date: '2026-12-04', categorie: 'Transport', tag: 'Vélo', libelle: 'Réparation vélo', montantCentimes: 8_500 },
      { id: 'imprevu-pharma', mois: '2026-12', date: '2026-12-06', categorie: 'Santé', tag: 'Santé', libelle: 'Pharmacie', montantCentimes: 6_000 },
    ],
    epargnesFixes: [
      { id: 'epargne-urgence', mois: '2026-12', nom: 'Fonds d\'urgence', montantCentimes: 20_000 },
      { id: 'epargne-voyage', mois: '2026-12', nom: 'Projet voyage', montantCentimes: 10_000 },
    ],
    objectifs: [
      {
        id: 'objectif-urgence',
        annee: 2026,
        nom: 'Fonds d\'urgence',
        categorie: 'Épargne de précaution',
        montantCibleAnnuelCentimes: 240_000,
        montantAccumuleCentimes: 180_000,
        echeance: '2026-12-31',
        priorite: 'Haute',
      },
      {
        id: 'objectif-voyage',
        annee: 2026,
        nom: 'Voyage',
        categorie: 'Projet',
        montantCibleAnnuelCentimes: 120_000,
        montantAccumuleCentimes: 90_000,
        echeance: '2026-12-31',
        priorite: 'Moyenne',
      },
    ],
    dettes: [
      {
        id: 'dette-velo',
        nom: 'Prêt vélo',
        creancier: 'Banque Locale',
        categorie: 'Prêt personnel',
        soldeRestantDuCentimes: 60_000,
        tauxInteretAnnuelPourcent: 7.5,
        paiementMinimumMensuelCentimes: 8_000,
        jourEcheance: 10,
        depuisMois: '2026-12',
        statut: 'En cours',
        modePaiement: 'Débit',
      },
      {
        id: 'dette-famille',
        nom: 'Avance famille',
        creancier: 'Camille',
        categorie: 'Prêt personnel',
        soldeRestantDuCentimes: 20_000,
        tauxInteretAnnuelPourcent: null,
        paiementMinimumMensuelCentimes: 5_000,
        jourEcheance: 7,
        depuisMois: '2026-12',
        statut: 'En cours',
        modePaiement: 'Débit',
      },
      {
        id: 'dette-carte',
        nom: 'Carte de crédit',
        creancier: 'Banque Locale',
        categorie: 'Carte de crédit',
        soldeRestantDuCentimes: 150_000,
        tauxInteretAnnuelPourcent: 18,
        paiementMinimumMensuelCentimes: 4_000,
        jourEcheance: 2,
        depuisMois: '2026-12',
        statut: 'En cours',
        modePaiement: 'Crédit',
      },
      {
        id: 'dette-soldee',
        nom: 'Prêt ponctuel',
        creancier: 'Alex',
        categorie: 'Famille',
        soldeRestantDuCentimes: 0,
        tauxInteretAnnuelPourcent: null,
        paiementMinimumMensuelCentimes: 0,
        jourEcheance: 15,
        depuisMois: '2026-01',
        statut: 'Soldée',
      },
    ],
    remboursements: [],
    decisionsReste: [],
    rythmesPaie: [],
    objectifsMensuels: [],
    soldeDepart: [],
  }
}
