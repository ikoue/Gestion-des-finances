import type { PortsFinances } from '../ports/referentiel'
import { etablirBilanDettes, etablirBilanObjectifs } from '../../domaine/bilan/bilan'
import { periodeRemboursement } from '../../domaine/dettes/dette'
import { suivreObjectifDette } from '../../domaine/objectifs/evolutionDette'
import { typeObjectif } from '../../domaine/objectifs/suggestion'
import { versBilanDettesDTO, versBilanObjectifsDTO, type BilanDettesDTO, type BilanObjectifsDTO } from '../dto/modelesLecture'

export class ServiceBilan {
  constructor(private readonly ports: PortsFinances) {}

  consulterDettes(aujourdhuiIso: string): BilanDettesDTO {
    return versBilanDettesDTO(
      etablirBilanDettes(this.ports.dettes.lister(), aujourdhuiIso, (detteId, mois) => this.sommeAppliquee(detteId, mois)),
    )
  }

  consulterObjectifs(): BilanObjectifsDTO {
    const objectifs = this.ports.objectifs.lister().map((objectif) => {
      if (typeObjectif(objectif) !== 'Dette' || !objectif.detteId) return objectif
      const dette = this.ports.dettes.obtenir(objectif.detteId)
      const remboursements = this.ports.remboursements.lister().filter((remboursement) => remboursement.detteId === objectif.detteId)
      return suivreObjectifDette(objectif, dette, remboursements)
    })
    return versBilanObjectifsDTO(etablirBilanObjectifs(objectifs))
  }

  private sommeAppliquee(detteId: string, periode: string): number {
    return this.ports.remboursements
      .lister()
      .filter((remboursement) => remboursement.detteId === detteId && periodeRemboursement(remboursement) === periode)
      .reduce((somme, remboursement) => somme + remboursement.montantAppliqueCentimes, 0)
  }
}
