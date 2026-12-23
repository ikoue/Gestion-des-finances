import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { LIBELLE_SOLDE_DEPART } from '../../src/domaine/finances/soldeDepart'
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

describe('solde de départ', () => {
  it('demande le montant tant qu\'il n\'a pas été répondu', () => {
    const services = composerServices(portsVides())
    expect(services.finances.soldeDepart.consulter('2026-12')).toEqual({ mois: '2026-12' })
  })

  it('ajoute le montant déjà disponible au premier mois suivi', () => {
    const ports = portsVides()
    const services = composerServices(ports)
    services.finances.mouvements.ajouterEntree({
      mois: '2026-11',
      date: '2026-11-10',
      type: 'Paie',
      libelle: 'Paie',
      montantCentimes: 100_000,
    })
    expect(services.finances.soldeDepart.consulter('2026-12')).toEqual({ mois: '2026-11' })
    const enregistre = services.finances.soldeDepart.enregistrer(45_000, '2026-12')
    expect(enregistre.ok).toBe(true)
    expect(services.finances.mouvements.listerEntrees('2026-11').some((entree) => (
      entree.libelle === LIBELLE_SOLDE_DEPART && entree.montantCentimes === 45_000 && entree.type === 'Autre'
    ))).toBe(true)
    expect(services.finances.fiche.consulter('2026-11').totalEntrees).toBe(145_000)
    expect(services.finances.soldeDepart.consulter('2026-12')).toBeNull()
    expect(services.finances.soldeDepart.enregistrer(10_000, '2026-12').ok).toBe(false)
  })

  it('accepte de partir de zéro sans créer d\'entrée, et relit un ancien document sans ce champ', () => {
    const services = composerServices(portsVides())
    expect(services.finances.soldeDepart.enregistrer(0, '2026-12').ok).toBe(true)
    expect(services.finances.mouvements.listerEntrees('2026-12')).toEqual([])
    expect(services.finances.soldeDepart.consulter('2026-12')).toBeNull()

    const stockage = {
      donnees: new Map<string, string>([['nkaplan.finances.v1.compte', JSON.stringify({ entrees: [], dettes: [] })]]),
      get length() { return this.donnees.size },
      clear() { this.donnees.clear() },
      getItem(cle: string) { return this.donnees.get(cle) ?? null },
      key(index: number) { return [...this.donnees.keys()][index] ?? null },
      removeItem(cle: string) { this.donnees.delete(cle) },
      setItem(cle: string, valeur: string) { this.donnees.set(cle, valeur) },
    }
    expect(ouvrirStockageUtilisateur('compte', stockage).ports.soldeDepart.lister()).toEqual([])
  })
})
