import type { PortsFinances } from '../ports/referentiel'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'
import { dateIsoValide } from '../../domaine/partage/calendrier'
import { moisObligatoire, montantPositif, montantPositifOuNul, premiereErreur, texteObligatoire } from '../validation'
import {
  appliquerRemboursement,
  detecterTensionTresorerie,
  echeancesDettePourMois,
  etablirRappelEcheance,
  EVENEMENT_TENSION,
  restaurerApresAnnulation,
  estDetteFinancement,
  frequencePaiementDette,
  moisHonore,
  obligationDettePourMois,
  periodeRemboursement,
  prochainPaiementDette,
  type Dette,
  type FrequencePaiementDette,
  type ProchainPaiementDette,
  type Remboursement,
} from '../../domaine/dettes/dette'
import { etablirPrelevements, type PrelevementMensuel } from '../../domaine/dettes/prelevement'
import { etablirFicheMensuelle } from '../../domaine/finances/ficheMensuelle'
import type { RappelEcheanceDTO } from '../dto/modelesLecture'

export interface RecuRemboursementDTO {
  id: string
  detteId: string
  mois: string
  montantVerseCentimes: number
  montantAppliqueCentimes: number
  soldeApresCentimes: number
  plafonne: boolean
  statut: Dette['statut']
  evenements: string[]
}

export interface TensionTresorerieDTO {
  totalRemboursementsMensuels: number
  resteDisponible: number
  tension: boolean
  evenement: typeof EVENEMENT_TENSION | null
}

export class ServiceDettes {
  constructor(private readonly ports: PortsFinances) {}

  lister(): Dette[] {
    return this.ports.dettes.lister()
  }

  listerRemboursements(detteId: string): Remboursement[] {
    return this.ports.remboursements.lister().filter((remboursement) => remboursement.detteId === detteId)
  }

  ajouter(commande: Omit<Dette, 'id' | 'statut'>): Resultat<Dette> {
    const erreur = this.valider(commande, false)
    if (erreur) return erreur
    const dette: Dette = {
      ...this.normaliser(commande),
      id: nouvelIdentifiant(),
      statut: 'En cours',
    }
    this.ports.dettes.enregistrer(dette)
    return reussi(dette)
  }

  modifier(commande: Omit<Dette, 'statut'>): Resultat<Dette> {
    if (!this.ports.dettes.obtenir(commande.id)) return echoue('Dette introuvable.')
    const erreur = this.valider(commande, true)
    if (erreur) return erreur
    const dette: Dette = {
      ...this.normaliser(commande),
      id: commande.id,
      statut: commande.soldeRestantDuCentimes === 0 ? 'Soldée' : 'En cours',
    }
    this.ports.dettes.enregistrer(dette)
    return reussi(dette)
  }

  obtenir(id: string): Dette | undefined {
    return this.ports.dettes.obtenir(id)
  }

  supprimer(id: string): Resultat<string> {
    if (!this.ports.dettes.obtenir(id)) return echoue('Dette introuvable.')
    this.ports.dettes.supprimer(id)
    for (const remboursement of this.listerRemboursements(id)) this.ports.remboursements.supprimer(remboursement.id)
    return reussi(id)
  }

  restaurer(dette: Dette, remboursements: readonly Remboursement[]): Resultat<Dette> {
    if (this.ports.dettes.obtenir(dette.id)) return echoue('Cette dette est déjà présente.')
    this.ports.dettes.enregistrer(dette)
    for (const remboursement of remboursements) this.ports.remboursements.enregistrer(remboursement)
    return reussi(dette)
  }

  enregistrerRemboursement(detteId: string, mois: string, montantVerseCentimes: number, periodeDemandee?: string): Resultat<RecuRemboursementDTO> {
    const dette = this.ports.dettes.obtenir(detteId)
    if (!dette) return echoue('Dette introuvable.')
    if (dette.statut === 'Soldée') return echoue('La dette est déjà soldée.')
    const periode = this.periodePourPaiement(dette, mois, periodeDemandee)
    const erreur = premiereErreur([
      moisObligatoire(mois),
      montantPositif(montantVerseCentimes),
      this.periodeValide(periode),
    ])
    if (erreur) return erreur

    const resultat = appliquerRemboursement(dette, montantVerseCentimes)
    const remboursement: Remboursement = {
      id: nouvelIdentifiant(),
      detteId,
      mois: periode.length === 10 ? periode.slice(0, 7) : mois,
      periode,
      montantVerseCentimes,
      montantAppliqueCentimes: resultat.montantAppliqueCentimes,
      soldeApresCentimes: resultat.dette.soldeRestantDuCentimes,
      plafonne: resultat.plafonne,
    }
    this.ports.dettes.enregistrer(resultat.dette)
    this.ports.remboursements.enregistrer(remboursement)
    return reussi({
      id: remboursement.id,
      detteId,
      mois,
      montantVerseCentimes,
      montantAppliqueCentimes: resultat.montantAppliqueCentimes,
      soldeApresCentimes: resultat.dette.soldeRestantDuCentimes,
      plafonne: resultat.plafonne,
      statut: resultat.dette.statut,
      evenements: resultat.evenements,
    })
  }

  annulerRemboursement(remboursementId: string): Resultat<Dette> {
    const remboursement = this.ports.remboursements.obtenir(remboursementId)
    if (!remboursement) return echoue('Remboursement introuvable.')
    const dette = this.ports.dettes.obtenir(remboursement.detteId)
    if (!dette) return echoue('Dette introuvable.')
    const restauree = restaurerApresAnnulation(dette, remboursement.montantAppliqueCentimes)
    this.ports.dettes.enregistrer(restauree)
    this.ports.remboursements.supprimer(remboursementId)
    return reussi(restauree)
  }

  prelevements(mois: string, aujourdhuiIso: string): PrelevementMensuel[] {
    return etablirPrelevements(this.ports.dettes.lister(), mois, aujourdhuiIso, (detteId, moisConcerne) => this.sommeAppliquee(detteId, moisConcerne))
  }

  /** Marque le mois comme payé en versant le minimum, plafonné au solde. */
  marquerMoisPaye(detteId: string, mois: string): Resultat<RecuRemboursementDTO> {
    const dette = this.ports.dettes.obtenir(detteId)
    if (!dette) return echoue('Dette introuvable.')
    if (dette.statut === 'Soldée') return echoue('La dette est déjà soldée.')
    const periode = this.periodePourPaiement(dette, mois)
    if (moisHonore(dette, this.sommeAppliquee(detteId, periode))) return echoue('Ce mois est déjà payé.')
    const montant = dette.paiementMinimumMensuelCentimes > 0
      ? Math.min(dette.paiementMinimumMensuelCentimes, dette.soldeRestantDuCentimes)
      : dette.soldeRestantDuCentimes
    return this.enregistrerRemboursement(detteId, mois, montant, periode)
  }

  rappels(aujourdhuiIso: string): RappelEcheanceDTO[] {
    return this.ports.dettes
      .lister()
      .map((dette) => etablirRappelEcheance(dette, aujourdhuiIso, (mois) => this.sommeAppliquee(dette.id, mois)))
      .filter((rappel) => rappel.type !== 'Aucun')
  }

  prochainsPaiements(aujourdhuiIso: string): ProchainPaiementDette[] {
    return this.ports.dettes
      .lister()
      .map((dette) => prochainPaiementDette(dette, aujourdhuiIso, (mois) => this.sommeAppliquee(dette.id, mois)))
      .filter((paiement): paiement is ProchainPaiementDette => paiement !== null)
      .sort((gauche, droite) => gauche.dateEcheance.localeCompare(droite.dateEcheance) || gauche.nom.localeCompare(droite.nom, 'fr'))
  }

  evaluerTension(mois: string): TensionTresorerieDTO {
    const fiche = etablirFicheMensuelle(
      mois,
      this.ports.entrees.lister(),
      this.ports.sortiesFixes.lister(),
      this.ports.depensesImprevues.lister(),
      this.ports.epargnesFixes.lister(),
    )
    const totalRemboursementsMensuels = this.ports.dettes
      .lister()
      .reduce((somme, dette) => somme + obligationDettePourMois(dette, mois), 0)
    const tension = detecterTensionTresorerie(totalRemboursementsMensuels, fiche.resteDisponible)
    return {
      totalRemboursementsMensuels,
      resteDisponible: fiche.resteDisponible,
      tension,
      evenement: tension ? EVENEMENT_TENSION : null,
    }
  }

  private sommeAppliquee(detteId: string, periode: string): number {
    return this.listerRemboursements(detteId)
      .filter((remboursement) => periodeRemboursement(remboursement) === periode)
      .reduce((somme, remboursement) => somme + remboursement.montantAppliqueCentimes, 0)
  }

  private periodePourPaiement(dette: Dette, mois: string, periodeDemandee?: string): string {
    if (periodeDemandee && periodeDemandee !== '') return periodeDemandee
    if (frequencePaiementDette(dette) !== 'Bihebdomadaire') return mois
    const dates = echeancesDettePourMois(dette, mois)
    const ouverte = dates.find((date) => !moisHonore(dette, this.sommeAppliquee(dette.id, date)))
    return ouverte ?? dates[0] ?? mois
  }

  private periodeValide(periode: string): string | null {
    if (moisObligatoire(periode) === null || dateIsoValide(periode)) return null
    return 'La période de paiement est invalide.'
  }

  private normaliser(commande: Omit<Dette, 'id' | 'statut'>): Omit<Dette, 'id' | 'statut'> {
    return {
      ...commande,
      nom: commande.nom.trim() || commande.creancier.trim() || 'Dette',
      creancier: commande.creancier.trim(),
      categorie: commande.categorie.trim(),
      tauxInteretAnnuelPourcent: commande.tauxInteretAnnuelPourcent,
      modePaiement: commande.modePaiement === 'Débit' || commande.modePaiement === 'Crédit' ? commande.modePaiement : null,
      frequence: this.frequenceNormalisee(commande),
    }
  }

  private frequenceNormalisee(commande: Omit<Dette, 'id' | 'statut'>): FrequencePaiementDette | null {
    if (!estDetteFinancement(commande)) return null
    return commande.frequence === 'Bihebdomadaire' ? 'Bihebdomadaire' : 'Mensuel'
  }

  private valider(commande: Omit<Dette, 'id' | 'statut'>, soldeNulAutorise: boolean): Resultat<never> | null {
    return premiereErreur([
      texteObligatoire(commande.creancier, 'Le créancier'),
      texteObligatoire(commande.categorie, 'La catégorie'),
      soldeNulAutorise ? montantPositifOuNul(commande.soldeRestantDuCentimes) : montantPositif(commande.soldeRestantDuCentimes),
      this.tauxValide(commande.tauxInteretAnnuelPourcent),
      Number.isInteger(commande.paiementMinimumMensuelCentimes) && commande.paiementMinimumMensuelCentimes >= 0
        ? null
        : 'Le paiement minimum doit être un entier de centimes, positif ou nul.',
      commande.jourEcheance == null || (Number.isInteger(commande.jourEcheance) && commande.jourEcheance >= 1 && commande.jourEcheance <= 31)
        ? null
        : 'Le jour d\'échéance doit être compris entre 1 et 31.',
      commande.echeance == null || commande.echeance === '' || dateIsoValide(commande.echeance)
        ? null
        : 'La date d\'échéance est invalide. Exemple : 11/01/2027.',
      moisObligatoire(commande.depuisMois),
      commande.modePaiement == null || commande.modePaiement === 'Débit' || commande.modePaiement === 'Crédit'
        ? null
        : 'Le mode de paiement doit être Débit ou Crédit.',
      commande.frequence == null || commande.frequence === 'Mensuel' || commande.frequence === 'Bihebdomadaire'
        ? null
        : 'La fréquence doit être chaque mois ou aux 2 semaines.',
    ])
  }

  private tauxValide(taux: number | null): string | null {
    if (taux === null) return null
    if (!Number.isFinite(taux) || taux < 0) return 'Le taux d\'intérêt annuel doit être positif ou nul.'
    return null
  }
}
