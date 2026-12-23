import { describe, expect, it } from 'vitest'
import { composerServices, type Services } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'

function servicesVides(): Services {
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
  return composerServices(ports)
}

describe('scénario — mois complet, reconduction et ajustement', () => {
  it('tient la fiche de novembre, reconduit décembre puis ajuste le loyer sans dupliquer', () => {
    const services = servicesVides()
    expect(services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-01', type: 'Paie', libelle: 'Salaire', montantCentimes: 200_000 }).ok).toBe(true)
    expect(services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-03', type: 'Don', libelle: 'Don', montantCentimes: 5_000 }).ok).toBe(true)
    const loyer = services.finances.mouvements.ajouterSortieFixe({ mois: '2026-11', categorie: 'Logement', libelle: 'Loyer', montantCentimes: 80_000 })
    expect(services.finances.mouvements.ajouterSortieFixe({ mois: '2026-11', categorie: 'Communication', libelle: 'Internet', montantCentimes: 3_000 }).ok).toBe(true)
    const pharmacie = services.finances.mouvements.ajouterImprevu({ mois: '2026-11', date: '2026-11-12', categorie: 'Santé', tag: 'Santé', libelle: 'Pharmacie', montantCentimes: 2_000 })
    expect(services.finances.mouvements.ajouterEpargneFixe({ mois: '2026-11', nom: 'Fonds d\'urgence', montantCentimes: 40_000 }).ok).toBe(true)
    expect(loyer.ok && pharmacie.ok).toBe(true)

    const novembre = services.finances.fiche.consulter('2026-11')
    expect(novembre).toMatchObject({
      totalEntrees: 205_000,
      totalSortiesFixes: 83_000,
      totalImprevus: 2_000,
      soldeNetAvantEpargne: 120_000,
      totalEpargnesFixes: 40_000,
      resteDisponible: 80_000,
      alerteDepassementEpargneFixe: false,
    })

    const reconduction = services.finances.mouvements.reconduireSortiesFixes('2026-11', '2026-12')
    expect(reconduction.ok && reconduction.valeur).toHaveLength(2)
    expect(services.finances.mouvements.reconduireSortiesFixes('2026-11', '2026-12').ok && services.finances.mouvements.reconduireSortiesFixes('2026-11', '2026-12')).toMatchObject({ ok: true, valeur: [] })
    expect(services.finances.mouvements.reconduireEpargnesFixes('2026-11', '2026-12').ok).toBe(true)

    if (!loyer.ok) throw new Error('loyer')
    const loyerDecembre = services.finances.mouvements.listerSortiesFixes('2026-12').find((sortie) => sortie.libelle === 'Loyer')
    expect(loyerDecembre).toBeTruthy()
    expect(services.finances.mouvements.modifierSortieFixe({ ...loyerDecembre!, montantCentimes: 81_000 }).ok).toBe(true)
    expect(services.finances.mouvements.ajouterEntree({ mois: '2026-12', date: '2026-12-01', type: 'Paie', libelle: 'Salaire', montantCentimes: 200_000 }).ok).toBe(true)

    expect(services.finances.fiche.consulter('2026-12')).toMatchObject({
      totalEntrees: 200_000,
      totalSortiesFixes: 84_000,
      totalImprevus: 0,
      totalEpargnesFixes: 40_000,
      soldeNetAvantEpargne: 116_000,
      resteDisponible: 76_000,
    })
    expect(services.finances.fiche.consulter('2026-11').totalSortiesFixes).toBe(83_000)

    if (!pharmacie.ok) throw new Error('pharmacie')
    expect(services.finances.mouvements.supprimerImprevu(pharmacie.valeur.id).ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-11').totalImprevus).toBe(0)
    expect(services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-12-01', type: 'Paie', libelle: 'Hors mois', montantCentimes: 100 }).ok).toBe(false)
    const sansLibelle = services.finances.mouvements.ajouterEntree({ mois: '2026-11', date: '2026-11-20', type: 'Don', libelle: '  ', montantCentimes: 2_500 })
    expect(sansLibelle.ok).toBe(true)
    if (!sansLibelle.ok) throw new Error('don')
    expect(sansLibelle.valeur.libelle).toBe('')
    expect(services.finances.fiche.consulter('2026-11').totalEntrees).toBe(207_500)
    const depenseSansLibelle = services.finances.mouvements.ajouterImprevu({
      mois: '2026-11',
      date: '2026-11-21',
      categorie: 'Épicerie',
      tag: 'Épicerie',
      libelle: '  ',
      montantCentimes: 1_800,
    })
    expect(depenseSansLibelle.ok).toBe(true)
    if (!depenseSansLibelle.ok) throw new Error('dépense')
    expect(depenseSansLibelle.valeur.libelle).toBe('')
    expect(services.finances.fiche.consulter('2026-11').lignesImprevus[0]?.libelle).toBe('Épicerie')
  })

  it('garde le montant habituel quand un mois a un rabais, et attend le mois de début', () => {
    const services = servicesVides()
    const loyer = services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-11',
      categorie: 'Logement',
      libelle: 'Loyer',
      montantCentimes: 80_000,
      jourEcheance: 1,
    })
    expect(loyer.ok).toBe(true)
    if (!loyer.ok) throw new Error('loyer')
    expect(services.finances.mouvements.reconduireSortiesFixes('2026-11', '2026-12').ok).toBe(true)
    const loyerDecembre = services.finances.mouvements.listerSortiesFixes('2026-12').find((sortie) => sortie.libelle === 'Loyer')
    expect(loyerDecembre).toBeTruthy()
    expect(services.finances.mouvements.modifierSortieFixe({ ...loyerDecembre!, montantCentimes: 70_000 }).ok).toBe(true)
    expect(services.finances.fiche.consulter('2026-12').totalSortiesFixes).toBe(70_000)
    expect(services.finances.mouvements.listerSortiesFixes('2026-12')[0]?.montantHabituelCentimes).toBe(80_000)
    const janvier = services.finances.mouvements.reconduireSortiesFixes('2026-12', '2027-01')
    expect(janvier.ok && janvier.valeur[0]).toMatchObject({ montantCentimes: 80_000, montantHabituelCentimes: 80_000, mois: '2027-01' })
    expect(services.finances.fiche.consulter('2026-11').totalSortiesFixes).toBe(80_000)
    expect(services.finances.fiche.consulter('2026-12').totalSortiesFixes).toBe(70_000)
    expect(services.finances.fiche.consulter('2027-01').totalSortiesFixes).toBe(80_000)

    const internet = services.finances.mouvements.ajouterSortieFixe({
      mois: '2026-12',
      categorie: 'Communication',
      libelle: 'Internet',
      montantCentimes: 4_000,
      depuisMois: '2027-01',
      jourEcheance: 17,
    })
    expect(internet.ok && internet.valeur.mois).toBe('2027-01')
    expect(services.finances.mouvements.listerSortiesFixes('2026-12').some((sortie) => sortie.libelle === 'Internet')).toBe(false)
    expect(services.finances.fiche.consulter('2026-12').totalSortiesFixes).toBe(70_000)
    expect(services.finances.mouvements.listerSortiesFixes('2027-01').some((sortie) => sortie.libelle === 'Internet')).toBe(true)
    expect(services.finances.fiche.consulter('2027-01').totalSortiesFixes).toBe(84_000)
  })
})

describe('scénario — semaine', () => {
  it('enregistre des créneaux, signale le chevauchement et totalise les heures', () => {
    const services = servicesVides()
    expect(services.temps.ajouter({ libelle: 'Cours', type: 'Études', semaine: '2026-W50', jour: 'Lundi', debutMinutes: 540, finMinutes: 720, realiseMinutes: 180 }).ok).toBe(true)
    expect(services.temps.ajouter({ libelle: 'Astreinte', type: 'Travail', semaine: '2026-W50', jour: 'Lundi', debutMinutes: 660, finMinutes: 780, realiseMinutes: 120 }).ok).toBe(true)
    const suite = services.temps.ajouter({ libelle: 'Suite', type: 'Travail', semaine: '2026-W50', jour: 'Lundi', debutMinutes: 780, finMinutes: 840, realiseMinutes: 60 })
    expect(suite.ok).toBe(true)

    const semaine = services.temps.consulterSemaine('2026-W50')
    expect(semaine.evenements).toEqual(['ChevauchementDétecté'])
    expect(semaine.chevauchements).toHaveLength(1)
    expect(semaine.repartition.totalPrevuesMinutes).toBe(360)
    expect(semaine.repartition.totalRealiseesMinutes).toBe(360)

    if (!suite.ok) throw new Error('suite')
    expect(services.temps.modifier({ ...suite.valeur, realiseMinutes: 30 }).ok).toBe(true)
    expect(services.temps.consulterSemaine('2026-W50').repartition.ecartMinutes).toBe(-30)
    expect(services.temps.supprimer(suite.valeur.id).ok).toBe(true)
    expect(services.temps.consulterSemaine('2026-W50').creneaux).toHaveLength(2)
  })
})
