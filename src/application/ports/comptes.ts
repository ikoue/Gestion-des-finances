/** Compte persisté. L'empreinte n'est jamais renvoyée à l'écran. */
export interface CompteEnregistre {
  id: string
  identifiant: string
  nomAffiche: string
  sel: string
  empreinte: string
}

export interface SessionOuverte {
  compteId: string
  identifiant: string
  nomAffiche: string
}

export interface PortComptes {
  lister(): CompteEnregistre[]
  enregistrer(compte: CompteEnregistre): void
  trouverParIdentifiant(identifiant: string): CompteEnregistre | undefined
}

export interface PortSession {
  lire(): string | null
  ouvrir(compteId: string): void
  fermer(): void
}

export type EmpreinteMotDePasse = (motDePasse: string, sel: string) => Promise<string>
