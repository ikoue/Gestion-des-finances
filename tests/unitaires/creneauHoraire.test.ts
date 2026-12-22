import { describe, expect, it } from 'vitest'
import {
  detecterChevauchements,
  repartirHeuresHebdomadaires,
  type CreneauHoraire,
} from '../../src/domaine/temps/creneauHoraire'

function creneau(partiel: Partial<CreneauHoraire> & Pick<CreneauHoraire, 'id' | 'debutMinutes' | 'finMinutes'>): CreneauHoraire {
  return {
    libelle: partiel.id,
    type: 'Études',
    semaine: '2026-W50',
    jour: 'Lundi',
    realiseMinutes: partiel.finMinutes - partiel.debutMinutes,
    ...partiel,
  }
}

describe('chevauchements de créneaux', () => {
  it('détecte un recouvrement et ignore le simple contact ainsi qu\'un autre jour', () => {
    const cours = creneau({ id: 'cours', debutMinutes: 9 * 60, finMinutes: 12 * 60 })
    const astreinte = creneau({ id: 'astreinte', type: 'Travail', debutMinutes: 11 * 60, finMinutes: 13 * 60 })
    const suite = creneau({ id: 'suite', debutMinutes: 13 * 60, finMinutes: 14 * 60 })
    const mardi = creneau({ id: 'mardi', jour: 'Mardi', debutMinutes: 11 * 60, finMinutes: 12 * 60 })
    const autreSemaine = creneau({ id: 'autre', semaine: '2026-W51', debutMinutes: 11 * 60, finMinutes: 12 * 60 })

    const chevauchements = detecterChevauchements([cours, astreinte, suite, mardi, autreSemaine])

    expect(chevauchements).toEqual([
      { premierId: 'cours', secondId: 'astreinte', jour: 'Lundi', semaine: '2026-W50' },
    ])
  })

  it('considère deux créneaux identiques comme un chevauchement', () => {
    const doublon = detecterChevauchements([
      creneau({ id: 'a', debutMinutes: 600, finMinutes: 660 }),
      creneau({ id: 'b', debutMinutes: 600, finMinutes: 660 }),
    ])
    expect(doublon).toHaveLength(1)
  })
})

describe('répartition hebdomadaire', () => {
  it('compare les minutes prévues et réalisées, y compris un réalisé inférieur', () => {
    const repartition = repartirHeuresHebdomadaires('2026-W50', [
      creneau({ id: 'cours', type: 'Études', debutMinutes: 540, finMinutes: 720, realiseMinutes: 180 }),
      creneau({ id: 'sport', type: 'Temps personnel', jour: 'Mercredi', debutMinutes: 840, finMinutes: 1020, realiseMinutes: 90 }),
      creneau({ id: 'ailleurs', semaine: '2026-W49', debutMinutes: 0, finMinutes: 60, realiseMinutes: 60 }),
    ])

    expect(repartition.totalPrevuesMinutes).toBe(360)
    expect(repartition.totalRealiseesMinutes).toBe(270)
    expect(repartition.ecartMinutes).toBe(-90)
    expect(repartition.lignes.find((ligne) => ligne.type === 'Études')).toMatchObject({ prevuesMinutes: 180, realiseesMinutes: 180 })
    expect(repartition.lignes.find((ligne) => ligne.type === 'Travail')).toMatchObject({ prevuesMinutes: 0, realiseesMinutes: 0 })
  })
})
