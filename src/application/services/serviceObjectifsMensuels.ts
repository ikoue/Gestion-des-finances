import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import { moisValide } from '../../domaine/partage/calendrier'
import {
  DUREE_OBJECTIF_MAX_MOIS,
  TYPES_OBJECTIF_MENSUEL,
  depenseLieeObjectif,
  dureeObjectifMois,
  etablirComparaisonMois,
  messageSuiviObjectifMensuel,
  moisDansPeriode,
  nomAfficheObjectifMensuel,
  objectifMensuelPrisEnCompte,
  objectifsMensuelsTouches,
  periodeObjectif,
  reelPeriode,
  type ComparaisonMois,
  type ObjectifMensuel,
  type PeriodeObjectif,
  type TypeObjectifMensuel,
} from '../../domaine/objectifs/objectifMensuel'
import type { DepenseImprevue } from '../../domaine/finances/mouvements'
import { montantPositif, premiereErreur, texteObligatoire } from '../validation'
import { sortiePriseEnCompte } from '../../domaine/finances/mouvements'

export interface SuiviObjectifMensuel extends ObjectifMensuel {
  reelCentimes: number
  message: string
  depensesLiees: DepenseImprevue[]
  periode: PeriodeObjectif
  dureeMois: number
}

export class ServiceObjectifsMensuels {
  constructor(private readonly ports: PortsFinances) {}

  lister(mois: string): SuiviObjectifMensuel[] {
    return this.ports.objectifsMensuels
      .lister()
      .filter((objectif) => objectifMensuelPrisEnCompte(objectif, mois))
      .map((objectif) => this.suivi(objectif, mois))
      .sort((gauche, droite) => nomAfficheObjectifMensuel(gauche).localeCompare(nomAfficheObjectifMensuel(droite), 'fr'))
  }

  ajouter(commande: Omit<ObjectifMensuel, 'id'>): Resultat<ObjectifMensuel> {
    const erreur = this.valider(commande)
    if (erreur) return erreur
    const preparee = this.normaliser(commande)
    const objectif = { ...preparee, id: nouvelIdentifiant() }
    this.ports.objectifsMensuels.enregistrer(objectif)
    return reussi(objectif)
  }

  modifier(commande: ObjectifMensuel): Resultat<ObjectifMensuel> {
    if (!this.ports.objectifsMensuels.obtenir(commande.id)) return echoue('Objectif introuvable.')
    const erreur = this.valider(commande)
    if (erreur) return erreur
    const preparee = this.normaliser(commande)
    const objectif = { ...preparee, id: commande.id }
    this.ports.objectifsMensuels.enregistrer(objectif)
    return reussi(objectif)
  }

  obtenir(id: string): ObjectifMensuel | undefined {
    return this.ports.objectifsMensuels.obtenir(id)
  }

  supprimer(id: string): Resultat<string> {
    if (!this.ports.objectifsMensuels.obtenir(id)) return echoue('Objectif introuvable.')
    this.ports.objectifsMensuels.supprimer(id)
    return reussi(id)
  }

  restaurer(objectif: ObjectifMensuel): Resultat<ObjectifMensuel> {
    if (this.ports.objectifsMensuels.obtenir(objectif.id)) return echoue('Cet objectif est déjà présent.')
    this.ports.objectifsMensuels.enregistrer(objectif)
    return reussi(objectif)
  }

  comparer(mois: string, aujourdhui: string): ComparaisonMois {
    return etablirComparaisonMois(
      mois,
      this.ports.sortiesFixes.lister().filter((sortie) => sortiePriseEnCompte(sortie, mois)),
      this.ports.depensesImprevues.lister(),
      this.ports.objectifsMensuels.lister(),
      aujourdhui,
    )
  }

  messageApresDepense(mois: string, categorie: string): string | null {
    const touches = objectifsMensuelsTouches(this.ports.objectifsMensuels.lister(), mois, categorie)
    if (touches.length === 0) return null
    return touches.map((objectif) => this.suivi(objectif, mois).message).join(' ')
  }

  private suivi(objectif: ObjectifMensuel, mois: string): SuiviObjectifMensuel {
    const periode = periodeObjectif(objectif, mois) ?? { debut: mois, fin: mois }
    const depenses = this.ports.depensesImprevues.lister()
    const sorties = this.ports.sortiesFixes.lister()
    const reelCentimes = reelPeriode(objectif, mois, sorties, depenses)
    const depensesLiees = depenses
      .filter((depense) => moisDansPeriode(periode, depense.mois) && depenseLieeObjectif(objectif, depense))
      .sort((gauche, droite) => droite.date.localeCompare(gauche.date) || gauche.libelle.localeCompare(droite.libelle, 'fr'))
    return {
      ...objectif,
      reelCentimes,
      message: messageSuiviObjectifMensuel(objectif, reelCentimes),
      depensesLiees,
      periode,
      dureeMois: objectif.depuisMois ? dureeObjectifMois(objectif) : 1,
    }
  }

  private normaliser(commande: Omit<ObjectifMensuel, 'id'>): Omit<ObjectifMensuel, 'id'> {
    const nom = commande.nom.trim()
    const suivi = commande.suivi.trim()
    const type: TypeObjectifMensuel = commande.type === 'Montant du mois' ? 'Montant du mois' : 'Budget'
    return {
      nom,
      type,
      montantCentimes: commande.montantCentimes,
      suivi,
      depuisMois: commande.depuisMois,
      dureeMois: dureeObjectifMois(commande),
    }
  }

  private valider(commande: Omit<ObjectifMensuel, 'id'>): Resultat<never> | null {
    if (!TYPES_OBJECTIF_MENSUEL.includes(commande.type)) return echoue('Choisis un type d\'objectif.')
    if (commande.depuisMois && !moisValide(commande.depuisMois)) return echoue('Le mois de début doit être au format AAAA-MM.')
    if (commande.dureeMois != null && (!Number.isInteger(commande.dureeMois) || commande.dureeMois < 1 || commande.dureeMois > DUREE_OBJECTIF_MAX_MOIS)) {
      return echoue('La durée doit être un nombre de mois entre 1 et 36.')
    }
    return premiereErreur([
      texteObligatoire(commande.suivi, 'Le type de dépense'),
      montantPositif(commande.montantCentimes),
    ])
  }
}
