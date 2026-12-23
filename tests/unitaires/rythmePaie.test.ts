import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { dateSurRythmePaie, datesPaieDuMois, prochainesPaiesDirectes } from '../../src/domaine/finances/rythmePaie'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'
import { financesDeVide, lireFinancesPourTest } from './aideStockagePaie'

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

describe('rythme de paie', () => {
  it('calcule les dates tous les 14 jours à partir de la paie saisie', () => {
    expect(datesPaieDuMois('2026-12-09', '2026-12')).toEqual(['2026-12-09', '2026-12-23'])
    expect(datesPaieDuMois('2026-12-09', '2027-01')).toEqual(['2027-01-06', '2027-01-20'])
    expect(datesPaieDuMois('2026-12-23', '2026-12')).toEqual(['2026-12-23'])
    expect(datesPaieDuMois('2026-11-27', '2026-11')).toEqual(['2026-11-27'])
    expect(datesPaieDuMois('2026-11-27', '2026-12')).toEqual(['2026-12-11', '2026-12-25'])
    expect(dateSurRythmePaie('2026-11-27', '2026-12-11')).toBe(true)
    expect(dateSurRythmePaie('2026-11-01', '2026-11-27')).toBe(false)
  })

  it('n\'ajoute pas les paies prévues au total des entrées', () => {
    const services = composerServices(portsVides())
    expect(services.finances.mouvements.ajouterEntree({
      mois: '2026-12',
      date: '2026-12-09',
      type: 'Paie',
      libelle: 'Paie',
      montantCentimes: 55_800,
    }).ok).toBe(true)
    expect(services.finances.paie.definirRythme({ libelle: 'Paie', dateDepart: '2026-12-09', dernierMontantCentimes: 55_800 }).ok).toBe(true)
    const prevues = services.finances.paie.paiesPrevues('2026-12', '2026-12-22')
    expect(prevues.map((paie) => [paie.datePrevue, paie.statut, paie.montantRecuCentimes])).toEqual([
      ['2026-12-09', 'Reçue', 55_800],
      ['2026-12-23', 'À venir', null],
    ])
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(55_800)
  })

  it('ouvre le cycle des deux semaines suivantes à partir d\'une paie déjà saisie', () => {
    const services = composerServices(portsVides())
    expect(services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Michele',
      montantCentimes: 55_868,
    }).ok).toBe(true)
    expect(services.finances.paie.rythme()?.dateDepart).toBe('2026-11-27')
    expect(services.finances.paie.paiesPrevues('2026-11', '2026-12-22').map((paie) => [paie.datePrevue, paie.statut])).toEqual([
      ['2026-11-27', 'Reçue'],
    ])
    expect(services.finances.paie.paiesPrevues('2026-12', '2026-12-22').map((paie) => [paie.datePrevue, paie.statut, paie.montantRecuCentimes])).toEqual([
      ['2026-12-11', 'En retard', null],
      ['2026-12-25', 'À venir', null],
    ])
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(0)
  })

  it('recalcule les paies prévues quand la date d\'une paie est corrigée', () => {
    const services = composerServices(portsVides())
    const ajout = services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-01',
      type: 'Paie',
      libelle: 'The Home Depot-Wilson',
      montantCentimes: 41_886,
    })
    expect(ajout.ok).toBe(true)
    if (!ajout.ok) throw new Error('ajout')
    expect(services.finances.paie.rythme()?.dateDepart).toBe('2026-11-01')
    expect(services.finances.mouvements.modifierEntree({
      ...ajout.valeur,
      date: '2026-11-27',
    }).ok).toBe(true)
    expect(services.finances.paie.rythme()?.dateDepart).toBe('2026-11-27')
    expect(services.finances.paie.paiesPrevues('2026-11', '2026-12-22').map((paie) => [paie.datePrevue, paie.statut])).toEqual([
      ['2026-11-27', 'Reçue'],
    ])
    expect(services.finances.paie.paiesPrevues('2026-12', '2026-12-22').map((paie) => paie.datePrevue)).toEqual([
      '2026-12-11',
      '2026-12-25',
    ])
    const suivante = services.finances.paie.rythme()
    expect(suivante).not.toBeNull()
    if (!suivante) throw new Error('rythme')
    expect(services.finances.paie.confirmerPaie({
      rythmeId: suivante.id,
      datePrevue: '2026-12-11',
      dateRecue: '2026-12-11',
      montantCentimes: 48_953,
    }).ok).toBe(true)
    expect(services.finances.mouvements.modifierEntree({
      ...ajout.valeur,
      date: '2026-11-28',
    }).ok).toBe(true)
    expect(services.finances.paie.rythme()?.dateDepart).toBe('2026-11-28')
    expect(services.finances.paie.paiesPrevues('2026-12', '2026-12-22').map((paie) => paie.datePrevue)).toEqual([
      '2026-12-12',
      '2026-12-26',
    ])
  })

  it('suit séparément deux paies qui tombent le même jour', () => {
    const services = composerServices(portsVides())
    expect(services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Michele',
      montantCentimes: 55_868,
    }).ok).toBe(true)
    expect(services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-27',
      type: 'Paie',
      libelle: 'The Home Depot-Wilson',
      montantCentimes: 41_886,
    }).ok).toBe(true)
    const michele = services.finances.paie.rythmes().find((rythme) => rythme.libelle === 'The Home Depot-Michele')
    expect(michele).toBeDefined()
    if (!michele) throw new Error('rythme Michele')
    expect(services.finances.paie.confirmerPaie({
      rythmeId: michele.id,
      datePrevue: '2026-12-11',
      dateRecue: '2026-12-11',
      montantCentimes: 48_953,
    }).ok).toBe(true)
    expect(services.finances.paie.paiesPrevues('2026-12', '2026-12-22').map((paie) => [paie.libelle, paie.datePrevue, paie.statut, paie.montantRecuCentimes])).toEqual([
      ['The Home Depot-Michele', '2026-12-11', 'Reçue', 48_953],
      ['The Home Depot-Wilson', '2026-12-11', 'En retard', null],
      ['The Home Depot-Michele', '2026-12-25', 'À venir', null],
      ['The Home Depot-Wilson', '2026-12-25', 'À venir', null],
    ])
    expect(prochainesPaiesDirectes(services.finances.paie.paiesPrevues('2026-12', '2026-12-22')).map((paie) => [paie.libelle, paie.datePrevue, paie.statut])).toEqual([
      ['The Home Depot-Wilson', '2026-12-11', 'En retard'],
      ['The Home Depot-Michele', '2026-12-25', 'À venir'],
    ])
  })

  it('enregistre le montant réel à la confirmation, même s\'il diffère du précédent', () => {
    const services = composerServices(portsVides())
    const rythme = services.finances.paie.definirRythme({ libelle: 'Paie', dateDepart: '2026-12-09', dernierMontantCentimes: 55_800 })
    expect(rythme.ok).toBe(true)
    if (!rythme.ok) throw new Error('rythme')
    const confirmee = services.finances.paie.confirmerPaie({
      rythmeId: rythme.valeur.id,
      datePrevue: '2026-12-23',
      dateRecue: '2026-12-23',
      montantCentimes: 61_200,
    })
    expect(confirmee.ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-12').totalEntrees).toBe(61_200)
    expect(services.finances.paie.rythme()?.dernierMontantCentimes).toBe(61_200)
    expect(services.finances.paie.confirmerPaie({
      rythmeId: rythme.valeur.id,
      datePrevue: '2026-12-23',
      dateRecue: '2026-12-23',
      montantCentimes: 61_200,
    }).ok).toBe(false)
  })
})

describe('stockage du rythme', () => {
  it('relit un ancien document sans rythme de paie', () => {
    expect(lireFinancesPourTest({ entrees: [], dettes: [] }).rythmesPaie).toEqual([])
    expect(financesDeVide()).toEqual([])
  })
})
