import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const S1 = '61d79686-9f7f-4b9e-8e8e-b0c3d23f3ef6';
const S2 = '5904d5e5-2fca-47ff-8ad3-7f0615b475de';
const T = '2026-06-15';
const veh = (o: Record<string, unknown>) => ({
  id: `v-${o.code}`, code: 'X', plate: null, vin: null, make: null, model: null, year: null, fuel: null, mileage_km: null, equipment: null, notes: null,
  type_id: 't1', station_id: S1, status: 'ready', is_running: true, insurance_expiry: null, license_expiry: null, next_service_date: null,
  vehicle_types: { name: 'إطفاء' }, stations: { name: 'وحدة الجنوب' }, ...o,
});
const fleet = [
  veh({ code: 'A1', license_expiry: '2026-06-10' }),                                  // expired 5 days
  veh({ code: 'A2', license_expiry: '2026-06-01' }),                                  // expired 14 days
  veh({ code: 'A3', license_expiry: '2026-06-20', insurance_expiry: '2026-07-15' }),  // soon (5d) + soon (30d boundary)
  veh({ code: 'A4', license_expiry: '2026-07-16' }),                                  // 31 days: ok
  veh({ code: 'B1', station_id: S2, stations: { name: 'وحدة الوسط' }, insurance_expiry: '2026-06-14', status: 'out_of_service', is_running: false, next_service_date: '2026-06-01' }),
  veh({ code: 'B2', station_id: S2, stations: { name: 'وحدة الوسط' }, status: 'maintenance', is_running: false, next_service_date: '2026-06-01' }),
  veh({ code: '=HYPERLINK("http://x")', plate: '+123', station_id: S2, stations: { name: 'وحدة الوسط' } }),
];
const orders = [
  { id: 'o1', vehicle_id: 'v-B2', kind: 'corrective', priority: 'high', description: 'd', workshop: 'W', workshop_id: null, workshops: null, expected_date: '2026-06-01',
    stage: 2, started_at: '2026-06-01T08:00:00+00:00', finished_at: null, running: false, letter_id: null, letters: null, maintenance_stage_notes: [],
    vehicles: { code: 'B2', plate: null, vehicle_types: { name: 'إطفاء' }, stations: { name: 'وحدة الوسط' } } },
];
const letters = [
  { id: 'l1', vehicle_id: 'v-A1', direction: 'out', number: '12', subject: 'طلب', recipient: null, letter_date: '2026-06-01', status: 'pending', reply_to: null, notes: null, created_at: '', vehicles: { code: 'A1', station_id: S1, archived_at: null } },
  { id: 'l2', vehicle_id: 'v-B1', direction: 'out', number: null, subject: 'طلب 2', recipient: 'جهة', letter_date: '2026-06-10', status: 'replied', reply_to: null, notes: null, created_at: '', vehicles: { code: 'B1', station_id: S2, archived_at: null } },
  { id: 'l3', vehicle_id: 'v-B1', direction: 'in', number: null, subject: 'رد', recipient: null, letter_date: '2026-06-11', status: 'received', reply_to: 'l2', notes: null, created_at: '', vehicles: { code: 'B1', station_id: S2, archived_at: null } },
  // A pending letter of a vehicle archived since: not in the fleet, still its unit's letter (INT-05).
  { id: 'l4', vehicle_id: 'v-Z9', direction: 'out', number: '40', subject: 'قديم', recipient: null, letter_date: '2026-05-01', status: 'pending', reply_to: null, notes: null, created_at: '', vehicles: { code: 'Z9', station_id: S2, archived_at: '2026-06-02T10:00:00Z' } },
];
vi.mock('@/lib/queries', () => ({
  getFleet: async () => fleet, getOpenOrders: async () => orders, getLetters: async () => letters,
  getStations: async () => [{ id: S1, name: 'وحدة الجنوب', governorate: null, phone: null }, { id: S2, name: 'وحدة الوسط', governorate: null, phone: null }],
}));

const R = await import('@/lib/reports');
const col = (r: Awaited<ReturnType<typeof R.buildReport>>, key: string, s = 0) => r.sections[s].rows.map(x => x[key]);

describe('report catalogue', () => {
  it('unit managers never get admin-only reports (orders, letters)', () => {
    const keys = R.reportsFor(false).map(r => r.key);
    expect(keys).not.toContain('maintenance-open');
    expect(keys).not.toContain('letters-pending');
    expect(keys).toContain('summary');
    expect(R.reportsFor(true).length).toBe(R.REPORTS.length);
  });
  it('isReportKey guards the route parameter', () => {
    expect(R.isReportKey('fleet')).toBe(true);
    expect(R.isReportKey('../x')).toBe(false);
    expect(R.isReportKey('constructor')).toBe(false);
    expect(R.isReportKey('')).toBe(false);
  });
});

describe('buildReport – document reports use todayISO() (Palestine day) and the 30-day window', () => {
  it('license-expired lists exactly the expired ones', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${T}T09:00:00Z`));
    try {
      const r = await R.buildReport('license-expired');
      expect(new Set(col(r, 'code'))).toEqual(new Set(['A1', 'A2']));
      expect(r.count).toBe(2);
    } finally { vi.useRealTimers(); }
  });
  it('insurance-soon includes the 30th day and license-soon excludes the 31st', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${T}T09:00:00Z`));
    try {
      expect(col(await R.buildReport('insurance-soon'), 'code')).toEqual(['A3']);
      const lic = await R.buildReport('license-soon');
      expect(col(lic, 'code')).toEqual(['A3']);
      expect(col(lic, 'code')).not.toContain('A4');
    } finally { vi.useRealTimers(); }
  });
  it('service-due skips vehicles already in maintenance', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${T}T09:00:00Z`));
    try {
      const codes = col(await R.buildReport('service-due'), 'code');
      expect(codes).toContain('B1');
      expect(codes).not.toContain('B2');
    } finally { vi.useRealTimers(); }
  });
});

describe('buildReport – scoping', () => {
  it('a station filter limits vehicles, orders and letters to that unit', async () => {
    const all = await R.buildReport('fleet');
    const south = await R.buildReport('fleet', S1);
    expect(all.count).toBe(7);
    expect(south.count).toBe(4);
    expect(south.scope).toBe('وحدة الجنوب');
    expect(all.scope).toBe('كل الوحدات');
    expect((await R.buildReport('maintenance-open', S1)).count).toBe(0);
    expect((await R.buildReport('maintenance-open', S2)).count).toBe(1);
    expect((await R.buildReport('letters-pending', S2)).count).toBe(1);
    expect((await R.buildReport('letters-pending', S1)).count).toBe(1);
  });
  it('per-unit letter reports add up to the all-units one, archived vehicles included, and mark them', async () => {
    const all = await R.buildReport('letters-pending');
    const sum = (await R.buildReport('letters-pending', S1)).count + (await R.buildReport('letters-pending', S2)).count;
    expect(all.count).toBe(2);
    expect(sum).toBe(all.count);
    expect(col(all, 'code')).toContain('Z9 (مؤرشفة)');
  });
  it('an unknown station id falls back to every unit (not an empty/other scope)', async () => {
    expect((await R.buildReport('fleet', 'not-a-station')).count).toBe(7);
  });
  it('non-admin summary has no maintenance/letters section', async () => {
    const admin = await R.buildReport('summary', undefined, true);
    const unit = await R.buildReport('summary', S1, false);
    expect(admin.sections.map(s => s.title)).toContain('الصيانة والمراسلات');
    expect(unit.sections.map(s => s.title)).not.toContain('الصيانة والمراسلات');
  });
});

describe('buildReport – summary figures', () => {
  it('counts and readiness percentage', async () => {
    const r = await R.buildReport('summary');
    const kpi = Object.fromEntries(r.kpis!.map(k => [k.l, k.v]));
    expect(kpi['إجمالي المركبات']).toBe(7);
    expect(kpi['جاهزة']).toBe(5);
    expect(kpi['في الصيانة']).toBe(1);
    expect(kpi['خارج الخدمة']).toBe(1);
    expect(kpi['نسبة الجاهزية']).toBe('71%');
    const byUnit = Object.fromEntries(r.sections[0].rows.map(x => [x.name, x]));
    expect(byUnit['وحدة الجنوب']).toMatchObject({ total: 4, ready: 4, pct: '100%' });
    expect(byUnit['وحدة الوسط']).toMatchObject({ total: 3, ready: 1, maint: 1, out: 1 });
  });
  it('empty scope gives dashes instead of NaN%', async () => {
    const r = await R.buildReport('summary', '00000000-0000-4000-8000-000000000000');
    expect(JSON.stringify(r)).not.toContain('NaN');
  });
});

describe('toCsv', () => {
  it('starts with a UTF-8 BOM, uses CRLF and quotes commas/quotes/newlines', async () => {
    const csv = R.toCsv({ key: 'fleet', title: 'تقرير, "مهم"', scope: 'x', generatedAt: '01/01/2026, 10:00', count: 1,
      sections: [{ columns: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], rows: [{ a: 'line1\nline2', b: 5 }], empty: '' }] });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"تقرير, ""مهم"""');
    expect(csv).toContain('"line1\nline2",5');
    expect(csv).toContain('\r\n');
    expect(csv).toContain('"01/01/2026, 10:00"');
  });
  it('neutralises spreadsheet formulas in user-controlled cells', async () => {
    const r = await R.buildReport('fleet');
    const csv = R.toCsv(r);
    expect(csv).not.toMatch(/(^|,|\r\n)=HYPERLINK/);
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain(`'+123`);
  });
  it('em dashes used for "no value" are not mangled', async () => {
    const csv = R.toCsv(await R.buildReport('fleet'));
    expect(csv).toContain('—');
    expect(csv).not.toContain("'—");
  });
  it('a negative number or text starting with "-" is prefixed too (documented trade-off)', () => {
    const csv = R.toCsv({ key: 'fleet', title: 't', scope: 's', generatedAt: 'g', count: 1, sections: [{ columns: [{ key: 'n', label: 'n' }], rows: [{ n: -5 }], empty: '' }] });
    expect(csv).toContain(`'-5`);
  });
});
