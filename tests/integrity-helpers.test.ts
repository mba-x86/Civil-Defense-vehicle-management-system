import { describe, expect, it } from 'vitest';
import { fleetStats, likeNeedle } from '@/lib/domain';

describe('fleetStats: one readiness definition for the dashboard, type breakdown and reports', () => {
  it('counts statuses and running, and readiness = ready / total', () => {
    const s = fleetStats([
      { status: 'ready', running: true }, { status: 'ready', running: true }, { status: 'maintenance', running: true },
      { status: 'maintenance', running: false }, { status: 'out_of_service', running: false },
    ]);
    expect(s).toEqual({ total: 5, ready: 2, maint: 2, out: 1, running: 3, maintRunning: 1, readyPct: 40 });
  });
  it('a vehicle in the workshop that still runs is not counted as ready', () => {
    expect(fleetStats([{ status: 'maintenance', running: true }]).readyPct).toBe(0);
  });
  it('an empty fleet is 0%, not NaN', () => {
    expect(fleetStats([]).readyPct).toBe(0);
  });
  it('rounds the percentage like the dashboard did', () => {
    expect(fleetStats([{ status: 'ready', running: true }, { status: 'ready', running: true }, { status: 'out_of_service', running: false }]).readyPct).toBe(67);
  });
});

describe('likeNeedle: user text becomes a literal LIKE pattern', () => {
  it('empty or blank search is no filter', () => {
    expect(likeNeedle('')).toBeNull();
    expect(likeNeedle('   ')).toBeNull();
    expect(likeNeedle(undefined)).toBeNull();
  });
  it('wraps, trims and escapes wildcards and backslashes', () => {
    expect(likeNeedle(' 12/ص ')).toBe('%12/ص%');
    expect(likeNeedle('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });
  it('caps the text at 80 characters', () => {
    expect(likeNeedle('x'.repeat(200))!.length).toBe(82);
  });
});
