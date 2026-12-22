import { describe, expect, it } from 'vitest'
import {
  appliquerRemboursement,
  detecterTensionTresorerie,
  etablirRappelEcheance,
  EVENEMENT_PLAFOND,
  EVENEMENT_SOLDEE,
  echeancesDettePourMois,
  estDetteFinancement,
  frequencePaiementDette,
  prochainPaiementDette,
  type Dette,
} from '../../src/domaine/dettes/dette'

function dette(partiel: Partial<Dette> = {}): Dette {
  return {
    id: 'dette-1',
    nom: 'Prêt vélo',
    creancier: 'Banque Locale',
    categorie: 'Consommation',
    soldeRestantDuCentimes: 10_000,
    tauxInteretAnnuelPourcent: 12,
    paiementMinimumMensuelCentimes: 3_000,
    jourEcheance: 31,
    depuisMois: '2026-02',
    statut: 'En cours',
    ...partiel,
  }
}

describe('remboursement', () => {
  it('plafonne un versement supérieur au solde et solde la dette', () => {
    const origine = dette()
    const resultat = appliquerRemboursement(origine, 15_000)

    expect(origine.soldeRestantDuCentimes).toBe(10_000)
    expect(resultat.montantAppliqueCentimes).toBe(10_000)
    expect(resultat.plafonne).toBe(true)
    expect(resultat.dette.soldeRestantDuCentimes).toBe(0)
    expect(resultat.dette.statut).toBe('Soldée')
    expect(resultat.evenements).toEqual([EVENEMENT_PLAFOND, EVENEMENT_SOLDEE])
  })

  it('solde sans plafond lorsque le versement est exactement le solde', () => {
    const resultat = appliquerRemboursement(dette(), 10_000)
    expect(resultat.plafonne).toBe(false)
    expect(resultat.dette.statut).toBe('Soldée')
    expect(resultat.evenements).toEqual([EVENEMENT_SOLDEE])
  })

  it('laisse la dette en cours après un versement partiel', () => {
    const resultat = appliquerRemboursement(dette(), 4_000)
    expect(resultat.dette.soldeRestantDuCentimes).toBe(6_000)
    expect(resultat.dette.statut).toBe('En cours')
    expect(resultat.evenements).toEqual([])
  })
})

describe('rappels d\'échéance', () => {
  const aucunVersement = () => 0

  it('place le jour J de février sur le 28, et le préventif à J-5', () => {
    const contrat = dette({ jourEcheance: 31, depuisMois: '2026-02' })
    const jourJ = etablirRappelEcheance(contrat, '2026-02-28', aucunVersement)
    const preventif = etablirRappelEcheance(contrat, '2026-02-23', aucunVersement)
    const tropTot = etablirRappelEcheance(contrat, '2026-02-22', aucunVersement)

    expect(jourJ).toMatchObject({ type: 'Jour J', dateEcheance: '2026-02-28', joursAvantEcheance: 0 })
    expect(preventif).toMatchObject({ type: 'Préventif', dateEcheance: '2026-02-28', joursAvantEcheance: 5 })
    expect(tropTot.type).toBe('Aucun')
  })

  it('alerte en retard après l\'échéance effective, y compris en avril', () => {
    const rappel = etablirRappelEcheance(dette({ jourEcheance: 31, depuisMois: '2026-04' }), '2026-04-30', () => 0)
    expect(etablirRappelEcheance(dette({ jourEcheance: 31, depuisMois: '2026-04' }), '2026-05-02', () => 0).type).toBe('Retard')
    expect(rappel).toMatchObject({ type: 'Jour J', dateEcheance: '2026-04-30' })
  })

  it('n\'émet aucun rappel si la dette est soldée ou si le mois est honoré', () => {
    expect(etablirRappelEcheance(dette({ statut: 'Soldée', soldeRestantDuCentimes: 0 }), '2026-02-28', aucunVersement).type).toBe('Aucun')
    const honore = etablirRappelEcheance(
      dette({ depuisMois: '2026-12', jourEcheance: 2, soldeRestantDuCentimes: 7_000 }),
      '2026-12-07',
      (mois) => (mois === '2026-12' ? 3_000 : 0),
    )
    expect(honore.type).toBe('Aucun')
  })

  it('garde le retard si le versement du mois est inférieur au minimum', () => {
    const rappel = etablirRappelEcheance(
      dette({ depuisMois: '2026-12', jourEcheance: 2, soldeRestantDuCentimes: 9_900 }),
      '2026-12-07',
      (mois) => (mois === '2026-12' ? 100 : 0),
    )
    expect(rappel.type).toBe('Retard')
    expect(rappel.dateEcheance).toBe('2026-12-02')
  })

  it('fait passer le retard du mois précédent avant le rappel préventif du mois courant', () => {
    const rappel = etablirRappelEcheance(dette({ depuisMois: '2026-01', jourEcheance: 10 }), '2026-12-07', aucunVersement)
    expect(rappel).toMatchObject({ type: 'Retard', dateEcheance: '2026-11-10' })
  })

  it('ignore les mois antérieurs à la vie de la dette', () => {
    const rappel = etablirRappelEcheance(dette({ depuisMois: '2026-12', jourEcheance: 10 }), '2026-12-07', aucunVersement)
    expect(rappel).toMatchObject({ type: 'Préventif', dateEcheance: '2026-12-10', joursAvantEcheance: 3 })
  })

  it('reste silencieux tant que la date d\'échéance n\'est pas indiquée', () => {
    const rappel = etablirRappelEcheance(dette({ jourEcheance: null }), '2026-12-07', aucunVersement)
    expect(rappel.type).toBe('Aucun')
    expect(rappel.dateEcheance).toBe('')
  })

  it('ne marque pas en retard une échéance encore à venir, même si le jour du mois est déjà passé', () => {
    const rappel = etablirRappelEcheance(
      dette({ jourEcheance: 11, echeance: '2027-01-11', depuisMois: '2026-12' }),
      '2026-12-22',
      aucunVersement,
    )
    expect(rappel).toMatchObject({ type: 'Aucun', dateEcheance: '2027-01-11' })
  })
})

describe('prochain paiement mensuel', () => {
  const aucunVersement = () => 0

  it('attend la date calculée avant de proposer la confirmation', () => {
    const paiement = prochainPaiementDette(
      dette({ nom: 'Affirm', categorie: 'Financement', jourEcheance: 11, echeance: '2027-01-11', depuisMois: '2026-12', paiementMinimumMensuelCentimes: 5_000 }),
      '2026-12-22',
      aucunVersement,
    )
    expect(paiement).toMatchObject({ mois: '2027-01', dateEcheance: '2027-01-11', aConfirmer: false, montantCentimes: 5_000 })
  })

  it('propose de confirmer un financement dès la date, puis passe au mois suivant après paiement', () => {
    const financement = dette({ nom: 'Affirm', categorie: 'Financement', jourEcheance: 22, echeance: '2026-12-22', depuisMois: '2026-12', paiementMinimumMensuelCentimes: 5_000 })
    expect(estDetteFinancement(financement)).toBe(true)
    expect(prochainPaiementDette(financement, '2026-12-22', aucunVersement)).toMatchObject({
      mois: '2026-12',
      dateEcheance: '2026-12-22',
      aConfirmer: true,
    })
    expect(prochainPaiementDette(financement, '2026-12-22', (mois) => (mois === '2026-12' ? 5_000 : 0))).toMatchObject({
      mois: '2027-01',
      dateEcheance: '2027-01-22',
      aConfirmer: false,
    })
  })

  it('ne propose pas cette confirmation pour une carte ou un prêt personnel', () => {
    const carte = dette({ nom: 'Carte', categorie: 'Carte de crédit', jourEcheance: 22, echeance: '2026-12-22', depuisMois: '2026-12' })
    expect(estDetteFinancement(carte)).toBe(false)
    expect(prochainPaiementDette(carte, '2026-12-22', aucunVersement)).toMatchObject({
      dateEcheance: '2026-12-22',
      aConfirmer: false,
    })
  })

  it('calcule les échéances aux 2 semaines, puis passe à la suivante après paiement', () => {
    const financement = dette({
      nom: 'Affirm',
      categorie: 'Financement',
      frequence: 'Bihebdomadaire',
      jourEcheance: 8,
      echeance: '2026-12-08',
      depuisMois: '2026-12',
      paiementMinimumMensuelCentimes: 5_000,
    })
    expect(frequencePaiementDette(financement)).toBe('Bihebdomadaire')
    expect(echeancesDettePourMois(financement, '2026-12')).toEqual(['2026-12-08', '2026-12-22'])
    expect(prochainPaiementDette(financement, '2026-12-22', aucunVersement)).toMatchObject({
      periode: '2026-12-08',
      dateEcheance: '2026-12-08',
      aConfirmer: true,
    })
    expect(prochainPaiementDette(financement, '2026-12-22', (periode) => (periode === '2026-12-08' ? 5_000 : 0))).toMatchObject({
      periode: '2026-12-22',
      dateEcheance: '2026-12-22',
      aConfirmer: true,
    })
    expect(prochainPaiementDette(
      financement,
      '2026-12-22',
      (periode) => (periode === '2026-12-08' || periode === '2026-12-22' ? 5_000 : 0),
    )).toMatchObject({
      periode: '2027-01-05',
      dateEcheance: '2027-01-05',
      aConfirmer: false,
    })
  })
})

describe('tension de trésorerie', () => {
  it('se tait sans obligation, et s\'allume quand les minimums dépassent le reste', () => {
    expect(detecterTensionTresorerie(0, -100)).toBe(false)
    expect(detecterTensionTresorerie(3_000, 3_000)).toBe(false)
    expect(detecterTensionTresorerie(3_000, 2_999)).toBe(true)
  })
})
