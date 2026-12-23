import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { etablirPrelevements, libelleDateCourte } from '../../src/domaine/dettes/prelevement'
import { groupeBilanDette } from '../../src/domaine/bilan/bilan'
import type { Dette } from '../../src/domaine/dettes/dette'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'

function portsVides(): Ports {
  return {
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
}

function dette(partiel: Partial<Dette> = {}): Dette {
  return {
    id: 'd1',
    nom: 'Affirm',
    creancier: 'Affirm',
    categorie: 'Carte de crédit',
    soldeRestantDuCentimes: 20_000,
    tauxInteretAnnuelPourcent: null,
    paiementMinimumMensuelCentimes: 5_000,
    jourEcheance: 22,
    depuisMois: '2026-12',
    statut: 'En cours',
    modePaiement: 'Crédit',
    ...partiel,
  }
}

describe('prélèvements mensuels', () => {
  it('classe à venir, aujourd\'hui et en retard, et masque une dette soldée', () => {
    const lignes = etablirPrelevements(
      [
        dette({ id: 'a', jourEcheance: 28 }),
        dette({ id: 'b', jourEcheance: 22 }),
        dette({ id: 'c', jourEcheance: 10 }),
        dette({ id: 'd', statut: 'Soldée', soldeRestantDuCentimes: 0 }),
      ],
      '2026-12',
      '2026-12-22',
      () => 0,
    )
    expect(lignes.map((ligne) => [ligne.detteId, ligne.statut])).toEqual([
      ['c', 'En retard'],
      ['b', 'Aujourd\'hui'],
      ['a', 'À venir'],
    ])
    expect(libelleDateCourte('2026-01-22')).toBe('22 janv.')
  })

  it('ramène le 31 au dernier jour de février', () => {
    const [ligne] = etablirPrelevements([dette({ jourEcheance: 31, depuisMois: '2026-02' })], '2026-02', '2026-02-01', () => 0)
    expect(ligne.date).toBe('2026-02-28')
  })

  it('laisse le prélèvement sans date lorsque l\'échéance n\'est pas indiquée', () => {
    const [ligne] = etablirPrelevements([dette({ jourEcheance: null, nom: '' })], '2026-12', '2026-12-22', () => 0)
    expect(ligne).toMatchObject({ date: null, statut: 'Date à préciser' })
  })

  it('n\'affiche pas en décembre une échéance fixée au 11 janvier suivant', () => {
    const lignes = etablirPrelevements(
      [dette({ jourEcheance: 11, echeance: '2027-01-11', depuisMois: '2026-12' })],
      '2026-12',
      '2026-12-22',
      () => 0,
    )
    expect(lignes).toEqual([])
  })

  it('affiche les deux échéances d\'un financement aux 2 semaines dans le même mois', () => {
    const lignes = etablirPrelevements(
      [dette({
        categorie: 'Financement',
        frequence: 'Bihebdomadaire',
        jourEcheance: 8,
        echeance: '2026-12-08',
      })],
      '2026-12',
      '2026-12-22',
      (_id, periode) => (periode === '2026-12-08' ? 5_000 : 0),
    )
    expect(lignes.map((ligne) => [ligne.date, ligne.periode, ligne.statut])).toEqual([
      ['2026-12-08', '2026-12-08', 'Payé'],
      ['2026-12-22', '2026-12-22', 'Aujourd\'hui'],
    ])
  })
})

describe('reste du mois précédent', () => {
  it('ne transfère rien tant qu\'aucun choix n\'est fait, puis applique le choix une seule fois', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-01', type: 'Paie', libelle: 'Paie', montantCentimes: 100_000 })
    services.finances.mouvements.ajouterSortieFixe({ mois: '2026-11', categorie: 'Logement', libelle: 'Logement', montantCentimes: 40_000 })

    const proposition = services.finances.restePrecedent.consulter('2026-12')
    expect(proposition).toEqual({ moisPrecedent: '2026-11', montantCentimes: 60_000 })
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(0)

    expect(services.finances.restePrecedent.decider('2026-12', 'budget').ok).toBe(true)
    const fiche = services.finances.fiche.consulter('2026-12')
    expect(fiche.totalEntrees).toBe(60_000)
    expect(services.finances.mouvements.listerEntrees('2026-12')[0]?.libelle).toBe('Reste du mois précédent')
    expect(services.finances.restePrecedent.consulter('2026-12')).toBeNull()
    expect(services.finances.restePrecedent.decider('2026-12', 'epargne').ok).toBe(false)
  })

  it('met le reste à l\'épargne sans réduire le reste disponible du mois', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-02', type: 'Paie', libelle: 'Paie', montantCentimes: 50_000 })
    expect(services.finances.restePrecedent.decider('2026-12', 'epargne').ok).toBe(true)
    const fiche = services.finances.fiche.consulter('2026-12')
    expect(fiche.totalEntrees).toBe(50_000)
    expect(fiche.totalEpargnesFixes).toBe(50_000)
    expect(fiche.resteDisponible).toBe(0)
  })

  it('reporte sans créer d\'entrée', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-02', type: 'Paie', libelle: 'Paie', montantCentimes: 20_000 })
    expect(services.finances.restePrecedent.decider('2026-12', 'reporte').ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(0)
    expect(services.finances.restePrecedent.consulter('2026-12')).toBeNull()
  })

  it('repropose le reste ajouté après une première reconduction', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Michele',
      montantCentimes: 55_868,
    })
    expect(services.finances.restePrecedent.decider('2026-12', 'budget').ok).toBe(true)
    services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Wilson',
      montantCentimes: 41_886,
    })
    expect(services.finances.restePrecedent.consulter('2026-12')).toEqual({
      moisPrecedent: '2026-11',
      montantCentimes: 41_886,
    })
    expect(services.finances.restePrecedent.decider('2026-12', 'budget').ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(97_754)
    expect(services.finances.restePrecedent.consulter('2026-12')).toBeNull()
  })

  it('reprend aussi un reste plus ancien qui n\'a pas été reconduit', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Michele',
      montantCentimes: 55_868,
    })
    expect(services.finances.restePrecedent.decider('2026-12', 'budget').ok).toBe(true)
    services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Wilson',
      montantCentimes: 41_886,
    })
    expect(services.finances.restePrecedent.consulter('2027-12')).toEqual({
      moisPrecedent: '2027-11',
      montantCentimes: 97_754,
    })
  })
})

describe('groupes du bilan des dettes', () => {
  it('range scolarité, prêts personnels et le reste', () => {
    expect(groupeBilanDette('Prêt étudiant / scolarité')).toBe('Scolarité & prêts étudiants')
    expect(groupeBilanDette('Prêt personnel')).toBe('Prêts personnels')
    expect(groupeBilanDette('Carte de crédit')).toBe('Cartes de crédit & divers')
    expect(groupeBilanDette('Affirm')).toBe('Financement & paiements fractionnés')
    expect(groupeBilanDette('Financement')).toBe('Financement & paiements fractionnés')
    expect(groupeBilanDette('urgent')).toBe('Cartes de crédit & divers')
  })
})
