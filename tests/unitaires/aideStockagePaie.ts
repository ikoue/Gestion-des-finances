import { ouvrirStockageUtilisateur } from '../../src/infrastructure/navigateur/stockageLocal'

function stockageMemoire(initial: Record<string, string>): Storage {
  const donnees = new Map(Object.entries(initial))
  return {
    get length() {
      return donnees.size
    },
    clear() {
      donnees.clear()
    },
    getItem(cle: string) {
      return donnees.get(cle) ?? null
    },
    key(index: number) {
      return [...donnees.keys()][index] ?? null
    },
    removeItem(cle: string) {
      donnees.delete(cle)
    },
    setItem(cle: string, valeur: string) {
      donnees.set(cle, valeur)
    },
  }
}

export function lireFinancesPourTest(document: { entrees: unknown[]; dettes: unknown[] }): { rythmesPaie: unknown[] } {
  const stockage = stockageMemoire({
    'nkaplan.finances.v1.compte': JSON.stringify(document),
  })
  const ouvert = ouvrirStockageUtilisateur('compte', stockage)
  return { rythmesPaie: ouvert.ports.rythmesPaie.lister() }
}

export function financesDeVide(): unknown[] {
  return lireFinancesPourTest({ entrees: [], dettes: [] }).rythmesPaie
}
