import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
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

describe('scénario — dettes, février et tension', () => {
  it('applique le plafond, la date effective de février, puis la tension face au reste disponible', () => {
    const { services } = servicesVides()
    const creation = services.finances.dettes.ajouter({
      nom: 'Prêt',
      creancier: 'Banque',
      categorie: 'Consommation',
      soldeRestantDuCentimes: 10_000,
      tauxInteretAnnuelPourcent: 12,
      paiementMinimumMensuelCentimes: 3_000,
      jourEcheance: 31,
      depuisMois: '2026-02',
    })
    expect(creation.ok).toBe(true)
    if (!creation.ok) return

    expect(services.finances.dettes.rappels('2026-02-28')[0]).toMatchObject({ type: 'Jour J', dateEcheance: '2026-02-28' })
    expect(services.finances.dettes.rappels('2026-02-23')[0]).toMatchObject({ type: 'Préventif', joursAvantEcheance: 5 })

    const trop = services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-02', 15_000)
    expect(trop.ok && trop.valeur).toMatchObject({
      montantAppliqueCentimes: 10_000,
      soldeApresCentimes: 0,
      plafonne: true,
      statut: 'Soldée',
      evenements: ['RemboursementPlafonné', 'DetteSoldée'],
    })
    expect(services.finances.dettes.rappels('2026-02-28')).toEqual([])
    expect(services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-03', 100).ok).toBe(false)

    if (!trop.ok) return
    const annulation = services.finances.dettes.annulerRemboursement(trop.valeur.id)
    expect(annulation.ok && annulation.valeur.statut).toBe('En cours')
    expect(annulation.ok && annulation.valeur.soldeRestantDuCentimes).toBe(10_000)
    expect(services.finances.dettes.rappels('2026-02-28')[0].type).toBe('Jour J')

    const exact = services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-02', 10_000)
    expect(exact.ok && exact.valeur.plafonne).toBe(false)
    expect(exact.ok && exact.valeur.statut).toBe('Soldée')

    const autre = services.finances.dettes.ajouter({
      nom: 'Carte',
      creancier: 'Banque',
      categorie: 'Consommation',
      soldeRestantDuCentimes: 50_000,
      tauxInteretAnnuelPourcent: 18,
      paiementMinimumMensuelCentimes: 20_000,
      jourEcheance: 2,
      depuisMois: '2026-12',
    })
    expect(autre.ok).toBe(true)
    expect(services.finances.mouvements.ajouterEntree({ mois: '2026-12', date: '2026-12-01', type: 'Paie', libelle: 'Salaire', montantCentimes: 30_000 }).ok).toBe(true)
    expect(services.finances.mouvements.ajouterSortieFixe({ mois: '2026-12', categorie: 'Logement', libelle: 'Loyer', montantCentimes: 25_000 }).ok).toBe(true)

    const tension = services.finances.dettes.evaluerTension('2026-12')
    expect(tension.resteDisponible).toBe(5_000)
    expect(tension.totalRemboursementsMensuels).toBe(20_000)
    expect(tension.tension).toBe(true)
    expect(tension.evenement).toBe('TensionTrésorerie')
    expect(services.finances.dettes.rappels('2026-12-07').map((rappel) => rappel.type)).toEqual(['Retard'])

    const bilan = services.finances.bilan.consulterDettes('2026-12-07')
    expect(bilan.totalRestantDuCentimes).toBe(50_000)
    expect(bilan.rappelsActifs).toHaveLength(1)
    expect(bilan.tranches[0].pourcentageCentiemes).toBe(10_000)
  })

  it('enregistre une dette sans nom et sans date d\'échéance', () => {
    const { services } = servicesVides()
    const creation = services.finances.dettes.ajouter({
      nom: '   ',
      creancier: 'rbc',
      categorie: 'Carte de crédit',
      soldeRestantDuCentimes: 1_000,
      tauxInteretAnnuelPourcent: null,
      paiementMinimumMensuelCentimes: 100,
      jourEcheance: null,
      depuisMois: '2026-12',
    })
    expect(creation.ok && creation.valeur).toMatchObject({ nom: 'rbc', jourEcheance: null })
    expect(services.finances.dettes.rappels('2026-12-07')).toEqual([])
  })

  it('garde le 11 janvier 2027 et n\'annonce pas de retard en décembre 2026', () => {
    const { services } = servicesVides()
    const creation = services.finances.dettes.ajouter({
      nom: 'Scolarité',
      creancier: 'Université',
      categorie: 'Prêt étudiant / scolarité',
      soldeRestantDuCentimes: 12_500_00,
      tauxInteretAnnuelPourcent: null,
      paiementMinimumMensuelCentimes: 0,
      jourEcheance: 11,
      echeance: '2027-01-11',
      depuisMois: '2026-12',
    })
    expect(creation.ok && creation.valeur).toMatchObject({ echeance: '2027-01-11', jourEcheance: 11, paiementMinimumMensuelCentimes: 0 })
    expect(services.finances.dettes.rappels('2026-12-22')).toEqual([])
    expect(services.finances.dettes.prelevements('2026-12', '2026-12-22')).toEqual([])
  })

  it('propose Affirm à la date fixe, puis calcule le mois suivant après confirmation', () => {
    const { services } = servicesVides()
    const creation = services.finances.dettes.ajouter({
      nom: 'Téléphone',
      creancier: 'Affirm',
      categorie: 'Financement',
      soldeRestantDuCentimes: 20_000,
      tauxInteretAnnuelPourcent: null,
      paiementMinimumMensuelCentimes: 5_000,
      jourEcheance: 22,
      echeance: '2026-12-22',
      depuisMois: '2026-12',
    })
    expect(creation.ok).toBe(true)
    if (!creation.ok) return
    expect(services.finances.dettes.prochainsPaiements('2026-12-21')[0]).toMatchObject({
      dateEcheance: '2026-12-22',
      aConfirmer: false,
    })
    expect(services.finances.dettes.prochainsPaiements('2026-12-22')[0]).toMatchObject({
      mois: '2026-12',
      dateEcheance: '2026-12-22',
      aConfirmer: true,
    })
    expect(services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-12', 5_000).ok).toBe(true)
    expect(services.finances.dettes.prochainsPaiements('2026-12-22')[0]).toMatchObject({
      mois: '2027-01',
      dateEcheance: '2027-01-22',
      aConfirmer: false,
    })
    expect(services.finances.dettes.lister()[0]?.soldeRestantDuCentimes).toBe(15_000)
  })

  it('calcule un financement aux 2 semaines, puis l\'échéance suivante après confirmation', () => {
    const { services } = servicesVides()
    const creation = services.finances.dettes.ajouter({
      nom: 'Téléphone',
      creancier: 'Affirm',
      categorie: 'Financement',
      frequence: 'Bihebdomadaire',
      soldeRestantDuCentimes: 20_000,
      tauxInteretAnnuelPourcent: null,
      paiementMinimumMensuelCentimes: 5_000,
      jourEcheance: 8,
      echeance: '2026-12-08',
      depuisMois: '2026-12',
    })
    expect(creation.ok && creation.valeur.frequence).toBe('Bihebdomadaire')
    if (!creation.ok) return
    expect(services.finances.dettes.prelevements('2026-12', '2026-12-22').map((ligne) => ligne.date)).toEqual([
      '2026-12-08',
      '2026-12-22',
    ])
    expect(services.finances.dettes.prochainsPaiements('2026-12-22')[0]).toMatchObject({
      periode: '2026-12-08',
      dateEcheance: '2026-12-08',
      aConfirmer: true,
    })
    expect(services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-12', 5_000, '2026-12-08').ok).toBe(true)
    expect(services.finances.dettes.prochainsPaiements('2026-12-22')[0]).toMatchObject({
      periode: '2026-12-22',
      dateEcheance: '2026-12-22',
      aConfirmer: true,
    })
    expect(services.finances.dettes.enregistrerRemboursement(creation.valeur.id, '2026-12', 5_000, '2026-12-22').ok).toBe(true)
    expect(services.finances.dettes.prochainsPaiements('2026-12-22')[0]).toMatchObject({
      periode: '2027-01-05',
      dateEcheance: '2027-01-05',
      aConfirmer: false,
    })
    expect(services.finances.dettes.evaluerTension('2026-12').totalRemboursementsMensuels).toBe(10_000)
  })
})
