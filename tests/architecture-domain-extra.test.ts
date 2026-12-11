import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, redirect: () => { throw new Error('redirect'); } }));
vi.mock('@/lib/db', () => ({ db: () => { throw new Error('no db in unit tests'); }, asClaims: () => { throw new Error('no db'); } }));

import {
  buildAlerts, daysInWorkshop, daysSince, docLevel, formatDate, groupAlerts, letterKind, stationLabels, statusMeta, todayISO, WARN_DAYS,
} from '@/lib/domain';

const T = '2026-06-15';
const v = (o: Record<string, unknown>) => ({ id: 'id', code: 'C', status: 'ready' as const, insurance_expiry: null, license_expiry: null, next_service_date: null, ...o });

describe('docLevel boundaries', () => {
  it('WARN_DAYS is inclusive and the day after expiry is expired', () => {
    expect(docLevel('2026-07-15', T)).toMatchObject({ level: 'soon', days: WARN_DAYS });
    expect(docLevel('2026-07-16', T).level).toBe('ok');
    expect(docLevel('2026-06-14', T)).toMatchObject({ level: 'expired', days: -1 });
    expect(docLevel('2026-06-15', T)).toMatchObject({ level: 'soon', days: 0 });
  });
});

describe('buildAlerts / groupAlerts', () => {
  it('maintenance vehicles never raise a service alert but still raise document alerts', () => {
    const a = buildAlerts([v({ status: 'maintenance', next_service_date: '2020-01-01', license_expiry: '2026-06-01' })], T);
    expect(a.map(x => x.kind)).toEqual(['license']);
  });
  it('groups one entry per vehicle with the worst level and orders expired-first, most overdue first', () => {
    const groups = groupAlerts(buildAlerts([
      v({ id: '1', code: 'soon', license_expiry: '2026-06-16' }),
      v({ id: '2', code: 'old', license_expiry: '2026-05-01', insurance_expiry: '2026-06-20' }),
      v({ id: '3', code: 'recent', insurance_expiry: '2026-06-14' }),
    ], T));
    expect(groups.map(g => g.code)).toEqual(['old', 'recent', 'soon']);
    expect(groups[0].level).toBe('expired');
    expect(groups[0].items).toHaveLength(2);
  });
  it('no input, no alerts', () => {
    expect(buildAlerts([], T)).toEqual([]);
    expect(groupAlerts([])).toEqual([]);
  });
});

describe('daysSince / daysInWorkshop', () => {
  it('never negative', () => {
    expect(daysSince('2026-06-20', T)).toBe(0);
    expect(daysSince('2026-06-10', T)).toBe(5);
    expect(daysInWorkshop('2026-06-20T00:00:00Z', new Date('2026-06-15T00:00:00Z'))).toBe(0);
    expect(daysInWorkshop('2026-06-10T00:00:00Z', new Date('2026-06-15T00:00:00Z'))).toBe(5);
  });
});

describe('letterKind / statusMeta', () => {
  it('derives out / in / reply', () => {
    expect(letterKind({ direction: 'out', reply_to: null })).toBe('out');
    expect(letterKind({ direction: 'in', reply_to: null })).toBe('in');
    expect(letterKind({ direction: 'in', reply_to: 'x' })).toBe('reply');
  });
  it('a vehicle in maintenance that still runs gets its own label', () => {
    expect(statusMeta('maintenance', true).label).toBe('في الصيانة · عاملة');
    expect(statusMeta('maintenance', false).label).toBe('في الصيانة');
    expect(statusMeta('ready', true).badge).toBe('b-ok');
  });
});

describe('stationLabels', () => {
  it('drops «مركز» and the words every unit shares', () => {
    const m = stationLabels(['وحدة دعم واسناد الشمال', 'وحدة دعم واسناد الوسط', 'وحدة دعم واسناد الجنوب']);
    expect([...m.values()]).toEqual(['الشمال', 'الوسط', 'الجنوب']);
  });
  it('a single unit keeps its whole name; identical names do not collapse to an empty label', () => {
    expect(stationLabels(['وحدة الشمال']).get('وحدة الشمال')).toBe('وحدة الشمال');
    expect(stationLabels(['مركز رام الله', 'مركز رام الله']).get('مركز رام الله')).toBeTruthy();
  });
});

describe('timestamps vs Palestine calendar day', () => {
  // Maintenance orders and files carry timestamptz values that reach the UI as UTC ISO strings
  // (connection TimeZone = UTC). formatDate() only slices the first 10 characters, so an order started at
  // 01:00 Palestine time on 2 March (= 23:00 UTC on 1 March) is shown as 01/03 while todayISO() says 2 March.
  // Expected to FAIL today; flip to a normal `it` when formatDate converts timestamps to Asia/Hebron.
  it('formatDate shows the Palestine date for a UTC timestamp', () => {
    expect(formatDate('2026-03-01T23:00:00+00:00')).toBe('02/03/2026');
  });
  it('plain dates are unaffected', () => {
    expect(formatDate('2026-03-01')).toBe('01/03/2026');
  });
  it('todayISO is Asia/Hebron (summer and winter offsets)', () => {
    expect(todayISO(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-02'); // UTC+3
    expect(todayISO(new Date('2026-01-01T21:30:00Z'))).toBe('2026-01-01'); // UTC+2
    expect(todayISO(new Date('2026-01-01T22:30:00Z'))).toBe('2026-01-02');
  });
});

describe('session helpers that need no database', async () => {
  const { claimsFor, cookieOptions } = await import('@/lib/session');
  it('claimsFor rejects empty and oversized tokens before any query', async () => {
    await expect(claimsFor(undefined)).resolves.toBeNull();
    await expect(claimsFor('')).resolves.toBeNull();
    await expect(claimsFor('a'.repeat(101))).resolves.toBeNull();
  });
  it('cookie is httpOnly, lax, site-wide, and Secure only when COOKIE_SECURE=true', () => {
    delete process.env.COOKIE_SECURE;
    expect(cookieOptions()).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/', secure: false });
    process.env.COOKIE_SECURE = 'true';
    expect(cookieOptions().secure).toBe(true);
    delete process.env.COOKIE_SECURE;
  });
});

describe('roleOf (role comes from app_metadata only)', async () => {
  const { roleOf } = await import('@/lib/auth');
  it('admin, unit manager with a unit, and everything else is no access', () => {
    expect(roleOf({ role: 'admin' })).toEqual({ role: 'admin', stationId: null, isMain: false });
    expect(roleOf({ role: 'admin', main: true })).toEqual({ role: 'admin', stationId: null, isMain: true });
    expect(roleOf({ role: 'unit_manager', station_id: 's1' })).toEqual({ role: 'unit_manager', stationId: 's1', isMain: false });
    // a unit manager can never be the Main Administrator, whatever the metadata claims
    expect(roleOf({ role: 'unit_manager', station_id: 's1', main: true })).toEqual({ role: 'unit_manager', stationId: 's1', isMain: false });
    expect(roleOf({ role: 'admin', main: 'true' })).toEqual({ role: 'admin', stationId: null, isMain: false });
    expect(roleOf({ role: 'unit_manager' })).toBeNull();
    expect(roleOf({ role: 'ADMIN' })).toBeNull();
    expect(roleOf({})).toBeNull();
    expect(roleOf(null)).toBeNull();
    expect(roleOf(undefined)).toBeNull();
    expect(roleOf('admin')).toBeNull();
  });
});
