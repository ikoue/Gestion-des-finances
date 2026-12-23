import type { CreneauHoraire } from '../../domaine/temps/creneauHoraire'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../../domaine/finances/mouvements'
import type { Dette, Remboursement } from '../../domaine/dettes/dette'
import type { DecisionRestePrecedent } from '../../domaine/finances/restePrecedent'
import type { RythmePaie } from '../../domaine/finances/rythmePaie'
import type { ObjectifAnnuel } from '../../domaine/objectifs/suggestion'
import type { ObjectifMensuel } from '../../domaine/objectifs/objectifMensuel'
import type { SoldeDepart } from '../../domaine/finances/soldeDepart'

/**
 * Port de persistance. Le domaine n'en sait rien.
 * Instabilité volontairement haute côté adaptateur : seul ce port est stable (abstrait).
 */
export interface Referentiel<T extends { id: string }> {
  lister(): T[]
  obtenir(id: string): T | undefined
  enregistrer(entite: T): void
  supprimer(id: string): void
}

/** Port du service Temps. Aucun dépôt financier n'y figure. */
export interface PortsTemps {
  creneaux: Referentiel<CreneauHoraire>
}

/** Port des services Finances. Aucun créneau horaire n'y figure. */
export interface PortsFinances {
  entrees: Referentiel<Entree>
  sortiesFixes: Referentiel<SortieFixe>
  depensesImprevues: Referentiel<DepenseImprevue>
  epargnesFixes: Referentiel<EpargneFixe>
  objectifs: Referentiel<ObjectifAnnuel>
  objectifsMensuels: Referentiel<ObjectifMensuel>
  dettes: Referentiel<Dette>
  remboursements: Referentiel<Remboursement>
  decisionsReste: Referentiel<DecisionRestePrecedent>
  rythmesPaie: Referentiel<RythmePaie>
  soldeDepart: Referentiel<SoldeDepart>
}

/** Assemblage réservé à la composition et au stockage. Les services n'acceptent que leur port. */
export interface Ports extends PortsTemps, PortsFinances {}
