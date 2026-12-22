import { ServiceCompte } from '../../application/services/serviceCompte'
import type { CompteEnregistre, PortComptes, PortSession } from '../../application/ports/comptes'
import { empreinteMotDePasse } from './empreinte'

const CLE_COMPTES = 'nkaplan.comptes.v1'
const CLE_SESSION = 'nkaplan.session.v1'

export function ouvrirCoffreNavigateur(stockage: Storage = localStorage): ServiceCompte {
  return new ServiceCompte(new ComptesLocaux(stockage), new SessionLocale(stockage), empreinteMotDePasse)
}

class ComptesLocaux implements PortComptes {
  constructor(private readonly stockage: Storage) {}

  lister(): CompteEnregistre[] {
    return lire(this.stockage).map((compte) => ({ ...compte }))
  }

  enregistrer(compte: CompteEnregistre): void {
    const comptes = lire(this.stockage).filter((existant) => existant.id !== compte.id)
    comptes.push(compte)
    this.stockage.setItem(CLE_COMPTES, JSON.stringify(comptes))
  }

  trouverParIdentifiant(identifiant: string): CompteEnregistre | undefined {
    const trouve = lire(this.stockage).find((compte) => compte.identifiant === identifiant)
    return trouve ? { ...trouve } : undefined
  }
}

class SessionLocale implements PortSession {
  constructor(private readonly stockage: Storage) {}

  lire(): string | null {
    return this.stockage.getItem(CLE_SESSION)
  }

  ouvrir(compteId: string): void {
    this.stockage.setItem(CLE_SESSION, compteId)
  }

  fermer(): void {
    this.stockage.removeItem(CLE_SESSION)
  }
}

function lire(stockage: Storage): CompteEnregistre[] {
  const brut = stockage.getItem(CLE_COMPTES)
  if (!brut) return []
  try {
    const lu = JSON.parse(brut) as CompteEnregistre[]
    return Array.isArray(lu) ? lu : []
  } catch {
    return []
  }
}
