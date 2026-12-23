import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'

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

describe('annulation d\'une suppression', () => {
  it('remet une dépense courante avec le même identifiant', () => {
    const services = composerServices(portsVides())
    const creee = services.finances.mouvements.ajouterImprevu({
      mois: '2026-12',
      date: '2026-12-08',
      categorie: 'Épicerie',
      tag: 'Épicerie',
      libelle: '',
      montantCentimes: 12_500,
    })
    expect(creee.ok).toBe(true)
    if (!creee.ok) return
    const copie = services.finances.mouvements.obtenirImprevu(creee.valeur.id)
    expect(copie).toEqual(creee.valeur)
    expect(services.finances.mouvements.supprimerImprevu(creee.valeur.id).ok).toBe(true)
    expect(services.finances.mouvements.obtenirImprevu(creee.valeur.id)).toBeUndefined()
    expect(services.finances.mouvements.restaurerImprevu(copie!).ok).toBe(true)
    expect(services.finances.mouvements.listerImprevus('2026-12')).toEqual([creee.valeur])
  })

  it('remet une dette et ses remboursements', () => {
    const services = composerServices(portsVides())
    const dette = services.finances.dettes.ajouter({
      nom: 'Carte',
      creancier: 'Banque',
      categorie: 'Carte de crédit',
      soldeRestantDuCentimes: 50_000,
      tauxInteretAnnuelPourcent: 18,
      paiementMinimumMensuelCentimes: 5_000,
      jourEcheance: 15,
      depuisMois: '2026-12',
    })
    expect(dette.ok).toBe(true)
    if (!dette.ok) return
    const paiement = services.finances.dettes.enregistrerRemboursement(dette.valeur.id, '2026-12', 5_000)
    expect(paiement.ok).toBe(true)
    const copie = services.finances.dettes.obtenir(dette.valeur.id)
    const remboursements = services.finances.dettes.listerRemboursements(dette.valeur.id)
    expect(services.finances.dettes.supprimer(dette.valeur.id).ok).toBe(true)
    expect(services.finances.dettes.obtenir(dette.valeur.id)).toBeUndefined()
    expect(services.finances.dettes.listerRemboursements(dette.valeur.id)).toEqual([])
    expect(services.finances.dettes.restaurer(copie!, remboursements).ok).toBe(true)
    expect(services.finances.dettes.obtenir(dette.valeur.id)?.soldeRestantDuCentimes).toBe(45_000)
    expect(services.finances.dettes.listerRemboursements(dette.valeur.id)).toHaveLength(1)
  })
})
