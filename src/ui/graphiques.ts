import { echapper, formaterEuros, formaterPourcentage } from './format'

export interface TrancheGraphique {
  libelle: string
  montantCentimes: number
  pourcentageCentiemes: number
}

const COULEURS = ['#6E2336', '#C26D3A', '#1B4332', '#B45309', '#475569', '#B91C1C', '#15803D']

export function dessinDonut(tranches: readonly TrancheGraphique[], centre: string, legendeId: string): string {
  const utiles = tranches.filter((tranche) => tranche.montantCentimes > 0)
  const rayon = 15.91549430918954
  let decalage = 25
  const arcs = utiles.length === 1 && utiles[0].pourcentageCentiemes >= 10_000
    ? [`<circle cx="21" cy="21" r="${rayon}" fill="transparent" stroke="${COULEURS[0]}" stroke-width="6"></circle>`]
    : utiles.map((tranche, index) => {
      const part = tranche.pourcentageCentiemes / 100
      const arc =
        `<circle cx="21" cy="21" r="${rayon}" fill="transparent" stroke="${COULEURS[index % COULEURS.length]}" ` +
        `stroke-width="6" stroke-dasharray="${part} ${100 - part}" stroke-dashoffset="${decalage}" />`
      decalage -= part
      return arc
    })
  const centreEchappe = echapper(centre)
  return `
    <figure class="donut">
      <div class="anneau">
        <svg viewBox="0 0 42 42" role="img" aria-label="${centreEchappe}">
          <circle cx="21" cy="21" r="${rayon}" fill="transparent" stroke="#E5E7EB" stroke-width="6"></circle>
          ${arcs.join('')}
        </svg>
        <div class="centre-donut">
          <strong>${centreEchappe}</strong>
          <span>total</span>
        </div>
      </div>
      <ul class="legende" id="${legendeId}">
        ${utiles.length === 0 ? '<li>Aucune répartition à afficher.</li>' : utiles.map((tranche, index) => `
          <li>
            <span class="puce" style="background:${COULEURS[index % COULEURS.length]}"></span>
            ${echapper(tranche.libelle)}
            <strong>${echapper(formaterEuros(tranche.montantCentimes))}</strong>
            <span>${echapper(formaterPourcentage(tranche.pourcentageCentiemes))}</span>
          </li>`).join('')}
      </ul>
    </figure>`
}

export interface PosteFlux {
  libelle: string
  montantCentimes: number
  couleur: string
}

/**
 * Flux à deux colonnes. Chaque poste garde une hauteur minimale pour son libellé ;
 * le supplément est proportionnel au montant. Les rubans relient un segment de
 * la colonne Entrées à la case correspondante.
 */
export function dessinFlux(
  entreesCentimes: number,
  postes: readonly PosteFlux[],
  deficitCentimes: number,
  sources: readonly PosteFlux[] = [],
): string {
  const visibles = postes.filter((poste) => poste.montantCentimes > 0)
  const sourcesVisibles = sources.filter((source) => source.montantCentimes > 0)
  if (entreesCentimes <= 0 && visibles.length === 0 && deficitCentimes <= 0) {
    return '<p class="vide">Aucun flux pour ces montants.</p>'
  }
  const minimum = 36
  const variable = 150
  const ecart = 12
  const marge = deficitCentimes > 0 ? 32 : 10
  const sommeDroite = visibles.reduce((somme, poste) => somme + poste.montantCentimes, 0)
  const hauteurs = visibles.map((poste) => minimum + (sommeDroite <= 0 ? 0 : (poste.montantCentimes / sommeDroite) * variable))
  let curseur = marge
  const bandes = hauteurs.map((hauteurPoste, index) => {
    const bande = { ...visibles[index], y: curseur, hauteurPoste }
    curseur += hauteurPoste + ecart
    return bande
  })
  const sommeHauteurs = hauteurs.reduce((somme, hauteurPoste) => somme + hauteurPoste, 0)
  const partEntrees = sommeDroite <= 0 ? 1 : Math.min(1, entreesCentimes / sommeDroite)
  const hauteurGauche = Math.max(minimum, sommeHauteurs * partEntrees)
  const yGauche = bandes[0]?.y ?? marge
  const blocsGauche = empilerSources(sourcesVisibles, entreesCentimes, yGauche, hauteurGauche, minimum)
  const hauteurGaucheTotale = blocsGauche.reduce((somme, bloc) => somme + bloc.hauteur, 0) || hauteurGauche
  let ySource = yGauche
  const rubans = bandes.map((bande) => {
    const hauteurSource = sommeDroite <= 0 ? hauteurGaucheTotale / Math.max(bandes.length, 1) : (bande.montantCentimes / sommeDroite) * hauteurGaucheTotale
    const ruban = rubanFlux(150, ySource, Math.max(4, hauteurSource), 390, bande.y, bande.hauteurPoste, bande.couleur)
    ySource += hauteurSource
    return ruban
  })
  const hauteur = Math.max(140, curseur + 8, yGauche + hauteurGaucheTotale + 8)

  return `
    <svg class="sankey" viewBox="0 0 640 ${hauteur}" role="img" aria-label="Fiche récapitulative mensuelle">
      ${deficitCentimes > 0 ? `<text x="16" y="20" fill="#B91C1C" font-size="14">Déficit ${echapper(formaterEuros(deficitCentimes))}</text>` : ''}
      ${rubans.join('')}
      ${blocsGauche.map((bloc) => `
        <rect x="16" y="${bloc.y}" width="134" height="${bloc.hauteur}" rx="8" fill="${bloc.couleur}"></rect>
        <text x="83" y="${bloc.y + bloc.hauteur / 2}" text-anchor="middle" dominant-baseline="middle" fill="#FFFFFF" font-size="13">${echapper(bloc.libelle)}</text>
      `).join('')}
      ${bandes.map((bande) => `
        <rect x="390" y="${bande.y}" width="234" height="${bande.hauteurPoste}" rx="8" fill="${bande.couleur}"></rect>
        <text x="507" y="${bande.y + bande.hauteurPoste / 2}" text-anchor="middle" dominant-baseline="middle" fill="#FFFFFF" font-size="13">${echapper(bande.libelle)}</text>
      `).join('')}
    </svg>`
}

function empilerSources(
  sources: readonly PosteFlux[],
  entreesCentimes: number,
  yDepart: number,
  hauteurTotale: number,
  minimum: number,
): Array<PosteFlux & { y: number; hauteur: number }> {
  const utiles = sources.length > 0 ? sources : [{ libelle: 'Entrées', montantCentimes: Math.max(entreesCentimes, 1), couleur: '#6E2336' }]
  const somme = utiles.reduce((total, source) => total + source.montantCentimes, 0)
  let y = yDepart
  return utiles.map((source) => {
    const hauteur = Math.max(minimum * 0.7, somme <= 0 ? hauteurTotale / utiles.length : (source.montantCentimes / somme) * hauteurTotale)
    const bloc = { ...source, y, hauteur }
    y += hauteur + 8
    return bloc
  })
}

const COULEURS_DEPENSES = ['#6E2336', '#C26D3A', '#475569', '#B45309', '#1B4332', '#B91C1C']

export interface LigneRepartition {
  libelle: string
  montantCentimes: number
}

/**
 * Flux à trois colonnes : les entrées se séparent en dépenses et en excédent,
 * puis les dépenses se répartissent ligne par ligne.
 */
export function dessinRepartition(
  entreesCentimes: number,
  lignes: readonly LigneRepartition[],
  soldeNetAvantEpargneCentimes: number,
  sources: readonly LigneRepartition[] = [],
): string {
  const depenses = regrouperDepenses(lignes)
  const totalDepenses = depenses.reduce((somme, ligne) => somme + ligne.montantCentimes, 0)
  const excedent = Math.max(0, soldeNetAvantEpargneCentimes)
  const deficit = Math.max(0, -soldeNetAvantEpargneCentimes)
  if (entreesCentimes <= 0 && totalDepenses <= 0) {
    return '<p class="vide">Aucune répartition à afficher.</p>'
  }

  const top = 26
  const hauteurFlux = 210
  const gapMilieu = totalDepenses > 0 && excedent > 0 ? 14 : 0
  const masse = totalDepenses + excedent
  const hDep = totalDepenses <= 0 || masse <= 0 ? 0 : ((hauteurFlux - gapMilieu) * totalDepenses) / masse
  const hExc = excedent <= 0 || masse <= 0 ? 0 : ((hauteurFlux - gapMilieu) * excedent) / masse
  const yDep = top
  const yExc = yDep + hDep + gapMilieu
  const minH = 14
  const gapCat = 6
  const hauteursBrutes = depenses.map((ligne) =>
    totalDepenses <= 0 ? minH : Math.max(minH, (ligne.montantCentimes / totalDepenses) * Math.max(hDep, minH)),
  )
  const sommeBrute = hauteursBrutes.reduce((somme, hauteur) => somme + hauteur, 0)
  const facteur = sommeBrute > 0 && sommeBrute < hDep ? hDep / sommeBrute : 1
  const hauteurs = hauteursBrutes.map((hauteur) => hauteur * facteur)
  let curseur = top
  const droits = depenses.map((ligne, index) => {
    const bande = {
      ...ligne,
      y: curseur,
      hauteur: hauteurs[index],
      couleur: COULEURS_DEPENSES[index % COULEURS_DEPENSES.length],
    }
    curseur += hauteurs[index] + gapCat
    return bande
  })
  const partCouvert = totalDepenses <= 0 ? 1 : Math.min(1, entreesCentimes / totalDepenses)
  const hEnt = deficit > 0 ? Math.max(8, hDep * partCouvert) : Math.max(hDep + gapMilieu + hExc, 36)
  const yEnt = top

  const xEntree = 96
  const xMilieu = 292
  const xSortie = 488
  const largeur = 16
  const bas = Math.max(yEnt + hEnt, yExc + hExc + (hExc > 0 ? 22 : 0), curseur) + 10
  const hRubanDep = deficit > 0 ? hEnt : hDep
  const rubanDepenses = hDep > 0 && entreesCentimes > 0
    ? rubanFlux(xEntree + largeur, yEnt, hRubanDep, xMilieu, yDep, hRubanDep, '#C26D3A', 0.62)
    : ''
  const rubanExcedent = hExc > 0 && entreesCentimes > 0
    ? rubanFlux(xEntree + largeur, yEnt + hDep + gapMilieu, hExc, xMilieu, yExc, hExc, '#15803D', 0.62)
    : ''
  let ySource = yDep
  const rubansLignes = droits.map((ligne) => {
    const hSource = totalDepenses <= 0 ? ligne.hauteur : (ligne.montantCentimes / totalDepenses) * hDep
    const ruban = rubanFlux(xMilieu + largeur, ySource, Math.max(hSource, 2), xSortie, ligne.y, ligne.hauteur, ligne.couleur, 0.78)
    ySource += hSource
    return ruban
  })

  return `
    <svg class="sankey" viewBox="0 0 740 ${bas}" role="img" aria-label="Répartition des entrées entre les dépenses">
      ${rubanDepenses}
      ${rubanExcedent}
      ${rubansLignes.join('')}
      ${dessinerSourcesRepartition(sources, entreesCentimes, xEntree, yEnt, largeur, hEnt)}
      ${hDep > 0 ? `<rect x="${xMilieu}" y="${yDep}" width="${largeur}" height="${hDep}" rx="4" fill="#C26D3A"></rect>
        <text x="${(xEntree + largeur + xMilieu) / 2}" y="16" text-anchor="middle" fill="#475569" font-size="13">Dépenses</text>` : ''}
      ${hExc > 0 ? `<rect x="${xMilieu}" y="${yExc}" width="${largeur}" height="${hExc}" rx="4" fill="#15803D"></rect>
        <text x="${(xEntree + largeur + xMilieu) / 2}" y="${yExc + hExc / 2}" text-anchor="middle" dominant-baseline="middle" fill="#14532D" font-size="13">Excédent disponible</text>` : ''}
      ${droits.map((ligne) => `
        <rect x="${xSortie}" y="${ligne.y}" width="${largeur}" height="${ligne.hauteur}" rx="4" fill="${ligne.couleur}"></rect>
        <text x="${xSortie + largeur + 10}" y="${ligne.y + ligne.hauteur / 2}" dominant-baseline="middle" fill="#1E293B" font-size="13">${echapper(tronquer(ligne.libelle, 22))}</text>
      `).join('')}
    </svg>`
}

function dessinerSourcesRepartition(
  sources: readonly LigneRepartition[],
  entreesCentimes: number,
  xEntree: number,
  yEnt: number,
  largeur: number,
  hEnt: number,
): string {
  if (hEnt <= 0 || entreesCentimes <= 0) return ''
  const utiles = sources.filter((source) => source.montantCentimes > 0)
  const blocs = utiles.length > 0 ? utiles : [{ libelle: 'Entrées', montantCentimes: entreesCentimes }]
  const somme = blocs.reduce((total, source) => total + source.montantCentimes, 0)
  let y = yEnt
  return blocs.map((source, index) => {
    const hauteur = index === blocs.length - 1 ? Math.max(8, yEnt + hEnt - y) : Math.max(8, (source.montantCentimes / Math.max(somme, 1)) * hEnt)
    const dessin = `
      <rect x="${xEntree}" y="${y}" width="${largeur}" height="${hauteur}" rx="4" fill="#6E2336"></rect>
      <text x="${xEntree - 14}" y="${y + hauteur / 2}" text-anchor="end" dominant-baseline="middle" fill="#1E293B" font-size="13">${echapper(source.libelle)}</text>`
    y += hauteur
    return dessin
  }).join('')
}

function regrouperDepenses(lignes: readonly LigneRepartition[]): LigneRepartition[] {
  const totaux = new Map<string, number>()
  for (const ligne of lignes) {
    if (ligne.montantCentimes <= 0) continue
    const nom = ligne.libelle.trim() || 'Dépense'
    totaux.set(nom, (totaux.get(nom) ?? 0) + ligne.montantCentimes)
  }
  return [...totaux.entries()]
    .map(([libelle, montantCentimes]) => ({ libelle, montantCentimes }))
    .sort((gauche, droite) => droite.montantCentimes - gauche.montantCentimes || gauche.libelle.localeCompare(droite.libelle, 'fr'))
}

function tronquer(texte: string, maximum: number): string {
  if (texte.length <= maximum) return texte
  return `${texte.slice(0, maximum - 1)}…`
}

function rubanFlux(
  x1: number,
  y1: number,
  h1: number,
  x2: number,
  y2: number,
  h2: number,
  couleur: string,
  opacite = 0.45,
): string {
  const controle = x1 + (x2 - x1) / 2
  return `<path d="M ${x1} ${y1} C ${controle} ${y1}, ${controle} ${y2}, ${x2} ${y2} L ${x2} ${y2 + h2} C ${controle} ${y2 + h2}, ${controle} ${y1 + h1}, ${x1} ${y1 + h1} Z" fill="${couleur}" opacity="${opacite}" />`
}
