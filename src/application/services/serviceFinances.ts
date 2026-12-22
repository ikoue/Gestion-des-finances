import type { PortsFinances } from '../ports/referentiel'
import { ServiceBilan } from './serviceBilan'
import { ServiceDettes } from './serviceDettes'
import { ServiceFicheMensuelle } from './serviceFicheMensuelle'
import { ServiceFluxTresorerie } from './serviceFluxTresorerie'
import { ServiceMouvements } from './serviceMouvements'
import { ServiceObjectifs } from './serviceObjectifs'
import { ServiceRestePrecedent } from './serviceRestePrecedent'
import { ServicePaie } from './servicePaie'

/**
 * Service Finances. Il ne reçoit pas les créneaux :
 * l'emploi du temps appartient au service Temps.
 */
export class ServiceFinances {
  readonly mouvements: ServiceMouvements
  readonly fiche: ServiceFicheMensuelle
  readonly dettes: ServiceDettes
  readonly objectifs: ServiceObjectifs
  readonly bilan: ServiceBilan
  readonly flux: ServiceFluxTresorerie
  readonly restePrecedent: ServiceRestePrecedent
  readonly paie: ServicePaie

  constructor(ports: PortsFinances) {
    this.mouvements = new ServiceMouvements(ports)
    this.fiche = new ServiceFicheMensuelle(ports)
    this.dettes = new ServiceDettes(ports)
    this.objectifs = new ServiceObjectifs(ports)
    this.bilan = new ServiceBilan(ports)
    this.flux = new ServiceFluxTresorerie(ports)
    this.restePrecedent = new ServiceRestePrecedent(ports)
    this.paie = new ServicePaie(ports, this.mouvements)
  }
}
