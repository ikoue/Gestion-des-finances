import { composerServices, type Services } from '../application/composerServices'
import type { ServiceCompte } from '../application/services/serviceCompte'
import type { AjustementFlux } from '../domaine/flux/fluxTresorerie'
import { dateIsoValide, semaineIso } from '../domaine/partage/calendrier'
import { echeanceFinDeMois } from '../domaine/objectifs/evolutionDette'
import type { TypeObjectif } from '../domaine/objectifs/suggestion'
import type { Resultat } from '../domaine/partage/resultat'
import type { CreneauHoraire } from '../domaine/temps/creneauHoraire'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../domaine/finances/mouvements'
import type { Dette, Remboursement } from '../domaine/dettes/dette'
import type { ObjectifAnnuel } from '../domaine/objectifs/suggestion'
import type { ObjectifMensuel } from '../domaine/objectifs/objectifMensuel'
import { ouvrirCoffreNavigateur } from '../infrastructure/navigateur/coffreComptes'
import { ouvrirStockageUtilisateur, type StockageNavigateur } from '../infrastructure/navigateur/stockageLocal'
import { aujourdhuiLocal, eurosVersCentimes, formaterEuros, minutesDepuisSaisie } from './format'
import {
  renduBilan,
  renduChoix,
  renduCompte,
  renduCoquille,
  renduSynthese,
  renduDettes,
  renduFiche,
  renduFlux,
  renduObjectifs,
  renduReglages,
  renduResultatFlux,
  renduTemps,
  CATEGORIES_SORTIE_FIXE,
  type Ecran,
  type Edition,
  type EtatInterface,
  type FormulaireFiche,
} from './pages'

const DOMAINES: readonly Edition['domaine'][] = ['creneau', 'entree', 'sortie', 'imprevu', 'epargne', 'objectif', 'objectif-mensuel', 'dette']

const coffre = ouvrirCoffreNavigateur()
const session = coffre.sessionCourante()
let services!: Services
let stockage!: StockageNavigateur
const aujourdhui = aujourdhuiLocal()

const etat: EtatInterface & { ajustement: AjustementFlux | null } = {
  ecran: 'accueil',
  mois: aujourdhui.slice(0, 7),
  semaine: semaineIso(aujourdhui),
  aujourdhui,
  message: null,
  edition: null,
  formulaireFiche: null,
  confirmationSortie: null,
  confirmationPaie: null,
  formulaireObjectif: false,
  formulaireObjectifMensuel: false,
  confirmationVersement: null,
  formulaireDette: false,
  confirmationPaiementDette: null,
  confirmationEpargneSimulee: false,
  brouillonEntree: null,
  ajustement: null,
  session: { nomAffiche: session?.nomAffiche ?? '', identifiant: session?.identifiant ?? '' },
}

const racine = document.querySelector('#app')
if (!(racine instanceof HTMLElement)) throw new Error('Point de montage #app introuvable.')
const app = racine
const DELAI_MESSAGE_MS = 4000
const DELAI_ANNULATION_MS = 8000
let minuteurMessage: number | null = null
let suppressionAnnulable: SuppressionAnnulable | null = null

type SuppressionAnnulable =
  | { domaine: 'creneau'; element: CreneauHoraire }
  | { domaine: 'entree'; element: Entree }
  | { domaine: 'sortie'; element: SortieFixe }
  | { domaine: 'imprevu'; element: DepenseImprevue }
  | { domaine: 'epargne'; element: EpargneFixe }
  | { domaine: 'objectif'; element: ObjectifAnnuel }
  | { domaine: 'objectif-mensuel'; element: ObjectifMensuel }
  | { domaine: 'dette'; element: Dette; remboursements: Remboursement[] }
let minuteurRappels: number | null = null
let rappelsMasques = false
let cleRappels = ''
let minuteurConfirmationsPayees: number | null = null
let confirmationsPayeesMasquees = false
let cleConfirmationsPayees = ''

if (session) {
  stockage = ouvrirStockageUtilisateur(session.compteId)
  services = composerServices(stockage.ports)
  restaurerVue(session.compteId)
  brancherApplication()
  afficher()
} else {
  brancherCompte(app, coffre)
}

function brancherApplication(): void {
app.addEventListener('change', (evenement) => {
  const select = evenement.target
  if (!(select instanceof HTMLSelectElement) || !select.form) return
  if (select.name === 'categorie' && select.form.dataset.action === 'sauver-sortie') {
    const libre = select.form.querySelector('[data-nom-libre]')
    if (libre instanceof HTMLElement) libre.hidden = select.value !== 'Autre'
  }
  if (select.name === 'type' && select.form.dataset.action === 'sauver-entree') {
    const rythme = select.form.querySelector('[data-rythme-paie]')
    if (rythme instanceof HTMLElement) rythme.hidden = select.value !== 'Paie'
  }
  if (select.name === 'type' && select.form.dataset.action === 'sauver-objectif') {
    select.form.querySelectorAll('[data-objectif]').forEach((bloc) => {
      if (bloc instanceof HTMLElement) bloc.hidden = bloc.dataset.objectif !== select.value
    })
  }
  if (select.name === 'nomEpargne' && select.form.dataset.action === 'sauver-objectif') {
    const libre = select.form.querySelector('[data-nom-epargne]')
    if (libre instanceof HTMLElement) libre.hidden = select.value !== 'Autre'
  }
  if (select.form.dataset.action === 'sauver-dette' && (select.name === 'categorie' || select.name === 'frequence')) {
    actualiserFrequenceDette(select.form)
  }
})

document.addEventListener('click', (evenement) => {
  const menu = app.querySelector('.menu-burger')
  if (!(menu instanceof HTMLDetailsElement) || !menu.open) return
  if (evenement.target instanceof Node && menu.contains(evenement.target)) return
  menu.open = false
})

app.addEventListener('click', (evenement) => {
  const cible = evenement.target instanceof Element ? evenement.target.closest('[data-action]') : null
  if (!(cible instanceof HTMLElement)) return
  const action = cible.dataset.action
  if (action === 'imprimer-bilan') {
    window.print()
    return
  }
  if (action === 'accueil') {
    etat.ecran = 'accueil'
    etat.edition = null
    etat.formulaireFiche = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.formulaireObjectif = false
    etat.formulaireObjectifMensuel = false
    etat.confirmationVersement = null
    etat.formulaireDette = false
    etat.confirmationPaiementDette = null
    etat.confirmationEpargneSimulee = false
    etat.message = null
    etat.ajustement = null
    afficher()
    return
  }
  if (action === 'service') {
    etat.ecran = cible.dataset.service === 'temps' ? 'temps' : 'fiche'
    etat.edition = null
    etat.formulaireFiche = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.formulaireObjectif = false
    etat.formulaireObjectifMensuel = false
    etat.confirmationVersement = null
    etat.formulaireDette = false
    etat.confirmationPaiementDette = null
    etat.confirmationEpargneSimulee = false
    etat.message = null
    etat.ajustement = null
    afficher()
    return
  }
  if (action === 'naviguer') {
    etat.ecran = (cible.dataset.ecran ?? 'fiche') as Ecran
    etat.edition = null
    etat.formulaireFiche = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.formulaireObjectif = false
    etat.formulaireObjectifMensuel = false
    etat.confirmationVersement = null
    etat.formulaireDette = false
    etat.confirmationPaiementDette = null
    etat.confirmationEpargneSimulee = false
    etat.message = null
    afficher()
    return
  }
  if (action === 'ouvrir-formulaire' && estFormulaire(cible.dataset.formulaire)) {
    etat.ecran = 'fiche'
    etat.edition = null
    etat.formulaireFiche = cible.dataset.formulaire
    etat.brouillonEntree = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'fermer-formulaire') {
    etat.edition = null
    etat.formulaireFiche = null
    etat.brouillonEntree = null
    afficher()
    return
  }
  if (action === 'editer' && estDomaine(cible.dataset.domaine)) {
    etat.edition = { domaine: cible.dataset.domaine, id: cible.dataset.id ?? '' }
    etat.formulaireFiche = estFormulaire(cible.dataset.domaine) ? cible.dataset.domaine : etat.formulaireFiche
    etat.brouillonEntree = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.confirmationVersement = null
    etat.formulaireObjectif = cible.dataset.domaine === 'objectif'
    etat.formulaireObjectifMensuel = cible.dataset.domaine === 'objectif-mensuel'
    etat.formulaireDette = cible.dataset.domaine === 'dette'
    etat.confirmationPaiementDette = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'preparer-paiement-sortie') {
    etat.confirmationSortie = cible.dataset.id ?? null
    etat.confirmationPaie = null
    etat.edition = null
    etat.formulaireFiche = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'preparer-paie') {
    etat.confirmationPaie = cible.dataset.rythme && cible.dataset.date
      ? { rythmeId: cible.dataset.rythme, datePrevue: cible.dataset.date }
      : null
    etat.confirmationSortie = null
    etat.edition = null
    etat.formulaireFiche = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'annuler-paie') {
    etat.confirmationPaie = null
    afficher()
    return
  }
  if (action === 'annuler-paiement-sortie') {
    etat.confirmationSortie = null
    afficher()
    return
  }
  if (action === 'reporter-reconduction') {
    memoriserReconductionReportee(etat.mois)
    afficher()
    return
  }
  if (action === 'reprendre-sorties') {
    const source = moisPrecedentDe(etat.mois)
    const resultat = services.finances.mouvements.reconduireSortiesFixes(source, etat.mois)
    if (!resultat.ok) {
      etat.message = { ton: 'erreur', texte: resultat.message }
      afficher()
      return
    }
    etat.message = { ton: 'info', texte: `${resultat.valeur.length} sortie(s) fixe(s) reprise(s) pour ${etat.mois}.` }
    afficher()
    return
  }
  if (action === 'supprimer' && estDomaine(cible.dataset.domaine)) {
    const domaine = cible.dataset.domaine
    const id = cible.dataset.id ?? ''
    const capture = capturerSuppression(domaine, id)
    const resultat = supprimer(domaine, id)
    if (!resultat.ok) {
      publier(resultat, 'Élément supprimé.')
      return
    }
    suppressionAnnulable = capture
    etat.message = { ton: 'info', texte: 'Élément supprimé.', annulation: Boolean(capture) }
    etat.edition = null
    etat.formulaireFiche = null
    afficher()
    return
  }
  if (action === 'annuler-suppression') {
    const resultat = restaurerSuppression()
    suppressionAnnulable = null
    publier(resultat, 'Suppression annulée.')
    return
  }
  if (action === 'ouvrir-objectif') {
    etat.formulaireObjectif = true
    etat.formulaireObjectifMensuel = false
    etat.edition = null
    etat.confirmationVersement = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'fermer-objectif') {
    etat.formulaireObjectif = false
    etat.formulaireObjectifMensuel = false
    etat.edition = null
    afficher()
    return
  }
  if (action === 'ouvrir-objectif-mensuel') {
    etat.formulaireObjectifMensuel = true
    etat.formulaireObjectif = false
    etat.edition = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'fermer-objectif-mensuel') {
    etat.formulaireObjectifMensuel = false
    etat.edition = null
    afficher()
    return
  }
  if (action === 'realiser-achat') {
    publier(services.finances.objectifs.marquerAchatRealise(cible.dataset.id ?? ''), 'Achat marqué comme réalisé.')
    return
  }
  if (action === 'annuler-versement') {
    etat.confirmationVersement = null
    afficher()
    return
  }
  if (action === 'confirmer-versement') {
    const versement = etat.confirmationVersement
    if (!versement) return
    const resultat = services.finances.objectifs.verser(versement.id, etat.mois, versement.montantCentimes)
    if (!resultat.ok) {
      etat.message = { ton: 'erreur', texte: resultat.message }
      afficher()
      return
    }
    etat.confirmationVersement = null
    etat.message = { ton: 'info', texte: `Versement enregistré : ${formaterEuros(versement.montantCentimes)}. Le cumul et l'épargne du mois ont avancé.` }
    afficher()
    return
  }
  if (action === 'valider-effort') {
    publier(services.finances.objectifs.validerEffortEpargne(etat.mois, cible.dataset.id ?? ''), 'Effort d\'épargne enregistré pour ce mois. Le cumul de l\'objectif a avancé du même montant.')
    return
  }
  if (action === 'annuler-remboursement') {
    publier(services.finances.dettes.annulerRemboursement(cible.dataset.id ?? ''), 'Remboursement annulé, solde restauré.')
    return
  }
  if (action === 'ouvrir-dette') {
    etat.formulaireDette = true
    etat.edition = null
    etat.confirmationPaiementDette = null
    etat.message = null
    afficher()
    return
  }
  if (action === 'fermer-dette') {
    etat.formulaireDette = false
    etat.edition = null
    afficher()
    return
  }
  if (action === 'preparer-paiement-dette') {
    const id = cible.dataset.id ?? ''
    etat.confirmationPaiementDette = id
      ? { id, mois: cible.dataset.mois || etat.mois, periode: cible.dataset.periode || cible.dataset.mois || etat.mois }
      : null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.edition = null
    etat.formulaireDette = false
    etat.message = null
    afficher()
    return
  }
  if (action === 'annuler-paiement-dette') {
    etat.confirmationPaiementDette = null
    afficher()
    return
  }
  if (action === 'solde-depart-zero') {
    publier(services.finances.soldeDepart.enregistrer(0, etat.mois), 'Solde de départ enregistré : 0,00 $.')
    return
  }
  if (action === 'decider-reste') {
    const choix = cible.dataset.choix
    if (choix !== 'epargne' && choix !== 'budget' && choix !== 'reporte') return
    const messages = {
      epargne: 'Le reste du mois précédent a été mis de côté.',
      budget: 'Le reste du mois précédent a été réinséré dans le budget.',
      reporte: 'Le reste du mois précédent est reporté, sans transfert.',
    }
    publier(services.finances.restePrecedent.decider(etat.mois, choix), messages[choix])
    return
  }
  if (action === 'mois-decale') {
    const delta = Number(cible.dataset.delta)
    if (delta !== -1 && delta !== 1) return
    etat.mois = decalerMois(etat.mois, delta)
    etat.ajustement = null
    etat.edition = null
    etat.formulaireFiche = null
    etat.brouillonEntree = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.confirmationVersement = null
    etat.confirmationPaiementDette = null
    etat.confirmationEpargneSimulee = false
    etat.message = null
    afficher()
    return
  }
  if (action === 'viser') {
    document.getElementById(cible.dataset.cible ?? '')?.scrollIntoView({ block: 'center' })
    return
  }
  if (action === 'enregistrer-epargne') {
    etat.confirmationEpargneSimulee = true
    etat.message = null
    afficher()
    return
  }
  if (action === 'annuler-epargne-simulee') {
    etat.confirmationEpargneSimulee = false
    afficher()
    return
  }
  if (action === 'confirmer-epargne-simulee') {
    const total = lireAjustement().totalEpargnesFixes
    const resultat = services.finances.flux.enregistrerEpargneSimulee(etat.mois, total)
    if (!resultat.ok) {
      etat.message = { ton: 'erreur', texte: resultat.message }
      afficher()
      return
    }
    etat.confirmationEpargneSimulee = false
    etat.ajustement = null
    etat.message = { ton: 'info', texte: 'Épargne simulée enregistrée.' }
    afficher()
    return
  }
  if (action === 'deconnecter') {
    coffre.deconnecter()
    location.reload()
    return
  }
  if (action === 'reinitialiser') {
    const service = cible.dataset.service === 'temps' ? 'temps' : 'finances'
    const message = service === 'temps'
      ? 'Remplacer l\'emploi du temps de ce compte par l\'exemple ?'
      : 'Remplacer les finances de ce compte par l\'exemple ?'
    if (window.confirm(message)) stockage.reinitialiserExemple(service)
  }
  if (action === 'vider') {
    const service = cible.dataset.service === 'temps' ? 'temps' : 'finances'
    const message = service === 'temps'
      ? 'Effacer l\'emploi du temps de ce compte ?'
      : 'Effacer les finances de ce compte ?'
    if (window.confirm(message)) stockage.vider(service)
  }
})

app.addEventListener('submit', (evenement) => {
  const form = evenement.target
  if (!(form instanceof HTMLFormElement)) return
  evenement.preventDefault()
  const action = form.dataset.action ?? ''
  const donnees = new FormData(form)
  if (action === 'sauver-creneau') return sauverCreneau(donnees)
  if (action === 'sauver-solde-depart') return sauverSoldeDepart(donnees)
  if (action === 'sauver-entree') return sauverEntree(donnees)
  if (action === 'sauver-sortie') return sauverSortie(donnees)
  if (action === 'sauver-imprevu') return sauverImprevu(donnees)
  if (action === 'sauver-epargne') return sauverEpargne(donnees)
  if (action === 'sauver-objectif') return sauverObjectif(donnees)
  if (action === 'sauver-objectif-mensuel') return sauverObjectifMensuel(donnees)
  if (action === 'sauver-dette') return sauverDette(donnees)
  if (action === 'rembourser') return rembourser(donnees)
  if (action === 'confirmer-paiement-dette') return confirmerPaiementDette(donnees)
  if (action === 'verser') return verser(donnees)
  if (action === 'reconduire-sorties') return reconduire('sorties', donnees)
  if (action === 'reconduire-epargnes') return reconduire('epargnes', donnees)
  if (action === 'confirmer-sortie-payee') return confirmerSortiePayee(donnees)
  if (action === 'definir-rythme-paie') return definirRythmePaie(donnees)
  if (action === 'confirmer-paie') return confirmerPaie(donnees)
})

app.addEventListener('change', (evenement) => {
  const cible = evenement.target
  if (!(cible instanceof HTMLInputElement)) return
  if (cible.id === 'mois') {
    etat.mois = cible.value
    etat.ajustement = null
    etat.edition = null
    etat.formulaireFiche = null
    etat.brouillonEntree = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.confirmationVersement = null
    etat.confirmationPaiementDette = null
    etat.confirmationEpargneSimulee = false
    etat.message = null
    afficher()
  }
  if (cible.id === 'semaine') {
    etat.semaine = cible.value
    etat.edition = null
    afficher()
  }
})

app.addEventListener('input', (evenement) => {
  const cible = evenement.target
  if (!(cible instanceof HTMLInputElement) || !cible.dataset.flux) return
  const ajustement = lireAjustement()
  etat.ajustement = ajustement
  for (const [nom, montant] of Object.entries(ajustement)) {
    const sortie = document.getElementById(`out-${nom}`)
    if (sortie) sortie.textContent = formaterEuros(montant)
  }
  const zone = document.getElementById('resultat-flux')
  if (zone) zone.innerHTML = renduResultatFlux(services.finances.flux.simuler(etat.mois, ajustement), services.finances.fiche.consulter(etat.mois), etat.confirmationEpargneSimulee)
})
}

function brancherCompte(racineCompte: HTMLElement, comptes: ServiceCompte): void {
  let mode: 'connexion' | 'creation' = 'connexion'
  let message: { ton: 'erreur' | 'info'; texte: string } | null = null
  const dessiner = () => {
    racineCompte.innerHTML = renduCompte(mode, message)
  }

  racineCompte.addEventListener('click', (evenement) => {
    const cible = evenement.target instanceof Element ? evenement.target.closest('[data-action]') : null
    if (!(cible instanceof HTMLElement) || cible.dataset.action !== 'basculer-auth') return
    mode = cible.dataset.mode === 'creation' ? 'creation' : 'connexion'
    message = null
    dessiner()
  })

  racineCompte.addEventListener('submit', (evenement) => {
    const form = evenement.target
    if (!(form instanceof HTMLFormElement)) return
    evenement.preventDefault()
    const donnees = new FormData(form)
    const identifiant = String(donnees.get('identifiant') ?? '')
    const motDePasse = String(donnees.get('motdepasse') ?? '')
    const promesse = form.dataset.action === 'creer-compte'
      ? comptes.creer({ identifiant, nomAffiche: String(donnees.get('nom') ?? ''), motDePasse })
      : comptes.connecter({ identifiant, motDePasse })
    void promesse.then((resultat) => {
      if (!resultat.ok) {
        message = { ton: 'erreur', texte: resultat.message }
        dessiner()
        return
      }
      location.reload()
    })
  })

  dessiner()
}

function afficher(): void {
  preparerMasquages()
  const synthese = etat.ecran === 'temps' || etat.ecran === 'accueil' || etat.ecran === 'reglages' || etat.ecran === 'fiche' || etat.ecran === 'objectifs' || etat.ecran === 'dettes' || etat.ecran === 'bilan'
    ? ''
    : renduSynthese(
      services.finances.fiche.consulter(etat.mois),
      services.finances.bilan.consulterDettes(etat.aujourdhui).totalRestantDuCentimes,
      services.finances.bilan.consulterObjectifs(),
    )
  app.innerHTML = renduCoquille(etat, corps(services), synthese)
  memoriserVue()
  programmerDisparitionMessages()
  if (etat.message) {
    document.querySelector('.banniere')?.scrollIntoView({ block: 'center' })
  } else if (etat.confirmationSortie) {
    document.getElementById('confirmation-sortie')?.scrollIntoView({ block: 'center' })
  } else if (etat.confirmationPaie) {
    document.getElementById('confirmation-paie')?.scrollIntoView({ block: 'center' })
  } else if (etat.confirmationVersement) {
    document.getElementById('confirmation-versement')?.scrollIntoView({ block: 'center' })
  } else if (etat.confirmationPaiementDette) {
    document.getElementById('confirmation-paiement-dette')?.scrollIntoView({ block: 'center' })
  } else if (etat.confirmationEpargneSimulee) {
    document.getElementById('confirmation-epargne')?.scrollIntoView({ block: 'center' })
  } else if (etat.edition || etat.formulaireFiche || etat.formulaireObjectif || etat.formulaireObjectifMensuel || etat.formulaireDette) {
    document.getElementById('formulaire-actif')?.scrollIntoView({ block: 'start' })
  }
}

function corps(cas: Services): string {
  if (etat.ecran === 'accueil') return renduChoix(etat)
  if (etat.ecran === 'reglages') return renduReglages()
  if (etat.ecran === 'temps') return renduTemps(etat, cas.temps.consulterSemaine(etat.semaine))
  if (etat.ecran === 'fiche') {
    return renduFiche(
      etat,
      cas.finances.fiche.consulter(etat.mois),
      cas.finances.mouvements.listerEntrees(etat.mois),
      cas.finances.mouvements.listerSortiesFixes(etat.mois),
      cas.finances.mouvements.listerImprevus(etat.mois),
      cas.finances.mouvements.listerEpargnes(etat.mois),
      cas.finances.dettes.evaluerTension(etat.mois),
      cas.finances.restePrecedent.consulter(etat.mois),
      cas.finances.dettes.prelevements(etat.mois, etat.aujourdhui),
      cas.finances.mouvements.echeancesSorties(etat.mois, etat.aujourdhui),
      reconductionReportee(etat.mois) ? [] : cas.finances.mouvements.sortiesAReprendre(etat.mois),
      cas.finances.mouvements.sortiesNonConfirmees(moisPrecedentDe(etat.mois)),
      moisPrecedentDe(etat.mois),
      cas.finances.paie.rythmes(),
      cas.finances.paie.paiesPrevues(etat.mois, etat.aujourdhui),
      cas.finances.dettes.lister(),
      cas.finances.dettes.prochainsPaiements(etat.aujourdhui),
      !rappelsMasques,
      !confirmationsPayeesMasquees,
      cas.finances.objectifsMensuels.comparer(etat.mois, etat.aujourdhui),
      cas.finances.objectifsMensuels.lister(etat.mois),
      cas.finances.soldeDepart.consulter(etat.mois),
    )
  }
  if (etat.ecran === 'objectifs') {
    const dettes = cas.finances.dettes.lister()
    const remboursements = dettes.flatMap((dette) => cas.finances.dettes.listerRemboursements(dette.id))
    return renduObjectifs(etat, cas.finances.objectifs.lister(), cas.finances.objectifs.suggerer(etat.mois), dettes, remboursements, cas.finances.objectifsMensuels.lister(etat.mois))
  }
  if (etat.ecran === 'dettes') {
    const dettes = cas.finances.dettes.lister()
    const remboursements = dettes.flatMap((dette) => cas.finances.dettes.listerRemboursements(dette.id))
    return renduDettes(etat, dettes, cas.finances.dettes.rappels(etat.aujourdhui), remboursements, cas.finances.dettes.evaluerTension(etat.mois), cas.finances.dettes.prelevements(etat.mois, etat.aujourdhui), cas.finances.objectifs.lister(), cas.finances.dettes.prochainsPaiements(etat.aujourdhui), !confirmationsPayeesMasquees)
  }
  if (etat.ecran === 'bilan') {
    const dettes = cas.finances.dettes.lister()
    return renduBilan(
      etat,
      cas.finances.bilan.consulterDettes(etat.aujourdhui),
      cas.finances.bilan.consulterObjectifs(),
      cas.finances.fiche.consulter(etat.mois),
      cas.finances.mouvements.listerEntrees(etat.mois),
      cas.finances.mouvements.listerSortiesFixes(etat.mois),
      cas.finances.mouvements.listerImprevus(etat.mois),
      cas.finances.mouvements.listerEpargnes(etat.mois),
      dettes,
      dettes.flatMap((dette) => cas.finances.dettes.listerRemboursements(dette.id)),
      cas.finances.objectifsMensuels.comparer(etat.mois, etat.aujourdhui),
    )
  }
  const flux = cas.finances.flux.simuler(etat.mois, lireAjustementDepuisEtat(cas))
  const fiche = cas.finances.fiche.consulter(etat.mois)
  return renduFlux(etat, flux, plafonds(fiche, flux), fiche)
}

function sauverCreneau(donnees: FormData): void {
  const debut = minutesDepuisSaisie(texte(donnees, 'debut'))
  const fin = minutesDepuisSaisie(texte(donnees, 'fin'))
  const realise = Number(texte(donnees, 'realise'))
  if (debut === null || fin === null) {
    etat.message = { ton: 'erreur', texte: 'Horaire invalide.' }
    afficher()
    return
  }
  const commande = {
    libelle: texte(donnees, 'libelle'),
    type: texte(donnees, 'type'),
    semaine: etat.semaine,
    jour: texte(donnees, 'jour'),
    debutMinutes: debut,
    finMinutes: fin,
    realiseMinutes: realise,
  }
  const id = texte(donnees, 'id')
  publier(id ? services.temps.modifier({ ...commande, id }) : services.temps.ajouter(commande), 'Créneau enregistré.')
}

function sauverSoldeDepart(donnees: FormData): void {
  const montant = eurosVersCentimes(texte(donnees, 'montant'))
  if (montant === null || montant < 0) {
    montrerErreur('Le montant est invalide. Exemple : 250 ou 250,00.')
    return
  }
  const resultat = services.finances.soldeDepart.enregistrer(montant, etat.mois)
  publier(resultat, `Solde de départ enregistré : ${formaterEuros(montant)}.`)
}

function sauverEntree(donnees: FormData): void {
  memoriserBrouillonEntree(donnees)
  const date = dateEcheanceDepuisSaisie(texte(donnees, 'date'))
  if (date === null) {
    etat.message = { ton: 'erreur', texte: 'Date invalide. Exemple : 15/11/2026.' }
    afficher()
    return
  }
  const montant = eurosVersCentimes(texte(donnees, 'montant'))
  if (montant === null || montant <= 0) {
    etat.message = { ton: 'erreur', texte: 'Montant invalide. Exemple : 12,50.' }
    afficher()
    return
  }
  const commande = {
    mois: date.slice(0, 7),
    date,
    type: texte(donnees, 'type') as 'Paie',
    libelle: texte(donnees, 'libelle'),
    montantCentimes: montant,
  }
  const id = texte(donnees, 'id')
  const resultat = id
    ? services.finances.mouvements.modifierEntree({ ...commande, id })
    : services.finances.mouvements.ajouterEntree(commande)
  const nomPaie = commande.libelle.trim() || 'Paie'
  if (resultat.ok && !id && commande.type === 'Paie' && (donnees.get('rythmePaie') === 'oui' || !services.finances.paie.rythmes().some((rythme) => rythme.libelle === nomPaie))) {
    const rythme = services.finances.paie.definirRythme({
      libelle: nomPaie,
      dateDepart: commande.date,
      dernierMontantCentimes: commande.montantCentimes,
    })
    if (!rythme.ok) {
      etat.message = { ton: 'erreur', texte: rythme.message }
      afficher()
      return
    }
  }
  if (resultat.ok) {
    etat.brouillonEntree = null
  }
  const message = resultat.ok && commande.mois !== etat.mois
    ? 'Entrée enregistrée. Les paies de ce mois restent proposées ci-dessous.'
    : 'Entrée enregistrée.'
  publier(resultat, message)
}

function memoriserBrouillonEntree(donnees: FormData): void {
  etat.brouillonEntree = {
    id: texte(donnees, 'id'),
    type: texte(donnees, 'type') || 'Paie',
    date: texte(donnees, 'date'),
    libelle: texte(donnees, 'libelle'),
    montant: texte(donnees, 'montant'),
    rythmePaie: donnees.get('rythmePaie') === 'oui',
  }
}

function sauverSortie(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const resolu = resoudreNomSortie(donnees)
  if (resolu === null) {
    etat.message = { ton: 'erreur', texte: 'Choisis un nom, ou précise-le si tu choisis Autre.' }
    afficher()
    return
  }
  const jourEcheance = jourDepuisDate(texte(donnees, 'echeance'))
  if (jourEcheance === null) {
    etat.message = { ton: 'erreur', texte: 'Indique le jour habituel de cette sortie fixe.' }
    afficher()
    return
  }
  const depuis = texte(donnees, 'depuis') || etat.mois
  if (!/^\d{4}-\d{2}$/.test(depuis)) {
    etat.message = { ton: 'erreur', texte: 'Indique le mois de début de cette sortie fixe.' }
    afficher()
    return
  }
  const id = texte(donnees, 'id')
  const actuelle = id ? services.finances.mouvements.listerSortiesFixes(etat.mois).find((sortie) => sortie.id === id) : undefined
  const habituelSaisi = texte(donnees, 'montantHabituel')
  let montantHabituelCentimes = actuelle?.montantHabituelCentimes ?? actuelle?.montantCentimes ?? montant
  if (habituelSaisi) {
    const habituel = eurosVersCentimes(habituelSaisi)
    if (habituel === null || habituel <= 0) {
      etat.message = { ton: 'erreur', texte: 'Montant habituel invalide. Exemple : 12,50.' }
      afficher()
      return
    }
    montantHabituelCentimes = habituel
  } else if (!id) {
    montantHabituelCentimes = montant
  }
  const commande = {
    mois: etat.mois,
    categorie: resolu.categorie,
    libelle: resolu.libelle,
    montantCentimes: montant,
    montantHabituelCentimes,
    depuisMois: depuis,
    jourEcheance,
  }
  const resultat = id ? services.finances.mouvements.modifierSortieFixe({ ...commande, id }) : services.finances.mouvements.ajouterSortieFixe(commande)
  const succes = resultat.ok && resultat.valeur.mois !== etat.mois
    ? `Sortie fixe enregistrée. Elle commence en ${libelleMoisDebut(resultat.valeur.mois)}.`
    : 'Sortie fixe enregistrée.'
  publier(resultat, succes)
}

function libelleMoisDebut(mois: string): string {
  const noms = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
  const [annee, numero] = mois.split('-')
  const nom = noms[Number(numero) - 1]
  return nom ? `${nom} ${annee}` : mois
}

function sauverImprevu(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const categorie = texte(donnees, 'categorie')
  const commande = {
    mois: etat.mois,
    date: texte(donnees, 'date'),
    categorie,
    tag: categorie,
    libelle: texte(donnees, 'libelle'),
    montantCentimes: montant,
  }
  const id = texte(donnees, 'id')
  const resultat = id ? services.finances.mouvements.modifierImprevu({ ...commande, id }) : services.finances.mouvements.ajouterImprevu(commande)
  const suivi = resultat.ok ? services.finances.objectifsMensuels.messageApresDepense(etat.mois, categorie) : null
  publier(resultat, suivi ? `Dépense courante enregistrée. ${suivi}` : 'Dépense courante enregistrée.')
}

function sauverEpargne(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const commande = { mois: etat.mois, nom: texte(donnees, 'nom'), montantCentimes: montant }
  const id = texte(donnees, 'id')
  publier(id ? services.finances.mouvements.modifierEpargneFixe({ ...commande, id }) : services.finances.mouvements.ajouterEpargneFixe(commande), 'Épargne fixe enregistrée.')
}

function sauverObjectifMensuel(donnees: FormData): void {
  const montant = eurosVersCentimes(texte(donnees, 'montant'))
  if (montant === null) {
    montrerErreur('Le montant est invalide. Exemple : 400 ou 400,00.')
    return
  }
  const type = texte(donnees, 'type') === 'Montant du mois' ? 'Montant du mois' : 'Budget'
  const duree = Number(texte(donnees, 'duree'))
  const commande = {
    nom: texte(donnees, 'nom'),
    type: type as 'Budget' | 'Montant du mois',
    montantCentimes: montant,
    suivi: texte(donnees, 'suivi') || texte(donnees, 'nom'),
    depuisMois: texte(donnees, 'depuis') || etat.mois,
    dureeMois: Number.isInteger(duree) ? duree : 0,
  }
  const id = texte(donnees, 'id')
  const resultat = id
    ? services.finances.objectifsMensuels.modifier({ ...commande, id })
    : services.finances.objectifsMensuels.ajouter(commande)
  if (!resultat.ok) {
    montrerErreur(resultat.message)
    return
  }
  etat.formulaireObjectifMensuel = false
  etat.edition = null
  publier(resultat, 'Objectif enregistré.')
}

function sauverObjectif(donnees: FormData): void {
  const type = texte(donnees, 'type') as TypeObjectif
  const id = texte(donnees, 'id')
  const existant = id ? services.finances.objectifs.lister().find((objectif) => objectif.id === id) : undefined
  const commande = commandeObjectif(donnees, type, existant?.priorite ?? 'Moyenne', existant?.categorie)
  if (!commande) return
  const resultat = id
    ? services.finances.objectifs.modifier({ ...commande, id, realise: existant?.realise })
    : services.finances.objectifs.ajouter(commande)
  if (!resultat.ok) {
    montrerErreur(resultat.message)
    return
  }
  etat.formulaireObjectif = false
  publier(resultat, 'Objectif enregistré.')
}

function commandeObjectif(
  donnees: FormData,
  type: TypeObjectif,
  priorite: 'Haute' | 'Moyenne' | 'Basse',
  categorieExistante: string | undefined,
): {
  nom: string
  categorie: string
  annee: number
  montantCibleAnnuelCentimes: number
  montantAccumuleCentimes: number
  echeance: string
  priorite: 'Haute' | 'Moyenne' | 'Basse'
  type: TypeObjectif
  detteId: string | null
} | null {
  if (type === 'Dette') {
    const detteId = texte(donnees, 'detteId')
    const echeance = texte(donnees, 'echeanceDette')
    if (!detteId || !echeance) {
      montrerErreur('Choisis une dette et une date.')
      return null
    }
    return {
      nom: 'Dette',
      categorie: categorieExistante || 'Dette',
      annee: Number(echeance.slice(0, 4)),
      montantCibleAnnuelCentimes: 1,
      montantAccumuleCentimes: 0,
      echeance,
      priorite,
      type,
      detteId,
    }
  }
  if (type === 'Achat') {
    const cible = eurosVersCentimes(texte(donnees, 'cibleAchat'))
    const accumule = texte(donnees, 'accumuleAchat') === '' ? 0 : eurosVersCentimes(texte(donnees, 'accumuleAchat'))
    const mois = texte(donnees, 'moisAchat')
    const nom = texte(donnees, 'nomAchat')
    if (!nom) {
      montrerErreur('Indique ce que tu veux acheter.')
      return null
    }
    if (!texte(donnees, 'cibleAchat')) {
      montrerErreur('Indique le montant de l\'achat.')
      return null
    }
    if (cible === null || cible <= 0) {
      montrerErreur('Le montant de l\'achat est invalide. Exemple : 300 ou 300,00.')
      return null
    }
    if (accumule === null) {
      montrerErreur('Le montant déjà mis de côté est invalide. Exemple : 0 ou 50,00.')
      return null
    }
    if (!/^\d{4}-\d{2}$/.test(mois)) {
      montrerErreur('Indique le mois visé.')
      return null
    }
    return {
      nom,
      categorie: categorieExistante || 'Achat',
      annee: Number(mois.slice(0, 4)),
      montantCibleAnnuelCentimes: cible,
      montantAccumuleCentimes: accumule,
      echeance: echeanceFinDeMois(mois),
      priorite,
      type,
      detteId: null,
    }
  }
  const nomChoisi = texte(donnees, 'nomEpargne')
  const nom = nomChoisi === 'Autre' ? texte(donnees, 'nomLibre') : nomChoisi
  const cible = eurosVersCentimes(texte(donnees, 'cibleEpargne'))
  const accumule = texte(donnees, 'accumule') === '' ? 0 : eurosVersCentimes(texte(donnees, 'accumule'))
  const echeance = texte(donnees, 'echeanceEpargne')
  if (!nom) {
    montrerErreur('Choisis un nom pour l\'épargne.')
    return null
  }
  if (!texte(donnees, 'cibleEpargne')) {
    montrerErreur('Indique le montant à épargner.')
    return null
  }
  if (cible === null || cible <= 0) {
    montrerErreur('Le montant à épargner est invalide. Exemple : 500 ou 500,00.')
    return null
  }
  if (accumule === null) {
    montrerErreur('Le montant déjà mis de côté est invalide. Exemple : 0 ou 50,00.')
    return null
  }
  if (!echeance) {
    montrerErreur('Indique la date de l\'épargne.')
    return null
  }
  return {
    nom,
    categorie: categorieExistante || 'Épargne',
    annee: Number(echeance.slice(0, 4)),
    montantCibleAnnuelCentimes: cible,
    montantAccumuleCentimes: accumule,
    echeance,
    priorite,
    type: 'Épargne',
    detteId: null,
  }
}

function sauverDette(donnees: FormData): void {
  const solde = eurosVersCentimes(texte(donnees, 'solde'))
  const minimumSaisi = texte(donnees, 'minimum')
  const minimum = minimumSaisi === '' ? 0 : eurosVersCentimes(minimumSaisi)
  const taux = lireTaux(texte(donnees, 'taux'))
  const echeanceSaisie = texte(donnees, 'echeance')
  const echeance = echeanceSaisie === '' ? null : dateEcheanceDepuisSaisie(echeanceSaisie)
  if (solde === null || minimum === null || taux === 'invalide' || (echeanceSaisie !== '' && echeance === null)) {
    montrerErreur('Solde, minimum, taux ou date d\'échéance invalide. Exemple de date : 11/01/2027.')
    return
  }
  const mode = texte(donnees, 'mode')
  const commande = {
    nom: texte(donnees, 'nom'),
    creancier: texte(donnees, 'creancier'),
    categorie: texte(donnees, 'categorie'),
    soldeRestantDuCentimes: solde,
    tauxInteretAnnuelPourcent: taux,
    paiementMinimumMensuelCentimes: minimum,
    jourEcheance: echeance ? Number(echeance.slice(8, 10)) : null,
    echeance,
    depuisMois: texte(donnees, 'depuis'),
    modePaiement: mode === 'Débit' || mode === 'Crédit' ? mode as 'Débit' | 'Crédit' : null,
    frequence: texte(donnees, 'frequence') === 'Bihebdomadaire' ? 'Bihebdomadaire' as const : 'Mensuel' as const,
  }
  const id = texte(donnees, 'id')
  const resultat = id ? services.finances.dettes.modifier({ ...commande, id }) : services.finances.dettes.ajouter(commande)
  if (!resultat.ok) {
    montrerErreur(resultat.message)
    return
  }
  etat.formulaireDette = false
  publier(resultat, 'Dette enregistrée.')
}

function confirmerPaiementDette(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const mois = texte(donnees, 'mois') || etat.mois
  const periode = texte(donnees, 'periode') || mois
  const resultat = services.finances.dettes.enregistrerRemboursement(texte(donnees, 'id'), mois, montant, periode)
  if (!resultat.ok) {
    etat.message = { ton: 'erreur', texte: resultat.message }
    afficher()
    return
  }
  const suite = resultat.valeur.evenements.length > 0 ? ` ${resultat.valeur.evenements.map(libelleEvenement).join(' ')}` : ''
  etat.confirmationPaiementDette = null
  relancerDisparitionConfirmationsPayees()
  etat.message = {
    ton: 'info',
    texte: `Paiement enregistré : ${formaterEuros(resultat.valeur.montantAppliqueCentimes)}. La prochaine échéance est calculée selon la fréquence.${suite}`,
  }
  afficher()
}

function rembourser(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const resultat = services.finances.dettes.enregistrerRemboursement(texte(donnees, 'id'), etat.mois, montant)
  if (!resultat.ok) {
    etat.message = { ton: 'erreur', texte: resultat.message }
    afficher()
    return
  }
  const suite = resultat.valeur.evenements.length > 0 ? ` ${resultat.valeur.evenements.map(libelleEvenement).join(' ')}` : ''
  etat.message = {
    ton: 'info',
    texte: `Remboursement appliqué : ${formaterEuros(resultat.valeur.montantAppliqueCentimes)}.${suite}`,
  }
  etat.edition = null
  afficher()
}

function verser(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  etat.confirmationVersement = { id: texte(donnees, 'id'), montantCentimes: montant }
  etat.message = null
  afficher()
}

function definirRythmePaie(donnees: FormData): void {
  const dateDepart = dateEcheanceDepuisSaisie(texte(donnees, 'dateDepart'))
  if (dateDepart === null) {
    etat.message = { ton: 'erreur', texte: 'Date invalide. Exemple : 27/11/2026.' }
    afficher()
    return
  }
  const resultat = services.finances.paie.definirRythme({
    libelle: texte(donnees, 'libelle'),
    dateDepart,
  })
  publier(resultat, 'Les dates de paie sont calculées tous les 14 jours. Le montant se saisira à chaque arrivée.')
}

function confirmerPaie(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const dateRecue = dateEcheanceDepuisSaisie(texte(donnees, 'date'))
  if (dateRecue === null) {
    etat.message = { ton: 'erreur', texte: 'Date invalide. Exemple : 11/12/2026.' }
    afficher()
    return
  }
  const resultat = services.finances.paie.confirmerPaie({
    rythmeId: texte(donnees, 'rythmeId'),
    datePrevue: texte(donnees, 'datePrevue'),
    dateRecue,
    montantCentimes: montant,
  })
  if (!resultat.ok) {
    etat.message = { ton: 'erreur', texte: resultat.message }
    afficher()
    return
  }
  etat.confirmationPaie = null
  relancerDisparitionConfirmationsPayees()
  etat.message = { ton: 'info', texte: `Paie enregistrée : ${formaterEuros(montant)}.` }
  afficher()
}

function confirmerSortiePayee(donnees: FormData): void {
  const montant = montantOuNull(donnees)
  if (montant === null) return
  const resultat = services.finances.mouvements.confirmerSortiePayee(texte(donnees, 'id'), montant)
  if (!resultat.ok) {
    etat.message = { ton: 'erreur', texte: resultat.message }
    afficher()
    return
  }
  etat.confirmationSortie = null
  relancerDisparitionConfirmationsPayees()
  etat.message = { ton: 'info', texte: `Paiement confirmé : ${formaterEuros(resultat.valeur.montantCentimes)}. Les entrées n'ont pas changé.` }
  afficher()
}

function reconduire(nature: 'sorties' | 'epargnes', donnees: FormData): void {
  const source = texte(donnees, 'source')
  const resultat = nature === 'sorties'
    ? services.finances.mouvements.reconduireSortiesFixes(source, etat.mois)
    : services.finances.mouvements.reconduireEpargnesFixes(source, etat.mois)
  if (!resultat.ok) {
    etat.message = { ton: 'erreur', texte: resultat.message }
    afficher()
    return
  }
  etat.message = { ton: 'info', texte: `${resultat.valeur.length} ligne(s) reconduite(s). Les lignes déjà présentes n'ont pas été écrasées.` }
  afficher()
}

function supprimer(domaine: Edition['domaine'], id: string): Resultat<unknown> {
  if (domaine === 'creneau') return services.temps.supprimer(id)
  if (domaine === 'entree') return services.finances.mouvements.supprimerEntree(id)
  if (domaine === 'sortie') return services.finances.mouvements.supprimerSortieFixe(id)
  if (domaine === 'imprevu') return services.finances.mouvements.supprimerImprevu(id)
  if (domaine === 'epargne') return services.finances.mouvements.supprimerEpargneFixe(id)
  if (domaine === 'objectif') return services.finances.objectifs.supprimer(id)
  if (domaine === 'objectif-mensuel') return services.finances.objectifsMensuels.supprimer(id)
  return services.finances.dettes.supprimer(id)
}

function capturerSuppression(domaine: Edition['domaine'], id: string): SuppressionAnnulable | null {
  if (domaine === 'creneau') {
    const element = services.temps.obtenir(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'entree') {
    const element = services.finances.mouvements.obtenirEntree(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'sortie') {
    const element = services.finances.mouvements.obtenirSortieFixe(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'imprevu') {
    const element = services.finances.mouvements.obtenirImprevu(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'epargne') {
    const element = services.finances.mouvements.obtenirEpargneFixe(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'objectif') {
    const element = services.finances.objectifs.obtenir(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  if (domaine === 'objectif-mensuel') {
    const element = services.finances.objectifsMensuels.obtenir(id)
    return element ? { domaine, element: structuredClone(element) } : null
  }
  const element = services.finances.dettes.obtenir(id)
  if (!element) return null
  return {
    domaine: 'dette',
    element: structuredClone(element),
    remboursements: structuredClone(services.finances.dettes.listerRemboursements(id)),
  }
}

function restaurerSuppression(): Resultat<unknown> {
  const capture = suppressionAnnulable
  if (!capture) return { ok: false, message: 'Cette suppression ne peut plus être annulée.' }
  if (capture.domaine === 'creneau') return services.temps.restaurer(capture.element)
  if (capture.domaine === 'entree') return services.finances.mouvements.restaurerEntree(capture.element)
  if (capture.domaine === 'sortie') return services.finances.mouvements.restaurerSortieFixe(capture.element)
  if (capture.domaine === 'imprevu') return services.finances.mouvements.restaurerImprevu(capture.element)
  if (capture.domaine === 'epargne') return services.finances.mouvements.restaurerEpargneFixe(capture.element)
  if (capture.domaine === 'objectif') return services.finances.objectifs.restaurer(capture.element)
  if (capture.domaine === 'objectif-mensuel') return services.finances.objectifsMensuels.restaurer(capture.element)
  return services.finances.dettes.restaurer(capture.element, capture.remboursements)
}

function montrerErreur(texte: string): void {
  etat.message = { ton: 'erreur', texte }
  const formulaire = app.querySelector('#formulaire-actif')
  if (formulaire instanceof HTMLElement) {
    let locale = formulaire.querySelector('.erreur-formulaire')
    if (!(locale instanceof HTMLElement)) {
      const actions = formulaire.querySelector('.actions-formulaire')
      const html = `<p class="banniere erreur erreur-formulaire" role="alert"></p>`
      if (actions) actions.insertAdjacentHTML('beforebegin', html)
      else formulaire.insertAdjacentHTML('beforeend', html)
      locale = formulaire.querySelector('.erreur-formulaire')
    }
    if (locale instanceof HTMLElement) {
      locale.textContent = texte
      locale.scrollIntoView({ block: 'nearest' })
    }
  }
  const existante = app.querySelector('main')?.previousElementSibling
  if (existante instanceof HTMLElement && existante.classList.contains('banniere')) {
    existante.className = 'banniere erreur'
    existante.setAttribute('role', 'alert')
    existante.textContent = texte
    if (!(formulaire instanceof HTMLElement)) existante.scrollIntoView({ block: 'nearest' })
    return
  }
  if (formulaire instanceof HTMLElement) return
  const main = app.querySelector('main')
  main?.insertAdjacentHTML('beforebegin', `<p class="banniere erreur" role="alert"></p>`)
  const creee = app.querySelector('.banniere')
  if (creee instanceof HTMLElement) {
    creee.textContent = texte
    creee.scrollIntoView({ block: 'nearest' })
  }
}

function relancerDisparitionConfirmationsPayees(): void {
  confirmationsPayeesMasquees = false
  if (minuteurConfirmationsPayees !== null) window.clearTimeout(minuteurConfirmationsPayees)
  minuteurConfirmationsPayees = null
}

function preparerMasquages(): void {
  const cle = `${etat.ecran}:${etat.mois}`
  if (cle !== cleRappels) {
    cleRappels = cle
    rappelsMasques = false
    if (minuteurRappels !== null) window.clearTimeout(minuteurRappels)
    minuteurRappels = null
  }
  if (cle !== cleConfirmationsPayees) {
    cleConfirmationsPayees = cle
    confirmationsPayeesMasquees = false
    if (minuteurConfirmationsPayees !== null) window.clearTimeout(minuteurConfirmationsPayees)
    minuteurConfirmationsPayees = null
  }
}

function programmerDisparitionMessages(): void {
  if (minuteurMessage !== null) window.clearTimeout(minuteurMessage)
  minuteurMessage = null
  if (etat.message?.ton === 'info') {
    const delai = etat.message.annulation ? DELAI_ANNULATION_MS : DELAI_MESSAGE_MS
    minuteurMessage = window.setTimeout(() => {
      minuteurMessage = null
      if (etat.message?.ton !== 'info') return
      if (etat.message.annulation) suppressionAnnulable = null
      etat.message = null
      afficher()
    }, delai)
  }

  if (etat.ecran === 'fiche' && !rappelsMasques && document.querySelector('.message-confirmation')) {
    if (minuteurRappels === null) {
      minuteurRappels = window.setTimeout(() => {
        minuteurRappels = null
        rappelsMasques = true
        afficher()
      }, DELAI_MESSAGE_MS)
    }
  } else if (minuteurRappels !== null) {
    window.clearTimeout(minuteurRappels)
    minuteurRappels = null
  }

  const confirmationsPayeesAMasquer = (etat.ecran === 'fiche' || etat.ecran === 'dettes')
    && !confirmationsPayeesMasquees
    && Boolean(document.querySelector('.confirmation-payee'))
  if (confirmationsPayeesAMasquer) {
    if (minuteurConfirmationsPayees === null) {
      minuteurConfirmationsPayees = window.setTimeout(() => {
        minuteurConfirmationsPayees = null
        confirmationsPayeesMasquees = true
        afficher()
      }, DELAI_MESSAGE_MS)
    }
    return
  }
  if (minuteurConfirmationsPayees !== null) {
    window.clearTimeout(minuteurConfirmationsPayees)
    minuteurConfirmationsPayees = null
  }
}

function publier(resultat: Resultat<unknown>, succes: string): void {
  if (resultat.ok) {
    if (succes !== 'Suppression annulée.') suppressionAnnulable = null
    etat.message = { ton: 'info', texte: succes }
    etat.edition = null
    etat.formulaireFiche = null
    etat.confirmationSortie = null
    etat.confirmationPaie = null
    etat.formulaireObjectif = false
    etat.formulaireObjectifMensuel = false
    etat.confirmationVersement = null
    etat.formulaireDette = false
    etat.confirmationPaiementDette = null
  } else {
    etat.message = { ton: 'erreur', texte: resultat.message }
  }
  afficher()
}

function actualiserFrequenceDette(formulaire: HTMLFormElement): void {
  const categorie = formulaire.querySelector('[name="categorie"]')
  const frequence = formulaire.querySelector('[name="frequence"]')
  const bloc = formulaire.querySelector('[data-frequence-financement]')
  const financement = categorie instanceof HTMLSelectElement
    && (categorie.value.toLocaleLowerCase('fr').includes('financement') || categorie.value.toLocaleLowerCase('fr').includes('affirm'))
  if (bloc instanceof HTMLElement) bloc.hidden = !financement
  const bihebdomadaire = financement && frequence instanceof HTMLSelectElement && frequence.value === 'Bihebdomadaire'
  formulaire.querySelectorAll('[data-aide-echeance]').forEach((aide) => {
    if (!(aide instanceof HTMLElement)) return
    aide.hidden = aide.dataset.aideEcheance === 'bihebdomadaire' ? !bihebdomadaire : bihebdomadaire
  })
}

function resoudreNomSortie(donnees: FormData): { libelle: string; categorie: string } | null {
  const choisi = texte(donnees, 'categorie')
  if (choisi === 'Autre') {
    const libre = texte(donnees, 'nomLibre')
    if (!libre) return null
    return { libelle: libre, categorie: 'Autre' }
  }
  if (!choisi) return null
  if (CATEGORIES_SORTIE_FIXE.includes(choisi as (typeof CATEGORIES_SORTIE_FIXE)[number])) {
    return { libelle: choisi, categorie: choisi }
  }
  return { libelle: choisi, categorie: choisi }
}

function montantOuNull(donnees: FormData): number | null {
  const montant = eurosVersCentimes(texte(donnees, 'montant'))
  if (montant === null || montant <= 0) {
    etat.message = { ton: 'erreur', texte: 'Montant invalide. Exemple : 12,50.' }
    afficher()
    return null
  }
  return montant
}

function jourDepuisDate(iso: string): number | null {
  const trouve = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!trouve) return null
  const jour = Number(trouve[3])
  if (!Number.isInteger(jour) || jour < 1 || jour > 31) return null
  return jour
}

function dateEcheanceDepuisSaisie(saisie: string): string | null {
  const francaise = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(saisie)
  if (francaise) {
    const iso = `${francaise[3]}-${francaise[2].padStart(2, '0')}-${francaise[1].padStart(2, '0')}`
    return dateIsoValide(iso) ? iso : null
  }
  return dateIsoValide(saisie) ? saisie : null
}

function lireTaux(saisie: string): number | null | 'invalide' {
  const texteTaux = saisie.trim()
  if (texteTaux === '') return null
  const normalise = texteTaux.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(normalise)) return 'invalide'
  return Number(normalise)
}

function moisPrecedentDe(mois: string): string {
  return decalerMois(mois, -1)
}

function cleReconduction(compteId: string): string {
  return `nkaplan.reconduction.v1.${compteId}`
}

function reconductionReportee(mois: string): boolean {
  if (!session) return false
  try {
    const lu = JSON.parse(localStorage.getItem(cleReconduction(session.compteId)) ?? '{}') as Record<string, string>
    return lu[mois] === 'reporte'
  } catch {
    return false
  }
}

function memoriserReconductionReportee(mois: string): void {
  if (!session) return
  let lu: Record<string, string> = {}
  try {
    lu = JSON.parse(localStorage.getItem(cleReconduction(session.compteId)) ?? '{}') as Record<string, string>
  } catch {
    lu = {}
  }
  lu[mois] = 'reporte'
  localStorage.setItem(cleReconduction(session.compteId), JSON.stringify(lu))
}

function texte(donnees: FormData, nom: string): string {
  return String(donnees.get(nom) ?? '').trim()
}

function lireAjustementDepuisEtat(cas: Services): AjustementFlux {
  if (etat.ajustement) return etat.ajustement
  const fiche = cas.finances.fiche.consulter(etat.mois)
  return {
    totalEntrees: fiche.totalEntrees,
    totalSortiesFixes: fiche.totalSortiesFixes,
    totalImprevus: fiche.totalImprevus,
    totalEpargnesFixes: fiche.totalEpargnesFixes,
  }
}

function lireAjustement(): AjustementFlux {
  const lire = (nom: string) => Number((app.querySelector(`[data-flux="${nom}"]`) as HTMLInputElement | null)?.value ?? '0')
  if (!app.querySelector('[data-flux]')) return lireAjustementDepuisEtat(services)
  return {
    totalEntrees: lire('totalEntrees'),
    totalSortiesFixes: lire('totalSortiesFixes'),
    totalImprevus: lire('totalImprevus'),
    totalEpargnesFixes: lire('totalEpargnesFixes'),
  }
}

function plafonds(fiche: { totalEntrees: number; totalSortiesFixes: number; totalImprevus: number; totalEpargnesFixes: number }, flux: AjustementFlux) {
  const plafond = (reference: number, courant: number) => Math.max(500_000, courant, Math.ceil((reference * 2) / 100) * 100)
  return {
    totalEntrees: plafond(fiche.totalEntrees, flux.totalEntrees),
    totalSortiesFixes: plafond(fiche.totalSortiesFixes, flux.totalSortiesFixes),
    totalImprevus: plafond(fiche.totalImprevus, flux.totalImprevus),
    totalEpargnesFixes: plafond(fiche.totalEpargnesFixes, flux.totalEpargnesFixes),
  }
}

function decalerMois(mois: string, delta: number): string {
  const annee = Number(mois.slice(0, 4))
  const numero = Number(mois.slice(5, 7))
  const total = annee * 12 + (numero - 1) + delta
  const anneeCible = Math.floor(total / 12)
  const moisCible = total - anneeCible * 12 + 1
  return `${anneeCible}-${String(moisCible).padStart(2, '0')}`
}

function estDomaine(valeur: string | undefined): valeur is Edition['domaine'] {
  return DOMAINES.includes(valeur as Edition['domaine'])
}

function estFormulaire(valeur: string | undefined): valeur is FormulaireFiche {
  return valeur === 'entree' || valeur === 'sortie' || valeur === 'imprevu' || valeur === 'epargne'
}

function libelleEvenement(evenement: string): string {
  if (evenement === 'RemboursementPlafonné') return 'Le versement a été limité au solde restant.'
  if (evenement === 'DetteSoldée') return 'La dette est soldée.'
  return evenement
}

function cleVue(compteId: string): string {
  return `nkaplan.vue.v1.${compteId}`
}

function restaurerVue(compteId: string): void {
  try {
    const lu = JSON.parse(localStorage.getItem(cleVue(compteId)) ?? 'null') as { ecran?: string; mois?: string; semaine?: string } | null
    if (!lu) return
    if (lu.ecran === 'temps' || lu.ecran === 'fiche' || lu.ecran === 'objectifs' || lu.ecran === 'dettes' || lu.ecran === 'bilan' || lu.ecran === 'flux' || lu.ecran === 'reglages' || lu.ecran === 'accueil') {
      etat.ecran = lu.ecran
    }
    if (typeof lu.mois === 'string' && /^\d{4}-\d{2}$/.test(lu.mois)) etat.mois = lu.mois
    if (typeof lu.semaine === 'string' && /^\d{4}-W\d{2}$/.test(lu.semaine)) etat.semaine = lu.semaine
  } catch {
    /* La vue par défaut reste l'accueil. */
  }
}

function memoriserVue(): void {
  if (!session) return
  localStorage.setItem(cleVue(session.compteId), JSON.stringify({ ecran: etat.ecran, mois: etat.mois, semaine: etat.semaine }))
}
