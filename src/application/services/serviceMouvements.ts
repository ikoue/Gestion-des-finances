import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import { repartirEntier } from '../../domaine/partage/repartitionEntiere'
import {
  cleEpargneFixe,
  cleSortieFixe,
  debutSortieFixe,
  montantHabituelSortie,
  sortiePriseEnCompte,
  TYPES_ENTREE,
  type DepenseImprevue,
  type Entree,
  type EpargneFixe,
  type SortieFixe,
} from '../../domaine/finances/mouvements'
import { dateDansLeMois, moisObligatoire, montantPositif, premiereErreur, texteObligatoire } from '../validation'
import { etablirEcheancesSorties, jourEcheanceValide, type EcheanceSortieFixe } from '../../domaine/finances/echeanceSortie'
import { decomposerMois, identifiantMois, moisPrecedent } from '../../domaine/partage/calendrier'

export class ServiceMouvements {
  constructor(private readonly ports: PortsFinances) {}

  listerEntrees(mois: string): Entree[] {
    return this.ports.entrees.lister().filter((entree) => entree.mois === mois)
  }

  listerSortiesFixes(mois: string): SortieFixe[] {
    return this.sortiesStockees(mois).filter((sortie) => sortiePriseEnCompte(sortie, mois))
  }

  echeancesSorties(mois: string, aujourdhuiIso: string): EcheanceSortieFixe[] {
    return etablirEcheancesSorties(this.listerSortiesFixes(mois), mois, aujourdhuiIso)
  }

  sortiesAReprendre(moisCible: string): SortieFixe[] {
    const source = this.moisPrecedentDe(moisCible)
    if (!source) return []
    const presentes = new Set(this.listerSortiesFixes(moisCible).map(cleSortieFixe))
    return this.sortiesAReconduire(source, moisCible).filter((sortie) => !presentes.has(cleSortieFixe(sortie)))
  }

  sortiesNonConfirmees(mois: string): SortieFixe[] {
    return this.listerSortiesFixes(mois).filter((sortie) => sortie.payee !== true)
  }

  listerImprevus(mois: string): DepenseImprevue[] {
    return this.ports.depensesImprevues.lister().filter((depense) => depense.mois === mois)
  }

  listerEpargnes(mois: string): EpargneFixe[] {
    return this.ports.epargnesFixes.lister().filter((epargne) => epargne.mois === mois)
  }

  ajouterEntree(commande: Omit<Entree, 'id'>): Resultat<Entree> {
    const erreur = this.validerEntree(commande)
    if (erreur) return erreur
    const entree = { ...commande, id: nouvelIdentifiant(), libelle: commande.libelle.trim() }
    this.ports.entrees.enregistrer(entree)
    return reussi(entree)
  }

  modifierEntree(commande: Entree): Resultat<Entree> {
    const actuelle = this.ports.entrees.obtenir(commande.id)
    if (!actuelle) return echoue('Entrée introuvable.')
    const erreur = this.validerEntree(commande)
    if (erreur) return erreur
    const entree = {
      ...actuelle,
      ...commande,
      libelle: commande.libelle.trim(),
      rythmePaieId: commande.rythmePaieId ?? actuelle.rythmePaieId,
      datePrevue: commande.datePrevue ?? actuelle.datePrevue,
    }
    this.ports.entrees.enregistrer(entree)
    return reussi(entree)
  }

  obtenirEntree(id: string): Entree | undefined {
    return this.ports.entrees.obtenir(id)
  }

  supprimerEntree(id: string): Resultat<string> {
    return this.supprimer(this.ports.entrees, id, 'Entrée introuvable.')
  }

  restaurerEntree(entree: Entree): Resultat<Entree> {
    if (this.ports.entrees.obtenir(entree.id)) return echoue('Cette entrée est déjà présente.')
    this.ports.entrees.enregistrer(entree)
    return reussi(entree)
  }

  ajouterSortieFixe(commande: Omit<SortieFixe, 'id'>): Resultat<SortieFixe> {
    const erreur = this.validerSortie(commande)
    if (erreur) return erreur
    const sortie = this.placerSelonDebut(this.normaliserSortie({
      ...commande,
      id: nouvelIdentifiant(),
      payee: commande.payee === true,
      montantHabituelCentimes: commande.montantHabituelCentimes ?? commande.montantCentimes,
      depuisMois: commande.depuisMois ?? commande.mois,
    }))
    if (this.collisionCle(sortie)) return echoue('Cette sortie fixe est déjà prévue pour ce mois.')
    this.ports.sortiesFixes.enregistrer(sortie)
    return reussi(sortie)
  }

  modifierSortieFixe(commande: SortieFixe): Resultat<SortieFixe> {
    const actuelle = this.ports.sortiesFixes.obtenir(commande.id)
    if (!actuelle) return echoue('Sortie fixe introuvable.')
    const erreur = this.validerSortie(commande)
    if (erreur) return erreur
    const sortie = this.placerSelonDebut(this.normaliserSortie({
      ...commande,
      payee: commande.payee ?? actuelle.payee ?? false,
      jourEcheance: commande.jourEcheance === undefined ? actuelle.jourEcheance : commande.jourEcheance,
      montantHabituelCentimes: commande.montantHabituelCentimes ?? actuelle.montantHabituelCentimes ?? actuelle.montantCentimes,
      depuisMois: commande.depuisMois ?? actuelle.depuisMois ?? actuelle.mois,
    }))
    const collision = this.collisionCle(sortie)
    if (collision) {
      const fusion = this.normaliserSortie({
        ...collision,
        ...sortie,
        id: collision.id,
        mois: collision.mois,
        payee: collision.payee === true,
      })
      this.ports.sortiesFixes.enregistrer(fusion)
      if (sortie.id !== collision.id) this.ports.sortiesFixes.supprimer(sortie.id)
      return reussi(fusion)
    }
    this.ports.sortiesFixes.enregistrer(sortie)
    return reussi(sortie)
  }

  obtenirSortieFixe(id: string): SortieFixe | undefined {
    return this.ports.sortiesFixes.obtenir(id)
  }

  supprimerSortieFixe(id: string): Resultat<string> {
    return this.supprimer(this.ports.sortiesFixes, id, 'Sortie fixe introuvable.')
  }

  restaurerSortieFixe(sortie: SortieFixe): Resultat<SortieFixe> {
    if (this.ports.sortiesFixes.obtenir(sortie.id)) return echoue('Cette sortie fixe est déjà présente.')
    this.ports.sortiesFixes.enregistrer(sortie)
    return reussi(sortie)
  }

  /**
   * Confirme le paiement du mois. Le montant peut être ajusté.
   * Les entrées ne sont pas modifiées : la sortie reste une dépense du mois.
   */
  confirmerSortiePayee(id: string, montantCentimes?: number): Resultat<SortieFixe> {
    const actuelle = this.ports.sortiesFixes.obtenir(id)
    if (!actuelle) return echoue('Sortie fixe introuvable.')
    const montant = montantCentimes ?? actuelle.montantCentimes
    const erreur = montantPositif(montant)
    if (erreur) return echoue(erreur)
    const sortie = this.normaliserSortie({
      ...actuelle,
      montantCentimes: montant,
      payee: true,
      montantHabituelCentimes: actuelle.montantHabituelCentimes ?? actuelle.montantCentimes,
    })
    this.ports.sortiesFixes.enregistrer(sortie)
    return reussi(sortie)
  }

  ajouterImprevu(commande: Omit<DepenseImprevue, 'id'>): Resultat<DepenseImprevue> {
    const erreur = this.validerImprevu(commande)
    if (erreur) return erreur
    const depense: DepenseImprevue = {
      ...commande,
      id: nouvelIdentifiant(),
      ...this.normaliserImprevu(commande),
    }
    this.ports.depensesImprevues.enregistrer(depense)
    return reussi(depense)
  }

  modifierImprevu(commande: DepenseImprevue): Resultat<DepenseImprevue> {
    if (!this.ports.depensesImprevues.obtenir(commande.id)) return echoue('Dépense courante introuvable.')
    const erreur = this.validerImprevu(commande)
    if (erreur) return erreur
    const depense: DepenseImprevue = {
      ...commande,
      ...this.normaliserImprevu(commande),
    }
    this.ports.depensesImprevues.enregistrer(depense)
    return reussi(depense)
  }

  obtenirImprevu(id: string): DepenseImprevue | undefined {
    return this.ports.depensesImprevues.obtenir(id)
  }

  supprimerImprevu(id: string): Resultat<string> {
    return this.supprimer(this.ports.depensesImprevues, id, 'Dépense courante introuvable.')
  }

  restaurerImprevu(depense: DepenseImprevue): Resultat<DepenseImprevue> {
    if (this.ports.depensesImprevues.obtenir(depense.id)) return echoue('Cette dépense est déjà présente.')
    this.ports.depensesImprevues.enregistrer(depense)
    return reussi(depense)
  }

  ajouterEpargneFixe(commande: Omit<EpargneFixe, 'id'>): Resultat<EpargneFixe> {
    const erreur = this.validerEpargne(commande)
    if (erreur) return erreur
    const epargne = { ...commande, id: nouvelIdentifiant(), nom: commande.nom.trim() }
    this.ports.epargnesFixes.enregistrer(epargne)
    return reussi(epargne)
  }

  modifierEpargneFixe(commande: EpargneFixe): Resultat<EpargneFixe> {
    if (!this.ports.epargnesFixes.obtenir(commande.id)) return echoue('Épargne fixe introuvable.')
    const erreur = this.validerEpargne(commande)
    if (erreur) return erreur
    const epargne = { ...commande, nom: commande.nom.trim() }
    this.ports.epargnesFixes.enregistrer(epargne)
    return reussi(epargne)
  }

  obtenirEpargneFixe(id: string): EpargneFixe | undefined {
    return this.ports.epargnesFixes.obtenir(id)
  }

  supprimerEpargneFixe(id: string): Resultat<string> {
    return this.supprimer(this.ports.epargnesFixes, id, 'Épargne fixe introuvable.')
  }

  restaurerEpargneFixe(epargne: EpargneFixe): Resultat<EpargneFixe> {
    if (this.ports.epargnesFixes.obtenir(epargne.id)) return echoue('Cette épargne est déjà présente.')
    this.ports.epargnesFixes.enregistrer(epargne)
    return reussi(epargne)
  }

  /**
   * Reconduction : copie les lignes absentes du mois cible, sans écraser un ajustement déjà saisi.
   * La clé métier est catégorie + libellé, pas l'identifiant technique.
   */
  reconduireSortiesFixes(moisSource: string, moisCible: string): Resultat<SortieFixe[]> {
    const periode = this.periodesDistinctes(moisSource, moisCible)
    if (!periode.ok) return periode
    const presentes = new Set(this.listerSortiesFixes(moisCible).map(cleSortieFixe))
    const creees: SortieFixe[] = []
    for (const source of this.sortiesAReconduire(moisSource, moisCible)) {
      if (presentes.has(cleSortieFixe(source))) continue
      const habituel = montantHabituelSortie(source)
      const copie: SortieFixe = {
        ...source,
        id: nouvelIdentifiant(),
        mois: moisCible,
        payee: false,
        montantCentimes: habituel,
        montantHabituelCentimes: habituel,
        depuisMois: debutSortieFixe(source),
      }
      this.ports.sortiesFixes.enregistrer(copie)
      creees.push(copie)
    }
    return reussi(creees)
  }

  reconduireEpargnesFixes(moisSource: string, moisCible: string): Resultat<EpargneFixe[]> {
    const periode = this.periodesDistinctes(moisSource, moisCible)
    if (!periode.ok) return periode
    const presentes = new Set(this.listerEpargnes(moisCible).map(cleEpargneFixe))
    const creees: EpargneFixe[] = []
    for (const source of this.listerEpargnes(moisSource)) {
      if (presentes.has(cleEpargneFixe(source))) continue
      const copie: EpargneFixe = { ...source, id: nouvelIdentifiant(), mois: moisCible }
      this.ports.epargnesFixes.enregistrer(copie)
      creees.push(copie)
    }
    return reussi(creees)
  }

  /** Écriture explicite d'un total d'épargne simulé. Les parts restent entières et somment au total. */
  remplacerTotalEpargneFixe(mois: string, totalCentimes: number): Resultat<EpargneFixe[]> {
    const moisInvalide = moisObligatoire(mois)
    if (moisInvalide) return echoue(moisInvalide)
    if (!Number.isInteger(totalCentimes) || totalCentimes < 0) {
      return echoue('Le total d\'épargne doit être un entier de centimes, positif ou nul.')
    }
    const existantes = this.listerEpargnes(mois)
    if (totalCentimes === 0) {
      for (const epargne of existantes) this.ports.epargnesFixes.supprimer(epargne.id)
      return reussi([])
    }
    if (existantes.length === 0) {
      const creee: EpargneFixe = { id: nouvelIdentifiant(), mois, nom: 'Épargne ajustée', montantCentimes: totalCentimes }
      this.ports.epargnesFixes.enregistrer(creee)
      return reussi([creee])
    }
    const parts = repartirEntier(existantes.map((epargne) => epargne.montantCentimes), totalCentimes)
    const conservees: EpargneFixe[] = []
    existantes.forEach((epargne, index) => {
      if (parts[index] <= 0) {
        this.ports.epargnesFixes.supprimer(epargne.id)
        return
      }
      const miseAJour = { ...epargne, montantCentimes: parts[index] }
      this.ports.epargnesFixes.enregistrer(miseAJour)
      conservees.push(miseAJour)
    })
    return reussi(conservees)
  }

  private periodesDistinctes(moisSource: string, moisCible: string): Resultat<true> {
    const erreur = premiereErreur([moisObligatoire(moisSource), moisObligatoire(moisCible)])
    if (erreur) return erreur
    if (moisSource === moisCible) return echoue('Le mois cible doit être différent du mois source.')
    return reussi(true)
  }

  private supprimer(referentiel: { obtenir(id: string): unknown; supprimer(id: string): void }, id: string, absent: string): Resultat<string> {
    if (!referentiel.obtenir(id)) return echoue(absent)
    referentiel.supprimer(id)
    return reussi(id)
  }

  private normaliserImprevu(commande: Pick<DepenseImprevue, 'libelle' | 'categorie' | 'tag'>): Pick<DepenseImprevue, 'libelle' | 'categorie' | 'tag'> {
    const libelle = commande.libelle.trim()
    const categorie = commande.categorie.trim() || 'Autre'
    return { libelle, categorie, tag: commande.tag.trim() || categorie }
  }

  private sortiesStockees(mois: string): SortieFixe[] {
    return this.ports.sortiesFixes.lister().filter((sortie) => sortie.mois === mois)
  }

  /** Lignes du mois source dont le suivi a commencé au plus tard au mois cible. */
  private sortiesAReconduire(moisSource: string, moisCible: string): SortieFixe[] {
    return this.sortiesStockees(moisSource).filter((sortie) => debutSortieFixe(sortie) <= moisCible)
  }

  /** Une sortie créée avant son mois de début est rangée sur ce mois de début. */
  private placerSelonDebut(sortie: SortieFixe): SortieFixe {
    const debut = debutSortieFixe(sortie)
    if (debut <= sortie.mois) return sortie
    return { ...sortie, mois: debut, payee: false }
  }

  private collisionCle(sortie: SortieFixe): SortieFixe | undefined {
    return this.sortiesStockees(sortie.mois).find((ligne) => ligne.id !== sortie.id && cleSortieFixe(ligne) === cleSortieFixe(sortie))
  }

  private normaliserSortie(sortie: SortieFixe): SortieFixe {
    const jour = jourEcheanceValide(sortie.jourEcheance) ? sortie.jourEcheance : null
    const depuis = sortie.depuisMois && !moisObligatoire(sortie.depuisMois) ? sortie.depuisMois : sortie.mois
    return {
      ...sortie,
      libelle: sortie.libelle.trim(),
      categorie: sortie.categorie.trim(),
      jourEcheance: jour,
      payee: sortie.payee === true,
      depuisMois: depuis,
      montantHabituelCentimes: sortie.montantHabituelCentimes ?? sortie.montantCentimes,
    }
  }

  private moisPrecedentDe(mois: string): string | null {
    if (moisObligatoire(mois)) return null
    const { annee, mois: numero } = decomposerMois(mois)
    const precedent = moisPrecedent(annee, numero)
    return identifiantMois(precedent.annee, precedent.mois)
  }

  private validerEntree(commande: Omit<Entree, 'id'>): Resultat<never> | null {
    return premiereErreur([
      moisObligatoire(commande.mois),
      dateDansLeMois(commande.date, commande.mois),
      (TYPES_ENTREE as readonly string[]).includes(commande.type) ? null : 'Type d\'entrée inconnu.',
      montantPositif(commande.montantCentimes),
    ])
  }

  private validerSortie(commande: Omit<SortieFixe, 'id'>): Resultat<never> | null {
    return premiereErreur([
      moisObligatoire(commande.mois),
      texteObligatoire(commande.categorie, 'La catégorie'),
      texteObligatoire(commande.libelle, 'Le libellé'),
      montantPositif(commande.montantCentimes),
      commande.montantHabituelCentimes == null ? null : montantPositif(commande.montantHabituelCentimes),
      commande.depuisMois == null ? null : moisObligatoire(commande.depuisMois) && 'Le mois de début est invalide.',
      commande.jourEcheance == null || jourEcheanceValide(commande.jourEcheance)
        ? null
        : 'Le jour habituel doit être entre 1 et 31.',
    ])
  }

  private validerImprevu(commande: Omit<DepenseImprevue, 'id'>): Resultat<never> | null {
    return premiereErreur([
      moisObligatoire(commande.mois),
      dateDansLeMois(commande.date, commande.mois),
      montantPositif(commande.montantCentimes),
    ])
  }

  private validerEpargne(commande: Omit<EpargneFixe, 'id'>): Resultat<never> | null {
    return premiereErreur([
      moisObligatoire(commande.mois),
      texteObligatoire(commande.nom, 'Le nom'),
      montantPositif(commande.montantCentimes),
    ])
  }
}
