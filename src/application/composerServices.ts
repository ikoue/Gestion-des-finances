import type { Ports } from './ports/referentiel'
import { ServiceTemps } from './services/serviceTemps'
import { ServiceFinances } from './services/serviceFinances'

/**
 * Racine de composition applicative.
 * Les adaptateurs (mémoire, navigateur, tests) fournissent les ports ;
 * aucun service ne choisit lui-même son stockage.
 *
 * Compromis I-A : le domaine ne dépend de rien (I ≈ 0). Les ports sont des
 * abstractions stables. Les adaptateurs sont concrets et instables (I ≈ 1),
 * ce qui les garde remplaçables. Les entités restent concrètes : on évite
 * une abstraction vide au-dessus de chaque règle, au prix d'une zone un peu
 * plus « douloureuse » si le vocabulaire métier change.
 *
 * Deux services seulement : Temps et Finances. Aucun des deux ne reçoit le port de l'autre.
 */
export function composerServices(ports: Ports) {
  return {
    temps: new ServiceTemps({ creneaux: ports.creneaux }),
    finances: new ServiceFinances({
      entrees: ports.entrees,
      sortiesFixes: ports.sortiesFixes,
      depensesImprevues: ports.depensesImprevues,
      epargnesFixes: ports.epargnesFixes,
      objectifs: ports.objectifs,
      objectifsMensuels: ports.objectifsMensuels,
      dettes: ports.dettes,
      remboursements: ports.remboursements,
      decisionsReste: ports.decisionsReste,
      rythmesPaie: ports.rythmesPaie,
      soldeDepart: ports.soldeDepart,
    }),
  }
}

export type Services = ReturnType<typeof composerServices>
