import { describe, expect, it } from 'vitest'
import { composerServices } from '../../src/application/composerServices'
import type { Ports } from '../../src/application/ports/referentiel'
import { ReferentielMemoire } from '../../src/infrastructure/memoire/referentielMemoire'

function scenario() {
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
  const services = composerServices(ports)
  services.finances.mouvements.ajouterEntree({ mois: '2026-06', date: '2026-06-01', type: 'Paie', libelle: 'Salaire', montantCentimes: 200_000 })
  services.finances.mouvements.ajouterSortieFixe({ mois: '2026-06', categorie: 'Logement', libelle: 'Loyer', montantCentimes: 80_000 })
  services.finances.mouvements.ajouterEpargneFixe({ mois: '2026-06', nom: 'Fonds d\'urgence', montantCentimes: 20_000 })
  services.finances.mouvements.ajouterEpargneFixe({ mois: '2026-06', nom: 'Projet', montantCentimes: 10_000 })
  const objectif = services.finances.objectifs.ajouter({
    annee: 2026,
    nom: 'Fonds d\'urgence',
    categorie: 'Épargne de précaution',
    montantCibleAnnuelCentimes: 120_000,
    montantAccumuleCentimes: 50_000,
    echeance: '2026-12-31',
    priorite: 'Haute',
  })
  services.finances.dettes.ajouter({
    nom: 'Carte',
    creancier: 'Banque',
    categorie: 'Consommation',
    soldeRestantDuCentimes: 40_000,
    tauxInteretAnnuelPourcent: 18,
    paiementMinimumMensuelCentimes: 5_000,
    jourEcheance: 10,
    depuisMois: '2026-06',
  })
  return { services, ports, objectif }
}

describe('scénario — suggestions et simulation sans effet de bord', () => {
  it('propose un effort chiffré, ne l\'écrit qu\'à la validation, et ne persiste pas la simulation', () => {
    const { services, ports, objectif } = scenario()
    expect(objectif.ok).toBe(true)
    if (!objectif.ok) return

    const suggestions = services.finances.objectifs.suggerer('2026-06')
    const retard = suggestions.find((suggestion) => suggestion.code === 'RETARD_RYTHME_EPARGNE')
    expect(retard?.chiffreCleCentimes).toBe(1_429)
    expect(suggestions.some((suggestion) => suggestion.code === 'ARBITRAGE_EPARGNE_DETTE')).toBe(true)
    expect(ports.epargnesFixes.lister()).toHaveLength(2)

    expect(services.finances.objectifs.validerEffortEpargne('2026-06', objectif.valeur.id).ok).toBe(true)
    expect(services.finances.objectifs.validerEffortEpargne('2026-06', objectif.valeur.id).ok).toBe(true)
    const efforts = ports.epargnesFixes.lister().filter((epargne) => epargne.nom.startsWith('Effort'))
    expect(efforts).toHaveLength(1)
    expect(efforts[0].montantCentimes).toBe(1_429)
    expect(services.finances.fiche.consulter('2026-06').totalEpargnesFixes).toBe(31_429)

    const avant = ports.epargnesFixes.lister().map((epargne) => epargne.montantCentimes)
    const simulation = services.finances.flux.simuler('2026-06', {
      totalEntrees: 200_000,
      totalSortiesFixes: 80_000,
      totalImprevus: 0,
      totalEpargnesFixes: 80_000,
    })
    expect(simulation.resteDisponible).toBe(40_000)
    expect(simulation.tauxEpargneCentiemes).toBe(4_000)
    expect(simulation.tensionTresorerie).toBe(false)
    expect(ports.epargnesFixes.lister().map((epargne) => epargne.montantCentimes)).toEqual(avant)

    const enregistre = services.finances.flux.enregistrerEpargneSimulee('2026-06', 60_000)
    expect(enregistre.ok).toBe(true)
    if (!enregistre.ok) return
    expect(enregistre.valeur.totalEpargnesFixes).toBe(60_000)
    expect(ports.epargnesFixes.lister().reduce((somme, epargne) => somme + epargne.montantCentimes, 0)).toBe(60_000)
    expect(services.finances.objectifs.lister()[0].montantAccumuleCentimes).toBe(51_429)

    services.finances.mouvements.ajouterImprevu({ mois: '2026-06', date: '2026-06-18', categorie: 'Santé', tag: 'Santé', libelle: 'Urgence', montantCentimes: 70_000 })
    const imprevus = services.finances.objectifs.suggerer('2026-06').find((suggestion) => suggestion.code === 'IMPREVUS_GREVENT_RESTE')
    expect(imprevus).toBeTruthy()
    expect(ports.depensesImprevues.lister()).toHaveLength(1)
  })
})
