import type { Ports } from '../../application/ports/referentiel'
import type { CreneauHoraire } from '../../domaine/temps/creneauHoraire'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../../domaine/finances/mouvements'
import type { Dette, Remboursement } from '../../domaine/dettes/dette'
import type { DecisionRestePrecedent } from '../../domaine/finances/restePrecedent'
import type { RythmePaie } from '../../domaine/finances/rythmePaie'
import type { ObjectifAnnuel } from '../../domaine/objectifs/suggestion'
import type { ObjectifMensuel } from '../../domaine/objectifs/objectifMensuel'
import type { SoldeDepart } from '../../domaine/finances/soldeDepart'
import { ReferentielMemoire } from '../memoire/referentielMemoire'
import { documentVide, jeuExemple } from '../exemple/jeuExemple'

export type ServiceStocke = 'temps' | 'finances'

export interface StockageNavigateur {
  ports: Ports
  reinitialiserExemple: (service: ServiceStocke) => void
  vider: (service: ServiceStocke) => void
}

interface DocumentTemps {
  creneaux: CreneauHoraire[]
}

interface DocumentFinances {
  entrees: Entree[]
  sortiesFixes: SortieFixe[]
  depensesImprevues: DepenseImprevue[]
  epargnesFixes: EpargneFixe[]
  objectifs: ObjectifAnnuel[]
  objectifsMensuels: ObjectifMensuel[]
  dettes: Dette[]
  remboursements: Remboursement[]
  decisionsReste: DecisionRestePrecedent[]
  rythmesPaie: RythmePaie[]
  soldeDepart: SoldeDepart[]
}

export function cleTemps(compteId: string): string {
  return `nkaplan.temps.v1.${compteId}`
}

export function cleFinances(compteId: string): string {
  return `nkaplan.finances.v1.${compteId}`
}

/**
 * Deux clés par compte. Réinitialiser ou vider un service
 * n'écrit pas le document de l'autre.
 */
export function ouvrirStockageUtilisateur(compteId: string, stockage: Storage = localStorage): StockageNavigateur {
  const temps = lireTemps(stockage, cleTemps(compteId))
  const finances = lireFinances(stockage, cleFinances(compteId))
  const ports = {} as Ports
  const persisterTemps = () => stockage.setItem(cleTemps(compteId), JSON.stringify({ creneaux: ports.creneaux.lister() }))
  const persisterFinances = () => stockage.setItem(cleFinances(compteId), JSON.stringify(photographierFinances(ports)))

  ports.creneaux = new ReferentielMemoire(temps.creneaux, persisterTemps)
  ports.entrees = new ReferentielMemoire(finances.entrees, persisterFinances)
  ports.sortiesFixes = new ReferentielMemoire(finances.sortiesFixes, persisterFinances)
  ports.depensesImprevues = new ReferentielMemoire(finances.depensesImprevues, persisterFinances)
  ports.epargnesFixes = new ReferentielMemoire(finances.epargnesFixes, persisterFinances)
  ports.objectifs = new ReferentielMemoire(finances.objectifs, persisterFinances)
  ports.objectifsMensuels = new ReferentielMemoire(finances.objectifsMensuels, persisterFinances)
  ports.dettes = new ReferentielMemoire(finances.dettes, persisterFinances)
  ports.remboursements = new ReferentielMemoire(finances.remboursements, persisterFinances)
  ports.decisionsReste = new ReferentielMemoire(finances.decisionsReste, persisterFinances)
  ports.rythmesPaie = new ReferentielMemoire(finances.rythmesPaie, persisterFinances)
  ports.soldeDepart = new ReferentielMemoire(finances.soldeDepart, persisterFinances)

  return {
    ports,
    reinitialiserExemple(service) {
      const exemple = jeuExemple()
      if (service === 'temps') stockage.setItem(cleTemps(compteId), JSON.stringify({ creneaux: exemple.creneaux }))
      else stockage.setItem(cleFinances(compteId), JSON.stringify(financesDe(exemple)))
      recharger()
    },
    vider(service) {
      const vide = documentVide()
      if (service === 'temps') stockage.setItem(cleTemps(compteId), JSON.stringify({ creneaux: vide.creneaux }))
      else stockage.setItem(cleFinances(compteId), JSON.stringify(financesDe(vide)))
      recharger()
    },
  }
}

function photographierFinances(ports: Ports): DocumentFinances {
  return {
    entrees: ports.entrees.lister(),
    sortiesFixes: ports.sortiesFixes.lister(),
    depensesImprevues: ports.depensesImprevues.lister(),
    epargnesFixes: ports.epargnesFixes.lister(),
    objectifs: ports.objectifs.lister(),
    objectifsMensuels: ports.objectifsMensuels.lister(),
    dettes: ports.dettes.lister(),
    remboursements: ports.remboursements.lister(),
    decisionsReste: ports.decisionsReste.lister(),
    rythmesPaie: ports.rythmesPaie.lister(),
    soldeDepart: ports.soldeDepart.lister(),
  }
}

function financesDe(document: ReturnType<typeof documentVide>): DocumentFinances {
  return {
    entrees: document.entrees,
    sortiesFixes: document.sortiesFixes,
    depensesImprevues: document.depensesImprevues,
    epargnesFixes: document.epargnesFixes,
    objectifs: document.objectifs,
    objectifsMensuels: document.objectifsMensuels,
    dettes: document.dettes,
    remboursements: document.remboursements,
    decisionsReste: document.decisionsReste,
    rythmesPaie: document.rythmesPaie,
    soldeDepart: document.soldeDepart,
  }
}

function lireTemps(stockage: Storage, cle: string): DocumentTemps {
  const lu = lireJson(stockage, cle)
  if (!lu || !Array.isArray(lu.creneaux)) return { creneaux: [] }
  return { creneaux: lu.creneaux as CreneauHoraire[] }
}

function lireFinances(stockage: Storage, cle: string): DocumentFinances {
  const lu = lireJson(stockage, cle)
  const vide = financesDe(documentVide())
  if (!lu || !Array.isArray(lu.entrees) || !Array.isArray(lu.dettes)) return vide
  const fusion = { ...vide, ...lu } as DocumentFinances
  if (!Array.isArray(fusion.decisionsReste)) fusion.decisionsReste = []
  if (!Array.isArray(fusion.rythmesPaie)) fusion.rythmesPaie = []
  if (!Array.isArray(fusion.objectifsMensuels)) fusion.objectifsMensuels = []
  if (!Array.isArray(fusion.soldeDepart)) fusion.soldeDepart = []
  return fusion
}

function lireJson(stockage: Storage, cle: string): Record<string, unknown> | null {
  const brut = stockage.getItem(cle)
  if (!brut) return null
  try {
    const lu = JSON.parse(brut) as Record<string, unknown>
    return lu && typeof lu === 'object' ? lu : null
  } catch {
    return null
  }
}

function recharger(): void {
  if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload()
}
