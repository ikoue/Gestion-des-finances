import type { Referentiel } from '../../application/ports/referentiel'

/** Adaptateur mémoire. Les clones empêchent un appelant de muter le stock sans repasser par `enregistrer`. */
export class ReferentielMemoire<T extends { id: string }> implements Referentiel<T> {
  private readonly elements = new Map<string, T>()

  constructor(
    initial: readonly T[] = [],
    private readonly apresEcriture?: () => void,
  ) {
    for (const element of initial) this.elements.set(element.id, structuredClone(element))
  }

  lister(): T[] {
    return [...this.elements.values()].map((element) => structuredClone(element))
  }

  obtenir(id: string): T | undefined {
    const element = this.elements.get(id)
    return element ? structuredClone(element) : undefined
  }

  enregistrer(entite: T): void {
    this.elements.set(entite.id, structuredClone(entite))
    this.apresEcriture?.()
  }

  supprimer(id: string): void {
    this.elements.delete(id)
    this.apresEcriture?.()
  }
}
