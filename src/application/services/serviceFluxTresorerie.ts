import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { decomposerMois } from '../../domaine/partage/calendrier'
import { etablirFicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import { simulerFluxTresorerie, type AjustementFlux } from '../../domaine/flux/fluxTresorerie'
import { obligationDettePourMois } from '../../domaine/dettes/dette'
import { typeObjectif } from '../../domaine/objectifs/suggestion'
import type { FluxTresorerieDTO, FicheMensuelleDTO } from '../dto/modelesLecture'
import { versFicheMensuelleDTO } from '../dto/modelesLecture'
import { ServiceMouvements } from './serviceMouvements'

/**
 * La simulation lit les référentiels et rend un DTO.
 * Persister l'épargne simulée est un autre cas d'utilisation, appelé seulement après validation.
 */
export class ServiceFluxTresorerie {
  private readonly mouvements: ServiceMouvements

  constructor(private readonly ports: PortsFinances) {
    this.mouvements = new ServiceMouvements(ports)
  }

  simuler(mois: string, ajustement: AjustementFlux): FluxTresorerieDTO {
    const fiche = etablirFicheMensuelle(
      mois,
      this.ports.entrees.lister(),
      this.ports.sortiesFixes.lister(),
      this.ports.depensesImprevues.lister(),
      this.ports.epargnesFixes.lister(),
    )
    const annee = decomposerMois(mois).annee
    const objectifs = this.ports.objectifs.lister().filter((objectif) => (
      objectif.echeance.slice(0, 4) >= String(annee)
      && typeObjectif(objectif) !== 'Dette'
      && objectif.realise !== true
    ))
    return simulerFluxTresorerie(
      ajustement,
      fiche.totalEpargnesFixes,
      this.ports.dettes.lister().reduce((somme, dette) => somme + obligationDettePourMois(dette, mois), 0),
      objectifs,
    )
  }

  enregistrerEpargneSimulee(mois: string, totalEpargnesFixes: number): Resultat<FicheMensuelleDTO> {
    const resultat = this.mouvements.remplacerTotalEpargneFixe(mois, totalEpargnesFixes)
    if (!resultat.ok) return resultat
    return { ok: true, valeur: versFicheMensuelleDTO(etablirFicheMensuelle(
      mois,
      this.ports.entrees.lister(),
      this.ports.sortiesFixes.lister(),
      this.ports.depensesImprevues.lister(),
      this.ports.epargnesFixes.lister(),
    )) }
  }
}
