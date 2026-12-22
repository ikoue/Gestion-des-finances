import { describe, expect, it } from 'vitest'
import { etablirFicheMensuelle, EVENEMENT_ALERTE_EPARGNE } from '../../src/domaine/finances/ficheMensuelle'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../../src/domaine/finances/mouvements'
import { versFicheMensuelleDTO } from '../../src/application/dto/modelesLecture'

function entree(id: string, type: Entree['type'], montant: number, mois = '2026-12'): Entree {
  return { id, mois, date: `${mois}-01`, type, libelle: id, montantCentimes: montant }
}

function sortie(id: string, montant: number, mois = '2026-12'): SortieFixe {
  return { id, mois, categorie: 'Logement', libelle: id, montantCentimes: montant }
}

function imprevu(id: string, montant: number): DepenseImprevue {
  return { id, mois: '2026-12', date: '2026-12-04', categorie: 'Santé', tag: 'Santé', libelle: id, montantCentimes: montant }
}

function epargne(id: string, montant: number): EpargneFixe {
  return { id, mois: '2026-12', nom: id, montantCentimes: montant }
}

describe('FicheMensuelle', () => {
  it('applique les formules et regroupe les entrées par type', () => {
    const fiche = etablirFicheMensuelle(
      '2026-12',
      [entree('salaire', 'Paie', 200_000), entree('don', 'Don', 5_000), entree('autre-mois', 'Paie', 9_999, '2026-11')],
      [sortie('loyer', 80_000), sortie('autre-mois', 1, '2026-11'), { ...sortie('plus-tard', 50_000), depuisMois: '2027-01' }],
      [imprevu('pharmacie', 2_000)],
      [epargne('urgence', 40_000)],
    )

    expect(fiche.totalEntrees).toBe(205_000)
    expect(fiche.totalSortiesFixes).toBe(80_000)
    expect(fiche.totalImprevus).toBe(2_000)
    expect(fiche.soldeNetAvantEpargne).toBe(123_000)
    expect(fiche.totalEpargnesFixes).toBe(40_000)
    expect(fiche.resteDisponible).toBe(83_000)
    expect(fiche.alerteDepassementEpargneFixe).toBe(false)
    expect(fiche.entreesParType.map((groupe) => groupe.type)).toEqual(['Paie', 'Don'])
  })

  it('alerte seulement lorsque l\'épargne fixe dépasse strictement le solde net', () => {
    const depasse = etablirFicheMensuelle('2026-12', [entree('paie', 'Paie', 100_000)], [sortie('loyer', 40_000)], [imprevu('cas', 10_000)], [epargne('plan', 60_000)])
    expect(depasse.soldeNetAvantEpargne).toBe(50_000)
    expect(depasse.resteDisponible).toBe(-10_000)
    expect(depasse.alerteDepassementEpargneFixe).toBe(true)
    expect(depasse.ecartDepassementEpargne).toBe(10_000)

    const egal = etablirFicheMensuelle('2026-12', [entree('paie', 'Paie', 100_000)], [sortie('loyer', 40_000)], [imprevu('cas', 10_000)], [epargne('plan', 50_000)])
    expect(egal.alerteDepassementEpargneFixe).toBe(false)
    expect(egal.resteDisponible).toBe(0)

    const dto = versFicheMensuelleDTO(depasse)
    expect(dto.evenement).toBe(EVENEMENT_ALERTE_EPARGNE)
    expect(dto.messageAlerte).toContain('100,00')
  })

  it('reste à zéro quand le mois est vide, sans alerte', () => {
    const vide = etablirFicheMensuelle('2026-12', [], [], [], [])
    expect(vide.resteDisponible).toBe(0)
    expect(vide.alerteDepassementEpargneFixe).toBe(false)
    expect(versFicheMensuelleDTO(vide).messageAlerte).toBeNull()
  })
})
