import { describe, expect, it } from 'vitest';
import { poolSearchTerms, poolSearchWhere } from './pool-search';

const ci = (op: string, v: string) => ({ [op]: v, mode: 'insensitive' });

describe('pool search', () => {
  it('treats slashes and whitespace as pair separators', () => {
    expect(poolSearchTerms('GANG/SOL')).toEqual(['GANG', 'SOL']);
    expect(poolSearchTerms('  gang  /  sol ')).toEqual(['gang', 'sol']);
    expect(poolSearchTerms('gang sol')).toEqual(['gang', 'sol']);
    expect(poolSearchTerms('a b c d e f')).toHaveLength(4);
  });

  it('returns no filter for a blank search', () => {
    expect(poolSearchWhere(undefined)).toEqual({});
    expect(poolSearchWhere(' / ')).toEqual({});
  });

  it('reads two terms as a token pair, in either order, by symbol prefix', () => {
    expect(poolSearchWhere('pi/sol')).toEqual({
      OR: [
        { baseToken: { symbol: ci('startsWith', 'pi') }, quoteToken: { symbol: ci('startsWith', 'sol') } },
        { baseToken: { symbol: ci('startsWith', 'sol') }, quoteToken: { symbol: ci('startsWith', 'pi') } },
      ],
    });
  });

  it('matches a short single term on symbols and names, not addresses', () => {
    const where = poolSearchWhere('pi') as { OR: unknown[] };
    expect(where.OR).toContainEqual({ baseToken: { symbol: ci('contains', 'pi') } });
    expect(where.OR).toContainEqual({ name: ci('contains', 'pi') });
    expect(JSON.stringify(where)).not.toContain('address');
  });

  it('matches a long single term on pool and token addresses too', () => {
    const where = poolSearchWhere('CuQLvDwv') as { OR: unknown[] };
    expect(where.OR).toContainEqual({ address: ci('contains', 'CuQLvDwv') });
    expect(where.OR).toContainEqual({ baseToken: { address: ci('contains', 'CuQLvDwv') } });
  });

  it('requires every term when there are three or more', () => {
    const where = poolSearchWhere('a b c') as { AND: unknown[] };
    expect(where.AND).toHaveLength(3);
  });
});
