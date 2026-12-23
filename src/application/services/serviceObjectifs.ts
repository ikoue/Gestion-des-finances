import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import { dateIsoValide, decomposerMois, moisValide } from '../../domaine/partage/calendrier'
import { etablirEvolutionDette, suivreObjectifDette } from '../../domaine/objectifs/evolutionDette'
import { etablirFicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import {
  PRIORITES,
  suggererArbitrageEpargneDette,
  suggererRythmeObjectif,
  suggererSurImprevus,
  typeObjectif,
  type ObjectifAnnuel,
} from '../../domaine/objectifs/suggestion'
import { montantPositif, montantPositifOuNul, premiereErreur, texteObligatoire } from '../validation'
import type { SuggestionDTO } from '../dto/modelesLecture'

export class ServiceObjectifs {
  constructor(private readonly ports: PortsFinances) {}

  lister(): ObjectifAnnuel[] {
    return this.ports.objectifs.lister().map((objectif) => this.suivi(objectif))
  }

  ajouter(commande: Omit<ObjectifAnnuel, 'id'>): Resultat<ObjectifAnnuel> {
    const preparee = this.preparer(commande)
    const erreur = this.valider(preparee)
    if (erreur) return erreur
    const objectif = { ...this.normaliser(preparee), id: nouvelIdentifiant() }
    this.ports.objectifs.enregistrer(objectif)
    return reussi(this.suivi(objectif))
  }

  modifier(commande: ObjectifAnnuel): Resultat<ObjectifAnnuel> {
    const existant = this.ports.objectifs.obtenir(commande.id)
    if (!existant) return echoue('Objectif introuvable.')
    const preparee = this.preparer({ ...commande, realise: commande.realise ?? existant.realise })
    const erreur = this.valider(preparee)
    if (erreur) return erreur
    const objectif = { ...this.normaliser(preparee), id: commande.id }
    this.ports.objectifs.enregistrer(objectif)
    return reussi(this.suivi(objectif))
  }

  obtenir(id: string): ObjectifAnnuel | undefined {
    return this.ports.objectifs.obtenir(id)
  }

  supprimer(id: string): Resultat<string> {
    if (!this.ports.objectifs.obtenir(id)) return echoue('Objectif introuvable.')
    this.ports.objectifs.supprimer(id)
    return reussi(id)
  }

  restaurer(objectif: ObjectifAnnuel): Resultat<ObjectifAnnuel> {
    if (this.ports.objectifs.obtenir(objectif.id)) return echoue('Cet objectif est déjà présent.')
    this.ports.objectifs.enregistrer(objectif)
    return reussi(objectif)
  }

  /**
   * Versement confirmé : le cumul de l'objectif avance,
   * et le même montant est ajouté à l'épargne du mois.
   */
  verser(objectifId: string, mois: string, montantCentimes: number): Resultat<ObjectifAnnuel> {
    const objectif = this.ports.objectifs.obtenir(objectifId)
    if (!objectif) return echoue('Objectif introuvable.')
    if (typeObjectif(objectif) === 'Dette') return echoue('Le remboursement d\'une dette se suit dans Dettes, pas par un versement.')
    if (objectif.realise) return echoue('Cet achat est déjà réalisé.')
    if (!moisValide(mois)) return echoue('Le mois doit être au format AAAA-MM.')
    const montantInvalide = montantPositif(montantCentimes)
    if (montantInvalide) return echoue(montantInvalide)
    const misAJour = { ...objectif, montantAccumuleCentimes: objectif.montantAccumuleCentimes + montantCentimes }
    this.ports.objectifs.enregistrer(misAJour)
    this.ajouterEpargneDuMois(mois, objectif.nom, montantCentimes)
    return reussi(misAJour)
  }

  suggerer(mois: string): SuggestionDTO[] {
    const { mois: moisCourant, annee } = decomposerMois(mois)
    const fiche = etablirFicheMensuelle(
      mois,
      this.ports.entrees.lister(),
      this.ports.sortiesFixes.lister(),
      this.ports.depensesImprevues.lister(),
      this.ports.epargnesFixes.lister(),
    )
    const suggestions: SuggestionDTO[] = []
    for (const objectif of this.ports.objectifs.lister().filter((candidat) => typeObjectif(candidat) !== 'Dette' && !candidat.realise)) {
      const retard = suggererRythmeObjectif(objectif, moisCourant, annee)
      if (retard) suggestions.push(retard)
    }
    const imprevus = suggererSurImprevus(fiche.totalImprevus, fiche.resteDisponible)
    if (imprevus) suggestions.push(imprevus)
    const arbitrage = suggererArbitrageEpargneDette(fiche.totalEpargnesFixes, this.ports.dettes.lister())
    if (arbitrage) suggestions.push(arbitrage)
    return suggestions
  }

  /**
   * Validation explicite du seul ajustement automatique possible :
   * poser, pour ce mois et cet objectif, une épargne nommée « Effort — … » égale au supplément calculé.
   * Un second clic ne double pas la ligne.
   */
  validerEffortEpargne(mois: string, objectifId: string): Resultat<ObjectifAnnuel> {
    if (!moisValide(mois)) return echoue('Le mois doit être au format AAAA-MM.')
    const objectif = this.ports.objectifs.obtenir(objectifId)
    if (!objectif) return echoue('Objectif introuvable.')
    const nom = `Effort — ${objectif.nom}`
    const existante = this.ports.epargnesFixes
      .lister()
      .find((epargne) => epargne.mois === mois && epargne.nom === nom)
    const precedent = existante?.montantCentimes ?? 0
    const { mois: moisCourant, annee } = decomposerMois(mois)
    const horsEffort = { ...objectif, montantAccumuleCentimes: Math.max(0, objectif.montantAccumuleCentimes - precedent) }
    const suggestion = suggererRythmeObjectif(horsEffort, moisCourant, annee)
    if (!suggestion) return echoue('Cet objectif suit déjà le rythme annuel : aucun effort à valider.')
    const delta = suggestion.chiffreCleCentimes - precedent
    if (existante) {
      this.ports.epargnesFixes.enregistrer({ ...existante, montantCentimes: suggestion.chiffreCleCentimes })
    } else {
      this.ports.epargnesFixes.enregistrer({
        id: nouvelIdentifiant(),
        mois,
        nom,
        montantCentimes: suggestion.chiffreCleCentimes,
      })
    }
    if (delta !== 0 && typeObjectif(objectif) !== 'Dette') {
      this.ports.objectifs.enregistrer({
        ...objectif,
        montantAccumuleCentimes: Math.max(0, objectif.montantAccumuleCentimes + delta),
      })
    }
    return reussi(this.ports.objectifs.obtenir(objectif.id) ?? objectif)
  }

  marquerAchatRealise(objectifId: string): Resultat<ObjectifAnnuel> {
    const objectif = this.ports.objectifs.obtenir(objectifId)
    if (!objectif) return echoue('Objectif introuvable.')
    if (typeObjectif(objectif) !== 'Achat') return echoue('Seul un objectif d\'achat peut être marqué comme réalisé.')
    const misAJour = { ...objectif, realise: true }
    this.ports.objectifs.enregistrer(misAJour)
    return reussi(misAJour)
  }

  private suivi(objectif: ObjectifAnnuel): ObjectifAnnuel {
    if (typeObjectif(objectif) !== 'Dette' || !objectif.detteId) return objectif
    const dette = this.ports.dettes.obtenir(objectif.detteId)
    const remboursements = this.ports.remboursements.lister().filter((remboursement) => remboursement.detteId === objectif.detteId)
    return suivreObjectifDette(objectif, dette, remboursements)
  }

  private preparer(commande: Omit<ObjectifAnnuel, 'id'>): Omit<ObjectifAnnuel, 'id'> {
    if (typeObjectif(commande) !== 'Dette' || !commande.detteId) return commande
    const dette = this.ports.dettes.obtenir(commande.detteId)
    if (!dette) return commande
    const remboursements = this.ports.remboursements.lister().filter((remboursement) => remboursement.detteId === dette.id)
    const evolution = etablirEvolutionDette(dette, remboursements, commande.echeance, commande.echeance.slice(0, 7))
    return {
      ...commande,
      nom: dette.nom,
      categorie: commande.categorie.trim() || 'Dette',
      annee: Number(commande.echeance.slice(0, 4)) || commande.annee,
      montantCibleAnnuelCentimes: Math.max(evolution.soldeInitialCentimes, 0),
      montantAccumuleCentimes: evolution.rembourseCentimes,
      priorite: commande.priorite || 'Moyenne',
    }
  }

  private ajouterEpargneDuMois(mois: string, nom: string, montantCentimes: number): void {
    const existante = this.ports.epargnesFixes.lister().find((epargne) => epargne.mois === mois && epargne.nom === nom)
    if (existante) {
      this.ports.epargnesFixes.enregistrer({ ...existante, montantCentimes: existante.montantCentimes + montantCentimes })
      return
    }
    this.ports.epargnesFixes.enregistrer({ id: nouvelIdentifiant(), mois, nom, montantCentimes })
  }

  private normaliser(commande: Omit<ObjectifAnnuel, 'id'>): Omit<ObjectifAnnuel, 'id'> {
    const type = typeObjectif(commande)
    return {
      ...commande,
      nom: commande.nom.trim(),
      categorie: commande.categorie.trim() || type,
      type,
      detteId: type === 'Dette' ? commande.detteId ?? null : null,
      realise: type === 'Achat' ? commande.realise === true : false,
    }
  }

  private valider(commande: Omit<ObjectifAnnuel, 'id'>): Resultat<never> | null {
    const type = typeObjectif(commande)
    return premiereErreur([
      texteObligatoire(commande.nom, 'Le nom'),
      Number.isInteger(commande.annee) && commande.annee >= 2000 && commande.annee <= 2200
        ? null
        : 'L\'année de l\'objectif est invalide.',
      montantPositif(commande.montantCibleAnnuelCentimes),
      montantPositifOuNul(commande.montantAccumuleCentimes),
      dateIsoValide(commande.echeance) ? null : 'L\'échéance est invalide.',
      (PRIORITES as readonly string[]).includes(commande.priorite) ? null : 'Priorité inconnue.',
      type !== 'Dette' || (commande.detteId && this.ports.dettes.obtenir(commande.detteId))
        ? null
        : 'Choisis une dette à rembourser.',
    ])
  }
}
