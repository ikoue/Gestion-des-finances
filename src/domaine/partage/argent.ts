/** Affichage monétaire du langage ubiquitaire. Les calculs, eux, restent en centimes entiers. */
export function formaterEuros(centimes: number): string {
  const signe = centimes < 0 ? '−' : ''
  const absolu = Math.abs(Math.trunc(centimes))
  const euros = Math.floor(absolu / 100)
  const reste = absolu % 100
  const groupes = euros.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')
  return `${signe}${groupes},${String(reste).padStart(2, '0')}\u00a0$`
}
