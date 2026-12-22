import { describe, expect, it } from 'vitest'
import {
  ajouterJours,
  dateEcheanceEffective,
  dateIsoValide,
  estBissextile,
  jourEcheanceEffectif,
  joursEntre,
  moisSuivant,
  semaineIso,
} from '../../src/domaine/partage/calendrier'
import { pourcentagesCentiemes, repartirEntier } from '../../src/domaine/partage/repartitionEntiere'

describe('échéances de fin de mois', () => {
  it('ramène le 31 au dernier jour réel', () => {
    expect(jourEcheanceEffectif(2026, 2, 31)).toBe(28)
    expect(jourEcheanceEffectif(2024, 2, 31)).toBe(29)
    expect(jourEcheanceEffectif(2024, 2, 29)).toBe(29)
    expect(jourEcheanceEffectif(2026, 4, 31)).toBe(30)
    expect(jourEcheanceEffectif(2026, 1, 31)).toBe(31)
    expect(jourEcheanceEffectif(2026, 6, 31)).toBe(30)
    expect(dateEcheanceEffective(2026, 2, 31)).toBe('2026-02-28')
  })

  it('connaît les années séculaires', () => {
    expect(estBissextile(1900)).toBe(false)
    expect(estBissextile(2000)).toBe(true)
    expect(dateIsoValide('1900-02-29')).toBe(false)
    expect(dateIsoValide('2000-02-29')).toBe(true)
    expect(dateIsoValide('2026-04-31')).toBe(false)
  })

  it('passe au mois suivant, y compris en janvier', () => {
    expect(moisSuivant('2026-12')).toBe('2027-01')
    expect(moisSuivant('2027-01')).toBe('2027-02')
  })

  it('ajoute quatorze jours, y compris au changement de mois', () => {
    expect(ajouterJours('2026-12-22', 14)).toBe('2027-01-05')
    expect(ajouterJours('2026-02-20', 14)).toBe('2026-03-06')
  })

  it('compte les jours civils, y compris autour de février', () => {
    expect(joursEntre('2026-12-02', '2026-12-07')).toBe(5)
    expect(joursEntre('2026-12-07', '2026-12-02')).toBe(-5)
    expect(joursEntre('2026-02-28', '2026-03-01')).toBe(1)
    expect(joursEntre('2024-02-28', '2024-03-01')).toBe(2)
  })

  it('calcule la semaine ISO sur des dates charnières', () => {
    expect(semaineIso('2021-01-01')).toBe('2020-W53')
    expect(semaineIso('2026-01-01')).toBe('2026-W01')
    expect(semaineIso('2026-12-07')).toBe('2026-W50')
  })
})

describe('répartition entière', () => {
  it('fait sommer les pourcentages à 100 % même quand la division ne tombe pas juste', () => {
    const parts = pourcentagesCentiemes([1, 1, 1])
    expect(parts.reduce((somme, part) => somme + part, 0)).toBe(10_000)
    expect(parts).toEqual([3334, 3333, 3333])
  })

  it('rend des zéros si le total est nul, sans diviser par zéro', () => {
    expect(pourcentagesCentiemes([0, 0])).toEqual([0, 0])
  })

  it('répartit un nouveau total d\'épargne sans perdre de centime', () => {
    expect(repartirEntier([20_000, 10_000], 10_000)).toEqual([6667, 3333])
    expect(repartirEntier([0, 0], 10).reduce((somme, part) => somme + part, 0)).toBe(10)
  })
})
