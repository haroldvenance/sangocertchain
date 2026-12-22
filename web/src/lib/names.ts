/**
 * Normalisation d'identité : sert à détecter qu'une même personne (nom complet)
 * ne reçoive pas deux identifiants bénéficiaires.
 *
 * Règles (identiques côté backend — voir docs/BACKEND-CONTRACT.md) :
 *  - insensible à la casse et aux accents  : « Aïcha » = « AICHA »
 *  - insensible aux espaces / tirets / apostrophes multiples
 *  - insensible à l'ordre prénom / nom      : « Jean Dupont » = « Dupont Jean »
 */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`´\-_.]/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clé d'identité : jetons normalisés, triés (indépendant de l'ordre prénom/nom). */
export function identityKey(firstName: string, lastName: string): string {
  const tokens = normalizeName(`${firstName} ${lastName}`).split(' ').filter(Boolean);
  return tokens.sort().join(' ');
}

export function sameIdentity(a: { firstName: string; lastName: string }, b: { firstName: string; lastName: string }): boolean {
  const ka = identityKey(a.firstName, a.lastName);
  return ka.length > 0 && ka === identityKey(b.firstName, b.lastName);
}
