import type { CompteEnregistre, PortComptes, PortSession } from '../../application/ports/comptes'

export class ComptesMemoire implements PortComptes {
  private readonly comptes: CompteEnregistre[] = []

  lister(): CompteEnregistre[] {
    return this.comptes.map((compte) => ({ ...compte }))
  }

  enregistrer(compte: CompteEnregistre): void {
    const index = this.comptes.findIndex((existant) => existant.id === compte.id)
    if (index >= 0) this.comptes[index] = { ...compte }
    else this.comptes.push({ ...compte })
  }

  trouverParIdentifiant(identifiant: string): CompteEnregistre | undefined {
    const trouve = this.comptes.find((compte) => compte.identifiant === identifiant)
    return trouve ? { ...trouve } : undefined
  }
}

export class SessionMemoire implements PortSession {
  private compteId: string | null = null

  lire(): string | null {
    return this.compteId
  }

  ouvrir(compteId: string): void {
    this.compteId = compteId
  }

  fermer(): void {
    this.compteId = null
  }
}
