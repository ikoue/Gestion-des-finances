import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { etablirComparaisonMois, messageSuiviObjectifMensuel, partMensuelleObjectif, periodeObjectif } from '../../src/domaine/objectifs/objectifMensuel'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'
import { ouvrirStockageUtilisateur } from '../../src/infrastructure/navigateur/stockageLocal'

function portsVides(): Ports {
  return {
    creneaux: new ReferentielMemoire(),
    entrees: new ReferentielMemoire(),
    sortiesFixes: new ReferentielMemoire(),
    depensesImprevues: new ReferentielMemoire(),
    epargnesFixes: new ReferentielMemoire(),
    objectifs: new ReferentielMemoire(),
    objectifsMensuels: new ReferentielMemoire(),
    dettes: new ReferentielMemoire(),
    remboursements: new ReferentielMemoire(),
    decisionsReste: new ReferentielMemoire(),
    rythmesPaie: new ReferentielMemoire(),
    soldeDepart: new ReferentielMemoire(),
  }
}

describe('objectifs mensuels et comparaison prévu / réel', () => {
  it('suit le budget d\'épicerie après chaque dépense', () => {
    const objectif = {
      id: 'epicerie',
      nom: 'Épicerie',
      type: 'Budget' as const,
      montantCentimes: 40_000,
      suivi: 'Épicerie',
    }
    expect(messageSuiviObjectifMensuel(objectif, 31_200)).toContain('Il reste')
    expect(messageSuiviObjectifMensuel(objectif, 40_000)).toBe('Budget Épicerie atteint.')
    expect(messageSuiviObjectifMensuel(objectif, 42_700)).toContain('dépassé')
  })

  it('compare les sorties fixes, les objectifs du mois et les autres dépenses', () => {
    const comparaison = etablirComparaisonMois(
      '2026-12',
      [{
        id: 'loyer',
        mois: '2026-12',
        categorie: 'Logement',
        libelle: 'Logement',
        montantCentimes: 88_200,
        montantHabituelCentimes: 95_000,
      }],
      [
        { id: 'courses', mois: '2026-12', date: '2026-12-10', categorie: 'Épicerie', tag: 'Épicerie', libelle: 'IGA', montantCentimes: 31_200 },
        { id: 'famille', mois: '2026-12', date: '2026-12-12', categorie: 'Famille', tag: 'Famille', libelle: 'Envoi famille', montantCentimes: 20_000 },
        { id: 'taxi', mois: '2026-12', date: '2026-12-14', categorie: 'Loisirs', tag: 'Loisirs', libelle: 'Taxi', montantCentimes: 4_000 },
      ],
      [
        { id: 'obj-epicerie', nom: 'Épicerie', type: 'Budget', montantCentimes: 40_000, suivi: 'Épicerie' },
        { id: 'obj-famille', nom: 'Famille', type: 'Montant du mois', montantCentimes: 20_000, suivi: 'Famille' },
      ],
      '2027-01-02',
    )

    expect(comparaison.totalPrevuCentimes).toBe(95_000 + 40_000 + 20_000)
    expect(comparaison.totalReelCentimes).toBe(88_200 + 31_200 + 20_000 + 4_000)
    expect(comparaison.ecartCentimes).toBe(comparaison.totalReelCentimes - comparaison.totalPrevuCentimes)
    expect(comparaison.message).toContain('À la fin du mois')
    expect(comparaison.lignes.find((ligne) => ligne.id === 'obj-epicerie')?.reelCentimes).toBe(31_200)
    expect(comparaison.lignes.find((ligne) => ligne.id === 'autres-depenses')?.reelCentimes).toBe(4_000)
  })

  it('lie un budget d\'épicerie à toutes les dépenses de type Épicerie', () => {
    const comparaison = etablirComparaisonMois(
      '2026-12',
      [],
      [
        { id: 'iga', mois: '2026-12', date: '2026-12-04', categorie: 'Épicerie', tag: 'Épicerie', libelle: 'IGA', montantCentimes: 18_000 },
        { id: 'metro', mois: '2026-12', date: '2026-12-11', categorie: 'Épicerie', tag: 'Épicerie', libelle: 'Metro', montantCentimes: 14_500 },
        { id: 'faux', mois: '2026-12', date: '2026-12-12', categorie: 'Autre', tag: 'Autre', libelle: 'Épicerie', montantCentimes: 9_000 },
      ],
      [{ id: 'obj-epicerie', nom: 'Courses', type: 'Budget', montantCentimes: 40_000, suivi: 'Épicerie' }],
      '2026-12-23',
    )
    expect(comparaison.lignes.find((ligne) => ligne.id === 'obj-epicerie')?.reelCentimes).toBe(32_500)
    expect(comparaison.lignes.find((ligne) => ligne.id === 'autres-depenses')?.reelCentimes).toBe(9_000)
    expect(comparaison.lignes.find((ligne) => ligne.id === 'obj-epicerie')?.detail).toContain('Lié aux dépenses Épicerie')
  })

  it('ne compte pas deux fois un objectif déjà porté par une sortie fixe', () => {
    const comparaison = etablirComparaisonMois(
      '2026-12',
      [{
        id: 'don-famille',
        mois: '2026-12',
        categorie: 'Famille',
        libelle: 'Famille',
        montantCentimes: 20_000,
        montantHabituelCentimes: 20_000,
      }],
      [],
      [{ id: 'obj-famille', nom: 'Famille', type: 'Montant du mois', montantCentimes: 20_000, suivi: 'Famille' }],
      '2026-12-23',
    )
    expect(comparaison.totalPrevuCentimes).toBe(20_000)
    expect(comparaison.totalReelCentimes).toBe(20_000)
    expect(comparaison.message).toContain('exactement ce qui était prévu')
  })

  it('enregistre un objectif du mois et relit un ancien document sans ce champ', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    const cree = services.finances.objectifsMensuels.ajouter({
      nom: 'Épicerie',
      type: 'Budget',
      montantCentimes: 40_000,
      suivi: 'Épicerie',
      depuisMois: '2026-12',
    })
    expect(cree.ok).toBe(true)
    services.finances.mouvements.ajouterImprevu({
      mois: '2026-12',
      date: '2026-12-08',
      categorie: 'Épicerie',
      tag: 'Épicerie',
      libelle: 'Metro',
      montantCentimes: 12_500,
    })
    expect(services.finances.objectifsMensuels.lister('2026-12')[0]?.reelCentimes).toBe(12_500)
    expect(services.finances.objectifsMensuels.lister('2026-12')[0]?.depensesLiees.map((depense) => depense.libelle)).toEqual(['Metro'])
    expect(services.finances.objectifsMensuels.messageApresDepense('2026-12', 'Épicerie')).toContain('Il reste')
    expect(services.finances.objectifsMensuels.messageApresDepense('2026-12', 'Autre')).toBeNull()

    const sansNom = services.finances.objectifsMensuels.ajouter({
      nom: '  ',
      type: 'Budget',
      montantCentimes: 40_000,
      suivi: 'Épicerie',
      depuisMois: '2026-12',
      dureeMois: 1,
    })
    expect(sansNom.ok).toBe(true)
    if (sansNom.ok) expect(sansNom.valeur.nom).toBe('')
    expect(services.finances.objectifsMensuels.lister('2026-12').some((objectif) => objectif.nom === '' && objectif.suivi === 'Épicerie')).toBe(true)
    expect(services.finances.objectifsMensuels.messageApresDepense('2026-12', 'Épicerie')).toContain('Épicerie')

    const stockage = {
      donnees: new Map<string, string>([['nkaplan.finances.v1.compte', JSON.stringify({ entrees: [], dettes: [] })]]),
      get length() { return this.donnees.size },
      clear() { this.donnees.clear() },
      getItem(cle: string) { return this.donnees.get(cle) ?? null },
      key(index: number) { return [...this.donnees.keys()][index] ?? null },
      removeItem(cle: string) { this.donnees.delete(cle) },
      setItem(cle: string, valeur: string) { this.donnees.set(cle, valeur) },
    }
    expect(ouvrirStockageUtilisateur('compte', stockage).ports.objectifsMensuels.lister()).toEqual([])
  })

  it('suit un budget d\'épicerie sur la durée choisie, puis recommence', () => {
    const objectif = {
      id: 'obj-epicerie',
      nom: 'Épicerie',
      type: 'Budget' as const,
      montantCentimes: 120_000,
      suivi: 'Épicerie',
      depuisMois: '2026-12',
      dureeMois: 3,
    }
    expect(periodeObjectif(objectif, '2026-12')).toEqual({ debut: '2026-12', fin: '2027-02' })
    expect(periodeObjectif(objectif, '2027-01')).toEqual({ debut: '2026-12', fin: '2027-02' })
    expect(periodeObjectif(objectif, '2027-03')).toEqual({ debut: '2027-03', fin: '2027-05' })
    expect(partMensuelleObjectif(objectif, '2026-12')).toBe(40_000)

    const ports = portsVides()
    const services = composerServices(ports)
    expect(services.finances.objectifsMensuels.ajouter(objectif).ok).toBe(true)
    services.finances.mouvements.ajouterImprevu({
      mois: '2026-12',
      date: '2026-12-08',
      categorie: 'Épicerie',
      tag: 'Épicerie',
      libelle: 'Metro',
      montantCentimes: 30_000,
    })
    services.finances.mouvements.ajouterImprevu({
      mois: '2027-01',
      date: '2027-01-10',
      categorie: 'Épicerie',
      tag: 'Épicerie',
      libelle: 'IGA',
      montantCentimes: 45_000,
    })
    const suiviJanvier = services.finances.objectifsMensuels.lister('2027-01')[0]
    expect(suiviJanvier?.reelCentimes).toBe(75_000)
    expect(suiviJanvier?.depensesLiees.map((depense) => depense.libelle)).toEqual(['IGA', 'Metro'])
    expect(suiviJanvier?.periode).toEqual({ debut: '2026-12', fin: '2027-02' })
    expect(services.finances.objectifsMensuels.lister('2027-03')[0]?.reelCentimes).toBe(0)

    const comparaison = services.finances.objectifsMensuels.comparer('2027-01', '2027-01-15')
    expect(comparaison.lignes.find((ligne) => ligne.libelle === 'Épicerie')?.prevuCentimes).toBe(40_000)
    expect(comparaison.lignes.find((ligne) => ligne.libelle === 'Épicerie')?.reelCentimes).toBe(45_000)
  })
})
