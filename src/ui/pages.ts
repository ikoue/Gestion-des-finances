import type { SemaineDTO, FicheMensuelleDTO, SuggestionDTO, RappelEcheanceDTO, BilanDettesDTO, BilanObjectifsDTO, FluxTresorerieDTO } from '../application/dto/modelesLecture'
import type { TensionTresorerieDTO } from '../application/services/serviceDettes'
import type { RestePrecedentDTO } from '../application/services/serviceRestePrecedent'
import type { PropositionSoldeDepart } from '../application/services/serviceSoldeDepart'
import type { DepenseImprevue, Entree, EpargneFixe, SortieFixe } from '../domaine/finances/mouvements'
import { TYPES_ENTREE, libelleDepenseAffiche, libelleEntreeAffiche, montantHabituelSortie } from '../domaine/finances/mouvements'
import { jourEcheanceValide, messageRappelSortie, type EcheanceSortieFixe } from '../domaine/finances/echeanceSortie'
import { prochainesPaiesDirectes, type PaiePrevue, type RythmePaie } from '../domaine/finances/rythmePaie'
import { echeanceDettePourMois, estDetteFinancement, frequencePaiementDette, premiereEcheanceDette, type Dette, type ProchainPaiementDette, type Remboursement } from '../domaine/dettes/dette'
import { libelleDateCourte, type PrelevementMensuel } from '../domaine/dettes/prelevement'
import type { ObjectifAnnuel, TypeObjectif } from '../domaine/objectifs/suggestion'
import type { ComparaisonMois, ObjectifMensuel } from '../domaine/objectifs/objectifMensuel'
import { TYPES_OBJECTIF_MENSUEL, nomAfficheObjectifMensuel, typeLieObjectif } from '../domaine/objectifs/objectifMensuel'
import type { SuiviObjectifMensuel } from '../application/services/serviceObjectifsMensuels'
import { NOMS_EPARGNE, typeObjectif } from '../domaine/objectifs/suggestion'
import { etablirEvolutionDette, type EvolutionDette } from '../domaine/objectifs/evolutionDette'
import { JOURS, TYPES_CRENEAU } from '../domaine/temps/creneauHoraire'
import { dateEcheanceEffective, decomposerMois, dernierJourDuMois } from '../domaine/partage/calendrier'
import { dessinDonut, dessinFlux, dessinRepartition } from './graphiques'
import {
  centimesVersSaisie,
  echapper,
  formaterDuree,
  formaterEuros,
  formaterPourcentage,
  saisieDepuisMinutes,
} from './format'

export type Ecran = 'accueil' | 'temps' | 'fiche' | 'objectifs' | 'dettes' | 'bilan' | 'flux' | 'reglages'

export type FormulaireFiche = 'entree' | 'sortie' | 'imprevu' | 'epargne'

export interface Edition {
  domaine: 'creneau' | 'entree' | 'sortie' | 'imprevu' | 'epargne' | 'objectif' | 'objectif-mensuel' | 'dette'
  id: string
}

export interface SessionAffichee {
  nomAffiche: string
  identifiant: string
}

export interface EtatInterface {
  ecran: Ecran
  mois: string
  semaine: string
  aujourdhui: string
  message: { ton: 'erreur' | 'info'; texte: string; annulation?: boolean } | null
  edition: Edition | null
  formulaireFiche: FormulaireFiche | null
  confirmationSortie: string | null
  confirmationPaie: { rythmeId: string; datePrevue: string } | null
  formulaireObjectif: boolean
  formulaireObjectifMensuel: boolean
  confirmationVersement: { id: string; montantCentimes: number } | null
  formulaireDette: boolean
  confirmationPaiementDette: { id: string; mois: string; periode: string } | null
  confirmationEpargneSimulee: boolean
  brouillonEntree: BrouillonEntree | null
  session: SessionAffichee
}

export interface BrouillonEntree {
  id: string
  type: string
  date: string
  libelle: string
  montant: string
  rythmePaie: boolean
}

const CHAPEAUX: Record<Exclude<Ecran, 'accueil'>, string> = {
  temps: 'Semaine',
  fiche: 'Fiche du mois',
  objectifs: 'Objectifs',
  dettes: 'Dettes',
  bilan: 'Bilan',
  flux: 'Flux de trésorerie',
  reglages: 'Réglages',
}

function renduChapeau(ecran: Ecran): string {
  if (ecran === 'accueil') return ''
  return `<header class="chapeau"><h1>${CHAPEAUX[ecran]}</h1></header>`
}

function renduMessage(message: EtatInterface['message']): string {
  if (!message) return ''
  const role = message.ton === 'erreur' ? 'alert' : 'status'
  if (message.annulation) {
    return `<p class="banniere ${message.ton} banniere-annulation" role="${role}"><span>${echapper(message.texte)}</span><button type="button" data-action="annuler-suppression">Annuler</button></p>`
  }
  return `<p class="banniere ${message.ton}" role="${role}">${echapper(message.texte)}</p>`
}

const ECRANS_FINANCES: Array<[Ecran, string]> = [
  ['fiche', 'Fiche du mois'],
  ['objectifs', 'Objectifs'],
  ['dettes', 'Dettes'],
  ['bilan', 'Bilan'],
  ['flux', 'Flux de trésorerie'],
]

export function renduCoquille(etat: EtatInterface, corps: string, synthese = ''): string {
  const accueil = etat.ecran === 'accueil'
  const finances = !accueil && etat.ecran !== 'temps' && etat.ecran !== 'reglages'
  const periode = accueil || etat.ecran === 'reglages'
    ? ''
    : finances
      ? `<div class="periode">
          <button type="button" class="discret" data-action="mois-decale" data-delta="-1" aria-label="Mois précédent">‹</button>
          <label>Mois <input id="mois" type="month" value="${echapper(etat.mois)}"></label>
          <button type="button" class="discret" data-action="mois-decale" data-delta="1" aria-label="Mois suivant">›</button>
        </div>`
      : `<label class="periode">Semaine <input id="semaine" type="week" value="${echapper(etat.semaine)}"></label>`
  return `
    <header class="barre">
      <button type="button" class="marque" data-action="accueil">NkaPlan</button>
      <details class="menu-burger">
        <summary class="burger" aria-label="Menu">
          <span></span><span></span><span></span>
        </summary>
        <nav class="panneau" aria-label="Navigation">
          <button type="button" data-action="accueil" ${accueil ? 'aria-current="page"' : ''}>Accueil</button>
          <button type="button" data-action="service" data-service="temps" ${etat.ecran === 'temps' ? 'aria-current="page"' : ''}>Temps</button>
          <button type="button" data-action="service" data-service="finances" ${finances ? 'aria-current="page"' : ''}>Finances</button>
          <button type="button" data-action="naviguer" data-ecran="reglages" ${etat.ecran === 'reglages' ? 'aria-current="page"' : ''}>Réglages</button>
          <p class="nom-menu">${echapper(etat.session.nomAffiche)}</p>
          <button type="button" class="sortie" data-action="deconnecter">Se déconnecter</button>
        </nav>
      </details>
    </header>
    ${periode ? `<div class="outil-periode">${periode}</div>` : ''}
    ${renduChapeau(etat.ecran)}
    ${finances ? `<nav class="onglets" aria-label="Finances">${ECRANS_FINANCES.map(([ecran, libelle]) => `<button type="button" data-action="naviguer" data-ecran="${ecran}" ${etat.ecran === ecran ? 'aria-current="page"' : ''}>${libelle}</button>`).join('')}</nav>` : ''}
    ${synthese}
    ${renduMessage(etat.message)}
    <main class="${etat.ecran === 'fiche' ? 'avec-ajout' : ''}">${corps}</main>`
}

export function renduChoix(etat: EtatInterface): string {
  const nom = etat.session.nomAffiche.trim()
  return `
    <section class="choix">
      <p class="salut">Bonjour ${nom ? echapper(nom) : ''}</p>
      <h1>On s’occupe de quoi maintenant ?</h1>
      <div class="choix-boutons">
        <button type="button" data-action="service" data-service="temps">Temps</button>
        <button type="button" data-action="service" data-service="finances">Finances</button>
      </div>
    </section>`
}

export function renduCompte(
  mode: 'connexion' | 'creation',
  message: { ton: 'erreur' | 'info'; texte: string } | null,
): string {
  const creation = mode === 'creation'
  return `
    <div class="ecran-compte">
      <section class="accueil">
        <p class="marque">NkaPlan</p>
        <h1>On remet de l’ordre dans sa semaine et dans ses poches.</h1>
        <p class="filet">Temps — Budget — Objectifs — Dettes</p>
      </section>
      <section class="auth">
        <h2>${creation ? 'Créer un compte' : 'Bon retour'}</h2>
        <p class="note">${creation ? 'Choisissez l’identifiant avec lequel vous reviendrez.' : 'Reprends là où tu en étais.'}</p>
        ${message ? `<p class="banniere ${message.ton}" role="${message.ton === 'erreur' ? 'alert' : 'status'}">${echapper(message.texte)}</p>` : ''}
        <form data-action="${creation ? 'creer-compte' : 'connecter'}" class="grille">
          ${creation ? '<label>Nom<input name="nom" type="text" autocomplete="name" required></label>' : ''}
          <label>Identifiant<input name="identifiant" type="text" autocomplete="username" placeholder="votre identifiant" required></label>
          <label>Mot de passe<input name="motdepasse" type="password" autocomplete="${creation ? 'new-password' : 'current-password'}" required></label>
          <button type="submit">${creation ? 'C’est parti' : 'Se connecter'}</button>
        </form>
        <button type="button" class="lien" data-action="basculer-auth" data-mode="${creation ? 'connexion' : 'creation'}">
          ${creation ? 'J’ai déjà un compte' : 'Pas encore de compte ?'}
        </button>
      </section>
    </div>`
}

export function renduSynthese(
  fiche: FicheMensuelleDTO,
  totalDettesCentimes: number,
  objectifs: BilanObjectifsDTO,
): string {
  const sortiesReelles = fiche.totalSortiesFixes + fiche.totalImprevus
  const sortiesDepassent = sortiesReelles > fiche.totalEntrees && sortiesReelles > 0
  return `
    <section class="synthese" aria-label="Indicateurs clés">
      <article>
        <p>Entrées</p>
        <strong id="synthese-entrees">${echapper(formaterEuros(fiche.totalEntrees))}</strong>
        <span>Enregistrées ce mois</span>
      </article>
      <article class="${sortiesDepassent ? 'negatif' : ''}">
        <p>Sorties fixes & dépenses courantes</p>
        <strong id="synthese-sorties">${echapper(formaterEuros(sortiesReelles))}</strong>
        <span>Fixes et dépenses courantes</span>
      </article>
      <article>
        <p>Crédits / dettes</p>
        <strong id="synthese-dettes">${echapper(formaterEuros(totalDettesCentimes))}</strong>
        <span>Solde restant dû</span>
      </article>
      <article class="${fiche.alerteDepassementEpargneFixe ? 'negatif' : ''}">
        <p>Épargnes fixes</p>
        <strong id="synthese-epargnes">${echapper(formaterEuros(fiche.totalEpargnesFixes))}</strong>
        <span>Prévues ce mois</span>
      </article>
    </section>
    ${objectifs.totalCibleCentimes > 0
      ? `<p class="synthese-objectifs">Objectifs · <strong>${echapper(formaterPourcentage(objectifs.pourcentageAtteinteCentiemes))}</strong> de la cible annuelle</p>`
      : ''}`
}

export function renduTemps(etat: EtatInterface, semaine: SemaineDTO): string {
  const enCours = semaine.creneaux.find((creneau) => etat.edition?.domaine === 'creneau' && etat.edition.id === creneau.id)
  const parId = new Map(semaine.creneaux.map((creneau) => [creneau.id, creneau.libelle]))
  return `
    <section class="carte" id="formulaire-actif">
      <h2>${enCours ? 'Modifier le créneau' : 'Ajouter un créneau'}</h2>
      <form data-action="sauver-creneau" class="grille">
        <input type="hidden" name="id" value="${echapper(enCours?.id ?? '')}">
        ${champ('Libellé', 'libelle', 'text', enCours?.libelle ?? '', true)}
        <label>Type ${choix('type', TYPES_CRENEAU, enCours?.type ?? 'Études')}</label>
        <label>Jour ${choix('jour', JOURS, enCours?.jour ?? 'Lundi')}</label>
        ${champ('Début', 'debut', 'time', enCours ? saisieDepuisMinutes(enCours.debutMinutes) : '09:00', true)}
        ${champ('Fin', 'fin', 'time', enCours ? saisieDepuisMinutes(enCours.finMinutes) : '12:00', true)}
        ${champ('Minutes réalisées', 'realise', 'number', String(enCours?.realiseMinutes ?? 180), true, 'min="0" step="1"')}
        <button type="submit">${enCours ? 'Enregistrer le créneau' : 'Ajouter le créneau'}</button>
      </form>
    </section>
    <section class="carte" id="chevauchements">
      <h2>Chevauchements</h2>
      ${semaine.chevauchements.length === 0
        ? '<p class="vide">Aucun chevauchement sur cette semaine.</p>'
        : `<ul class="alertes">${semaine.chevauchements.map((chevauchement) => `<li>Chevauchement : ${echapper(parId.get(chevauchement.premierId) ?? chevauchement.premierId)} et ${echapper(parId.get(chevauchement.secondId) ?? chevauchement.secondId)}, ${echapper(chevauchement.jour)}.</li>`).join('')}</ul>`}
    </section>
    <section class="carte">
      <h2>Répartition hebdomadaire</h2>
      <table>
        <thead><tr><th>Type</th><th>Prévu</th><th>Réalisé</th></tr></thead>
        <tbody>
          ${semaine.repartition.lignes.map((ligne) => `<tr><td>${echapper(ligne.type)}</td><td>${echapper(formaterDuree(ligne.prevuesMinutes))}</td><td>${echapper(formaterDuree(ligne.realiseesMinutes))}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><th>Total</th><td>${echapper(formaterDuree(semaine.repartition.totalPrevuesMinutes))}</td><td>${echapper(formaterDuree(semaine.repartition.totalRealiseesMinutes))}</td></tr></tfoot>
      </table>
      <p>Écart réalisé − prévu : <strong>${echapper(formaterDuree(semaine.repartition.ecartMinutes))}</strong></p>
    </section>
    <section class="carte">
      <h2>Créneaux de ${echapper(etat.semaine)}</h2>
      ${listeOuVide(semaine.creneaux, (creneau) => `
        <li>
          <div><strong>${echapper(creneau.libelle)}</strong> · ${echapper(creneau.type)} · ${echapper(creneau.jour)}
            ${echapper(saisieDepuisMinutes(creneau.debutMinutes))}–${echapper(saisieDepuisMinutes(creneau.finMinutes))}</div>
          ${actions('creneau', creneau.id)}
        </li>`)}
    </section>`
}

export function renduFiche(
  etat: EtatInterface,
  fiche: FicheMensuelleDTO,
  entrees: readonly Entree[],
  sorties: readonly SortieFixe[],
  imprevus: readonly DepenseImprevue[],
  epargnes: readonly EpargneFixe[],
  tension: TensionTresorerieDTO,
  restePrecedent: RestePrecedentDTO | null,
  prelevements: readonly PrelevementMensuel[],
  echeances: readonly EcheanceSortieFixe[],
  aReprendre: readonly SortieFixe[],
  nonConfirmeesPrecedent: readonly SortieFixe[],
  moisPrecedent: string,
  rythmesPaie: readonly RythmePaie[],
  paiesPrevues: readonly PaiePrevue[],
  dettes: readonly Dette[],
  prochainsPaiements: readonly ProchainPaiementDette[],
  messagesConfirmationVisibles = true,
  confirmationsPayeesVisibles = true,
  comparaison: ComparaisonMois | null = null,
  objectifsMensuels: readonly ObjectifMensuel[] = [],
  soldeDepart: PropositionSoldeDepart | null = null,
): string {
  const entree = entrees.find((ligne) => etat.edition?.domaine === 'entree' && etat.edition.id === ligne.id)
  const sortie = sorties.find((ligne) => etat.edition?.domaine === 'sortie' && etat.edition.id === ligne.id)
  const imprevu = imprevus.find((ligne) => etat.edition?.domaine === 'imprevu' && etat.edition.id === ligne.id)
  const epargne = epargnes.find((ligne) => etat.edition?.domaine === 'epargne' && etat.edition.id === ligne.id)
  const sortiesReelles = fiche.totalSortiesFixes + fiche.totalImprevus
  const progressionSorties = progressionPrevue(sortiesReelles, fiche.totalSortiesFixes)
  const categories = lignesCategories(sorties, imprevus)
  const formulaire = formulaireFicheOuvert(etat)
  const sortieAConfirmer = sorties.find((ligne) => ligne.id === etat.confirmationSortie)
  const paieAConfirmer = paiesPrevues.find((ligne) => (
    etat.confirmationPaie !== null
    && ligne.rythmeId === etat.confirmationPaie.rythmeId
    && ligne.datePrevue === etat.confirmationPaie.datePrevue
  ))
  const rappels = echeances.filter((ligne) => ligne.rappel)
  const prochainesPaies = prochainesPaiesDirectes(paiesPrevues)
  const paiesEnRetard = prochainesPaies.filter((ligne) => ligne.statut === 'En retard' || ligne.statut === 'Aujourd\'hui')
  return `
    ${soldeDepart ? carteSoldeDepart(soldeDepart) : ''}
    ${restePrecedent ? carteRestePrecedent(restePrecedent) : ''}
    ${aReprendre.length > 0 ? carteReconduction(aReprendre, moisPrecedent, etat.mois) : ''}
    ${messagesConfirmationVisibles && nonConfirmeesPrecedent.length > 0 ? `<p class="alerte message-confirmation">En ${echapper(moisPrecedent)}, ces sorties fixes n'ont pas été confirmées : ${nonConfirmeesPrecedent.map((sortie) => echapper(sortie.libelle)).join(', ')}.</p>` : ''}
    ${messagesConfirmationVisibles ? rappels.map((rappel) => {
      const texte = messageRappelSortie(rappel, formaterEuros)
      return texte ? `<p class="alerte message-confirmation">${echapper(texte)}</p>` : ''
    }).join('') : ''}
    ${sortieAConfirmer ? carteConfirmationSortie(sortieAConfirmer) : ''}
    ${messagesConfirmationVisibles ? paiesEnRetard.map((paie) => `<p class="alerte message-confirmation">${echapper(paie.libelle)} était prévue le ${echapper(dateSansPoint(paie.datePrevue))}. Indique le montant reçu.</p>`).join('') : ''}
    ${paieAConfirmer ? carteConfirmationPaie(paieAConfirmer) : ''}
    ${propositionsPaiementDette(prochainsPaiements)}
    ${carteConfirmationPaiementDette(etat, dettes, prochainsPaiements)}
    <section class="carte resume-mois">
      <p class="kicker">Reste disponible</p>
      <strong id="reste-disponible" class="reste-principal ${fiche.resteDisponible < 0 ? 'negatif' : ''}">${echapper(formaterEuros(fiche.resteDisponible))}</strong>
      <div class="resume-colonnes resume-court">
        <article>
          <p class="kicker">Entrées</p>
          <strong id="total-entrees">${echapper(formaterEuros(fiche.totalEntrees))}</strong>
        </article>
        <article>
          <p class="kicker">Sorties</p>
          <div class="resume-paire">
            <p><span>Prévu</span><strong id="total-sorties">${echapper(formaterEuros(fiche.totalSortiesFixes))}</strong></p>
            <p><span>Réel</span><strong id="total-sorties-reelles" class="${progressionSorties.depassement ? 'negatif' : ''}">${echapper(formaterEuros(sortiesReelles))}</strong></p>
          </div>
          ${jauge(progressionSorties.part, 'Sorties réelles par rapport aux sorties fixes', progressionSorties.depassement)}
          ${progressionSorties.depassement
            ? `<p class="alerte">${echapper(progressionSorties.texte)} · dépassement ${echapper(formaterEuros(Math.max(0, sortiesReelles - fiche.totalSortiesFixes)))}</p>`
            : ''}
        </article>
      </div>
      <p class="note detail-restant"><span>Solde net avant épargne <strong id="solde-net">${echapper(formaterEuros(fiche.soldeNetAvantEpargne))}</strong></span><span>Épargnes fixes <strong id="total-epargnes" class="${fiche.alerteDepassementEpargneFixe ? 'negatif' : ''}">${echapper(formaterEuros(fiche.totalEpargnesFixes))}</strong></span></p>
      ${fiche.messageAlerte ? `<p id="alerte-epargne" class="alerte">${echapper(fiche.messageAlerte)}</p>` : ''}
      ${tension.tension
        ? `<p id="tension-fiche" class="alerte">Tes remboursements minimums (${echapper(formaterEuros(tension.totalRemboursementsMensuels))}) dépassent ce qu'il te reste (${echapper(formaterEuros(tension.resteDisponible))}).</p>`
        : ''}
    </section>
    ${renduFormulaireFiche(etat, fiche, entree, sortie, imprevu, epargne, formulaire, objectifsMensuels)}
    ${comparaison ? renduComparaisonMois(comparaison) : ''}
    <section class="carte">
      <h2>Prochaines paies</h2>
      ${renduPaiesPrevues(etat, rythmesPaie, prochainesPaies)}
    </section>
    <section class="carte">
      <h2>Sorties fixes du mois</h2>
      <p class="note">Le montant de ce mois peut différer du montant habituel. La reconduction reprend le montant habituel.</p>
      ${listeEcheancesSorties(echeances, confirmationsPayeesVisibles)}
    </section>
    <section class="carte">
      <h2>Dépenses par catégorie</h2>
      <form data-action="reconduire-sorties" class="ligne-form reconduire-fiche">
        <label>Reconduire les sorties fixes depuis <input name="source" type="month" value="${echapper(moisPrecedentSaisie(etat.mois))}" required></label>
        <button type="submit">Reconduire</button>
      </form>
      ${categories.length === 0
        ? videGuide('Aucune sortie enregistrée pour ce mois. Ajoute une sortie fixe ou une dépense courante.', 'form-sortie', 'Ajouter une sortie fixe')
        : `<ul class="categories">
            ${categories.map((ligne) => {
              const progression = progressionPrevue(ligne.reelCentimes, ligne.prevuCentimes)
              return `<li>
                <header>
                  <strong>${echapper(ligne.libelle)}</strong>
                  <strong class="${progression.depassement ? 'negatif' : ''}">${echapper(formaterEuros(ligne.reelCentimes))}</strong>
                </header>
                <p>Prévu ${echapper(formaterEuros(ligne.prevuCentimes))} · ${echapper(progression.texte)}</p>
                ${jauge(progression.part, ligne.libelle, progression.depassement)}
              </li>`
            }).join('')}
          </ul>`}
    </section>
    <section class="carte">
      <h2>Transactions</h2>
      ${listeTransactions(entrees, sorties, imprevus, epargnes, objectifsMensuels)}
    </section>
    <section class="carte">
      <h2>Remboursements de dettes</h2>
      ${listePrelevements(prelevements, true, etat.mois, new Set(dettes.filter(estDetteFinancement).map((dette) => dette.id)), confirmationsPayeesVisibles)}
      <button type="button" class="discret" data-action="naviguer" data-ecran="dettes">Voir les dettes</button>
    </section>
    <div class="ajout-rapide" role="group" aria-label="Ajouter">
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="entree">Entrée</button>
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="sortie">Sortie fixe</button>
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="imprevu">Dépense</button>
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="epargne">Épargne</button>
    </div>`
}

function renduFormulaireFiche(
  etat: EtatInterface,
  fiche: FicheMensuelleDTO,
  entree: Entree | undefined,
  sortie: SortieFixe | undefined,
  imprevu: DepenseImprevue | undefined,
  epargne: EpargneFixe | undefined,
  formulaire: FormulaireFiche | null,
  objectifsMensuels: readonly ObjectifMensuel[] = [],
): string {
  if (!formulaire) return ''
  const categorieSortie = sortie?.categorie ?? ''
  const autreSortie = categorieSortie === 'Autre' || sortie?.libelle === 'Autre'
  if (formulaire === 'entree') {
    const brouillon = etat.brouillonEntree
    const type = brouillon?.type || entree?.type || 'Paie'
    const date = brouillon?.date || dateIsoVersFrancaise(entree?.date ?? dateParDefaut(etat))
    const libelle = brouillon?.libelle ?? entree?.libelle ?? ''
    const montant = brouillon?.montant ?? (entree ? centimesVersSaisie(entree.montantCentimes) : '')
    const rythme = brouillon?.rythmePaie ?? type === 'Paie'
    return `
    <section class="carte" id="form-entree">
      <h2>${entree ? 'Modifier l\'entrée' : 'Ajouter une entrée'}</h2>
      <form data-action="sauver-entree" class="grille" id="formulaire-actif">
        <input type="hidden" name="id" value="${echapper(brouillon?.id || entree?.id || '')}">
        <label>Type ${choix('type', TYPES_ENTREE, type)}</label>
        <label>Date
          <input name="date" type="text" inputmode="numeric" placeholder="JJ/MM/AAAA" value="${echapper(date)}" required>
          <span class="aide">Exemple : 15/11/2026. L'entrée est rangée dans le mois de cette date.</span>
        </label>
        ${champ('Libellé / source', 'libelle', 'text', libelle, false)}
        ${champ('Montant ($)', 'montant', 'text', montant, true, 'inputmode="decimal"')}
        ${entree ? '' : `<label data-rythme-paie ${type === 'Paie' ? '' : 'hidden'}><span>Elle revient toutes les deux semaines</span><input name="rythmePaie" type="checkbox" value="oui" ${rythme ? 'checked' : ''}></label>`}
        <button type="submit">${entree ? 'Enregistrer l\'entrée' : 'Ajouter l\'entrée'}</button>
        <button type="button" class="discret" data-action="fermer-formulaire">Fermer</button>
      </form>
    </section>`
  }
  if (formulaire === 'sortie') {
    return `
    <section class="carte" id="form-sortie">
      <h2>${sortie ? 'Modifier la sortie fixe' : 'Ajouter une sortie fixe'}</h2>
      <form data-action="sauver-sortie" class="grille" id="formulaire-actif">
        <input type="hidden" name="id" value="${echapper(sortie?.id ?? '')}">
        <label>Catégorie
          ${selectCategorieSortie(categorieSortie)}
        </label>
        <label data-nom-libre ${autreSortie ? '' : 'hidden'}>Nom personnalisé
          <input name="nomLibre" type="text" value="${echapper(autreSortie ? (sortie?.libelle ?? '') : '')}">
        </label>
        ${champ('Montant de ce mois ($)', 'montant', 'text', sortie ? centimesVersSaisie(sortie.montantCentimes) : '', true, 'inputmode="decimal"')}
        ${champ('Montant habituel ($)', 'montantHabituel', 'text', sortie ? centimesVersSaisie(montantHabituelSortie(sortie)) : '', false, 'inputmode="decimal"')}
        <span class="aide">Le montant habituel est celui repris les autres mois. Un rabais ou une entente ne change que le montant de ce mois.</span>
        <label>Mois de début
          <input name="depuis" type="month" value="${echapper(sortie?.depuisMois ?? etat.mois)}" required>
          <span class="aide">L'application ne compte cette sortie qu'à partir de ce mois.</span>
        </label>
        <label>Date habituelle
          <input name="echeance" type="date" value="${echapper(sortie && jourEcheanceValide(sortie.jourEcheance) ? datePourJourEcheance(sortie.jourEcheance, etat.mois) : '')}" required>
          <span class="aide">Seul le jour compte : il revient chaque mois.</span>
        </label>
        <button type="submit">${sortie ? 'Enregistrer la sortie fixe' : 'Ajouter la sortie fixe'}</button>
        <button type="button" class="discret" data-action="fermer-formulaire">Fermer</button>
      </form>
    </section>`
  }
  if (formulaire === 'imprevu') {
    return `
    <section class="carte" id="form-imprevu">
      <h2>${imprevu ? 'Modifier la dépense courante' : 'Ajouter une dépense courante'}</h2>
      <form data-action="sauver-imprevu" class="grille" id="formulaire-actif">
        <input type="hidden" name="id" value="${echapper(imprevu?.id ?? '')}">
        ${champ('Date', 'date', 'date', imprevu?.date ?? dateParDefaut(etat), true)}
        <label>Libellé
          <input name="libelle" type="text" value="${echapper(imprevu?.libelle ?? '')}">
          <span class="aide">Facultatif. Sans libellé, le type de dépense s'affiche.</span>
        </label>
        ${champ('Montant ($)', 'montant', 'text', imprevu ? centimesVersSaisie(imprevu.montantCentimes) : '', true, 'inputmode="decimal"')}
        <label>Type de dépense
          ${selectCategorieImprevu(imprevu?.categorie ?? '')}
          <span class="aide">${echapper(aideTypeDepense(imprevu?.categorie ?? '', objectifsMensuels))}</span>
        </label>
        <button type="submit">${imprevu ? 'Enregistrer la dépense' : 'Ajouter la dépense'}</button>
        <button type="button" class="discret" data-action="fermer-formulaire">Fermer</button>
      </form>
    </section>`
  }
  return `
    <section class="carte" id="form-epargne">
      <h2>${epargne ? 'Modifier l\'épargne' : 'Ajouter une épargne fixe'}</h2>
      ${fiche.messageAlerte ? `<p id="alerte-epargne-liste" class="alerte">${echapper(fiche.messageAlerte)}</p>` : ''}
      <form data-action="reconduire-epargnes" class="ligne-form">
        <label>Reconduire depuis <input name="source" type="month" value="${echapper(moisPrecedentSaisie(etat.mois))}" required></label>
        <button type="submit">Reconduire vers ${echapper(etat.mois)}</button>
      </form>
      <form data-action="sauver-epargne" class="grille" id="formulaire-actif">
        <input type="hidden" name="id" value="${echapper(epargne?.id ?? '')}">
        ${champ('Nom', 'nom', 'text', epargne?.nom ?? '', true)}
        ${champ('Montant ($)', 'montant', 'text', epargne ? centimesVersSaisie(epargne.montantCentimes) : '', true, 'inputmode="decimal"')}
        <button type="submit">${epargne ? 'Enregistrer l\'épargne' : 'Ajouter l\'épargne fixe'}</button>
        <button type="button" class="discret" data-action="fermer-formulaire">Fermer</button>
      </form>
    </section>`
}

export function renduObjectifs(
  etat: EtatInterface,
  objectifs: readonly ObjectifAnnuel[],
  suggestions: readonly SuggestionDTO[],
  dettes: readonly Dette[],
  remboursements: readonly Remboursement[],
  objectifsMensuels: readonly SuiviObjectifMensuel[] = [],
): string {
  const enCours = objectifs.find((objectif) => etat.edition?.domaine === 'objectif' && etat.edition.id === objectif.id)
  const enCoursMensuel = objectifsMensuels.find((objectif) => etat.edition?.domaine === 'objectif-mensuel' && etat.edition.id === objectif.id)
  const formulaireOuvert = etat.formulaireObjectif || Boolean(enCours)
  const formulaireMensuelOuvert = etat.formulaireObjectifMensuel || Boolean(enCoursMensuel)
  const suggestionsObjectifs = suggestions.filter((suggestion) => suggestion.code === 'RETARD_RYTHME_EPARGNE')
  const dettesEnRetard = objectifs.flatMap((objectif) => {
    if (typeObjectif(objectif) !== 'Dette' || !objectif.detteId) return []
    const dette = dettes.find((candidate) => candidate.id === objectif.detteId)
    if (!dette) return []
    const evolution = etablirEvolutionDette(dette, remboursements, objectif.echeance, etat.mois)
    return evolution.dansLesTemps || evolution.soldee ? [] : [evolution]
  })
  const versement = etat.confirmationVersement
    ? objectifs.find((objectif) => objectif.id === etat.confirmationVersement?.id)
    : undefined
  return `
    ${versement && etat.confirmationVersement ? `
    <section class="carte" id="confirmation-versement">
      <h2>Confirmer le versement</h2>
      <p>Verser ${echapper(formaterEuros(etat.confirmationVersement.montantCentimes))} sur « ${echapper(versement.nom)} » ?</p>
      <p class="note">Le cumul de l'objectif avance, et la même somme est ajoutée à l'épargne de ${echapper(etat.mois)}.</p>
      <button type="button" data-action="confirmer-versement">Confirmer le versement</button>
      <button type="button" class="discret" data-action="annuler-versement">Annuler</button>
    </section>` : ''}
    <section class="carte">
      <h2>Objectifs</h2>
      ${objectifs.length === 0
        ? `<div class="vide-guide"><p>Aucun objectif pour le moment. Une épargne, un achat, ou le remboursement d'une dette.</p><button type="button" data-action="ouvrir-objectif">Nouvel objectif</button></div>`
        : `<ul class="liste objectifs">${objectifs.map((objectif) => carteObjectif(etat, objectif, dettes, remboursements)).join('')}</ul>
           <button type="button" data-action="ouvrir-objectif">Nouvel objectif</button>`}
    </section>
    ${suggestionsObjectifs.length === 0 && dettesEnRetard.length === 0 ? '' : `
    <section class="carte">
      <h2>Pour rester dans les temps</h2>
      <ul class="suggestions">${suggestionsObjectifs.map((suggestion) => `
        <li>
          <strong>${echapper(suggestion.titre.replace('Rythme en retard — ', ''))}</strong>
          <p>${echapper(suggestion.explication)}</p>
          <button type="button" data-action="valider-effort" data-id="${echapper(suggestion.cibleId)}">Valider l'effort d'épargne</button>
        </li>`).join('')}${dettesEnRetard.map((evolution) => `
        <li>
          <strong>${echapper(evolution.nom)}</strong>
          <p>Au rythme actuel, le solde de ${echapper(formaterEuros(evolution.soldeActuelCentimes))} ne sera pas soldé à temps. Il faudrait ${echapper(formaterEuros(evolution.mensualiteNecessaireCentimes))} par mois. Les remboursements se notent dans Dettes.</p>
          <button type="button" data-action="naviguer" data-ecran="dettes">Ouvrir les dettes</button>
        </li>`).join('')}</ul>
    </section>`}
    ${formulaireOuvert ? formulaireObjectif(etat, enCours, dettes) : ''}
    <section class="carte">
      <h2>Objectifs liés aux dépenses</h2>
      <p class="note">Un budget fixe un plafond. Un montant fixe une somme à atteindre, comme un envoi à la famille. Chaque objectif est lié à un type de dépense, et tu choisis la durée : un mois, deux mois, trois mois, ou plus.</p>
      ${objectifsMensuels.length === 0
        ? `<div class="vide-guide"><p>Aucun objectif lié aux dépenses pour le moment. Un budget d'épicerie, ou un montant à envoyer à la famille.</p><button type="button" data-action="ouvrir-objectif-mensuel">Nouvel objectif lié</button></div>`
        : `<ul class="liste objectifs">${objectifsMensuels.map((objectif) => carteObjectifMensuel(objectif)).join('')}</ul>
           <button type="button" data-action="ouvrir-objectif-mensuel">Nouvel objectif lié</button>`}
    </section>
    ${formulaireMensuelOuvert ? formulaireObjectifMensuel(etat, enCoursMensuel) : ''}`
}

function carteObjectif(
  etat: EtatInterface,
  objectif: ObjectifAnnuel,
  dettes: readonly Dette[],
  remboursements: readonly Remboursement[],
): string {
  const type = typeObjectif(objectif)
  if (type === 'Dette') return carteObjectifDette(etat, objectif, dettes, remboursements)
  const reste = Math.max(0, objectif.montantCibleAnnuelCentimes - objectif.montantAccumuleCentimes)
  const moisRestants = Math.max(1, moisJusquaEcheance(etat.mois, objectif.echeance))
  const mensuel = Math.ceil(reste / moisRestants)
  return `<li>
    <div>
      <strong>${echapper(objectif.nom)}</strong> · ${echapper(type)}${objectif.realise ? ' · Réalisé' : ''}
      <br>${echapper(formaterEuros(objectif.montantAccumuleCentimes))} / ${echapper(formaterEuros(objectif.montantCibleAnnuelCentimes))}
      · avant le ${echapper(libelleDateCourte(objectif.echeance))}
      ${objectif.realise ? '' : `<br><span class="meta">Il reste ${echapper(formaterEuros(reste))}, soit ${echapper(formaterEuros(mensuel))} par mois.</span>`}
      ${jauge(partObjectif(objectif.montantAccumuleCentimes, objectif.montantCibleAnnuelCentimes), objectif.nom)}
    </div>
    ${type === 'Achat' && !objectif.realise ? `<button type="button" data-action="realiser-achat" data-id="${echapper(objectif.id)}">Achat réalisé</button>` : ''}
    ${objectif.realise ? '' : `
      <form data-action="verser" class="ligne-form">
        <input type="hidden" name="id" value="${echapper(objectif.id)}">
        <label>Versement ($) <input name="montant" type="text" inputmode="decimal" required></label>
        <button type="submit">Verser sur l'objectif et dans le mois</button>
      </form>
      <p class="note">Le versement sera confirmé avant d'être ajouté au mois.</p>`}
    ${actions('objectif', objectif.id)}
  </li>`
}

function carteObjectifDette(
  etat: EtatInterface,
  objectif: ObjectifAnnuel,
  dettes: readonly Dette[],
  remboursements: readonly Remboursement[],
): string {
  const dette = dettes.find((candidate) => candidate.id === objectif.detteId)
  if (!dette) {
    return `<li><div><strong>${echapper(objectif.nom)}</strong> · Dette<br><span class="meta">La dette liée n'est plus suivie.</span></div>${actions('objectif', objectif.id)}</li>`
  }
  const evolution = etablirEvolutionDette(dette, remboursements, objectif.echeance, etat.mois)
  return `<li>
    <div>
      <strong>${echapper(objectif.nom)}</strong> · Remboursement de dette
      <br>Solde ${echapper(formaterEuros(evolution.soldeActuelCentimes))} · remboursé ${echapper(formaterEuros(evolution.rembourseCentimes))}
      · avant le ${echapper(libelleDateCourte(objectif.echeance))}
      <br><span class="meta">${echapper(texteRythmeDette(evolution))}</span>
      ${jauge(partObjectif(evolution.rembourseCentimes, Math.max(1, evolution.soldeInitialCentimes)), dette.nom)}
      ${listeEvolutionDette(evolution)}
    </div>
    ${actions('objectif', objectif.id)}
  </li>`
}

function listeEvolutionDette(evolution: EvolutionDette): string {
  if (evolution.etapes.length === 0) return '<p class="note">Aucun remboursement enregistré pour le moment. Le solde reste celui de la dette.</p>'
  return `<ul class="liste-montants evolution">${evolution.etapes.map((etape) => `<li><span>${echapper(etape.mois)}</span><strong>− ${echapper(formaterEuros(etape.montantAppliqueCentimes))} · solde ${echapper(formaterEuros(etape.soldeApresCentimes))}</strong></li>`).join('')}</ul>`
}

function texteRythmeDette(evolution: EvolutionDette): string {
  if (evolution.soldee) return 'La dette est soldée.'
  if (evolution.moisRestants <= 0) return `La date est passée. Il reste ${formaterEuros(evolution.soldeActuelCentimes)}.`
  const rythme = evolution.dansLesTemps ? 'Le rythme actuel permet de solder avant la date.' : 'Le rythme actuel ne suffit pas pour solder avant la date.'
  return `${formaterEuros(evolution.mensualiteNecessaireCentimes)} par mois sur ${evolution.moisRestants} mois. ${rythme}`
}

function formulaireObjectif(etat: EtatInterface, enCours: ObjectifAnnuel | undefined, dettes: readonly Dette[]): string {
  const type = enCours ? typeObjectif(enCours) : 'Épargne'
  const nomEpargne = enCours && NOMS_EPARGNE.includes(enCours.nom as (typeof NOMS_EPARGNE)[number]) ? enCours.nom : enCours ? 'Autre' : ''
  return `
    <section class="carte" id="formulaire-actif">
      <h2>${enCours ? 'Modifier l\'objectif' : 'Nouvel objectif'}</h2>
      <form data-action="sauver-objectif" class="formulaire-objectif">
        <input type="hidden" name="id" value="${echapper(enCours?.id ?? '')}">
        <label>Type
          <select name="type">
            ${(['Épargne', 'Achat', 'Dette'] as TypeObjectif[]).map((valeur) => `<option value="${valeur}"${valeur === type ? ' selected' : ''}>${valeur}</option>`).join('')}
          </select>
        </label>
        <div data-objectif="Épargne" ${type === 'Épargne' ? '' : 'hidden'}>
          <label>Nom
            <select name="nomEpargne">
              <option value="" ${nomEpargne === '' ? 'selected' : ''}>Choisir</option>
              ${NOMS_EPARGNE.map((nom) => `<option value="${echapper(nom)}"${nom === nomEpargne ? ' selected' : ''}>${echapper(nom)}</option>`).join('')}
            </select>
          </label>
          <label data-nom-epargne ${nomEpargne === 'Autre' ? '' : 'hidden'}>Nom personnalisé
            <input name="nomLibre" type="text" value="${echapper(nomEpargne === 'Autre' ? (enCours?.nom ?? '') : '')}">
          </label>
          ${champ('Montant à épargner ($)', 'cibleEpargne', 'text', type === 'Épargne' && enCours ? centimesVersSaisie(enCours.montantCibleAnnuelCentimes) : '', false, 'inputmode="decimal"')}
          ${champ('Déjà mis de côté ($)', 'accumule', 'text', type === 'Épargne' && enCours ? centimesVersSaisie(enCours.montantAccumuleCentimes) : '0', false, 'inputmode="decimal"')}
          ${champ('Avant le', 'echeanceEpargne', 'date', type === 'Épargne' && enCours ? enCours.echeance : `${etat.mois.slice(0, 4)}-12-31`, false)}
        </div>
        <div data-objectif="Achat" ${type === 'Achat' ? '' : 'hidden'}>
          ${champ('Quoi', 'nomAchat', 'text', type === 'Achat' && enCours ? enCours.nom : '', false)}
          ${champ('Montant ($)', 'cibleAchat', 'text', type === 'Achat' && enCours ? centimesVersSaisie(enCours.montantCibleAnnuelCentimes) : '', false, 'inputmode="decimal"')}
          ${champ('Déjà mis de côté ($)', 'accumuleAchat', 'text', type === 'Achat' && enCours ? centimesVersSaisie(enCours.montantAccumuleCentimes) : '0', false, 'inputmode="decimal"')}
          <label>Mois visé <input name="moisAchat" type="month" value="${echapper(type === 'Achat' && enCours ? enCours.echeance.slice(0, 7) : etat.mois)}"></label>
        </div>
        <div data-objectif="Dette" ${type === 'Dette' ? '' : 'hidden'}>
          <label>Dette
            <select name="detteId">
              <option value="">Choisir une dette</option>
              ${dettes.map((dette) => `<option value="${echapper(dette.id)}"${dette.id === enCours?.detteId ? ' selected' : ''}>${echapper(dette.nom)} · ${echapper(formaterEuros(dette.soldeRestantDuCentimes))}</option>`).join('')}
            </select>
          </label>
          ${champ('Soldée avant le', 'echeanceDette', 'date', type === 'Dette' && enCours ? enCours.echeance : `${etat.mois.slice(0, 4)}-12-31`, false)}
        </div>
        ${etat.message?.ton === 'erreur' ? `<p class="banniere erreur erreur-formulaire" role="alert">${echapper(etat.message.texte)}</p>` : ''}
        <div class="actions-formulaire">
          <button type="submit">${enCours ? 'Enregistrer l\'objectif' : 'Ajouter l\'objectif'}</button>
          <button type="button" class="discret" data-action="fermer-objectif">Fermer</button>
        </div>
      </form>
    </section>`
}

function carteObjectifMensuel(objectif: SuiviObjectifMensuel): string {
  const depassement = objectif.type === 'Budget' && objectif.reelCentimes > objectif.montantCentimes
  const depenses = objectif.depensesLiees ?? []
  const duree = objectif.dureeMois ?? 1
  const periode = objectif.periode
  const libellePeriode = periode
    ? (periode.debut === periode.fin ? libelleMoisLong(periode.debut) : `${libelleMoisLong(periode.debut)} – ${libelleMoisLong(periode.fin)}`)
    : ''
  return `<li>
    <div>
      <strong>${echapper(nomAfficheObjectifMensuel(objectif))}</strong> · ${echapper(objectif.type)}
      <br><span class="meta">Lié aux dépenses ${echapper(objectif.suivi)} · ${duree === 1 ? 'Chaque mois' : `Sur ${duree} mois`}${libellePeriode ? ` · ${echapper(libellePeriode)}` : ''}</span>
      <br>${echapper(formaterEuros(objectif.reelCentimes))} / ${echapper(formaterEuros(objectif.montantCentimes))}
      <br><span class="meta">${echapper(objectif.message)}</span>
      ${jauge(objectif.montantCentimes <= 0 ? 0 : Math.min(100, (objectif.reelCentimes / objectif.montantCentimes) * 100), nomAfficheObjectifMensuel(objectif), depassement)}
      ${depenses.length === 0
        ? `<p class="meta">Aucune dépense ${echapper(objectif.suivi)} sur cette période.</p>`
        : `<ul class="liste depenses-liees">${depenses.map((depense) => `<li>
            <div>
              <strong>${echapper(libelleDepenseAffiche(depense))}</strong>
              <span class="meta">${echapper(libelleDateCourte(depense.date))} · ${echapper(depense.categorie)}</span>
            </div>
            <strong>${echapper(formaterEuros(depense.montantCentimes))}</strong>
          </li>`).join('')}</ul>`}
    </div>
    ${actions('objectif-mensuel', objectif.id)}
  </li>`
}

function formulaireObjectifMensuel(etat: EtatInterface, enCours: ObjectifMensuel | undefined): string {
  const type = enCours?.type === 'Montant du mois' ? 'Montant du mois' : 'Budget'
  return `
    <section class="carte" id="formulaire-actif">
      <h2>${enCours ? 'Modifier l\'objectif lié' : 'Nouvel objectif lié'}</h2>
      <form data-action="sauver-objectif-mensuel" class="formulaire-objectif">
        <input type="hidden" name="id" value="${echapper(enCours?.id ?? '')}">
        <label>Type
          <select name="type">
            ${TYPES_OBJECTIF_MENSUEL.map((valeur) => `<option value="${valeur}"${valeur === type ? ' selected' : ''}>${valeur}</option>`).join('')}
          </select>
        </label>
        <label>Nom
          <input name="nom" type="text" value="${echapper(enCours?.nom ?? '')}">
          <span class="aide">Facultatif. Sans nom, le type de dépense s'affiche.</span>
        </label>
        ${champ('Montant ($)', 'montant', 'text', enCours ? centimesVersSaisie(enCours.montantCentimes) : '', true, 'inputmode="decimal"')}
        <label>Type de dépense
          <select name="suivi" required>
            ${typesDepenseObjectif(enCours?.suivi ?? 'Épicerie').map((valeur) => `<option value="${echapper(valeur)}"${(enCours?.suivi ?? 'Épicerie') === valeur ? ' selected' : ''}>${echapper(valeur)}</option>`).join('')}
          </select>
          <span class="aide">Toutes les dépenses de ce type sont liées à cet objectif. Un budget Épicerie suit chaque dépense Épicerie.</span>
        </label>
        <label>Durée (mois)
          <input name="duree" type="number" min="1" max="36" step="1" value="${echapper(String(enCours?.dureeMois ?? 1))}" required>
          <span class="aide">1 pour chaque mois, 2 pour deux mois, 3 pour trois mois. Le montant vaut pour toute la période, puis la période recommence.</span>
        </label>
        <label>Mois de début
          <input name="depuis" type="month" value="${echapper(enCours?.depuisMois ?? etat.mois)}" required>
        </label>
        ${etat.message?.ton === 'erreur' ? `<p class="banniere erreur erreur-formulaire" role="alert">${echapper(etat.message.texte)}</p>` : ''}
        <div class="actions-formulaire">
          <button type="submit">${enCours ? 'Enregistrer l\'objectif' : 'Ajouter l\'objectif'}</button>
          <button type="button" class="discret" data-action="fermer-objectif-mensuel">Fermer</button>
        </div>
      </form>
    </section>`
}

function renduComparaisonMois(comparaison: ComparaisonMois): string {
  const depasse = comparaison.ecartCentimes > 0
  return `
    <section class="carte" id="comparaison-mois">
      <h2>Prévu et réel</h2>
      <p class="${depasse ? 'alerte' : 'note'}">${echapper(comparaison.message)}</p>
      <div class="repartition-chiffres">
        <p><strong>${echapper(formaterEuros(comparaison.totalPrevuCentimes))}</strong><span>Prévu</span></p>
        <p class="${depasse ? 'negatif' : 'positif'}"><strong>${echapper(formaterEuros(comparaison.totalReelCentimes))}</strong><span>Réel</span></p>
      </div>
      ${comparaison.lignes.length === 0
        ? '<p class="vide">Aucune sortie fixe ni objectif lié aux dépenses pour comparer.</p>'
        : `<ul class="liste">${comparaison.lignes.map((ligne) => `<li>
            <div>
              <strong>${echapper(ligne.libelle)}</strong>
              <br><span class="meta">${echapper(ligne.detail)}</span>
            </div>
            <strong class="${ligne.reelCentimes > ligne.prevuCentimes ? 'negatif' : ''}">${echapper(formaterEuros(ligne.reelCentimes))} / ${echapper(formaterEuros(ligne.prevuCentimes))}</strong>
          </li>`).join('')}</ul>`}
    </section>`
}

function moisJusquaEcheance(moisCourant: string, echeanceIso: string): number {
  const annee = Number(moisCourant.slice(0, 4))
  const mois = Number(moisCourant.slice(5, 7))
  const anneeFin = Number(echeanceIso.slice(0, 4))
  const moisFin = Number(echeanceIso.slice(5, 7))
  return (anneeFin - annee) * 12 + (moisFin - mois) + 1
}

export function renduDettes(
  etat: EtatInterface,
  dettes: readonly Dette[],
  rappels: readonly RappelEcheanceDTO[],
  remboursements: readonly Remboursement[],
  tension: TensionTresorerieDTO,
  prelevements: readonly PrelevementMensuel[],
  objectifs: readonly ObjectifAnnuel[],
  prochainsPaiements: readonly ProchainPaiementDette[],
  confirmationsPayeesVisibles = true,
): string {
  const enCours = dettes.find((dette) => etat.edition?.domaine === 'dette' && etat.edition.id === dette.id)
  const formulaireOuvert = etat.formulaireDette || Boolean(enCours)
  const rappelParId = new Map(rappels.map((rappel) => [rappel.detteId, rappel]))
  const prelevementParId = new Map<string, PrelevementMensuel>()
  for (const prelevement of prelevements) {
    const actuel = prelevementParId.get(prelevement.detteId)
    if (!actuel || (actuel.statut === 'Payé' && prelevement.statut !== 'Payé')) prelevementParId.set(prelevement.detteId, prelevement)
  }
  const prochainParId = new Map(prochainsPaiements.map((paiement) => [paiement.detteId, paiement]))
  return `
    ${propositionsPaiementDette(prochainsPaiements)}
    ${carteConfirmationPaiementDette(etat, dettes, prochainsPaiements)}
    ${tension.tension
      ? `<p id="tension-dettes" class="alerte">Tes remboursements minimums (${echapper(formaterEuros(tension.totalRemboursementsMensuels))}) dépassent ce qu'il te reste (${echapper(formaterEuros(tension.resteDisponible))}).</p>`
      : ''}
    <section>
      <h2>Dettes</h2>
      ${dettes.length === 0
        ? `<div class="vide-guide"><p>Aucune dette suivie pour le moment.</p><button type="button" data-action="ouvrir-dette">Nouvelle dette</button></div>`
        : `<div class="cartes-dettes">${dettes.map((dette) => carteDette(etat, dette, rappelParId.get(dette.id), prelevementParId.get(dette.id), prochainParId.get(dette.id), remboursements, objectifs, confirmationsPayeesVisibles)).join('')}</div>
           <button type="button" data-action="ouvrir-dette">Nouvelle dette</button>`}
    </section>
    ${formulaireOuvert ? formulaireDette(etat, enCours) : ''}`
}

function carteDette(
  etat: EtatInterface,
  dette: Dette,
  rappel: RappelEcheanceDTO | undefined,
  prelevement: PrelevementMensuel | undefined,
  prochain: ProchainPaiementDette | undefined,
  remboursements: readonly Remboursement[],
  objectifs: readonly ObjectifAnnuel[],
  confirmationsPayeesVisibles: boolean,
): string {
  const { annee, mois } = decomposerMois(etat.mois)
  const premiere = premiereEcheanceDette(dette)
  const dateMois = echeanceDettePourMois(dette, etat.mois) ?? premiere
  const evolution = etablirEvolutionDette(dette, remboursements, dateMois ?? dateEcheanceEffective(annee, mois, dernierJourDuMois(annee, mois)), etat.mois)
  const objectif = objectifs.find((candidat) => typeObjectif(candidat) === 'Dette' && candidat.detteId === dette.id)
  const historique = remboursements
    .filter((remboursement) => remboursement.detteId === dette.id)
    .slice()
    .sort((gauche, droite) => gauche.mois.localeCompare(droite.mois))
  const texteRappel = rappel ? texteRappelDette(rappel) : ''
  return `
    <article class="carte carte-dette">
      <h2>${echapper(dette.nom)} <span class="pastille ${dette.statut === 'Soldée' ? 'statut-ok' : ''}">${echapper(dette.statut)}</span></h2>
      <p>Solde ${echapper(formaterEuros(dette.soldeRestantDuCentimes))} · minimum ${echapper(formaterEuros(dette.paiementMinimumMensuelCentimes))} · ${prochain ? `prochaine échéance le ${echapper(libelleEcheanceDette(prochain.dateEcheance))}` : dateMois ? `échéance le ${echapper(libelleEcheanceDette(dateMois))}` : 'échéance à préciser'}</p>
      <p class="meta">${echapper(dette.creancier)} · ${echapper(dette.categorie)}${estDetteFinancement(dette) ? ` · ${frequencePaiementDette(dette) === 'Bihebdomadaire' ? 'aux 2 semaines' : 'chaque mois'}` : ''}${dette.modePaiement ? ` · ${echapper(dette.modePaiement)}` : ''}${dette.tauxInteretAnnuelPourcent === null ? '' : ` · taux ${echapper(String(dette.tauxInteretAnnuelPourcent))} %`}</p>
      ${texteRappel ? `<p class="${classeRappel(rappel?.type ?? '')}">${echapper(texteRappel)}</p>` : ''}
      ${objectif ? `<p class="note">À solder avant le ${echapper(libelleDateCourte(objectif.echeance))}.</p>` : ''}
      ${prochain ? `<p class="note">Prochain paiement le ${echapper(libelleEcheanceDette(prochain.dateEcheance))}.</p>` : ''}
      ${boutonPaiementDette(dette, prelevement, prochain, confirmationsPayeesVisibles)}
      <p class="meta">Déjà remboursé ${echapper(formaterEuros(evolution.rembourseCentimes))} sur ${echapper(formaterEuros(evolution.soldeInitialCentimes))}.</p>
      ${jauge(partObjectif(evolution.rembourseCentimes, Math.max(1, evolution.soldeInitialCentimes)), dette.nom)}
      ${historique.length === 0
        ? '<p class="note">Aucun remboursement enregistré pour le moment. Le solde reste celui de la dette.</p>'
        : `<ul class="liste-montants evolution">${historique.map((remboursement) => `<li><span>${echapper(libellePeriodeRemboursement(remboursement))} · appliqué ${echapper(formaterEuros(remboursement.montantAppliqueCentimes))}${remboursement.plafonne ? ' · limité au solde' : ''}</span><strong>solde ${echapper(formaterEuros(remboursement.soldeApresCentimes))}</strong><button type="button" class="discret" data-action="annuler-remboursement" data-id="${echapper(remboursement.id)}">Annuler</button></li>`).join('')}</ul>`}
      ${actions('dette', dette.id)}
    </article>`
}

function boutonPaiementDette(dette: Dette, prelevement: PrelevementMensuel | undefined, prochain: ProchainPaiementDette | undefined, confirmationsPayeesVisibles: boolean): string {
  if (dette.statut === 'Soldée') return ''
  if (prochain?.aConfirmer) {
    return `<button type="button" data-action="preparer-paiement-dette" data-id="${echapper(dette.id)}" data-mois="${echapper(prochain.mois)}" data-periode="${echapper(prochain.periode)}">Confirmer si c'est payé</button>`
  }
  if (!prelevement) return ''
  if (prelevement.statut === 'Payé') return confirmationsPayeesVisibles ? '<p class="note confirmation-payee">Mois payé.</p>' : ''
  return `<button type="button" data-action="preparer-paiement-dette" data-id="${echapper(dette.id)}">Payer ce mois</button>`
}

function propositionsPaiementDette(prochainsPaiements: readonly ProchainPaiementDette[]): string {
  const aConfirmer = prochainsPaiements.filter((paiement) => paiement.aConfirmer)
  if (aConfirmer.length === 0) return ''
  return aConfirmer.map((paiement) => `
    <section class="carte decision-reste">
      <p>Le paiement de « ${echapper(paiement.nom)} » prévu le ${echapper(libelleEcheanceDette(paiement.dateEcheance))} : confirme s'il a été fait.</p>
      <p class="note">Montant proposé ${echapper(formaterEuros(paiement.montantCentimes))}. Après confirmation, la prochaine échéance sera calculée selon la fréquence.</p>
      <div class="decision-actions">
        <button type="button" data-action="preparer-paiement-dette" data-id="${echapper(paiement.detteId)}" data-mois="${echapper(paiement.mois)}" data-periode="${echapper(paiement.periode)}">Indiquer si c'est payé</button>
      </div>
    </section>`).join('')
}

function texteRappelDette(rappel: RappelEcheanceDTO): string {
  if (!rappel.dateEcheance || rappel.type === 'Aucun') return ''
  const quand = libelleEcheanceDette(rappel.dateEcheance)
  if (rappel.type === 'Retard') return `En retard depuis le ${quand}`
  if (rappel.type === 'Jour J') return `Échéance aujourd'hui, le ${quand}`
  if (rappel.type === 'Préventif') return `Échéance le ${quand}`
  return ''
}

function carteConfirmationPaiementDette(
  etat: EtatInterface,
  dettes: readonly Dette[],
  prochainsPaiements: readonly ProchainPaiementDette[],
): string {
  const confirmation = etat.confirmationPaiementDette
  const dette = confirmation ? dettes.find((candidate) => candidate.id === confirmation.id) : undefined
  if (!confirmation || !dette || dette.statut === 'Soldée') return ''
  const propose = Math.min(
    dette.paiementMinimumMensuelCentimes > 0 ? dette.paiementMinimumMensuelCentimes : dette.soldeRestantDuCentimes,
    dette.soldeRestantDuCentimes,
  )
  const prochain = prochainsPaiements.find((paiement) => paiement.detteId === dette.id && paiement.periode === confirmation.periode)
    ?? prochainsPaiements.find((paiement) => paiement.detteId === dette.id && paiement.mois === confirmation.mois)
  const date = prochain?.dateEcheance ?? (confirmation.periode.length === 10 ? confirmation.periode : echeanceDettePourMois(dette, confirmation.mois))
  return `
    <section class="carte decision-reste" id="confirmation-paiement-dette">
      <h2>Confirmer le paiement</h2>
      <p>${date ? `Le paiement de « ${echapper(dette.nom)} » prévu le ${echapper(libelleEcheanceDette(date))} a-t-il été fait ?` : `Payer « ${echapper(dette.nom)} » pour ${echapper(confirmation.mois)} ?`} Le solde actuel est ${echapper(formaterEuros(dette.soldeRestantDuCentimes))}.</p>
      <p class="note">Le montant proposé est ${echapper(formaterEuros(propose))}. Tu peux le corriger. Le solde de la dette baisse. Les entrées et les sorties fixes ne changent pas. Ensuite, la prochaine échéance sera calculée selon la fréquence.</p>
      <form data-action="confirmer-paiement-dette" class="ligne-form">
        <input type="hidden" name="id" value="${echapper(dette.id)}">
        <input type="hidden" name="mois" value="${echapper(confirmation.mois)}">
        <input type="hidden" name="periode" value="${echapper(confirmation.periode)}">
        <label>Montant payé ($) <input name="montant" type="text" inputmode="decimal" value="${echapper(centimesVersSaisie(propose))}" required></label>
        <button type="submit">Confirmer le paiement</button>
        <button type="button" class="discret" data-action="annuler-paiement-dette">Annuler</button>
      </form>
    </section>`
}

function formulaireDette(etat: EtatInterface, enCours: Dette | undefined): string {
  const financement = Boolean(enCours && estDetteFinancement(enCours))
  const frequence = enCours ? frequencePaiementDette(enCours) : 'Mensuel'
  return `
    <section class="carte" id="formulaire-actif">
      <h2>${enCours ? 'Modifier la dette' : 'Nouvelle dette'}</h2>
      <form data-action="sauver-dette" class="grille">
        <input type="hidden" name="id" value="${echapper(enCours?.id ?? '')}">
        ${champ('Nom (optionnel)', 'nom', 'text', enCours?.nom ?? '', false)}
        ${champ('Créancier', 'creancier', 'text', enCours?.creancier ?? '', true)}
        <label>Catégorie
          ${selectCategorieDette(enCours?.categorie ?? '')}
          <span class="aide">Regroupe la dette dans le bilan. Un financement, comme Affirm, reste une dette : le paiement revient à date fixe, chaque mois ou aux 2 semaines.</span>
        </label>
        <label data-frequence-financement ${financement ? '' : 'hidden'}>Fréquence
          <select name="frequence">
            <option value="Mensuel" ${frequence === 'Mensuel' ? 'selected' : ''}>Chaque mois</option>
            <option value="Bihebdomadaire" ${frequence === 'Bihebdomadaire' ? 'selected' : ''}>Aux 2 semaines</option>
          </select>
          <span class="aide">Les prochaines échéances sont calculées à partir de la date indiquée, selon cette fréquence.</span>
        </label>
        <label>Mode de paiement
          <select name="mode">
            <option value="" ${enCours?.modePaiement ? '' : 'selected'}>Non précisé</option>
            <option value="Débit" ${enCours?.modePaiement === 'Débit' ? 'selected' : ''}>Débit</option>
            <option value="Crédit" ${enCours?.modePaiement === 'Crédit' ? 'selected' : ''}>Crédit</option>
          </select>
          <span class="aide">Optionnel. Indique si le prélèvement passe par un compte ou une carte.</span>
        </label>
        ${champ('Solde restant dû ($)', 'solde', 'text', enCours ? centimesVersSaisie(enCours.soldeRestantDuCentimes) : '', true, 'inputmode="decimal"')}
        ${champ('Taux annuel % (optionnel)', 'taux', 'text', enCours?.tauxInteretAnnuelPourcent === null || enCours?.tauxInteretAnnuelPourcent === undefined ? '' : String(enCours.tauxInteretAnnuelPourcent).replace('.', ','), false)}
        ${champ('Paiement minimum ($) (optionnel)', 'minimum', 'text', enCours && enCours.paiementMinimumMensuelCentimes > 0 ? centimesVersSaisie(enCours.paiementMinimumMensuelCentimes) : '', false, 'inputmode="decimal"')}
        <label>Date d'échéance (optionnel)
          <input name="echeance" type="text" inputmode="numeric" placeholder="JJ/MM/AAAA" value="${echapper(enCours ? dateEcheancePourFormulaire(enCours) : '')}">
          <span class="aide" data-aide-echeance="mensuel" ${financement && frequence === 'Bihebdomadaire' ? 'hidden' : ''}>Exemple : 11/01/2027. Le jour revient ensuite chaque mois. Le 29, 30 ou 31 tombe le dernier jour si le mois est plus court. Sans date, aucun rappel n'est envoyé.</span>
          <span class="aide" data-aide-echeance="bihebdomadaire" ${financement && frequence === 'Bihebdomadaire' ? '' : 'hidden'}>Exemple : 11/01/2027. Les échéances suivantes tombent tous les 14 jours. Sans date, aucun rappel n'est envoyé.</span>
        </label>
        <label>Mois de début du suivi
          <input name="depuis" type="month" value="${echapper(enCours?.depuisMois ?? etat.mois)}" required>
          <span class="aide">Mois à partir duquel cette dette est prise en compte dans le suivi.</span>
        </label>
        <button type="submit">${enCours ? 'Enregistrer la dette' : 'Ajouter la dette'}</button>
        <button type="button" class="discret" data-action="fermer-dette">Fermer</button>
      </form>
    </section>`
}

export function renduBilan(
  etat: EtatInterface,
  dettes: BilanDettesDTO,
  objectifs: BilanObjectifsDTO,
  fiche: FicheMensuelleDTO,
  entrees: readonly Entree[],
  sorties: readonly SortieFixe[],
  imprevus: readonly DepenseImprevue[],
  epargnes: readonly EpargneFixe[],
  dettesCompletes: readonly Dette[],
  remboursements: readonly Remboursement[],
  comparaison: ComparaisonMois | null = null,
): string {
  const sansDette = dettes.lignes.length === 0
  const sansObjectif = objectifs.progressions.length === 0
  const plusieursDettes = dettes.lignes.length > 1
  const depenses = fiche.totalSortiesFixes + fiche.totalImprevus
  const vide = fiche.totalEntrees <= 0 && depenses <= 0
  return `
    <section class="carte repartition bilan-ecran">
      <h2>Le mois</h2>
      <div class="repartition-chiffres">
        <p><strong>${echapper(formaterEuros(fiche.totalEntrees))}</strong><span>Entrées</span></p>
        <p><strong>${echapper(formaterEuros(depenses))}</strong><span>Dépenses</span></p>
        <p class="${fiche.resteDisponible < 0 ? 'negatif' : 'positif'}"><strong>${echapper(formaterEuros(fiche.resteDisponible))}</strong><span>Reste disponible</span></p>
      </div>
      ${vide
        ? `<div class="vide-guide"><p>Aucun montant pour ce mois.</p><button type="button" data-action="naviguer" data-ecran="fiche">Ouvrir la fiche</button></div>`
        : `${dessinRepartition(fiche.totalEntrees, lignesSankey(fiche), fiche.soldeNetAvantEpargne, sourcesSankey(fiche))}
           ${listeMontants([
             ...sourcesSankey(fiche),
             ...lignesSankey(fiche),
             { libelle: 'Excédent disponible', montantCentimes: Math.max(0, fiche.soldeNetAvantEpargne) },
           ])}`}
    </section>
    ${comparaison ? renduComparaisonMois(comparaison) : ''}
    <section class="deux bilan-ecran">
      <article class="carte">
        <h2>Dettes</h2>
        ${sansDette
          ? `<div class="vide-guide">
              <p>Aucune dette enregistrée pour le moment.</p>
              <button type="button" data-action="naviguer" data-ecran="dettes">Ajouter une dette</button>
            </div>`
          : `<p class="total-dettes-bilan"><span>Total des dettes</span><strong>${echapper(formaterEuros(dettes.totalRestantDuCentimes))}</strong></p>
            ${plusieursDettes ? `${dessinDonut(dettes.tranches.map((tranche) => ({
              libelle: tranche.libelle,
              montantCentimes: tranche.montantCentimes,
              pourcentageCentiemes: tranche.pourcentageCentiemes,
            })), formaterEuros(dettes.totalRestantDuCentimes), 'legende-dettes')}
            <ul class="curseurs-bilan">${dettes.tranches.map((tranche) => `<li><span>${echapper(tranche.libelle)}</span>${jauge(tranche.pourcentageCentiemes / 100, tranche.libelle)}<strong>${echapper(formaterPourcentage(tranche.pourcentageCentiemes))}</strong></li>`).join('')}</ul>` : ''}
            <table>
              <thead><tr><th>Dette</th><th>Créancier</th><th>Solde</th><th>Rappel</th></tr></thead>
              <tbody>
                ${dettes.lignes.map((ligne) => `<tr><td><button type="button" class="lien-page" data-action="naviguer" data-ecran="dettes">${echapper(ligne.nom)}</button></td><td>${echapper(ligne.creancier)}</td><td>${echapper(formaterEuros(ligne.soldeRestantDuCentimes))}</td><td>${echapper(ligne.typeRappel === 'Aucun' ? '—' : ligne.typeRappel)}</td></tr>`).join('')}
              </tbody>
              <tfoot>
                <tr class="total"><td colspan="2">Total des dettes</td><td>${echapper(formaterEuros(dettes.totalRestantDuCentimes))}</td><td></td></tr>
              </tfoot>
            </table>`}
      </article>
      <article class="carte">
        <h2>Objectifs</h2>
        ${sansObjectif
          ? `<div class="vide-guide">
              <p>Aucun objectif pour le moment.</p>
              <button type="button" data-action="naviguer" data-ecran="objectifs">Créer un objectif</button>
            </div>`
          : `<ul class="liste">${objectifs.progressions.map((ligne) => `<li>
              <div>
                <button type="button" class="lien-page" data-action="naviguer" data-ecran="objectifs">${echapper(ligne.nom)}</button>
                · ${echapper(formaterEuros(ligne.accumuleCentimes))} / ${echapper(formaterEuros(ligne.cibleCentimes))}
                ${ligne.cibleCentimes <= 0 ? '' : ` · ${echapper(formaterPourcentage(ligne.pourcentageCentiemes))}`}
                ${jauge(ligne.pourcentageCentiemes / 100, ligne.nom)}
              </div>
            </li>`).join('')}</ul>`}
      </article>
    </section>
    ${renduReleve(etat, fiche, entrees, sorties, imprevus, epargnes, dettes, objectifs, dettesCompletes, remboursements)}`
}

const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

function libelleMoisLong(mois: string): string {
  const decompose = decomposerMois(mois)
  const nom = MOIS_LONGS[decompose.mois - 1] ?? mois
  return `${nom.charAt(0).toUpperCase()}${nom.slice(1)} ${decompose.annee}`
}

function tableauReleve(entetes: readonly string[], lignes: readonly (readonly string[])[], total?: readonly [string, string]): string {
  if (lignes.length === 0) return '<p class="vide">Aucune ligne pour ce mois.</p>'
  return `<div class="tableau-defile"><table>
    <thead><tr>${entetes.map((entete) => `<th>${echapper(entete)}</th>`).join('')}</tr></thead>
    <tbody>
      ${lignes.map((ligne) => `<tr>${ligne.map((cellule) => `<td>${cellule}</td>`).join('')}</tr>`).join('')}
      ${total ? `<tr class="total"><td colspan="${entetes.length - 1}">${echapper(total[0])}</td><td>${echapper(total[1])}</td></tr>` : ''}
    </tbody>
  </table></div>`
}

function renduReleve(
  etat: EtatInterface,
  fiche: FicheMensuelleDTO,
  entrees: readonly Entree[],
  sorties: readonly SortieFixe[],
  imprevus: readonly DepenseImprevue[],
  epargnes: readonly EpargneFixe[],
  dettes: BilanDettesDTO,
  objectifs: BilanObjectifsDTO,
  dettesCompletes: readonly Dette[],
  remboursements: readonly Remboursement[],
): string {
  const nom = etat.session.nomAffiche.trim()
  const entreesTriees = [...entrees].sort((gauche, droite) => gauche.date.localeCompare(droite.date) || gauche.libelle.localeCompare(droite.libelle, 'fr'))
  const sortiesTriees = [...sorties].sort((gauche, droite) => gauche.libelle.localeCompare(droite.libelle, 'fr'))
  const imprevusTries = [...imprevus].sort((gauche, droite) => gauche.date.localeCompare(droite.date) || libelleDepenseAffiche(gauche).localeCompare(libelleDepenseAffiche(droite), 'fr'))
  const epargnesTriees = [...epargnes].sort((gauche, droite) => gauche.nom.localeCompare(droite.nom, 'fr'))
  const remboursementsMois = remboursements.filter((ligne) => ligne.mois === etat.mois)
  const nomDette = new Map(dettesCompletes.map((dette) => [dette.id, dette.nom]))
  return `
    <section class="carte releve" id="releve-bilan">
      <div class="releve-entete">
        <div>
          <p class="seulement-impression marque-releve">NkaPlan</p>
          <h2>Relevé du mois</h2>
          <p class="note">${nom ? `${echapper(nom)} · ` : ''}${echapper(libelleMoisLong(etat.mois))}</p>
        </div>
        <button type="button" data-action="imprimer-bilan">Imprimer</button>
      </div>
      <h3>Entrées</h3>
      ${tableauReleve(
        ['Date', 'Type', 'Libellé', 'Montant'],
        entreesTriees.map((ligne) => [echapper(libelleDateCourte(ligne.date)), echapper(ligne.type), echapper(libelleEntreeAffiche(ligne)), echapper(formaterEuros(ligne.montantCentimes))]),
        ['Total des entrées', formaterEuros(fiche.totalEntrees)],
      )}
      <h3>Sorties fixes</h3>
      ${tableauReleve(
        ['Libellé', 'Catégorie', 'Échéance', 'Montant'],
        sortiesTriees.map((ligne) => [
          echapper(ligne.libelle),
          echapper(ligne.categorie),
          echapper(jourEcheanceValide(ligne.jourEcheance)
            ? libelleDateCourte(dateEcheanceEffective(decomposerMois(ligne.mois).annee, decomposerMois(ligne.mois).mois, ligne.jourEcheance))
            : '—'),
          echapper(formaterEuros(ligne.montantCentimes)),
        ]),
        ['Total des sorties fixes', formaterEuros(fiche.totalSortiesFixes)],
      )}
      <h3>Dépenses courantes</h3>
      ${tableauReleve(
        ['Date', 'Libellé', 'Catégorie', 'Montant'],
        imprevusTries.map((ligne) => [echapper(libelleDateCourte(ligne.date)), echapper(libelleDepenseAffiche(ligne)), echapper(ligne.categorie), echapper(formaterEuros(ligne.montantCentimes))]),
        ['Total des dépenses courantes', formaterEuros(fiche.totalImprevus)],
      )}
      <h3>Épargnes fixes</h3>
      ${tableauReleve(
        ['Nom', 'Montant'],
        epargnesTriees.map((ligne) => [echapper(ligne.nom), echapper(formaterEuros(ligne.montantCentimes))]),
        ['Total des épargnes fixes', formaterEuros(fiche.totalEpargnesFixes)],
      )}
      <h3>Totaux</h3>
      <div class="tableau-defile"><table>
        <tbody>
          <tr><td>Total des entrées</td><td>${echapper(formaterEuros(fiche.totalEntrees))}</td></tr>
          <tr><td>Total des sorties fixes</td><td>${echapper(formaterEuros(fiche.totalSortiesFixes))}</td></tr>
          <tr><td>Total des dépenses courantes</td><td>${echapper(formaterEuros(fiche.totalImprevus))}</td></tr>
          <tr><td>Solde net avant épargne</td><td>${echapper(formaterEuros(fiche.soldeNetAvantEpargne))}</td></tr>
          <tr><td>Total des épargnes fixes</td><td>${echapper(formaterEuros(fiche.totalEpargnesFixes))}</td></tr>
          <tr class="total"><td>Reste disponible</td><td>${echapper(formaterEuros(fiche.resteDisponible))}</td></tr>
        </tbody>
      </table></div>
      <h3>Remboursements de dettes</h3>
      <p class="note">Ces montants ne sont pas des sorties fixes.</p>
      ${tableauReleve(
        ['Dette', 'Versé', 'Appliqué', 'Solde après'],
        remboursementsMois.map((ligne) => [
          echapper(nomDette.get(ligne.detteId) ?? 'Dette'),
          echapper(formaterEuros(ligne.montantVerseCentimes)),
          echapper(formaterEuros(ligne.montantAppliqueCentimes)),
          echapper(formaterEuros(ligne.soldeApresCentimes)),
        ]),
      )}
      <h3>Dettes</h3>
      ${dettes.lignes.length === 0
        ? '<p class="vide">Aucune ligne pour ce mois.</p>'
        : `<div class="tableau-defile"><table>
            <thead><tr><th>Dette</th><th>Créancier</th><th>Solde</th><th>Minimum</th><th>Rappel</th></tr></thead>
            <tbody>
              ${dettes.lignes.map((ligne) => `<tr><td>${echapper(ligne.nom)}</td><td>${echapper(ligne.creancier)}</td><td>${echapper(formaterEuros(ligne.soldeRestantDuCentimes))}</td><td>${echapper(formaterEuros(dettesCompletes.find((dette) => dette.id === ligne.detteId)?.paiementMinimumMensuelCentimes ?? 0))}</td><td>${echapper(ligne.typeRappel === 'Aucun' ? '—' : ligne.typeRappel)}</td></tr>`).join('')}
            </tbody>
            <tfoot>
              <tr class="total"><td colspan="2">Total des dettes</td><td>${echapper(formaterEuros(dettes.totalRestantDuCentimes))}</td><td></td><td></td></tr>
            </tfoot>
          </table></div>`}
      <h3>Objectifs</h3>
      ${tableauReleve(
        ['Objectif', 'Atteint', 'Cible', 'Avancement'],
        objectifs.progressions.map((ligne) => [
          echapper(ligne.nom),
          echapper(formaterEuros(ligne.accumuleCentimes)),
          echapper(formaterEuros(ligne.cibleCentimes)),
          echapper(ligne.cibleCentimes <= 0 ? '—' : formaterPourcentage(ligne.pourcentageCentiemes)),
        ]),
      )}
    </section>`
}

export function renduFlux(
  etat: EtatInterface,
  flux: FluxTresorerieDTO,
  plafonds: { totalEntrees: number; totalSortiesFixes: number; totalImprevus: number; totalEpargnesFixes: number },
  fiche: FicheMensuelleDTO,
): string {
  const vide = flux.totalEntrees <= 0 && flux.totalSortiesFixes <= 0 && flux.totalImprevus <= 0 && flux.totalEpargnesFixes <= 0
  return `
    <section class="carte">
      <h2>Simulation du mois</h2>
      <p class="note">Tu peux bouger les montants. Le mois enregistré ne change pas tant que tu n'enregistres pas l'épargne.</p>
      ${vide ? `<div class="vide-guide"><p>Aucun montant à simuler pour ce mois. Remplis la fiche, ou ouvre les réglages pour charger l'exemple.</p><button type="button" data-action="naviguer" data-ecran="fiche">Ouvrir la fiche</button><button type="button" class="exemple" data-action="naviguer" data-ecran="reglages">Ouvrir les réglages</button></div>` : ''}
      <div class="curseurs">
        ${curseur('totalEntrees', 'Entrées', flux.totalEntrees, plafonds.totalEntrees)}
        ${curseur('totalSortiesFixes', 'Sorties fixes', flux.totalSortiesFixes, plafonds.totalSortiesFixes)}
        ${curseur('totalImprevus', 'Dépenses courantes', flux.totalImprevus, plafonds.totalImprevus)}
        ${curseur('totalEpargnesFixes', 'Épargnes fixes', flux.totalEpargnesFixes, plafonds.totalEpargnesFixes)}
      </div>
      <div id="resultat-flux">${renduResultatFlux(flux, fiche, etat.confirmationEpargneSimulee)}</div>
    </section>`
}

export function renduResultatFlux(flux: FluxTresorerieDTO, fiche: FicheMensuelleDTO, confirmation = false): string {
  const loyerReel = totalLoyer(fiche)
  const loyerSimule = partSimulee(loyerReel, fiche.totalSortiesFixes, flux.totalSortiesFixes)
  const postes = [
    { libelle: 'Loyer (fixe)', montantCentimes: loyerSimule, couleur: '#6E2336' },
    { libelle: 'Factures fixes', montantCentimes: Math.max(0, flux.totalSortiesFixes - loyerSimule), couleur: '#B91C1C' },
    { libelle: 'Dépenses courantes', montantCentimes: flux.totalImprevus, couleur: '#C26D3A' },
    { libelle: 'Épargnes fixes', montantCentimes: flux.totalEpargnesFixes, couleur: '#15803D' },
    { libelle: 'Reste disponible', montantCentimes: Math.max(0, flux.resteDisponible), couleur: '#1E293B' },
  ]
  const epargneModifiee = flux.totalEpargnesFixes !== fiche.totalEpargnesFixes
  return `
    <p class="kicker">Reste simulé</p>
    <strong id="flux-reste" class="reste-principal ${flux.resteDisponible < 0 ? 'negatif' : ''}">${echapper(formaterEuros(flux.resteDisponible))}</strong>
    <p class="meta">Solde net avant épargne ${echapper(formaterEuros(flux.soldeNetAvantEpargne))} · taux d'épargne ${echapper(formaterPourcentage(flux.tauxEpargneCentiemes))}</p>
    ${flux.tensionTresorerie ? '<p id="tension-flux" class="alerte">Sur cette simulation, les remboursements minimums dépassent ce qu\'il te resterait.</p>' : ''}
    ${dessinFlux(flux.totalEntrees, postes, flux.resteDisponible < 0 ? -flux.resteDisponible : 0, sourcesSimulees(fiche, flux.totalEntrees))}
    ${listeMontants([
      ...sourcesSimulees(fiche, flux.totalEntrees),
      ...postes,
      ...(flux.resteDisponible < 0 ? [{ libelle: 'Déficit', montantCentimes: -flux.resteDisponible }] : []),
    ])}
    ${flux.progressions.length === 0 ? '' : `<h3>Progression immédiate des objectifs</h3><ul class="liste">${flux.progressions.map((progression) => `<li><div>${echapper(progression.nom)} · ${echapper(formaterPourcentage(progression.pourcentageActuelCentiemes))} → ${echapper(formaterPourcentage(progression.pourcentageSimuleCentiemes))}${jauge(progression.pourcentageSimuleCentiemes / 100, progression.nom)}</div></li>`).join('')}</ul>`}
    ${epargneModifiee && !confirmation ? '<button type="button" data-action="enregistrer-epargne">Enregistrer l\'épargne simulée</button>' : ''}
    ${confirmation && epargneModifiee ? `
      <div class="decision-reste" id="confirmation-epargne">
        <p>Enregistrer ${echapper(formaterEuros(flux.totalEpargnesFixes))} d'épargne pour ce mois ?</p>
        <p class="note">Le mois enregistré passera de ${echapper(formaterEuros(fiche.totalEpargnesFixes))} à ${echapper(formaterEuros(flux.totalEpargnesFixes))}.</p>
        <button type="button" data-action="confirmer-epargne-simulee">Confirmer l'épargne</button>
        <button type="button" class="discret" data-action="annuler-epargne-simulee">Annuler</button>
      </div>` : ''}`
}

function curseur(nom: string, libelle: string, valeur: number, plafond: number): string {
  return `<label class="curseur">${echapper(libelle)} <output id="out-${nom}">${echapper(formaterEuros(valeur))}</output>
    <input data-flux="${nom}" type="range" min="0" max="${Math.max(plafond, valeur)}" step="1" value="${valeur}"></label>`
}

function progressionPrevue(reelCentimes: number, prevuCentimes: number): { texte: string; depassement: boolean; part: number } {
  if (prevuCentimes <= 0) {
    const horsPrevu = reelCentimes > 0
    return { texte: horsPrevu ? 'Sans montant prévu' : '0,00\u00a0%', depassement: horsPrevu, part: horsPrevu ? 100 : 0 }
  }
  const centiemes = Math.round((reelCentimes * 10_000) / prevuCentimes)
  return {
    texte: formaterPourcentage(centiemes),
    depassement: centiemes > 10_000,
    part: Math.min(100, centiemes / 100),
  }
}

function lignesCategories(sorties: readonly SortieFixe[], imprevus: readonly DepenseImprevue[]): Array<{ libelle: string; prevuCentimes: number; reelCentimes: number }> {
  const groupes = new Map<string, { libelle: string; prevuCentimes: number; reelCentimes: number }>()
  const toucher = (nom: string) => {
    const libelle = nom.trim() || 'Sans catégorie'
    const existant = groupes.get(libelle)
    if (existant) return existant
    const cree = { libelle, prevuCentimes: 0, reelCentimes: 0 }
    groupes.set(libelle, cree)
    return cree
  }
  for (const sortie of sorties) {
    const ligne = toucher(sortie.categorie)
    ligne.prevuCentimes += sortie.montantCentimes
    ligne.reelCentimes += sortie.montantCentimes
  }
  for (const imprevu of imprevus) toucher(imprevu.categorie).reelCentimes += imprevu.montantCentimes
  return [...groupes.values()]
    .filter((ligne) => ligne.prevuCentimes > 0 || ligne.reelCentimes > 0)
    .sort((gauche, droite) => droite.reelCentimes - gauche.reelCentimes || gauche.libelle.localeCompare(droite.libelle, 'fr'))
}

function listeTransactions(
  entrees: readonly Entree[],
  sorties: readonly SortieFixe[],
  imprevus: readonly DepenseImprevue[],
  epargnes: readonly EpargneFixe[],
  objectifsMensuels: readonly ObjectifMensuel[] = [],
): string {
  const groupes = [
    {
      titre: 'Entrées',
      classe: 'groupe-entrees',
      lignes: entrees
        .map((ligne) => ({ date: ligne.date, quand: libelleDateCourte(ligne.date), detail: ligne.type, libelle: libelleEntreeAffiche(ligne), montantCentimes: ligne.montantCentimes, entree: true, domaine: 'entree' as const, id: ligne.id }))
        .sort((gauche, droite) => droite.date.localeCompare(gauche.date) || gauche.libelle.localeCompare(droite.libelle, 'fr')),
    },
    {
      titre: 'Dépenses courantes',
      classe: 'groupe-imprevus',
      lignes: imprevus
        .map((ligne) => ({ date: ligne.date, quand: libelleDateCourte(ligne.date), detail: detailDepenseLiee(ligne, objectifsMensuels), libelle: libelleDepenseAffiche(ligne), montantCentimes: ligne.montantCentimes, entree: false, domaine: 'imprevu' as const, id: ligne.id }))
        .sort((gauche, droite) => droite.date.localeCompare(gauche.date) || gauche.libelle.localeCompare(droite.libelle, 'fr')),
    },
    {
      titre: 'Sorties fixes',
      classe: 'groupe-sorties',
      lignes: sorties
        .map((ligne) => ({
          date: '',
          quand: jourEcheanceValide(ligne.jourEcheance)
            ? libelleDateCourte(dateEcheanceEffective(decomposerMois(ligne.mois).annee, decomposerMois(ligne.mois).mois, ligne.jourEcheance))
            : 'Date à préciser',
          detail: [
            ligne.payee ? `${ligne.categorie} · Payé` : ligne.categorie,
            ligne.montantCentimes === montantHabituelSortie(ligne) ? '' : `habituel ${formaterEuros(montantHabituelSortie(ligne))}`,
          ].filter(Boolean).join(' · '),
          libelle: ligne.libelle,
          montantCentimes: ligne.montantCentimes,
          entree: false,
          domaine: 'sortie' as const,
          id: ligne.id,
        }))
        .sort((gauche, droite) => gauche.libelle.localeCompare(droite.libelle, 'fr')),
    },
    {
      titre: 'Épargnes',
      classe: 'groupe-epargnes',
      lignes: epargnes
        .map((ligne) => ({ date: '', quand: 'Ce mois', detail: 'Épargne fixe', libelle: ligne.nom, montantCentimes: ligne.montantCentimes, entree: false, domaine: 'epargne' as const, id: ligne.id }))
        .sort((gauche, droite) => gauche.libelle.localeCompare(droite.libelle, 'fr')),
    },
  ].filter((groupe) => groupe.lignes.length > 0)
  if (groupes.length === 0) {
    return `<div class="vide-guide">
      <p>Aucune transaction pour ce mois. Ajoute une entrée pour commencer le suivi.</p>
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="entree">Ajouter une entrée</button>
      <button type="button" class="exemple" data-action="naviguer" data-ecran="reglages">Ouvrir les réglages</button>
    </div>`
  }
  return `<div class="groupes-transactions">${groupes.map((groupe) => {
    const total = groupe.lignes.reduce((somme, ligne) => somme + ligne.montantCentimes, 0)
    const prefixeTotal = groupe.classe === 'groupe-entrees' ? '+ ' : groupe.classe === 'groupe-epargnes' ? '' : '− '
    return `
    <section class="groupe-transactions ${groupe.classe}">
      <header>
        <h3>${echapper(groupe.titre)}</h3>
        <p>${groupe.lignes.length} ligne${groupe.lignes.length > 1 ? 's' : ''} · <strong>${prefixeTotal}${echapper(formaterEuros(total))}</strong></p>
      </header>
      <ul class="liste transactions">${groupe.lignes.map((ligne) => {
        const epargne = ligne.domaine === 'epargne'
        const classeMontant = ligne.entree ? 'montant-entree' : epargne ? 'montant-epargne' : 'montant-sortie'
        const prefixeMontant = ligne.entree ? '+ ' : epargne ? '' : '− '
        return `
      <li>
        <div>
          <strong>${echapper(ligne.libelle)}</strong>
          <span class="meta">${echapper(ligne.quand)} · ${echapper(ligne.detail)}</span>
        </div>
        <span class="${classeMontant}">${prefixeMontant}${echapper(formaterEuros(ligne.montantCentimes))}</span>
        ${actions(ligne.domaine, ligne.id)}
      </li>`
      }).join('')}</ul>
    </section>`
  }).join('')}</div>`
}

function jauge(pourcentage: number, libelle: string, depassement = false): string {
  const part = Math.max(0, Math.min(100, pourcentage))
  const largeur = depassement ? 100 : part
  return `<div class="jauge${depassement ? ' depassement' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(largeur)}" aria-label="${echapper(libelle)}"><span style="width:${largeur}%"></span></div>`
}

function partObjectif(accumule: number, cible: number): number {
  if (cible <= 0) return 0
  return Math.min(100, (accumule / cible) * 100)
}

function classeRappel(type: string): string {
  if (type === 'Retard') return 'statut-alerte'
  if (type === 'Jour J') return 'statut-accent'
  if (type === 'Préventif') return 'statut-ambre'
  return 'statut-ok'
}

function champ(label: string, nom: string, type: string, valeur: string, obligatoire: boolean, extra = ''): string {
  return `<label>${echapper(label)}<input name="${nom}" type="${type}" value="${echapper(valeur)}" ${obligatoire ? 'required' : ''} ${extra}></label>`
}

export const CATEGORIES_SORTIE_FIXE = [
  'Logement',
  'Électricité, chauffage & eau',
  'Internet & téléphonie',
  'Assurances',
  'Transport régulier',
  'Abonnements & services',
  'Scolarité / frais fixes',
  'Autre',
] as const

function selectCategorieSortie(courante: string): string {
  const valeurs = courante !== '' && courante !== 'Autre' && !CATEGORIES_SORTIE_FIXE.includes(courante as (typeof CATEGORIES_SORTIE_FIXE)[number])
    ? [courante, ...CATEGORIES_SORTIE_FIXE]
    : [...CATEGORIES_SORTIE_FIXE]
  const options = courante === ''
    ? `<option value="" selected>Choisir une catégorie</option>${valeurs.map((valeur) => `<option value="${echapper(valeur)}">${echapper(valeur)}</option>`).join('')}`
    : valeurs.map((valeur) => `<option value="${echapper(valeur)}"${valeur === courante ? ' selected' : ''}>${echapper(valeur)}</option>`).join('')
  return `<select name="categorie" required>${options}</select>`
}

export const CATEGORIES_IMPREVU = [
  'Alimentation',
  'Épicerie',
  'Famille',
  'Santé',
  'Transport',
  'Loisirs',
  'Maison',
  'Vêtements',
  'Autre',
] as const

function typesDepenseObjectif(courante: string): string[] {
  return courante !== '' && !CATEGORIES_IMPREVU.includes(courante as (typeof CATEGORIES_IMPREVU)[number])
    ? [courante, ...CATEGORIES_IMPREVU]
    : [...CATEGORIES_IMPREVU]
}

function aideTypeDepense(categorie: string, objectifsMensuels: readonly ObjectifMensuel[]): string {
  const lies = objectifsMensuels.filter((objectif) => typeLieObjectif(objectif, categorie))
  if (lies.length === 0) return 'Toutes les dépenses d\'un même type peuvent être liées à un objectif.'
  return `Cette dépense est liée à ${lies.map((objectif) => nomAfficheObjectifMensuel(objectif)).join(', ')}.`
}

function detailDepenseLiee(depense: DepenseImprevue, objectifsMensuels: readonly ObjectifMensuel[]): string {
  const lies = objectifsMensuels.filter((objectif) => typeLieObjectif(objectif, depense.categorie))
  if (lies.length === 0) return depense.categorie
  return `${depense.categorie} · Objectif ${lies.map((objectif) => nomAfficheObjectifMensuel(objectif)).join(', ')}`
}

function selectCategorieImprevu(courante: string): string {
  const valeurs = courante !== '' && courante !== 'Autre' && !CATEGORIES_IMPREVU.includes(courante as (typeof CATEGORIES_IMPREVU)[number])
    ? [courante, ...CATEGORIES_IMPREVU]
    : [...CATEGORIES_IMPREVU]
  const options = courante === ''
    ? `<option value="" selected>Sans catégorie</option>${valeurs.map((valeur) => `<option value="${echapper(valeur)}">${echapper(valeur)}</option>`).join('')}`
    : valeurs.map((valeur) => `<option value="${echapper(valeur)}"${valeur === courante ? ' selected' : ''}>${echapper(valeur)}</option>`).join('')
  return `<select name="categorie">${options}</select>`
}

function carteReconduction(sorties: readonly SortieFixe[], moisSource: string, moisCible: string): string {
  const noms = sorties.map((sortie) => sortie.libelle).join(', ')
  return `
    <section class="carte decision-reste">
      <p>Reprendre les sorties fixes de ${echapper(moisSource)} pour ${echapper(moisCible)} ? ${echapper(noms)}.</p>
      <div class="decision-actions">
        <button type="button" data-action="reprendre-sorties">Reprendre</button>
        <button type="button" class="discret" data-action="reporter-reconduction">Plus tard</button>
      </div>
    </section>`
}

function renduPaiesPrevues(etat: EtatInterface, rythmes: readonly RythmePaie[], paies: readonly PaiePrevue[]): string {
  if (rythmes.length === 0) {
    return `
      <p class="note">Indique une date de paie au format JJ/MM/AAAA. Les suivantes seront calculées tous les 14 jours. Le montant se saisit à chaque arrivée.</p>
      <form data-action="definir-rythme-paie" class="grille">
        ${champ('Nom', 'libelle', 'text', 'Paie', true)}
        <label>Date de paie
          <input name="dateDepart" type="text" inputmode="numeric" placeholder="JJ/MM/AAAA" value="${echapper(dateIsoVersFrancaise(dateParDefaut(etat)))}" required>
        </label>
        <button type="submit">Calculer les dates</button>
      </form>`
  }
  if (paies.length === 0) return '<p class="vide">Aucune prochaine paie pour ce mois.</p>'
  return `
    <p class="note">Seule la prochaine paie de chaque nom est affichée. Le montant se saisit à l'arrivée.</p>
    <ul class="liste prelevements">${paies.map((paie) => {
      const recue = paie.statut === 'Reçue'
      const montant = recue && paie.montantRecuCentimes !== null
        ? formaterEuros(paie.montantRecuCentimes)
        : 'Montant à indiquer'
      return `<li class="${classePaie(paie.statut)}">
        <div>
          <strong>${echapper(libelleDateCourte(paie.datePrevue))} · ${echapper(montant)} · ${echapper(paie.libelle)}</strong>
          <span class="meta">${echapper(paie.statut)}</span>
        </div>
        ${recue ? '' : `<button type="button" data-action="preparer-paie" data-rythme="${echapper(paie.rythmeId)}" data-date="${echapper(paie.datePrevue)}">Indiquer le montant</button>`}
      </li>`
    }).join('')}</ul>`
}

function carteConfirmationPaie(paie: PaiePrevue): string {
  const indication = paie.dernierMontantCentimes
    ? ` Dernière paie reçue : ${formaterEuros(paie.dernierMontantCentimes)}. Ce montant n'est pas repris automatiquement.`
    : ''
  return `
    <section class="carte decision-reste" id="confirmation-paie">
      <p>${echapper(paie.libelle)} prévue le ${echapper(dateSansPoint(paie.datePrevue))}. Indique le montant réellement reçu.${echapper(indication)}</p>
      <form data-action="confirmer-paie" class="ligne-form">
        <input type="hidden" name="rythmeId" value="${echapper(paie.rythmeId)}">
        <input type="hidden" name="datePrevue" value="${echapper(paie.datePrevue)}">
        <label>Date reçue <input name="date" type="text" inputmode="numeric" placeholder="JJ/MM/AAAA" value="${echapper(dateIsoVersFrancaise(paie.datePrevue))}" required></label>
        <label>Montant reçu ($) <input name="montant" type="text" inputmode="decimal" required></label>
        <button type="submit">Enregistrer la paie</button>
        <button type="button" class="discret" data-action="annuler-paie">Reporter</button>
      </form>
    </section>`
}

function classePaie(statut: PaiePrevue['statut']): string {
  if (statut === 'En retard') return 'statut-alerte'
  if (statut === 'Aujourd\'hui') return 'statut-ambre'
  if (statut === 'Reçue') return 'statut-ok'
  return 'statut-accent'
}

function carteConfirmationSortie(sortie: SortieFixe): string {
  return `
    <section class="carte decision-reste" id="confirmation-sortie">
      <p>${echapper(sortie.libelle)} de ${echapper(formaterEuros(sortie.montantCentimes))} : tu confirmes que c'est payé ? Les entrées ne changent pas.</p>
      <form data-action="confirmer-sortie-payee" class="ligne-form">
        <input type="hidden" name="id" value="${echapper(sortie.id)}">
        <label>Montant payé ($) <input name="montant" type="text" inputmode="decimal" value="${echapper(centimesVersSaisie(sortie.montantCentimes))}" required></label>
        <button type="submit">Confirmer le paiement</button>
        <button type="button" class="discret" data-action="annuler-paiement-sortie">Reporter</button>
      </form>
    </section>`
}

function listeEcheancesSorties(echeances: readonly EcheanceSortieFixe[], confirmationsPayeesVisibles: boolean): string {
  if (echeances.length === 0) {
    return `<div class="vide-guide">
      <p>Aucune sortie fixe pour ce mois.</p>
      <button type="button" data-action="ouvrir-formulaire" data-formulaire="sortie">Ajouter une sortie fixe</button>
    </div>`
  }
  const visibles = confirmationsPayeesVisibles
    ? echeances
    : echeances.filter((echeance) => echeance.statut !== 'Payé')
  if (visibles.length === 0) {
    return '<p class="vide">Toutes les sorties fixes de ce mois sont payées.</p>'
  }
  return `<ul class="liste prelevements">${visibles.map((echeance) => {
    const quand = echeance.date ? libelleDateCourte(echeance.date) : 'Date à préciser'
    const paye = echeance.statut === 'Payé'
    return `<li class="${classeSortie(echeance.statut)}${paye ? ' confirmation-payee' : ''}">
      <div>
        <strong>${echapper(quand)} · ${echapper(formaterEuros(echeance.montantCentimes))} · ${echapper(echeance.libelle)}</strong>
        <span class="meta">${echapper(echeance.categorie)} · ${echapper(echeance.statut)}${echeance.montantCentimes === echeance.montantHabituelCentimes ? '' : ` · habituel ${echapper(formaterEuros(echeance.montantHabituelCentimes))}`}</span>
      </div>
      ${boutonEcheanceSortie(echeance, paye, confirmationsPayeesVisibles)}
    </li>`
  }).join('')}</ul>`
}

function boutonEcheanceSortie(echeance: EcheanceSortieFixe, paye: boolean, confirmationsPayeesVisibles: boolean): string {
  if (echeance.statut === 'Date à préciser') {
    return `<button type="button" class="discret" data-action="editer" data-domaine="sortie" data-id="${echapper(echeance.sortieId)}">Indiquer le jour</button>`
  }
  if (paye) {
    return confirmationsPayeesVisibles
      ? '<button type="button" class="confirmation-payee" disabled>Payé</button>'
      : ''
  }
  return `<button type="button" data-action="preparer-paiement-sortie" data-id="${echapper(echeance.sortieId)}">Confirmer le paiement</button>`
}

function classeSortie(statut: EcheanceSortieFixe['statut']): string {
  if (statut === 'En retard') return 'statut-alerte'
  if (statut === 'Aujourd\'hui' || statut === 'Date à préciser') return 'statut-ambre'
  if (statut === 'Payé') return 'statut-ok'
  return 'statut-accent'
}

function carteSoldeDepart(proposition: PropositionSoldeDepart): string {
  return `
    <section class="carte decision-reste" id="solde-depart">
      <h2>Solde de départ</h2>
      <p>Avant de commencer avec NkaPlan, combien avais-tu déjà sur ton compte ? Ce montant sera ajouté au budget de ${echapper(proposition.mois)}, avant les paies suivies ici.</p>
      <form data-action="sauver-solde-depart" class="ligne-form">
        <label>Montant déjà disponible ($)
          <input name="montant" type="text" inputmode="decimal" required>
        </label>
        <button type="submit">Enregistrer le solde de départ</button>
        <button type="button" class="discret" data-action="solde-depart-zero">Je partais de 0 $</button>
      </form>
    </section>`
}

function carteRestePrecedent(reste: RestePrecedentDTO): string {
  return `
    <section class="carte decision-reste">
      <p>Il te reste ${echapper(formaterEuros(reste.montantCentimes))} des mois précédents. Qu’est-ce que tu veux en faire ?</p>
      <div class="decision-actions">
        <button type="button" data-action="decider-reste" data-choix="epargne">Mettre à l'épargne</button>
        <button type="button" data-action="decider-reste" data-choix="budget">Réinsérer dans le budget du mois</button>
        <button type="button" class="discret" data-action="decider-reste" data-choix="reporte">Reporter</button>
      </div>
    </section>`
}

function listePrelevements(
  prelevements: readonly PrelevementMensuel[],
  avecAction: boolean,
  mois: string,
  financements: ReadonlySet<string>,
  confirmationsPayeesVisibles = true,
): string {
  if (prelevements.length === 0) {
    return `<div class="vide-guide">
      <p>Aucun prélèvement prévu pour ce mois.</p>
      <button type="button" data-action="naviguer" data-ecran="dettes">Ajouter une dette</button>
    </div>`
  }
  const visibles = confirmationsPayeesVisibles
    ? prelevements
    : prelevements.filter((prelevement) => prelevement.statut !== 'Payé')
  if (visibles.length === 0) {
    return '<p class="vide">Tous les prélèvements de ce mois sont payés.</p>'
  }
  return `<ul class="liste prelevements">${visibles.map((prelevement) => {
    const mode = prelevement.modePaiement ? ` · ${echapper(prelevement.modePaiement)}` : ''
    const paye = prelevement.statut === 'Payé'
    const aConfirmer = financements.has(prelevement.detteId) && (prelevement.statut === 'Aujourd\'hui' || prelevement.statut === 'En retard')
    return `<li class="${classePrelevement(prelevement.statut)}${paye ? ' confirmation-payee' : ''}">
      <div>
        <strong>${echapper(prelevement.date ? libelleDateCourte(prelevement.date) : 'Date à préciser')} · ${echapper(formaterEuros(prelevement.montantCentimes))}${mode} · ${echapper(prelevement.creancier)}</strong>
        <span class="meta">${echapper(prelevement.nom)} · ${echapper(prelevement.statut)}</span>
      </div>
      ${avecAction ? boutonPrelevement(prelevement, mois, paye, aConfirmer, confirmationsPayeesVisibles) : ''}
    </li>`
  }).join('')}</ul>`
}

function boutonPrelevement(
  prelevement: PrelevementMensuel,
  mois: string,
  paye: boolean,
  aConfirmer: boolean,
  confirmationsPayeesVisibles: boolean,
): string {
  if (paye) {
    return confirmationsPayeesVisibles ? '<button type="button" class="confirmation-payee" disabled>Payé</button>' : ''
  }
  return `<button type="button" data-action="preparer-paiement-dette" data-id="${echapper(prelevement.detteId)}" data-mois="${echapper(mois)}" data-periode="${echapper(prelevement.periode)}">${aConfirmer ? 'Confirmer si c\'est payé' : 'Payer ce mois'}</button>`
}

function videGuide(texte: string, cible: string, action: string): string {
  const formulaire = cible === 'form-entree' ? 'entree' : cible === 'form-sortie' ? 'sortie' : cible === 'form-imprevu' ? 'imprevu' : cible === 'form-epargne' ? 'epargne' : ''
  const bouton = formulaire
    ? `<button type="button" data-action="ouvrir-formulaire" data-formulaire="${formulaire}">${echapper(action)}</button>`
    : `<button type="button" data-action="viser" data-cible="${echapper(cible)}">${echapper(action)}</button>`
  return `<div class="vide-guide">
    <p>${echapper(texte)}</p>
    ${bouton}
    <button type="button" class="exemple" data-action="naviguer" data-ecran="reglages">Ouvrir les réglages</button>
  </div>`
}

function formulaireFicheOuvert(etat: EtatInterface): FormulaireFiche | null {
  if (etat.edition?.domaine === 'entree' || etat.edition?.domaine === 'sortie' || etat.edition?.domaine === 'imprevu' || etat.edition?.domaine === 'epargne') {
    return etat.edition.domaine
  }
  return etat.formulaireFiche
}

function listeMontants(lignes: ReadonlyArray<{ libelle: string; montantCentimes: number }>): string {
  const utiles = lignes.filter((ligne) => ligne.montantCentimes > 0)
  if (utiles.length === 0) return ''
  return `<ul class="liste-montants">${utiles.map((ligne) => `<li><span>${echapper(ligne.libelle)}</span><strong>${echapper(formaterEuros(ligne.montantCentimes))}</strong></li>`).join('')}</ul>`
}

export function renduReglages(): string {
  return `
    <section class="carte">
      <h2>Exemples</h2>
      <p class="note">Ces actions remplacent les données du compte. Une confirmation est demandée.</p>
      <div class="decision-actions">
        <button type="button" class="exemple" data-action="reinitialiser" data-service="finances">Recharger l'exemple financier</button>
        <button type="button" class="exemple" data-action="reinitialiser" data-service="temps">Recharger l'exemple de temps</button>
      </div>
    </section>
    <section class="carte">
      <h2>Effacer</h2>
      <p class="note">Les données effacées ne peuvent pas être récupérées.</p>
      <div class="decision-actions">
        <button type="button" class="danger" data-action="vider" data-service="finances">Vider les finances</button>
        <button type="button" class="danger" data-action="vider" data-service="temps">Vider l'emploi du temps</button>
      </div>
    </section>`
}

function classePrelevement(statut: PrelevementMensuel['statut']): string {
  if (statut === 'En retard') return 'statut-alerte'
  if (statut === 'Aujourd\'hui') return 'statut-accent'
  if (statut === 'Payé') return 'statut-ok'
  return 'statut-ambre'
}

function sourcesSankey(fiche: FicheMensuelleDTO): Array<{ libelle: string; montantCentimes: number }> {
  const paie = totalType(fiche, 'Paie')
  const dons = totalType(fiche, 'Don') + totalType(fiche, 'Remboursement')
  const autres = fiche.entreesParType.find((groupe) => groupe.type === 'Autre')
  const autre = autres?.totalCentimes ?? 0
  const seulementReste = (autres?.lignes.length ?? 0) > 0 && (autres?.lignes.every((ligne) => ligne.libelle === 'Reste du mois précédent') ?? false)
  return [
    { libelle: 'Paie', montantCentimes: paie },
    { libelle: 'Dons & Remboursements', montantCentimes: dons },
    { libelle: seulementReste ? 'Reste du mois précédent' : 'Autres entrées', montantCentimes: autre },
  ].filter((source) => source.montantCentimes > 0)
}

function lignesSankey(fiche: FicheMensuelleDTO): Array<{ libelle: string; montantCentimes: number }> {
  const loyer = totalLoyer(fiche)
  return [
    { libelle: 'Loyer (fixe)', montantCentimes: loyer },
    { libelle: 'Factures fixes', montantCentimes: Math.max(0, fiche.totalSortiesFixes - loyer) },
    { libelle: 'Dépenses courantes', montantCentimes: fiche.totalImprevus },
  ]
}

function sourcesSimulees(fiche: FicheMensuelleDTO, totalSimule: number): Array<{ libelle: string; montantCentimes: number; couleur: string }> {
  const sources = sourcesSankey(fiche)
  if (sources.length === 0) return [{ libelle: 'Paie', montantCentimes: totalSimule, couleur: '#6E2336' }]
  const totalReel = sources.reduce((somme, source) => somme + source.montantCentimes, 0)
  let attribue = 0
  return sources.map((source, index) => {
    const montant = index === sources.length - 1 ? Math.max(0, totalSimule - attribue) : partSimulee(source.montantCentimes, totalReel, totalSimule)
    attribue += montant
    return { libelle: source.libelle, montantCentimes: montant, couleur: index === 0 ? '#6E2336' : '#C26D3A' }
  })
}

function totalType(fiche: FicheMensuelleDTO, type: string): number {
  return fiche.entreesParType.find((groupe) => groupe.type === type)?.totalCentimes ?? 0
}

function totalLoyer(fiche: FicheMensuelleDTO): number {
  return fiche.lignesSortiesFixes
    .filter((ligne) => ligne.detail === 'Logement' || ligne.libelle === 'Loyer' || ligne.libelle === 'Logement')
    .reduce((somme, ligne) => somme + ligne.montantCentimes, 0)
}

function partSimulee(part: number, total: number, simule: number): number {
  if (total <= 0) return 0
  return Math.round((part * simule) / total)
}

const CATEGORIES_DETTE = ['Carte de crédit', 'Prêt étudiant / scolarité', 'Prêt personnel', 'Financement', 'Affirm', 'Auto / transport', 'Autre'] as const

function selectCategorieDette(courante: string): string {
  const valeurs = courante !== '' && !CATEGORIES_DETTE.includes(courante as (typeof CATEGORIES_DETTE)[number])
    ? [courante, ...CATEGORIES_DETTE]
    : [...CATEGORIES_DETTE]
  const options = courante === ''
    ? `<option value="" selected>Choisir une catégorie</option>${valeurs.map((valeur) => `<option value="${echapper(valeur)}">${echapper(valeur)}</option>`).join('')}`
    : valeurs.map((valeur) => `<option value="${echapper(valeur)}"${valeur === courante ? ' selected' : ''}>${echapper(valeur)}</option>`).join('')
  return `<select name="categorie" required>${options}</select>`
}

function choix(nom: string, valeurs: readonly string[], courant: string): string {
  return `<select name="${nom}">${valeurs.map((valeur) => `<option value="${echapper(valeur)}"${valeur === courant ? ' selected' : ''}>${echapper(valeur)}</option>`).join('')}</select>`
}

function actions(domaine: Edition['domaine'], id: string): string {
  return `<span class="actions"><button type="button" data-action="editer" data-domaine="${domaine}" data-id="${echapper(id)}">Modifier</button><button type="button" data-action="supprimer" data-domaine="${domaine}" data-id="${echapper(id)}">Supprimer</button></span>`
}

function listeOuVide<T>(elements: readonly T[], ligne: (element: T) => string): string {
  if (elements.length === 0) return '<p class="vide">Aucun créneau pour cette semaine.</p>'
  return `<ul class="liste">${elements.map((element) => ligne(element)).join('')}</ul>`
}

function dateEcheancePourFormulaire(dette: Dette): string {
  const iso = premiereEcheanceDette(dette)
  if (!iso) return ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

function libelleEcheanceDette(iso: string): string {
  return `${libelleDateCourte(iso)} ${iso.slice(0, 4)}`
}

function libellePeriodeRemboursement(remboursement: Remboursement): string {
  const periode = remboursement.periode && remboursement.periode !== '' ? remboursement.periode : remboursement.mois
  return periode.length === 10 ? libelleEcheanceDette(periode) : periode
}

function datePourJourEcheance(jour: number, moisReference: string): string {
  const annee = Number(moisReference.slice(0, 4))
  const mois = Number(moisReference.slice(5, 7))
  const jourSur = Math.min(31, Math.max(1, Math.trunc(jour)))
  const moisIso = String(mois).padStart(2, '0')
  if (Number.isInteger(annee) && mois >= 1 && mois <= 12 && jourSur <= dernierJourDuMois(annee, mois)) {
    return `${annee}-${moisIso}-${String(jourSur).padStart(2, '0')}`
  }
  const anneeSure = Number.isInteger(annee) && annee > 0 ? annee : 2026
  return `${anneeSure}-01-${String(jourSur).padStart(2, '0')}`
}

function dateParDefaut(etat: EtatInterface): string {
  return etat.aujourdhui.startsWith(etat.mois) ? etat.aujourdhui : `${etat.mois}-01`
}

function dateIsoVersFrancaise(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

function dateSansPoint(iso: string): string {
  return libelleDateCourte(iso).replace(/\.$/, '')
}

function moisPrecedentSaisie(mois: string): string {
  const annee = Number(mois.slice(0, 4))
  const numero = Number(mois.slice(5, 7))
  if (numero === 1) return `${annee - 1}-12`
  return `${annee}-${String(numero - 1).padStart(2, '0')}`
}
