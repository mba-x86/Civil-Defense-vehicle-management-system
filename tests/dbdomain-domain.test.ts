import { describe, expect, it } from 'vitest';
import {
  WARN_DAYS, buildAlerts, daysInWorkshop, daysSince, daysUntil, docLevel, formatDate, groupAlerts, letterKind, plural, statusMeta, stationLabels, todayISO,
} from '@/lib/domain';
import { finishSchema, letterSchema, newWorkshopSchema, sendSchema, vehicleSchema } from '@/lib/schemas';

// dbdomain audit: extra boundary / business-rule cases. `it.fails` marks a CONFIRMED DEFECT: the test describes the
// correct behaviour and passes only while the defect exists (it turns red, telling you to drop `.fails`, once fixed).

describe('expiry boundaries (alert thresholds)', () => {
  const t = '2026-11-26';
  it('valid through the expiry day, soon from 0 to WARN_DAYS inclusive, ok from WARN_DAYS+1', () => {
    expect(docLevel('2026-11-25', t)).toEqual({ level: 'expired', days: -1 });
    expect(docLevel('2026-11-26', t)).toEqual({ level: 'soon', days: 0 });
    expect(docLevel('2026-12-26', t).level).toBe('soon');   // exactly 30 days
    expect(docLevel('2026-12-27', t).level).toBe('ok');     // 31 days
    expect(WARN_DAYS).toBe(30);
  });
  it('leap day and year end are exact', () => {
    expect(daysUntil('2028-03-01', '2028-02-28')).toBe(2);
    expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
    expect(daysUntil('2029-03-01', '2029-02-28')).toBe(1);
  });
  it('a service alert is suppressed in maintenance but document alerts are not', () => {
    const v = { id: 'a', code: 'A', status: 'maintenance' as const, insurance_expiry: '2026-11-20', license_expiry: null, next_service_date: '2026-11-01' };
    expect(buildAlerts([v], t).map(a => a.kind)).toEqual(['insurance']);
    expect(buildAlerts([{ ...v, status: 'out_of_service' }], t).map(a => a.kind).sort()).toEqual(['insurance', 'service']);
  });
  it('same vehicle expired items rank before soon items in a group', () => {
    const al = buildAlerts([{ id: 'a', code: 'A', status: 'ready', insurance_expiry: '2026-11-30', license_expiry: '2026-11-01', next_service_date: null }], t);
    const g = groupAlerts(al);
    expect(g).toHaveLength(1);
    expect(g[0].level).toBe('expired');
    expect(g[0].items[0].kind).toBe('license');
  });
});

describe('Palestine calendar day vs UTC', () => {
  it('uses UTC+2 in winter and UTC+3 in summer for the same instant', () => {
    expect(todayISO(new Date('2026-12-14T21:59:00Z'))).toBe('2026-12-14');
    expect(todayISO(new Date('2026-12-14T22:00:00Z'))).toBe('2026-12-15');
    expect(todayISO(new Date('2026-07-14T20:59:00Z'))).toBe('2026-07-14');
    expect(todayISO(new Date('2026-07-14T21:00:00Z'))).toBe('2026-07-15');
  });
  // DEFECT (DBDOMAIN-09): timestamps (started_at/finished_at/created_at) arrive as UTC ISO strings and formatDate just
  // slices the first 10 characters, so between 00:00 and 02:00/03:00 Palestine time the UI shows the PREVIOUS day,
  // while todayISO() (Hebron) already shows the new one.
  it('formatDate of a UTC timestamp shows the Palestine date', () => {
    expect(formatDate('2026-11-14T22:30:00+00:00')).toBe('15/11/2026');
  });
  it('formatDate of a plain date is unchanged', () => {
    expect(formatDate('2026-11-14')).toBe('14/11/2026');
  });
  it('daysInWorkshop counts elapsed 24h periods and never goes negative', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    expect(daysInWorkshop('2026-11-26T11:00:00+00:00', now)).toBe(0);
    expect(daysInWorkshop('2026-11-25T12:00:00+00:00', now)).toBe(1);
    expect(daysInWorkshop('2026-11-27T12:00:00+00:00', now)).toBe(0);
  });
  it('daysSince for letters is never negative', () => {
    expect(daysSince('2026-12-01', '2026-11-26')).toBe(0);
  });
});

describe('letter kinds and status text', () => {
  it('derives kind from direction and reply_to', () => {
    expect(letterKind({ direction: 'out', reply_to: null })).toBe('out');
    expect(letterKind({ direction: 'in', reply_to: null })).toBe('in');
    expect(letterKind({ direction: 'in', reply_to: 'x' })).toBe('reply');
  });
  it('running flag only matters in maintenance', () => {
    expect(statusMeta('ready', true).label).toBe('جاهزة');
    expect(statusMeta('out_of_service', true).label).toBe('خارج الخدمة');
    expect(statusMeta('maintenance', true).label).toContain('عاملة');
  });
  it('plural covers the Arabic number forms', () => {
    expect([plural(1), plural(2), plural(3), plural(10), plural(11), plural(100)]).toEqual(['يوم واحد', 'يومين', '3 أيام', '10 أيام', '11 يوماً', '100 يوماً']);
  });
});

describe('input schemas', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const base = { code: 'CD-1', type_id: uuid, station_id: uuid, plate: '', vin: '', make: '', model: '', fuel: '', year: '', mileage_km: '', equipment: '', notes: '', insurance_expiry: '', license_expiry: '', next_service_date: '' };
  it('rejects impossible calendar dates', () => {
    expect(vehicleSchema.safeParse({ ...base, insurance_expiry: '2026-02-30' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, insurance_expiry: '2028-02-29' }).success).toBe(true);
    expect(finishSchema.safeParse({ order_id: uuid, next_service: '2026-13-01' }).success).toBe(false);
  });
  it('a vehicle can be saved only as ready or out_of_service (maintenance belongs to the workflow)', () => {
    expect(vehicleSchema.safeParse({ ...base, status: 'maintenance' }).success).toBe(false);
    expect(vehicleSchema.safeParse(base).success && vehicleSchema.parse(base).status).toBe('ready');
  });
  it('trims and nulls empty optional text', () => {
    const r = vehicleSchema.parse({ ...base, plate: '  ', notes: ' x ' });
    expect(r.plate).toBeNull();
    expect(r.notes).toBe('x');
  });
  // DEFECT (DBDOMAIN-10): the vehicle code is not normalised, so «CD-١٠١» (Arabic-Indic digits) and «CD-101» are two
  // different vehicles to the unique index. The same Arabic-Indic digit normalisation exists for year/mileage only.
  it('code with Arabic-Indic digits is normalised to ASCII digits', () => {
    expect(vehicleSchema.parse({ ...base, code: 'CD-١٠١' }).code).toBe('CD-101');
  });
  it('inner whitespace in the code is collapsed', () => {
    expect(vehicleSchema.parse({ ...base, code: 'CD   101' }).code).toBe('CD 101');
  });
  it('a reply letter must name the outgoing letter it answers', () => {
    const l = { kind: 'reply', vehicle_id: uuid, subject: 'موضوع الكتاب', letter_date: '2026-11-01', number: '', recipient: '', notes: '' };
    expect(letterSchema.safeParse(l).success).toBe(false);
    expect(letterSchema.safeParse({ ...l, reply_to: uuid }).success).toBe(true);
    expect(letterSchema.safeParse({ ...l, kind: 'out' }).success).toBe(true);
  });
  it('sendSchema defaults: not running, no workshop, no letter', () => {
    const r = sendSchema.parse({ vehicle_id: uuid, kind: 'corrective', priority: 'normal', description: 'عطل', expected_date: '' });
    expect(r.running).toBe('no');
    expect(r.workshop_id).toBeNull();
    expect(r.letter_id).toBeNull();
    expect(r.expected_date).toBeNull();
  });
  it('a new workshop needs a plausible phone and address', () => {
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: '٠٥٩٢٢٢٣٣٣٤', ws_address: 'رام الله' }).success).toBe(true);
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: 'abc', ws_address: 'رام الله' }).success).toBe(false);
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: '0599999999', ws_address: '' }).success).toBe(false);
  });
});

describe('station labels', () => {
  it('never returns an empty label when names are identical prefixes of each other', () => {
    const m = stationLabels(['وحدة الشمال', 'وحدة الشمال الشرقي']);
    for (const v of m.values()) expect(v.length).toBeGreaterThan(0);
  });
});
