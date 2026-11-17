import { describe, expect, it } from 'vitest';
import { buildAlerts, groupAlerts, daysUntil, docLevel, docNote, formatDate, plural, todayISO } from '@/lib/domain';
import { toAsciiDigits, vehicleSchema } from '@/lib/schemas';

describe('dates', () => {
  it('daysUntil handles month and DST boundaries exactly', () => {
    expect(daysUntil('2026-11-14', '2026-11-14')).toBe(0);
    expect(daysUntil('2026-12-01', '2026-11-14')).toBe(17);
    expect(daysUntil('2026-03-30', '2026-03-26')).toBe(4);
    expect(daysUntil('2026-11-10', '2026-11-14')).toBe(-4);
  });
  it('todayISO uses the Palestine calendar day, not UTC', () => {
    expect(todayISO(new Date('2026-11-14T22:30:00Z'))).toBe('2026-11-15');
  });
  it('formats dates dd/mm/yyyy', () => {
    expect(formatDate('2026-01-09')).toBe('09/01/2026');
    expect(formatDate(null)).toBe('—');
  });
});

describe('docLevel', () => {
  const t = '2026-11-14';
  it('classifies expired / soon / ok / none', () => {
    expect(docLevel('2026-11-13', t).level).toBe('expired');
    expect(docLevel('2026-11-14', t).level).toBe('soon');
    expect(docLevel('2026-12-14', t).level).toBe('soon');
    expect(docLevel('2026-12-15', t).level).toBe('ok');
    expect(docLevel(null, t).level).toBe('none');
  });
  it('writes Arabic notes with correct duals', () => {
    expect(plural(2)).toBe('يومين');
    expect(docNote('expired', -1)).toBe('منتهٍ منذ يوم واحد');
    expect(docNote('soon', 0)).toBe('ينتهي اليوم');
  });
});

describe('buildAlerts', () => {
  const base = { id: 'a', code: 'CD-1', status: 'ready' as const, insurance_expiry: null, license_expiry: null, next_service_date: null };
  it('orders by urgency and skips service for vehicles already in maintenance', () => {
    const t = '2026-11-14';
    const res = buildAlerts([
      { ...base, insurance_expiry: '2026-11-20', next_service_date: '2026-11-01' },
      { ...base, id: 'b', code: 'CD-2', status: 'maintenance', license_expiry: '2026-11-10', next_service_date: '2026-10-01' },
    ], t);
    expect(res.map(a => [a.code, a.kind])).toEqual([['CD-1', 'service'], ['CD-2', 'license'], ['CD-1', 'insurance']]);
  });
  it('emits nothing for healthy vehicles', () => {
    expect(buildAlerts([{ ...base, insurance_expiry: '2027-01-01' }], '2026-11-14')).toEqual([]);
  });
});

describe('numeric input', () => {
  it('normalizes Arabic-Indic digits', () => {
    expect(toAsciiDigits('٢٠١٥')).toBe('2015');
    expect(toAsciiDigits('۱۲,۵۰۰')).toBe('12500');
  });
  it('accepts Arabic-Indic year and mileage', () => {
    const r = vehicleSchema.shape.year.safeParse('٢٠١٥');
    expect(r.success && r.data).toBe(2015);
    expect(vehicleSchema.shape.mileage_km.safeParse('١٢٠٠٠٠').success).toBe(true);
    expect(vehicleSchema.shape.year.safeParse('').success).toBe(true);
    expect(vehicleSchema.shape.year.safeParse('1800').success).toBe(false);
  });
});

describe('groupAlerts', () => {
  it('collapses alerts per vehicle, worst vehicle first', () => {
    const a = (id: string, kind: 'insurance' | 'license' | 'service', level: 'expired' | 'soon', days: number) => ({ vehicleId: id, code: id, kind, level, days, text: '' });
    const g = groupAlerts([a('A', 'insurance', 'soon', 17), a('A', 'license', 'soon', 24), a('B', 'license', 'expired', -3), a('A', 'service', 'soon', 26)]);
    expect(g.map(x => x.vehicleId)).toEqual(['B', 'A']);
    expect(g[1].items.map(i => i.short)).toEqual(['التأمين: خلال 17 يوماً', 'الترخيص: خلال 24 يوماً', 'الصيانة: خلال 26 يوماً']);
    expect(g[0].items[0].short).toBe('الترخيص: منتهٍ منذ 3 أيام');
  });
});

import { daysSince, runMeta, statusMeta } from '@/lib/domain';
import { parseFiles } from '@/lib/schemas';

describe('letters', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const f = (path: string) => JSON.stringify([{ path, name: 'كتاب.pdf', size: 1000, mime: 'application/pdf' }]);
  it('accepts files under the letter folder only', () => {
    expect(parseFiles(f(`${id}/a.pdf`), id)).toHaveLength(1);
    expect(parseFiles(f('22222222-2222-4222-8222-222222222222/a.pdf'), id)).toBeNull();
    expect(parseFiles(f(`${id}/../x.pdf`), id)).toBeNull();
    expect(parseFiles('nope', id)).toBeNull();
    expect(parseFiles(undefined, id)).toEqual([]);
  });
  it('rejects unsupported mime and oversize', () => {
    expect(parseFiles(JSON.stringify([{ path: `${id}/a.exe`, name: 'a', size: 1, mime: 'application/x-msdownload' }]), id)).toBeNull();
    expect(parseFiles(JSON.stringify([{ path: `${id}/a.pdf`, name: 'a', size: 11 * 1024 * 1024, mime: 'application/pdf' }]), id)).toBeNull();
  });
  it('daysSince and running status', () => {
    expect(daysSince('2026-11-10', '2026-11-16')).toBe(6);
    expect(daysSince('2026-11-20', '2026-11-16')).toBe(0);
    expect(statusMeta('maintenance', true).label).toBe('في الصيانة · عاملة');
    expect(statusMeta('maintenance', false).label).toBe('في الصيانة');
    expect(runMeta(true).label).toBe('عاملة');
    expect(runMeta(false).label).toBe('متوقفة');
  });
});

import { stationLabels } from '@/lib/domain';
describe('stationLabels', () => {
  it('drops the shared prefix', () => {
    const m = stationLabels(['وحدة دعم واسناد الشمال', 'وحدة دعم واسناد الوسط', 'وحدة دعم واسناد الجنوب']);
    expect([...m.values()]).toEqual(['الشمال', 'الوسط', 'الجنوب']);
  });
  it('keeps distinct names and strips «مركز»', () => {
    const m = stationLabels(['مركز نابلس', 'مركز جنين']);
    expect([...m.values()]).toEqual(['نابلس', 'جنين']);
    expect([...stationLabels(['وحدة الشمال']).values()]).toEqual(['وحدة الشمال']);
  });
});
