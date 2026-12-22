/**
 * Calendrier du domaine, sans fuseau horaire.
 * Toutes les dates circulent en ISO `AAAA-MM-JJ` afin que les échéances
 * de fin de mois restent indépendantes de l'horloge de la machine.
 */

export interface DateCivile {
  annee: number
  mois: number
  jour: number
}

export function estBissextile(annee: number): boolean {
  return (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0
}

export function dernierJourDuMois(annee: number, mois: number): number {
  if (mois === 2) return estBissextile(annee) ? 29 : 28
  if (mois === 4 || mois === 6 || mois === 9 || mois === 11) return 30
  return 31
}

/**
 * Une échéance demandée le 29, 30 ou 31 tombe le dernier jour réel
 * lorsque le mois est plus court (février, avril, juin, septembre, novembre).
 */
export function jourEcheanceEffectif(annee: number, mois: number, jourSouhaite: number): number {
  return Math.min(jourSouhaite, dernierJourDuMois(annee, mois))
}

export function identifiantMois(annee: number, mois: number): string {
  return `${annee}-${String(mois).padStart(2, '0')}`
}

export function dateIso(annee: number, mois: number, jour: number): string {
  return `${identifiantMois(annee, mois)}-${String(jour).padStart(2, '0')}`
}

export function moisValide(mois: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mois)
}

export function dateIsoValide(iso: string): boolean {
  const trouve = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!trouve) return false
  const annee = Number(trouve[1])
  const mois = Number(trouve[2])
  const jour = Number(trouve[3])
  if (mois < 1 || mois > 12 || jour < 1) return false
  return jour <= dernierJourDuMois(annee, mois)
}

export function decomposerMois(mois: string): { annee: number; mois: number } {
  const [annee, numero] = mois.split('-')
  return { annee: Number(annee), mois: Number(numero) }
}

export function decomposerDate(iso: string): DateCivile {
  const [annee, mois, jour] = iso.split('-')
  return { annee: Number(annee), mois: Number(mois), jour: Number(jour) }
}

export function moisDeLaDate(iso: string): string {
  return iso.slice(0, 7)
}

export function moisPrecedent(annee: number, mois: number): { annee: number; mois: number } {
  if (mois === 1) return { annee: annee - 1, mois: 12 }
  return { annee, mois: mois - 1 }
}

export function moisSuivant(mois: string): string {
  const { annee, mois: numero } = decomposerMois(mois)
  if (numero === 12) return identifiantMois(annee + 1, 1)
  return identifiantMois(annee, numero + 1)
}

export function dateEcheanceEffective(annee: number, mois: number, jourSouhaite: number): string {
  return dateIso(annee, mois, jourEcheanceEffectif(annee, mois, jourSouhaite))
}

/** Différence `arrivee - depart` en jours civils. */
export function joursEntre(departIso: string, arriveeIso: string): number {
  const depart = Date.parse(`${departIso}T00:00:00Z`)
  const arrivee = Date.parse(`${arriveeIso}T00:00:00Z`)
  return Math.round((arrivee - depart) / 86_400_000)
}

/** Décale une date civile, y compris au-delà d'un changement de mois. */
export function ajouterJours(iso: string, jours: number): string {
  const { annee, mois, jour } = decomposerDate(iso)
  const curseur = new Date(Date.UTC(annee, mois - 1, jour + jours))
  return dateIso(curseur.getUTCFullYear(), curseur.getUTCMonth() + 1, curseur.getUTCDate())
}

/**
 * Semaine ISO (ex. `2026-W50`). Sert de clé de regroupement des créneaux,
 * pas de calcul financier.
 */
export function semaineIso(isoDate: string): string {
  const { annee, mois, jour } = decomposerDate(isoDate)
  const curseur = new Date(Date.UTC(annee, mois - 1, jour))
  const jourSemaine = curseur.getUTCDay() || 7
  curseur.setUTCDate(curseur.getUTCDate() + 4 - jourSemaine)
  const anneeIso = curseur.getUTCFullYear()
  const premierJanvier = new Date(Date.UTC(anneeIso, 0, 1))
  const jours = Math.round((curseur.getTime() - premierJanvier.getTime()) / 86_400_000)
  const numero = Math.ceil((jours + 1) / 7)
  return `${anneeIso}-W${String(numero).padStart(2, '0')}`
}
