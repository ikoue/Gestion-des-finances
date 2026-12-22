/** Empreinte locale (PBKDF2). Le mot de passe n'est pas stocké en clair. */
export async function empreinteMotDePasse(motDePasse: string, sel: string): Promise<string> {
  const encodeur = new TextEncoder()
  const cle = await crypto.subtle.importKey('raw', encodeur.encode(motDePasse), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encodeur.encode(sel), iterations: 100_000, hash: 'SHA-256' },
    cle,
    256,
  )
  return [...new Uint8Array(bits)].map((octet) => octet.toString(16).padStart(2, '0')).join('')
}
