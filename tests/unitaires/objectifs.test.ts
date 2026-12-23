import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { etablirEvolutionDette } from '../../src/domaine/objectifs/evolutionDette'
import type { Dette, Remboursement } from '../../src/domaine/dettes/dette'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'

function servicesVides() {
  const ports: Ports = {
    creneaux: new ReferentielMemoire(),
    entrees: new ReferentielMemoire(),
    sortiesFixes: new ReferentielMemoire(),
    depensesImprevues: new ReferentielMemoire(),
    epargnesFixes: new ReferentielMemoire(),
    objectifs: new ReferentielMemoire(),
    dettes: new ReferentielMemoire(),
    remboursements: new ReferentielMemoire(),
    decisionsReste: new ReferentielMemoire(),
    rythmesPaie: new ReferentielMemoire(),
    soldeDepart: new ReferentielMemoire(),
    objectifsMensuels: new ReferentielMemoire(),
  }
  return { services: composerServices(ports), ports }
}

const detteCarte: Dette = {
  id: 'dette-carte',
  nom: 'carte',
  creancier: 'Banque',
  categorie: 'Carte',
  soldeRestantDuCentimes: 200_000,
  tauxInteretAnnuelPourcent: 18,
  paiementMinimumMensuelCentimes: 10_000,
  jourEcheance: 15,
  depuisMois: '2026-12',
  statut: 'En cours',
}

describe('évolution d\'une dette liée à un objectif', () => {
  it('garde le solde actuel quand aucun remboursement n\'est enregistré', () => {
    const evolution = etablirEvolutionDette(detteCarte, [], '2027-06-30', '2026-12')
    expect(evolution.soldeInitialCentimes).toBe(200_000)
    expect(evolution.soldeActuelCentimes).toBe(200_000)
    expect(evolution.rembourseCentimes).toBe(0)
    expect(evolution.etapes).toEqual([])
    expect(evolution.moisRestants).toBe(7)
    expect(evolution.mensualiteNecessaireCentimes).toBe(Math.ceil(200_000 / 7))
  })

  it('reconstruit le solde de départ à partir des remboursements appliqués', () => {
    const remboursements: Remboursement[] = [
      {
        id: 'r1',
        detteId: 'dette-carte',
        mois: '2026-12',
        montantVerseCentimes: 40_000,
        montantAppliqueCentimes: 40_000,
        soldeApresCentimes: 160_000,
        plafonne: false,
      },
    ]
    const evolution = etablirEvolutionDette(
      { ...detteCarte, soldeRestantDuCentimes: 160_000 },
      remboursements,
      '2027-06-30',
      '2027-01',
    )
    expect(evolution.soldeInitialCentimes).toBe(200_000)
    expect(evolution.rembourseCentimes).toBe(40_000)
    expect(evolution.etapes).toEqual([{ mois: '2026-12', montantAppliqueCentimes: 40_000, soldeApresCentimes: 160_000 }])
    expect(evolution.dansLesTemps).toBe(true)
  })
})

describe('objectifs d\'épargne, d\'achat et de dette', () => {
  it('verse sur le cumul et ajoute la même épargne au mois', () => {
    const { services, ports } = servicesVides()
    const objectif = services.finances.objectifs.ajouter({
      annee: 2026,
      nom: 'Voyage',
      categorie: 'Épargne',
      montantCibleAnnuelCentimes: 120_000,
      montantAccumuleCentimes: 0,
      echeance: '2026-12-31',
      priorite: 'Moyenne',
      type: 'Épargne',
    })
    expect(objectif.ok).toBe(true)
    if (!objectif.ok) return
    expect(services.finances.objectifs.verser(objectif.valeur.id, '2026-12', 15_000).ok).toBe(true)
    expect(services.finances.objectifs.lister()[0].montantAccumuleCentimes).toBe(15_000)
    expect(ports.epargnesFixes.lister()).toEqual([
      expect.objectContaining({ mois: '2026-12', nom: 'Voyage', montantCentimes: 15_000 }),
    ])
  })

  it('avance le cumul quand l\'effort est validé, sans doubler au second clic', () => {
    const { services } = servicesVides()
    const objectif = services.finances.objectifs.ajouter({
      annee: 2026,
      nom: 'Fonds d\'urgence',
      categorie: 'Épargne',
      montantCibleAnnuelCentimes: 120_000,
      montantAccumuleCentimes: 50_000,
      echeance: '2026-12-31',
      priorite: 'Haute',
    })
    expect(objectif.ok).toBe(true)
    if (!objectif.ok) return
    expect(services.finances.objectifs.validerEffortEpargne('2026-06', objectif.valeur.id).ok).toBe(true)
    expect(services.finances.objectifs.validerEffortEpargne('2026-06', objectif.valeur.id).ok).toBe(true)
    expect(services.finances.objectifs.lister()[0].montantAccumuleCentimes).toBe(51_429)
    expect(services.finances.mouvements.listerEpargnes('2026-06')).toHaveLength(1)
    expect(services.finances.mouvements.listerEpargnes('2026-06')[0].montantCentimes).toBe(1_429)
  })

  it('suit une dette existante sans créer un second solde, et refuse le versement', () => {
    const { services, ports } = servicesVides()
    const dette = services.finances.dettes.ajouter({
      nom: 'carte',
      creancier: 'Banque',
      categorie: 'Carte',
      soldeRestantDuCentimes: 200_000,
      tauxInteretAnnuelPourcent: 18,
      paiementMinimumMensuelCentimes: 10_000,
      jourEcheance: 15,
      depuisMois: '2026-12',
    })
    expect(dette.ok).toBe(true)
    if (!dette.ok) return
    const objectif = services.finances.objectifs.ajouter({
      annee: 2027,
      nom: 'ignoré',
      categorie: 'Dette',
      montantCibleAnnuelCentimes: 1,
      montantAccumuleCentimes: 0,
      echeance: '2027-06-30',
      priorite: 'Moyenne',
      type: 'Dette',
      detteId: dette.valeur.id,
    })
    expect(objectif.ok).toBe(true)
    if (!objectif.ok) return
    expect(objectif.valeur).toMatchObject({
      nom: 'carte',
      montantCibleAnnuelCentimes: 200_000,
      montantAccumuleCentimes: 0,
      detteId: dette.valeur.id,
    })
    expect(services.finances.objectifs.verser(objectif.valeur.id, '2026-12', 10_000).ok).toBe(false)
    expect(ports.dettes.obtenir(dette.valeur.id)?.soldeRestantDuCentimes).toBe(200_000)

    expect(services.finances.dettes.enregistrerRemboursement(dette.valeur.id, '2026-12', 40_000).ok).toBe(true)
    expect(services.finances.objectifs.lister()[0]).toMatchObject({
      montantCibleAnnuelCentimes: 200_000,
      montantAccumuleCentimes: 40_000,
    })
    expect(ports.dettes.obtenir(dette.valeur.id)?.soldeRestantDuCentimes).toBe(160_000)
  })

  it('marque un achat comme réalisé', () => {
    const { services } = servicesVides()
    const objectif = services.finances.objectifs.ajouter({
      annee: 2027,
      nom: 'Voiture',
      categorie: 'Achat',
      montantCibleAnnuelCentimes: 800_000,
      montantAccumuleCentimes: 0,
      echeance: '2027-06-30',
      priorite: 'Moyenne',
      type: 'Achat',
    })
    expect(objectif.ok).toBe(true)
    if (!objectif.ok) return
    expect(services.finances.objectifs.marquerAchatRealise(objectif.valeur.id).ok).toBe(true)
    expect(services.finances.objectifs.lister()[0].realise).toBe(true)
    expect(services.finances.objectifs.verser(objectif.valeur.id, '2026-12', 10_000).ok).toBe(false)
  })
})
