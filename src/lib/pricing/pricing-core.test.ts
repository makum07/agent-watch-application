import { describe, expect, it } from 'vitest';
import { calculateCost, resolvePricing, type Pricebank } from './pricing-core';

const sonnet = { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
const curatedSonnet = { input: 99, output: 99, cacheWrite: 99, cacheRead: 99 };
const fallback = { input: 1, output: 1, cacheWrite: 1, cacheRead: 1 };

const bank: Pricebank = {
  updatedAt: '2026-01-01T00:00:00Z',
  source: 'test',
  auto: [['sonnet', sonnet]],
  curated: [
    ['sonnet', curatedSonnet],
    ['haiku', { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 }],
  ],
  default: fallback,
};

describe('resolvePricing', () => {
  it('matches a model by case-insensitive substring', () => {
    expect(resolvePricing(bank, 'Claude-SONNET-5')).toBe(sonnet);
  });

  it('prefers the live-synced auto layer over curated entries', () => {
    expect(resolvePricing(bank, 'claude-sonnet-5')).not.toBe(curatedSonnet);
  });

  it('falls back to curated, then to the default', () => {
    expect(resolvePricing(bank, 'claude-haiku-4-5').input).toBe(1);
    expect(resolvePricing(bank, 'some-unknown-model')).toBe(fallback);
  });
});

describe('calculateCost', () => {
  it('prices each token kind per million tokens', () => {
    const cost = calculateCost(
      bank,
      {
        input: 1_000_000,
        output: 1_000_000,
        cacheCreation: 1_000_000,
        cacheRead: 1_000_000,
      },
      'claude-sonnet-5',
    );
    expect(cost).toBeCloseTo(3 + 15 + 3.75 + 0.3);
  });

  it('is zero for no usage', () => {
    expect(
      calculateCost(
        bank,
        { input: 0, output: 0, cacheCreation: 0, cacheRead: 0 },
        'x',
      ),
    ).toBe(0);
  });
});
