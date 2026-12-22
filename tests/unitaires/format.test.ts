import { describe, expect, it } from 'vitest'
import { eurosVersCentimes } from '../../src/ui/format'

describe('saisie des montants', () => {
  it('accepte un montant simple, avec virgule, ou avec le signe dollar', () => {
    expect(eurosVersCentimes('500')).toBe(50_000)
    expect(eurosVersCentimes('500,00')).toBe(50_000)
    expect(eurosVersCentimes('500,00 $')).toBe(50_000)
    expect(eurosVersCentimes('500 $')).toBe(50_000)
    expect(eurosVersCentimes('1 000')).toBe(100_000)
  })

  it('refuse un texte qui n\'est pas un montant', () => {
    expect(eurosVersCentimes('abc')).toBeNull()
    expect(eurosVersCentimes('')).toBeNull()
  })
})
