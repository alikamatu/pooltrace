import { describe, expect, it } from 'vitest';
import {
  buildLiquidityEventFingerprint,
  normalizeDecimalForFingerprint,
} from './activity-classifier';
import { InProcessResourceLock } from './resource-lock';

describe('idempotency & duplicate prevention primitives', () => {
  it('canonicalizes equivalent decimal strings so trailing zeros never create duplicate event fingerprints', () => {
    expect(normalizeDecimalForFingerprint('100.5000')).toBe('100.5');
    expect(normalizeDecimalForFingerprint('000100.000')).toBe('100');
    expect(normalizeDecimalForFingerprint('0.000000')).toBe('0');
    expect(normalizeDecimalForFingerprint('-0.00')).toBe('0');
    expect(normalizeDecimalForFingerprint('1e-8')).toBe('0.00000001');
    expect(normalizeDecimalForFingerprint('0.0000000100')).toBe('0.00000001');
    expect(normalizeDecimalForFingerprint('2.5E+3')).toBe('2500');
    expect(normalizeDecimalForFingerprint(null)).toBe('');

    const fp1 = buildLiquidityEventFingerprint({
      poolAddress: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
      txHash: 'txHash123',
      kind: 'add',
      blockTimestampIso: '2026-12-04T18:32:28.000Z',
      baseTokenAmount: '4253.78978300',
      quoteTokenAmount: '0.010000',
    });

    const fp2 = buildLiquidityEventFingerprint({
      poolAddress: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
      txHash: 'txHash123',
      kind: 'ADD',
      blockTimestampIso: '2026-12-04T18:32:28.000Z',
      baseTokenAmount: '4253.789783',
      quoteTokenAmount: '0.01',
    });

    expect(fp1).toBe(fp2);
  });

  it('prevents overlapping runs on the same resource key and releases lock even on error', async () => {
    const lock = new InProcessResourceLock();
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = lock.runExclusive('pool-discovery:solana', async () => {
      await gate;
      return 'done';
    });

    expect(lock.isLocked('pool-discovery:solana')).toBe(true);

    // Concurrent call on same key is skipped
    const overlapping = await lock.runExclusive(
      'pool-discovery:solana',
      async () => 'should-not-run',
    );
    expect(overlapping.acquired).toBe(false);

    // Different key is not blocked
    const other = await lock.runExclusive(
      'dex-registry:solana',
      async () => 'independent',
    );
    expect(other).toEqual({ acquired: true, value: 'independent' });

    releaseFirst();
    expect(await first).toEqual({ acquired: true, value: 'done' });
    expect(lock.isLocked('pool-discovery:solana')).toBe(false);

    // Releases lock on thrown error
    await expect(
      lock.runExclusive('pool-discovery:solana', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(lock.isLocked('pool-discovery:solana')).toBe(false);
  });
});
