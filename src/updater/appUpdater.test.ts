import { describe, expect, it } from 'vitest';
import { compareSemver } from './appUpdater';

describe('appUpdater semver comparison', () => {
  it('compares native shell versions cleanly', () => {
    expect(compareSemver('1.2.0', '1.2.0')).toBe(0);
    expect(compareSemver('1.3.0', '1.2.0')).toBeGreaterThan(0);
    expect(compareSemver('2.0.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareSemver('1.2.0', '1.2.1')).toBeLessThan(0);
  });
});
