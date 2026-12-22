import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, reussi } from '../../domaine/partage/resultat'
import { decomposerMois, identifiantMois, moisPrecedent, moisSuivant } from '../../domaine/partage/calendrier'
import { etablirFicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import {
  LIBELLE_RESTE_PRECEDENT,
  resteNonReconduit,
  type ChoixRestePrecedent,
  type DecisionRestePrecedent,
} from '../../domaine/finances/restePrecedent'
import { moisObligatoire } from '../validation'
import { ServiceMouvements } from './serviceMouvements'

export interface RestePrecedentDTO {
  moisPrecedent: string
  montantCentimes: number
}

/**
 * Le reste du mois précédent n'entre jamais tout seul dans le mois courant.
 * Chaque choix est explicite et n'est enregistré qu'une fois.
 */
export class ServiceRestePrecedent {
  private readonly mouvements: ServiceMouvements

  constructor(private readonly ports: PortsFinances) {
    this.mouvements = new ServiceMouvements(ports)
  }

  consulter(mois: string): RestePrecedentDTO | null {
    const precedent = moisAvant(mois)
    if (!precedent) return null
    const montant = this.resteNonReconduitAvant(mois)
    if (montant <= 0) return null
    return { moisPrecedent: precedent, montantCentimes: montant }
  }

  decider(mois: string, choix: ChoixRestePrecedent): Resultat<DecisionRestePrecedent> {
    const erreurMois = moisObligatoire(mois)
    if (erreurMois) return echoue(erreurMois)
    if (choix !== 'epargne' && choix !== 'budget' && choix !== 'reporte') return echoue('Choix inconnu.')
    const proposition = this.consulter(mois)
    if (!proposition) return echoue('Aucun reste du mois précédent à décider.')

    if (choix === 'budget' || choix === 'epargne') {
      const entree = this.mouvements.ajouterEntree({
        mois,
        date: `${mois}-01`,
        type: 'Autre',
        libelle: LIBELLE_RESTE_PRECEDENT,
        montantCentimes: proposition.montantCentimes,
      })
      if (!entree.ok) return entree
    }
    if (choix === 'epargne') {
      const epargne = this.mouvements.ajouterEpargneFixe({
        mois,
        nom: LIBELLE_RESTE_PRECEDENT,
        montantCentimes: proposition.montantCentimes,
      })
      if (!epargne.ok) return epargne
    }

    const deja = this.ports.decisionsReste.obtenir(mois)
    const decision: DecisionRestePrecedent = {
      id: mois,
      moisPrecedent: proposition.moisPrecedent,
      montantCentimes: (deja?.montantCentimes ?? 0) + proposition.montantCentimes,
      choix,
    }
    this.ports.decisionsReste.enregistrer(decision)
    return reussi(decision)
  }

  /**
   * Additionne les restes des mois précédents qui n'ont pas encore
   * été proposés au mois suivant, y compris un reste augmenté après coup.
   */
  private resteNonReconduitAvant(moisCible: string): number {
    const premier = this.premierMoisAvant(moisCible)
    if (!premier) return 0
    let total = 0
    let curseur = premier
    while (curseur < moisCible) {
      const reste = this.resteDuMois(curseur)
      const decisionSuivante = this.ports.decisionsReste.obtenir(moisSuivant(curseur))
      total += resteNonReconduit(reste, decisionSuivante)
      curseur = moisSuivant(curseur)
    }
    return total
  }

  private premierMoisAvant(moisCible: string): string | null {
    const mois = [
      ...this.ports.entrees.lister().map((entree) => entree.mois),
      ...this.ports.sortiesFixes.lister().map((sortie) => sortie.mois),
      ...this.ports.depensesImprevues.lister().map((depense) => depense.mois),
      ...this.ports.epargnesFixes.lister().map((epargne) => epargne.mois),
    ].filter((valeur) => valeur < moisCible).sort()
    return mois[0] ?? null
  }

  private resteDuMois(mois: string): number {
    return etablirFicheMensuelle(
      mois,
      this.ports.entrees.lister(),
      this.ports.sortiesFixes.lister(),
      this.ports.depensesImprevues.lister(),
      this.ports.epargnesFixes.lister(),
    ).resteDisponible
  }
}

function moisAvant(mois: string): string | null {
  if (moisObligatoire(mois)) return null
  const courant = decomposerMois(mois)
  const precedent = moisPrecedent(courant.annee, courant.mois)
  return identifiantMois(precedent.annee, precedent.mois)
}
