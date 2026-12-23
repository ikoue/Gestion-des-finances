import type { PortsTemps } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import {
  detecterChevauchements,
  horairesCoherents,
  JOURS,
  repartirHeuresHebdomadaires,
  TYPES_CRENEAU,
  type CreneauHoraire,
  type JourSemaine,
  type TypeCreneau,
} from '../../domaine/temps/creneauHoraire'
import { premiereErreur, texteObligatoire } from '../validation'
import type { SemaineDTO } from '../dto/modelesLecture'

export interface CommandeCreneau {
  id?: string
  libelle: string
  type: string
  semaine: string
  jour: string
  debutMinutes: number
  finMinutes: number
  realiseMinutes: number
}

const SEMAINE = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/

export class ServiceTemps {
  constructor(private readonly ports: PortsTemps) {}

  consulterSemaine(semaine: string): SemaineDTO {
    const creneaux = this.ports.creneaux.lister().filter((creneau) => creneau.semaine === semaine)
    const chevauchements = detecterChevauchements(creneaux)
    return {
      creneaux,
      chevauchements,
      repartition: repartirHeuresHebdomadaires(semaine, creneaux),
      evenements: chevauchements.length > 0 ? ['ChevauchementDétecté'] : [],
    }
  }

  ajouter(commande: CommandeCreneau): Resultat<CreneauHoraire> {
    const erreur = this.valider(commande)
    if (erreur) return erreur
    const creneau = this.construire(nouvelIdentifiant(), commande)
    this.ports.creneaux.enregistrer(creneau)
    return reussi(creneau)
  }

  modifier(commande: CommandeCreneau & { id: string }): Resultat<CreneauHoraire> {
    if (!this.ports.creneaux.obtenir(commande.id)) return echoue('Créneau introuvable.')
    const erreur = this.valider(commande)
    if (erreur) return erreur
    const creneau = this.construire(commande.id, commande)
    this.ports.creneaux.enregistrer(creneau)
    return reussi(creneau)
  }

  obtenir(id: string): CreneauHoraire | undefined {
    return this.ports.creneaux.obtenir(id)
  }

  supprimer(id: string): Resultat<string> {
    if (!this.ports.creneaux.obtenir(id)) return echoue('Créneau introuvable.')
    this.ports.creneaux.supprimer(id)
    return reussi(id)
  }

  restaurer(creneau: CreneauHoraire): Resultat<CreneauHoraire> {
    if (this.ports.creneaux.obtenir(creneau.id)) return echoue('Ce créneau est déjà présent.')
    this.ports.creneaux.enregistrer(creneau)
    return reussi(creneau)
  }

  private construire(id: string, commande: CommandeCreneau): CreneauHoraire {
    return {
      id,
      libelle: commande.libelle.trim(),
      type: commande.type as TypeCreneau,
      semaine: commande.semaine,
      jour: commande.jour as JourSemaine,
      debutMinutes: commande.debutMinutes,
      finMinutes: commande.finMinutes,
      realiseMinutes: commande.realiseMinutes,
    }
  }

  private valider(commande: CommandeCreneau): Resultat<never> | null {
    return premiereErreur([
      texteObligatoire(commande.libelle, 'Le libellé'),
      (TYPES_CRENEAU as readonly string[]).includes(commande.type) ? null : 'Type de créneau inconnu.',
      (JOURS as readonly string[]).includes(commande.jour) ? null : 'Jour de la semaine inconnu.',
      SEMAINE.test(commande.semaine) ? null : 'La semaine doit être au format AAAA-WSS.',
      horairesCoherents(commande.debutMinutes, commande.finMinutes)
        ? null
        : 'L\'heure de fin doit être après l\'heure de début, le même jour.',
      Number.isInteger(commande.realiseMinutes) && commande.realiseMinutes >= 0
        ? null
        : 'Les minutes réalisées doivent être un entier positif ou nul.',
    ])
  }
}
