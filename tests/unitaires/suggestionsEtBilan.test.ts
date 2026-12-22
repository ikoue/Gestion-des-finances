import { describe, expect, it } from 'vitest'
import { etablirBilanDettes, etablirBilanObjectifs } from '../../src/domaine/bilan/bilan'
import { simulerFluxTresorerie } from '../../src/domaine/flux/fluxTresorerie'
import type { Dette } from '../../src/domaine/dettes/dette'
import {
  suggererArbitrageEpargneDette,
  suggererRythmeObjectif,
  suggererSurImprevus,
  type ObjectifAnnuel,
} from '../../src/domaine/objectifs/suggestion'

function objectif(partiel: Partial<ObjectifAnnuel> = {}): ObjectifAnnuel {
  return {
    id: 'obj-1',
    annee: 2026,
    nom: 'Fonds d\'urgence',
    categorie: 'Épargne de précaution',
    montantCibleAnnuelCentimes: 120_000,
    montantAccumuleCentimes: 50_000,
    echeance: '2026-12-31',
    priorite: 'Haute',
    ...partiel,
  }
}

describe('suggestions chiffrées', () => {
  it('propose un effort mensuel égal au retard réparti sur les mois restants', () => {
    const suggestion = suggererRythmeObjectif(objectif(), 6)
    expect(suggestion).toMatchObject({
      code: 'RETARD_RYTHME_EPARGNE',
      chiffreCleCentimes: 1_429,
      details: { attenduCentimes: 60_000, retardCentimes: 10_000, moisRestants: 7, supplementMensuelCentimes: 1_429 },
    })
    expect(suggestion?.explication).toContain('Fonds d\'urgence')
    expect(suggestion?.explication).toContain('14,29')
  })

  it('ne suggère rien lorsque le rythme est tenu', () => {
    expect(suggererRythmeObjectif(objectif({ montantAccumuleCentimes: 60_000 }), 6)).toBeNull()
  })

  it('répartit le rythme jusqu\'à l\'échéance, pas toujours sur douze mois', () => {
    const suggestion = suggererRythmeObjectif(objectif({ echeance: '2026-06-30', montantAccumuleCentimes: 20_000 }), 3)
    expect(suggestion?.details).toMatchObject({ attenduCentimes: 60_000, retardCentimes: 40_000, moisRestants: 4 })
  })

  it('traite un objectif sans type comme une épargne, et ignore une dette', () => {
    expect(suggererRythmeObjectif(objectif(), 6)?.code).toBe('RETARD_RYTHME_EPARGNE')
    expect(suggererRythmeObjectif(objectif({ type: 'Dette', detteId: 'd1' }), 6)).toBeNull()
  })

  it('signale les imprévus qui dépassent le reste disponible, pas ceux qui restent couverts', () => {
    const lourds = suggererSurImprevus(800, 315)
    expect(lourds?.details.manqueCentimes).toBe(485)
    expect(suggererSurImprevus(100, 100)).toBeNull()
    expect(suggererSurImprevus(0, -10)).toBeNull()
  })

  it('vise la dette au taux le plus élevé et chiffre l\'intérêt simple évité', () => {
    const dettes: Dette[] = [
      detteOuverte('moderee', 10, 100_000),
      detteOuverte('chere', 18, 40_000),
    ]
    const suggestion = suggererArbitrageEpargneDette(30_000, dettes)
    expect(suggestion).toMatchObject({
      code: 'ARBITRAGE_EPARGNE_DETTE',
      cibleId: 'chere',
      chiffreCleCentimes: 30_000,
      details: { interetMensuelEviteCentimes: 450 },
    })
    expect(suggererArbitrageEpargneDette(0, dettes)).toBeNull()
    expect(suggererArbitrageEpargneDette(30_000, [detteOuverte('sans-taux', null, 40_000)])).toBeNull()
  })
})

describe('bilans', () => {
  it('répartit le solde restant dû par catégorie et ignore la dette soldée', () => {
    const bilan = etablirBilanDettes(
      [detteOuverte('a', 5, 50_000, 'Consommation'), detteOuverte('b', null, 50_000, 'Famille'), { ...detteOuverte('c', 5, 0, 'Famille'), statut: 'Soldée', soldeRestantDuCentimes: 0 }],
      '2026-12-07',
      () => 0,
    )
    expect(bilan.totalRestantDuCentimes).toBe(100_000)
    expect(bilan.tranches.map((tranche) => tranche.pourcentageCentiemes).reduce((s, n) => s + n, 0)).toBe(10_000)
    expect(bilan.lignes).toHaveLength(2)
  })

  it('compare le cumul des objectifs à la cible annuelle', () => {
    const bilan = etablirBilanObjectifs([
      objectif({ id: 'a', montantCibleAnnuelCentimes: 100_000, montantAccumuleCentimes: 25_000 }),
      objectif({ id: 'b', nom: 'Voyage', montantCibleAnnuelCentimes: 100_000, montantAccumuleCentimes: 75_000 }),
    ])
    expect(bilan.totalCibleCentimes).toBe(200_000)
    expect(bilan.totalAccumuleCentimes).toBe(100_000)
    expect(bilan.pourcentageAtteinteCentiemes).toBe(5_000)
    expect(bilan.tranches.reduce((somme, tranche) => somme + tranche.pourcentageCentiemes, 0)).toBe(10_000)
  })

  it('reste vide et à zéro sans objectif', () => {
    const bilan = etablirBilanObjectifs([])
    expect(bilan.pourcentageAtteinteCentiemes).toBe(0)
    expect(bilan.tranches).toEqual([])
  })
})

describe('flux de trésorerie simulé', () => {
  it('calcule le reste, le taux et la tension sans écrire de donnée', () => {
    const flux = simulerFluxTresorerie(
      { totalEntrees: 100_000, totalSortiesFixes: 40_000, totalImprevus: 10_000, totalEpargnesFixes: 20_000 },
      20_000,
      0,
      [objectif({ montantCibleAnnuelCentimes: 100_000, montantAccumuleCentimes: 40_000 })],
    )
    expect(flux.soldeNetAvantEpargne).toBe(50_000)
    expect(flux.resteDisponible).toBe(30_000)
    expect(flux.tauxEpargneCentiemes).toBe(2_000)
    expect(flux.tensionTresorerie).toBe(false)
    expect(flux.liens.map((lien) => lien.cible)).toContain('Reste disponible')
  })

  it('projette l\'écart d\'épargne sur les objectifs non atteints et signale le déficit', () => {
    const flux = simulerFluxTresorerie(
      { totalEntrees: 100_000, totalSortiesFixes: 40_000, totalImprevus: 10_000, totalEpargnesFixes: 90_000 },
      20_000,
      10_000,
      [
        objectif({ id: 'ouvert', montantCibleAnnuelCentimes: 100_000, montantAccumuleCentimes: 40_000 }),
        objectif({ id: 'atteint', nom: 'Déjà fait', montantCibleAnnuelCentimes: 10_000, montantAccumuleCentimes: 10_000 }),
      ],
    )
    expect(flux.resteDisponible).toBe(-40_000)
    expect(flux.tensionTresorerie).toBe(true)
    expect(flux.liens.some((lien) => lien.source === 'Déficit' && lien.montantCentimes === 40_000)).toBe(true)
    const ouvert = flux.progressions.find((progression) => progression.objectifId === 'ouvert')
    const atteint = flux.progressions.find((progression) => progression.objectifId === 'atteint')
    expect(ouvert).toMatchObject({ pourcentageActuelCentiemes: 4_000, pourcentageSimuleCentiemes: 10_000 })
    expect(atteint?.pourcentageSimuleCentiemes).toBe(atteint?.pourcentageActuelCentiemes)
  })
})

function detteOuverte(id: string, taux: number | null, solde: number, categorie = 'Consommation'): Dette {
  return {
    id,
    nom: id,
    creancier: 'Banque',
    categorie,
    soldeRestantDuCentimes: solde,
    tauxInteretAnnuelPourcent: taux,
    paiementMinimumMensuelCentimes: 1_000,
    jourEcheance: 10,
    depuisMois: '2026-12',
    statut: solde === 0 ? 'Soldée' : 'En cours',
  }
}
