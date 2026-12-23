import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { etablirEcheancesSorties } from '../../src/domaine/finances/echeanceSortie'
import type { SortieFixe } from '../../src/domaine/finances/mouvements'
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

function sortie(partiel: Partial<SortieFixe> = {}): SortieFixe {
  return {
    id: 's1',
    mois: '2026-12',
    categorie: 'Logement',
    libelle: 'Loyer',
    montantCentimes: 30_000,
    jourEcheance: 1,
    payee: false,
    ...partiel,
  }
}

describe('échéances des sorties fixes', () => {
  it('classe à venir, aujourd\'hui, en retard et payé, et ramène le 31 février au dernier jour', () => {
    const lignes = etablirEcheancesSorties(
      [
        sortie({ id: 'a', jourEcheance: 28, libelle: 'Loyer' }),
        sortie({ id: 'b', jourEcheance: 22, libelle: 'Internet' }),
        sortie({ id: 'c', jourEcheance: 10, libelle: 'Assurance' }),
        sortie({ id: 'd', jourEcheance: 5, libelle: 'Payée', payee: true }),
        sortie({ id: 'e', mois: '2026-02', jourEcheance: 31, libelle: 'Fin février' }),
      ],
      '2026-12',
      '2026-12-22',
    )
    expect(lignes.map((ligne) => [ligne.libelle, ligne.statut])).toEqual([
      ['Payée', 'Payé'],
      ['Assurance', 'En retard'],
      ['Internet', 'Aujourd\'hui'],
      ['Loyer', 'À venir'],
    ])
    expect(etablirEcheancesSorties([sortie({ mois: '2026-02', jourEcheance: 31 })], '2026-02', '2026-02-10')[0]?.date).toBe('2026-02-28')
  })

  it('laisse une ancienne sortie sans jour dans le budget, sans inventer de date', () => {
    const services = composerServices(portsVides())
    expect(services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-12',
      categorie: 'Logement',
      libelle: 'Loyer',
      montantCentimes: 30_000,
    }).ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-12').totalSortiesFixes).toBe(30_000)
    expect(services.finances.mouvements.echeancesSorties('2026-12', '2026-12-22')[0]?.statut).toBe('Date à préciser')
  })

  it('confirme le paiement sans toucher aux entrées, et peut ajuster le montant', () => {
    const services = composerServices(portsVides())
    expect(services.finances.mouvements.ajouterEntree({
      mois: '2026-12',
      date: '2026-12-09',
      type: 'Paie',
      libelle: 'Paie',
      montantCentimes: 55_800,
    }).ok).toBe(true)
    const ajout = services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-12',
      categorie: 'Logement',
      libelle: 'Loyer',
      montantCentimes: 30_000,
      jourEcheance: 1,
    })
    expect(ajout.ok).toBe(true)
    if (!ajout.ok) throw new Error('ajout')
    const confirme = services.finances.mouvements.confirmerSortiePayee(ajout.valeur.id, 31_000)
    expect(confirme.ok).toBe(true)
    expect(services.finances.mouvements.listerEntrees('2026-12')[0]?.montantCentimes).toBe(55_800)
    expect(services.finances.fiche.consulter('2026-12')).toMatchObject({
      totalEntrees: 55_800,
      totalSortiesFixes: 31_000,
      resteDisponible: 24_800,
    })
    expect(services.finances.mouvements.echeancesSorties('2026-12', '2026-12-22')[0]?.statut).toBe('Payé')
  })

  it('propose de reprendre le mois précédent, puis copie le jour sans marquer le paiement', () => {
    const services = composerServices(portsVides())
    const ajout = services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-11',
      categorie: 'Logement',
      libelle: 'Loyer',
      montantCentimes: 30_000,
      jourEcheance: 1,
    })
    expect(ajout.ok).toBe(true)
    if (!ajout.ok) throw new Error('ajout')
    expect(services.finances.mouvements.confirmerSortiePayee(ajout.valeur.id).ok).toBe(true)
    expect(services.finances.mouvements.sortiesAReprendre('2026-12')).toHaveLength(1)
    const reprise = services.finances.mouvements.reconduireSortiesFixes('2026-11', '2026-12')
    expect(reprise.ok && reprise.valeur[0]).toMatchObject({ jourEcheance: 1, payee: false, mois: '2026-12' })
    expect(services.finances.mouvements.sortiesAReprendre('2026-12')).toHaveLength(0)
    expect(services.finances.mouvements.sortiesNonConfirmees('2026-11')).toHaveLength(0)
  })

  it('ignore une sortie avant son mois de début, et reconduit le montant habituel après un rabais', () => {
    const services = composerServices(portsVides())
    const ajout = services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-12',
      categorie: 'Logement',
      libelle: 'Loyer',
      montantCentimes: 95_000,
      depuisMois: '2027-01',
      jourEcheance: 1,
    })
    expect(ajout.ok).toBe(true)
    if (!ajout.ok) throw new Error('ajout')
    expect(ajout.valeur.mois).toBe('2027-01')
    expect(services.finances.mouvements.echeancesSorties('2026-12', '2026-12-22')).toHaveLength(0)
    expect(services.finances.fiche.consulter('2026-12').totalSortiesFixes).toBe(0)
    expect(services.finances.mouvements.echeancesSorties('2027-01', '2027-01-01')).toHaveLength(1)

    expect(services.finances.mouvements.modifierSortieFixe({
      ...ajout.valeur,
      mois: '2027-01',
      montantCentimes: 90_000,
    }).ok).toBe(true)
    expect(services.finances.mouvements.confirmerSortiePayee(ajout.valeur.id, 88_000).ok).toBe(true)
    const payee = services.finances.mouvements.listerSortiesFixes('2027-01')[0]
    expect(payee).toMatchObject({ montantCentimes: 88_000, montantHabituelCentimes: 95_000, payee: true })
    const fevrier = services.finances.mouvements.reconduireSortiesFixes('2027-01', '2027-02')
    expect(fevrier.ok && fevrier.valeur[0]).toMatchObject({ montantCentimes: 95_000, payee: false })
  })
})
