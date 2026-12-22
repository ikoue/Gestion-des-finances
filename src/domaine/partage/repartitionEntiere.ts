/**
 * Répartition entière au plus fort reste.
 * La somme des parts vaut exactement `total` : les pourcentages du bilan
 * et les épargnes ajustées ne dérivent pas à cause des flottants.
 */
export function repartirEntier(poids: readonly number[], total: number): number[] {
  const nombre = poids.length
  if (nombre === 0) return []
  if (total <= 0) return poids.map(() => 0)

  const poidsPositifs = poids.map((poidsCourant) => Math.max(0, Math.trunc(poidsCourant)))
  const somme = poidsPositifs.reduce((accumulateur, poidsCourant) => accumulateur + poidsCourant, 0)
  if (somme <= 0) return partsEgales(nombre, total)

  const quotes = poidsPositifs.map((poidsCourant) => {
    const produit = poidsCourant * total
    return { base: Math.floor(produit / somme), reste: produit % somme }
  })
  const parts = quotes.map((quote) => quote.base)
  let manquant = total - parts.reduce((accumulateur, part) => accumulateur + part, 0)
  const ordre = quotes
    .map((quote, index) => ({ index, reste: quote.reste }))
    .sort((gauche, droite) => droite.reste - gauche.reste || gauche.index - droite.index)

  for (let rang = 0; rang < manquant; rang += 1) parts[ordre[rang].index] += 1
  return parts
}

function partsEgales(nombre: number, total: number): number[] {
  const base = Math.floor(total / nombre)
  const parts = Array.from({ length: nombre }, () => base)
  let manquant = total - base * nombre
  for (let index = 0; index < nombre && manquant > 0; index += 1, manquant -= 1) parts[index] += 1
  return parts
}

/** 10 000 centièmes = 100 %. Somme nulle → que des zéros, pas une division par zéro. */
export function pourcentagesCentiemes(montants: readonly number[]): number[] {
  if (montants.every((montant) => montant <= 0)) return montants.map(() => 0)
  return repartirEntier(montants, 10_000)
}

/** Ratio plafonné à 100 % (10 000 centièmes). Total nul → 0. */
export function ratioCentiemes(partie: number, total: number): number {
  if (total <= 0 || partie <= 0) return 0
  return Math.min(10_000, Math.round((partie * 10_000) / total))
}
