import { describe, expect, it } from 'vitest';
import { fmtCost, fmtDuration, fmtTokens, stripTags } from './format';

describe('alert formatting', () => {
  it('formats cost, tokens and duration', () => {
    expect(fmtCost(7.456)).toBe('$7.46');
    expect(fmtTokens(950)).toBe('950');
    expect(fmtTokens(12_340)).toBe('12.3k');
    expect(fmtDuration(45_000)).toBe('45s');
    expect(fmtDuration(5 * 60_000)).toBe('5m');
    expect(fmtDuration(3 * 3_600_000)).toBe('3h');
  });

  it('strips tags, including a tag cut off at the end, and collapses whitespace', () => {
    expect(
      stripTags('<command-name>/review</command-name>  fix   the bug <trunc'),
    ).toBe('/review fix the bug');
  });
});
