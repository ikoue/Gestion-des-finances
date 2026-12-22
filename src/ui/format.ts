import { formaterEuros } from '../domaine/partage/argent'

export { formaterEuros }

export function formaterPourcentage(centiemes: number): string {
  return `${(centiemes / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}\u00a0%`
}

export function formaterDuree(minutes: number): string {
  const signe = minutes < 0 ? '−' : ''
  const absolu = Math.abs(minutes)
  const heures = Math.floor(absolu / 60)
  const reste = absolu % 60
  return `${signe}${heures}\u00a0h\u00a0${String(reste).padStart(2, '0')}`
}

export function formaterTaux(centiemes: number): string {
  return formaterPourcentage(centiemes)
}

/** Saisie utilisateur « 12,50 » ou « 12,50 $ » → 1250. Refuse plus de deux décimales, sans passer par un flottant. */
export function eurosVersCentimes(saisie: string): number | null {
  const normalise = saisie
    .trim()
    .replace(/\$/g, '')
    .replace(/\s/g, '')
    .replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalise)) return null
  const [euros, fraction = ''] = normalise.split('.')
  return Number(euros) * 100 + Number(fraction.padEnd(2, '0'))
}

export function centimesVersSaisie(centimes: number): string {
  const euros = Math.floor(centimes / 100)
  const reste = centimes % 100
  return reste === 0 ? String(euros) : `${euros},${String(reste).padStart(2, '0')}`
}

export function minutesDepuisSaisie(valeur: string): number | null {
  const trouve = /^(\d{2}):(\d{2})$/.exec(valeur)
  if (!trouve) return null
  const heures = Number(trouve[1])
  const minutes = Number(trouve[2])
  if (heures > 24 || minutes > 59) return null
  const total = heures * 60 + minutes
  if (total > 24 * 60) return null
  return total
}

export function saisieDepuisMinutes(minutes: number): string {
  const heures = Math.floor(minutes / 60)
  const reste = minutes % 60
  return `${String(heures).padStart(2, '0')}:${String(reste).padStart(2, '0')}`
}

export function echapper(valeur: string | number): string {
  return String(valeur).replace(/[&<>"']/g, (caractere) => {
    const table: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
    return table[caractere] ?? caractere
  })
}

export function aujourdhuiLocal(date = new Date()): string {
  const mois = String(date.getMonth() + 1).padStart(2, '0')
  const jour = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mois}-${jour}`
}
