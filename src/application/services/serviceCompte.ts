import type { CompteEnregistre, EmpreinteMotDePasse, PortComptes, PortSession, SessionOuverte } from '../ports/comptes'
import type { Resultat } from '../../domaine/partage/resultat'
import { echoue, nouvelIdentifiant, reussi } from '../../domaine/partage/resultat'

const IDENTIFIANT = /^(?:[a-z0-9][a-z0-9._-]{2,39}|[^\s@]+@[^\s@]+\.[^\s@]+)$/

/**
 * Création, connexion et déconnexion.
 * Ce service ne voit ni les créneaux ni les mouvements financiers :
 * il ne fait qu'ouvrir une session, à laquelle le stockage rattache ensuite les données.
 */
export class ServiceCompte {
  constructor(
    private readonly comptes: PortComptes,
    private readonly session: PortSession,
    private readonly empreinte: EmpreinteMotDePasse,
  ) {}

  async creer(commande: { identifiant: string; nomAffiche: string; motDePasse: string }): Promise<Resultat<SessionOuverte>> {
    const identifiant = normaliserIdentifiant(commande.identifiant)
    const nomAffiche = commande.nomAffiche.trim()
    const refus = refuser(identifiant, nomAffiche, commande.motDePasse)
    if (refus) return echoue(refus)
    if (this.comptes.trouverParIdentifiant(identifiant)) return echoue('Cet identifiant est déjà utilisé.')

    const sel = nouvelIdentifiant()
    const compte: CompteEnregistre = {
      id: nouvelIdentifiant(),
      identifiant,
      nomAffiche,
      sel,
      empreinte: await this.empreinte(commande.motDePasse, sel),
    }
    this.comptes.enregistrer(compte)
    this.session.ouvrir(compte.id)
    return reussi(sessionDe(compte))
  }

  async connecter(commande: { identifiant: string; motDePasse: string }): Promise<Resultat<SessionOuverte>> {
    const identifiant = normaliserIdentifiant(commande.identifiant)
    const compte = this.comptes.trouverParIdentifiant(identifiant)
    if (!compte) return echoue('Identifiant ou mot de passe incorrect.')
    const empreinte = await this.empreinte(commande.motDePasse, compte.sel)
    if (!identique(empreinte, compte.empreinte)) return echoue('Identifiant ou mot de passe incorrect.')
    this.session.ouvrir(compte.id)
    return reussi(sessionDe(compte))
  }

  deconnecter(): void {
    this.session.fermer()
  }

  sessionCourante(): SessionOuverte | null {
    const compteId = this.session.lire()
    if (!compteId) return null
    const compte = this.comptes.lister().find((candidat) => candidat.id === compteId)
    if (!compte) {
      this.session.fermer()
      return null
    }
    return sessionDe(compte)
  }
}

function sessionDe(compte: CompteEnregistre): SessionOuverte {
  return { compteId: compte.id, identifiant: compte.identifiant, nomAffiche: compte.nomAffiche }
}

function normaliserIdentifiant(identifiant: string): string {
  return identifiant.trim().toLowerCase()
}

function refuser(identifiant: string, nomAffiche: string, motDePasse: string): string | null {
  if (!IDENTIFIANT.test(identifiant)) return 'L\'identifiant doit être un nom d\'au moins 3 caractères, ou une adresse courriel.'
  if (nomAffiche.length === 0) return 'Le nom est obligatoire.'
  if (nomAffiche.length > 60) return 'Le nom dépasse 60 caractères.'
  if (motDePasse.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.'
  if (motDePasse.length > 200) return 'Le mot de passe dépasse 200 caractères.'
  return null
}

function identique(gauche: string, droite: string): boolean {
  if (gauche.length !== droite.length) return false
  let ecart = 0
  for (let index = 0; index < gauche.length; index += 1) ecart |= gauche.charCodeAt(index) ^ droite.charCodeAt(index)
  return ecart === 0
}
