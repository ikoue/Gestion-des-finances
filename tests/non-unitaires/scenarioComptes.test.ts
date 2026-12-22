import { describe, expect, it } from 'vitest'
import { ServiceCompte } from '../../src/application/services/serviceCompte'
import { composerServices } from '../../src/application/composerServices'
import { ComptesMemoire, SessionMemoire } from '../../src/infrastructure/memoire/comptesMemoire'
import { cleFinances, cleTemps, ouvrirStockageUtilisateur } from '../../src/infrastructure/navigateur/stockageLocal'

const empreinteRapide = async (motDePasse: string, sel: string) => `${sel}:${motDePasse}`

function stockageMemoire(): Storage {
  const donnees = new Map<string, string>()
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

describe('comptes', () => {
  it('crée un compte, refuse un doublon ou un mauvais mot de passe, puis déconnecte', async () => {
    const service = new ServiceCompte(new ComptesMemoire(), new SessionMemoire(), empreinteRapide)
    expect((await service.creer({ identifiant: 'Ada', nomAffiche: 'Ada', motDePasse: 'court' })).ok).toBe(false)

    const cree = await service.creer({ identifiant: 'Ada', nomAffiche: 'Ada Lovelace', motDePasse: 'motdepasse' })
    expect(cree.ok && cree.valeur).toMatchObject({ identifiant: 'ada', nomAffiche: 'Ada Lovelace' })
    expect((await service.creer({ identifiant: 'ada', nomAffiche: 'Autre', motDePasse: 'motdepasse' })).ok).toBe(false)

    service.deconnecter()
    expect(service.sessionCourante()).toBeNull()
    expect((await service.connecter({ identifiant: 'ada', motDePasse: 'mauvaisxx' })).ok).toBe(false)
    expect((await service.connecter({ identifiant: 'ada', motDePasse: 'motdepasse' })).ok).toBe(true)
    expect(service.sessionCourante()?.nomAffiche).toBe('Ada Lovelace')
  })

  it('isole le temps et les finances de chaque compte, dans des documents séparés', async () => {
    const stockage = stockageMemoire()
    const service = new ServiceCompte(new ComptesMemoire(), new SessionMemoire(), empreinteRapide)
    const alice = await service.creer({ identifiant: 'alice', nomAffiche: 'Alice', motDePasse: 'motdepasse' })
    const bob = await service.creer({ identifiant: 'bob', nomAffiche: 'Bob', motDePasse: 'motdepasse' })
    if (!alice.ok || !bob.ok) throw new Error('comptes')

    const servicesAlice = composerServices(ouvrirStockageUtilisateur(alice.valeur.compteId, stockage).ports)
    expect(servicesAlice.finances.mouvements.ajouterEntree({
      mois: '2026-12',
      date: '2026-12-01',
      type: 'Paie',
      libelle: 'Salaire Alice',
      montantCentimes: 100_000,
    }).ok).toBe(true)
    expect(servicesAlice.temps.ajouter({
      libelle: 'Cours',
      type: 'Études',
      semaine: '2026-W50',
      jour: 'Lundi',
      debutMinutes: 540,
      finMinutes: 600,
      realiseMinutes: 60,
    }).ok).toBe(true)

    const servicesBob = composerServices(ouvrirStockageUtilisateur(bob.valeur.compteId, stockage).ports)
    expect(servicesBob.finances.fiche.consulter('2026-12').totalEntrees).toBe(0)
    expect(servicesBob.temps.consulterSemaine('2026-W50').creneaux).toEqual([])
    expect(servicesBob.finances.dettes.lister()).toEqual([])
    expect(servicesBob.finances.objectifs.lister()).toEqual([])

    const relu = composerServices(ouvrirStockageUtilisateur(alice.valeur.compteId, stockage).ports)
    expect(relu.finances.fiche.consulter('2026-12')).toMatchObject({ totalEntrees: 100_000, resteDisponible: 100_000 })
    expect(relu.temps.consulterSemaine('2026-W50').creneaux).toHaveLength(1)

    const brutTemps = stockage.getItem(cleTemps(alice.valeur.compteId)) ?? ''
    const brutFinances = stockage.getItem(cleFinances(alice.valeur.compteId)) ?? ''
    expect(brutTemps).toContain('Cours')
    expect(brutTemps).not.toContain('Salaire Alice')
    expect(brutFinances).toContain('Salaire Alice')
    expect(brutFinances).not.toContain('Cours')
  })
})
