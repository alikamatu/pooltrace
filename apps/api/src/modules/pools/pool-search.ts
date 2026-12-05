import type { Prisma } from '@prisma/client';

/** Shorter fragments match far too many base58 addresses to be useful. */
export const MIN_ADDRESS_FRAGMENT = 6;

/**
 * Splits a pool search into terms. Separators are whitespace and "/", so
 * "GANG/SOL", "gang sol" and "GANG / SOL" all mean the pair GANG–SOL.
 */
export function poolSearchTerms(search: string): string[] {
  return search
    .split(/[\s/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 4);
}

const ci = (op: 'contains' | 'startsWith', term: string) => ({ [op]: term, mode: 'insensitive' as const });

/** One free-text term: either token's symbol or name, the pool name, or (if long enough) an address. */
function termWhere(term: string): Prisma.PoolWhereInput {
  const contains = ci('contains', term);
  const or: Prisma.PoolWhereInput[] = [
    { name: contains },
    { baseToken: { symbol: contains } },
    { baseToken: { name: contains } },
    { quoteToken: { symbol: contains } },
    { quoteToken: { name: contains } },
  ];
  if (term.length >= MIN_ADDRESS_FRAGMENT) {
    or.push({ address: contains }, { baseToken: { address: contains } }, { quoteToken: { address: contains } });
  }
  return { OR: or };
}

/** A pair: one symbol starts with each term, in either order. */
function pairWhere(a: string, b: string): Prisma.PoolWhereInput {
  const side = (base: string, quote: string): Prisma.PoolWhereInput => ({
    baseToken: { symbol: ci('startsWith', base) },
    quoteToken: { symbol: ci('startsWith', quote) },
  });
  return { OR: [side(a, b), side(b, a)] };
}

/**
 * Where-clause for GET /pools?search=. Two terms are read as a token pair;
 * one term (or three or more) must each match somewhere on the pool.
 * Returns an empty object for a blank search.
 */
export function poolSearchWhere(search: string | undefined): Prisma.PoolWhereInput {
  const terms = search ? poolSearchTerms(search) : [];
  if (terms.length === 0) return {};
  if (terms.length === 1) return termWhere(terms[0]!);
  if (terms.length === 2) return pairWhere(terms[0]!, terms[1]!);
  return { AND: terms.map(termWhere) };
}
