import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, reussi } from '../../domaine/partage/resultat'
import { moisValide } from '../../domaine/partage/calendrier'
import { ID_SOLDE_DEPART, LIBELLE_SOLDE_DEPART, type SoldeDepart } from '../../domaine/finances/soldeDepart'
import { montantPositifOuNul } from '../validation'
import { ServiceMouvements } from './serviceMouvements'

export interface PropositionSoldeDepart {
  mois: string
}

export class ServiceSoldeDepart {
  private readonly mouvements: ServiceMouvements

  constructor(private readonly ports: PortsFinances) {
    this.mouvements = new ServiceMouvements(ports)
  }

  consulter(moisCourant: string): PropositionSoldeDepart | null {
    if (this.ports.soldeDepart.obtenir(ID_SOLDE_DEPART)) return null
    if (!moisValide(moisCourant)) return null
    return { mois: this.premierMois(moisCourant) }
  }

  enregistrer(montantCentimes: number, moisCourant: string): Resultat<SoldeDepart> {
    if (this.ports.soldeDepart.obtenir(ID_SOLDE_DEPART)) return echoue('Le solde de départ est déjà enregistré.')
    const erreur = montantPositifOuNul(montantCentimes)
    if (erreur) return echoue(erreur)
    if (!moisValide(moisCourant)) return echoue('Le mois doit être au format AAAA-MM.')

    const mois = this.premierMois(moisCourant)
    let entreeId: string | null = null
    if (montantCentimes > 0) {
      const entree = this.mouvements.ajouterEntree({
        mois,
        date: `${mois}-01`,
        type: 'Autre',
        libelle: LIBELLE_SOLDE_DEPART,
        montantCentimes,
      })
      if (!entree.ok) return entree
      entreeId = entree.valeur.id
    }

    const solde: SoldeDepart = {
      id: ID_SOLDE_DEPART,
      montantCentimes,
      mois,
      entreeId,
    }
    this.ports.soldeDepart.enregistrer(solde)
    return reussi(solde)
  }

  private premierMois(moisCourant: string): string {
    const mois = [
      ...this.ports.entrees.lister().map((entree) => entree.mois),
      ...this.ports.sortiesFixes.lister().map((sortie) => sortie.mois),
      ...this.ports.depensesImprevues.lister().map((depense) => depense.mois),
      ...this.ports.epargnesFixes.lister().map((epargne) => epargne.mois),
    ].filter((valeur) => moisValide(valeur)).sort()
    return mois[0] ?? moisCourant
  }
}
