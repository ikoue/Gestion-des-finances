import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import { dateIsoValide, moisDeLaDate } from '../../domaine/partage/calendrier'
import { dateSurRythmePaie, etablirPaiesPrevues, type PaiePrevue, type RythmePaie } from '../../domaine/finances/rythmePaie'
import { libellePaie, type Entree } from '../../domaine/finances/mouvements'
import { montantPositif, texteObligatoire } from '../validation'
import type { ServiceMouvements } from './serviceMouvements'

export class ServicePaie {
  constructor(
    private readonly ports: PortsFinances,
    private readonly mouvements: ServiceMouvements,
  ) {}

  rythme(): RythmePaie | null {
    return this.rythmes()[0] ?? null
  }

  rythmes(): RythmePaie[] {
    this.alignerRythmesSurPaies()
    return this.ports.rythmesPaie.lister()
  }

  definirRythme(commande: { libelle: string; dateDepart: string; dernierMontantCentimes?: number | null }): Resultat<RythmePaie> {
    const libelle = commande.libelle.trim()
    const erreurLibelle = texteObligatoire(libelle, 'Le nom de la paie')
    if (erreurLibelle) return echoue(erreurLibelle)
    if (!dateIsoValide(commande.dateDepart)) return echoue('La date de paie est invalide.')
    const actuel = this.rythmeDuLibelle(libelle)
    const dernier = commande.dernierMontantCentimes ?? actuel?.dernierMontantCentimes ?? null
    if (dernier !== null && (!Number.isInteger(dernier) || dernier <= 0)) {
      return echoue('Le dernier montant doit être un entier de centimes, supérieur à zéro.')
    }
    const rythme: RythmePaie = {
      id: actuel?.id ?? nouvelIdentifiant(),
      libelle,
      dateDepart: commande.dateDepart,
      dernierMontantCentimes: dernier,
    }
    this.ports.rythmesPaie.enregistrer(rythme)
    return reussi(rythme)
  }

  paiesPrevues(mois: string, aujourdhuiIso: string): PaiePrevue[] {
    const entrees = this.ports.entrees.lister()
    return this.rythmes()
      .flatMap((rythme) => etablirPaiesPrevues(rythme, entrees, mois, aujourdhuiIso))
      .sort((gauche, droite) => gauche.datePrevue.localeCompare(droite.datePrevue) || gauche.libelle.localeCompare(droite.libelle))
  }

  /**
   * Enregistre le montant réellement reçu. Tant que ce n'est pas fait,
   * la date prévue n'entre pas dans le total des entrées.
   */
  confirmerPaie(commande: {
    rythmeId: string
    datePrevue: string
    dateRecue: string
    montantCentimes: number
  }): Resultat<PaiePrevue> {
    const rythme = this.ports.rythmesPaie.obtenir(commande.rythmeId)
    if (!rythme) return echoue('Aucun rythme de paie n\'est défini.')
    if (!dateIsoValide(commande.datePrevue) || !dateIsoValide(commande.dateRecue)) {
      return echoue('La date de paie est invalide.')
    }
    const erreurMontant = montantPositif(commande.montantCentimes)
    if (erreurMontant) return echoue(erreurMontant)
    const deja = this.paiesPrevues(moisDeLaDate(commande.datePrevue), commande.dateRecue)
      .find((paie) => paie.rythmeId === commande.rythmeId && paie.datePrevue === commande.datePrevue)
    if (deja?.statut === 'Reçue') return echoue('Cette paie est déjà enregistrée.')
    const ajout = this.mouvements.ajouterEntree({
      mois: moisDeLaDate(commande.dateRecue),
      date: commande.dateRecue,
      type: 'Paie',
      libelle: rythme.libelle,
      montantCentimes: commande.montantCentimes,
      rythmePaieId: rythme.id,
      datePrevue: commande.datePrevue,
    })
    if (!ajout.ok) return ajout
    this.ports.rythmesPaie.enregistrer({ ...rythme, dernierMontantCentimes: commande.montantCentimes })
    const confirmee = this.paiesPrevues(moisDeLaDate(commande.datePrevue), commande.dateRecue)
      .find((paie) => paie.rythmeId === commande.rythmeId && paie.datePrevue === commande.datePrevue)
    return confirmee ? reussi(confirmee) : echoue('La paie a été enregistrée, mais la date prévue est introuvable.')
  }

  private rythmeDuLibelle(libelle: string): RythmePaie | null {
    return this.ports.rythmesPaie.lister().find((rythme) => rythme.libelle === libellePaie(libelle)) ?? null
  }

  /**
   * Chaque nom de paie a son propre cycle.
   * La paie de Michele ne marque pas celle de Wilson comme reçue.
   */
  private alignerRythmesSurPaies(): void {
    const groupes = new Map<string, Entree[]>()
    for (const paie of this.paiesTriees()) {
      const libelle = libellePaie(paie.libelle)
      const liste = groupes.get(libelle) ?? []
      liste.push(paie)
      groupes.set(libelle, liste)
    }
    for (const [libelle, paies] of groupes) {
      const premiere = paies[0]
      const derniere = paies[paies.length - 1]
      if (!premiere || !derniere) continue
      const actuel = this.rythmeDuLibelle(libelle)
      const dateDepart = actuel && dateSurRythmePaie(actuel.dateDepart, premiere.date)
        ? actuel.dateDepart
        : premiere.date
      if (
        actuel
        && actuel.dateDepart === dateDepart
        && actuel.dernierMontantCentimes === derniere.montantCentimes
      ) continue
      this.definirRythme({
        libelle,
        dateDepart,
        dernierMontantCentimes: derniere.montantCentimes,
      })
    }
  }

  private paiesTriees(): Entree[] {
    return this.ports.entrees.lister()
      .filter((entree) => entree.type === 'Paie')
      .sort((gauche, droite) => gauche.date.localeCompare(droite.date) || gauche.id.localeCompare(droite.id))
  }
}
