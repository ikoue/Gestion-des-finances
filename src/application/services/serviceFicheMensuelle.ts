import type { PortsFinances } from '../ports/referentiel'
import { etablirFicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import { versFicheMensuelleDTO, type FicheMensuelleDTO } from '../dto/modelesLecture'

/** Cas d'utilisation « consulter la fiche récapitulative ». Aucune règle n'est recalculée ici. */
export class ServiceFicheMensuelle {
  constructor(private readonly ports: PortsFinances) {}

  consulter(mois: string): FicheMensuelleDTO {
    return versFicheMensuelleDTO(
      etablirFicheMensuelle(
        mois,
        this.ports.entrees.lister(),
        this.ports.sortiesFixes.lister(),
        this.ports.depensesImprevues.lister(),
        this.ports.epargnesFixes.lister(),
      ),
    )
  }
}
