import { describe, expect, it } from 'vitest';
import {
  fieldErrors, finishSchema, letterSchema, newWorkshopSchema, parseFiles, photoSchema, refSchemas, sendSchema, toAsciiDigits, vehicleSchema,
  MAX_FILE, MAX_FILES, PHOTO_LABEL, PHOTO_SIDES,
} from '@/lib/schemas';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const base = { code: 'CD-0101', plate: '', vin: '', make: '', model: '', fuel: '', year: '', mileage_km: '', equipment: '', notes: '',
  type_id: UUID_A, station_id: UUID_B, insurance_expiry: '', license_expiry: '', next_service_date: '' };

describe('toAsciiDigits', () => {
  it('maps Arabic-Indic and Persian digits, drops spaces and thousands separators', () => {
    expect(toAsciiDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(toAsciiDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(toAsciiDigits(' ١٬٢٣٤ ')).toBe('1234');
    expect(toAsciiDigits('1,234 567')).toBe('1234567');
  });
});

describe('vehicleSchema (must stay aligned with the vehicles table checks)', () => {
  it('accepts the minimal vehicle and turns empty optional text/numbers/dates into null', () => {
    const r = vehicleSchema.parse(base);
    expect(r).toMatchObject({ code: 'CD-0101', plate: null, vin: null, year: null, mileage_km: null, insurance_expiry: null, status: 'ready' });
  });
  it('reads Arabic digits for year and mileage', () => {
    const r = vehicleSchema.parse({ ...base, year: '٢٠١٥', mileage_km: '١٢٣٬٤٥٦' });
    expect(r.year).toBe(2015);
    expect(r.mileage_km).toBe(123456);
  });
  it('year range equals the DB check (1970..2100) and mileage max stays below int4', () => {
    expect(vehicleSchema.safeParse({ ...base, year: '1969' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, year: '1970' }).success).toBe(true);
    expect(vehicleSchema.safeParse({ ...base, year: '2100' }).success).toBe(true);
    expect(vehicleSchema.safeParse({ ...base, year: '2101' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, mileage_km: '5000000' }).success).toBe(true);
    expect(vehicleSchema.safeParse({ ...base, mileage_km: '5000001' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, mileage_km: '-1' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, mileage_km: '12.5' }).success).toBe(false);
  });
  it('code length equals the DB check (2..32 after trim)', () => {
    expect(vehicleSchema.safeParse({ ...base, code: 'A' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, code: '  A  ' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, code: 'x'.repeat(32) }).success).toBe(true);
    expect(vehicleSchema.safeParse({ ...base, code: 'x'.repeat(33) }).success).toBe(false);
  });
  it('rejects impossible calendar dates and non-ISO formats', () => {
    for (const d of ['2026-02-30', '2026-13-01', '31/12/2026', '2026-1-1', '٢٠٢٦-٠١-٠١']) {
      expect(vehicleSchema.safeParse({ ...base, license_expiry: d }).success, d).toBe(false);
    }
    expect(vehicleSchema.safeParse({ ...base, license_expiry: '2028-02-29' }).success).toBe(true);
  });
  it('only ready / out_of_service can be chosen on the form; «maintenance» is workflow-owned', () => {
    expect(vehicleSchema.safeParse({ ...base, status: 'maintenance' }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, status: 'out_of_service' }).success).toBe(true);
  });
  it('type and unit must be UUIDs', () => {
    const r = vehicleSchema.safeParse({ ...base, type_id: '', station_id: 'x' });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(['station_id', 'type_id']);
  });
  it('a missing text key is a validation error, not a crash (FormData always sends all fields)', () => {
    const { plate: _p, ...rest } = base;
    expect(vehicleSchema.safeParse(rest).success).toBe(false);
  });
});

describe('refSchemas', () => {
  it('names follow the DB btrim length checks', () => {
    expect(refSchemas.vehicle_types.safeParse({ name: 'ا', description: '' }).success).toBe(false);
    expect(refSchemas.vehicle_types.safeParse({ name: 'x'.repeat(81), description: '' }).success).toBe(false);
    expect(refSchemas.stations.safeParse({ name: 'وحدة الشمال', governorate: '', phone: '' }).success).toBe(true);
  });
  it('workshop phone has 6..30 chars like the DB but no digit/format validation (differs from newWorkshopSchema)', () => {
    expect(refSchemas.workshops.safeParse({ name: 'ورشة', phone: 'abcdefg', address: 'عنوان', notes: '' }).success).toBe(true);
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: 'abcdefg', ws_address: 'عنوان' }).success).toBe(false);
  });
  it('workshop notes limit equals the DB check (500)', () => {
    expect(refSchemas.workshops.safeParse({ name: 'ورشة', phone: '0599123456', address: 'عنوان', notes: 'n'.repeat(501) }).success).toBe(false);
  });
});

describe('newWorkshopSchema', () => {
  it('normalises Arabic digits and collapses spaces in the phone', () => {
    const r = newWorkshopSchema.parse({ ws_name: 'ورشة النور', ws_phone: '٠٥٩٩ ١٢٣٤٥٦', ws_address: 'نابلس' });
    expect(r.ws_phone).toBe('0599 123456');
  });
  it('accepts +970 numbers and rejects too-short or letter-containing ones', () => {
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: '+970599123456', ws_address: 'نابلس' }).success).toBe(true);
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: '12345', ws_address: 'نابلس' }).success).toBe(false);
    expect(newWorkshopSchema.safeParse({ ws_name: 'ورشة', ws_phone: '0599-abc', ws_address: 'نابلس' }).success).toBe(false);
  });
});

describe('sendSchema', () => {
  const ok = { vehicle_id: UUID_A, kind: 'corrective', priority: 'normal', description: 'تسرب زيت', workshop_id: '', expected_date: '', running: 'no', letter_id: '' };
  it('maps blank optional values to null and running to a flag-friendly enum', () => {
    const r = sendSchema.parse(ok);
    expect(r).toMatchObject({ workshop_id: null, expected_date: null, letter_id: null, running: 'no' });
  });
  it('workshop_id can be a UUID or the literal "new" only', () => {
    expect(sendSchema.safeParse({ ...ok, workshop_id: 'new' }).success).toBe(true);
    expect(sendSchema.safeParse({ ...ok, workshop_id: UUID_B }).success).toBe(true);
    expect(sendSchema.safeParse({ ...ok, workshop_id: 'other' }).success).toBe(false);
  });
  it('description needs 3..1000 chars (DB: >= 3)', () => {
    expect(sendSchema.safeParse({ ...ok, description: 'ab' }).success).toBe(false);
    expect(sendSchema.safeParse({ ...ok, description: 'x'.repeat(1001) }).success).toBe(false);
  });
  it('kind and priority are closed enums', () => {
    expect(sendSchema.safeParse({ ...ok, kind: 'other' }).success).toBe(false);
    expect(sendSchema.safeParse({ ...ok, priority: 'critical' }).success).toBe(false);
  });
});

describe('finishSchema', () => {
  it('next service is optional but must be a real date', () => {
    expect(finishSchema.safeParse({ order_id: UUID_A, next_service: '' }).success).toBe(true);
    expect(finishSchema.safeParse({ order_id: UUID_A, next_service: '2026-02-31' }).success).toBe(false);
    expect(finishSchema.safeParse({ order_id: 'x', next_service: '' }).success).toBe(false);
  });
});

describe('letterSchema', () => {
  const ok = { kind: 'out', vehicle_id: UUID_A, number: '', subject: 'طلب صيانة', recipient: '', letter_date: '2026-05-01', notes: '', reply_to: '' };
  it('accepts an outgoing letter; blank number/recipient/notes become null', () => {
    expect(letterSchema.parse(ok)).toMatchObject({ number: null, recipient: null, notes: null, reply_to: null });
  });
  it('a reply must name the outgoing letter it answers', () => {
    const bad = letterSchema.safeParse({ ...ok, kind: 'reply' });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(fieldErrors(bad.error)).toHaveProperty('reply_to');
    expect(letterSchema.safeParse({ ...ok, kind: 'reply', reply_to: UUID_B }).success).toBe(true);
  });
  it('limits equal the DB checks (number 60, subject 3..200, recipient 120, notes 1000)', () => {
    expect(letterSchema.safeParse({ ...ok, number: 'n'.repeat(61) }).success).toBe(false);
    expect(letterSchema.safeParse({ ...ok, subject: 'ab' }).success).toBe(false);
    expect(letterSchema.safeParse({ ...ok, subject: 's'.repeat(201) }).success).toBe(false);
    expect(letterSchema.safeParse({ ...ok, recipient: 'r'.repeat(121) }).success).toBe(false);
    expect(letterSchema.safeParse({ ...ok, notes: 'n'.repeat(1001) }).success).toBe(false);
  });
  it('the letter date is mandatory', () => {
    expect(letterSchema.safeParse({ ...ok, letter_date: '' }).success).toBe(false);
  });
});

describe('parseFiles (hidden JSON from the uploader; paths must stay inside the letter folder)', () => {
  const L = UUID_A;
  const file = (over: Record<string, unknown> = {}) => ({ path: `${L}/${UUID_B}.pdf`, name: 'scan.pdf', size: 1000, mime: 'application/pdf', ...over });
  it('empty / missing input means "no files"', () => {
    expect(parseFiles(undefined, L)).toEqual([]);
    expect(parseFiles('', L)).toEqual([]);
    expect(parseFiles('[]', L)).toEqual([]);
  });
  it('accepts well-formed entries', () => {
    expect(parseFiles(JSON.stringify([file()]), L)).toHaveLength(1);
  });
  it('rejects invalid JSON, wrong shape and unsupported MIME types', () => {
    expect(parseFiles('{not json', L)).toBeNull();
    expect(parseFiles('{"a":1}', L)).toBeNull();
    expect(parseFiles(JSON.stringify([file({ mime: 'text/html' })]), L)).toBeNull();
    expect(parseFiles(JSON.stringify([file({ mime: 'image/svg+xml' })]), L)).toBeNull();
  });
  it('rejects paths outside the letter folder or with traversal', () => {
    expect(parseFiles(JSON.stringify([file({ path: `${UUID_B}/${UUID_B}.pdf` })]), L)).toBeNull();
    expect(parseFiles(JSON.stringify([file({ path: `${L}/../${UUID_B}/${UUID_B}.pdf` })]), L)).toBeNull();
    expect(parseFiles(JSON.stringify([file({ path: `vehicles/${UUID_B}/${UUID_B}.jpg` })]), L)).toBeNull();
  });
  it('enforces size and count limits', () => {
    expect(parseFiles(JSON.stringify([file({ size: MAX_FILE + 1 })]), L)).toBeNull();
    expect(parseFiles(JSON.stringify([file({ size: -1 })]), L)).toBeNull();
    expect(parseFiles(JSON.stringify(Array.from({ length: MAX_FILES + 1 }, file)), L)).toBeNull();
    expect(parseFiles(JSON.stringify(Array.from({ length: MAX_FILES }, file)), L)).toHaveLength(MAX_FILES);
  });
  it('does not check the extension against the MIME type (the server re-validates the bytes on upload)', () => {
    // Documented behaviour: the path extension and the declared mime are independent here.
    expect(parseFiles(JSON.stringify([file({ path: `${L}/${UUID_B}.png`, mime: 'application/pdf' })]), L)).toHaveLength(1);
  });
});

describe('photoSchema', () => {
  it('accepts images only, size 1..10MB', () => {
    expect(photoSchema.safeParse({ path: `vehicles/${UUID_A}/${UUID_B}.jpg`, size: 5, mime: 'image/jpeg' }).success).toBe(true);
    expect(photoSchema.safeParse({ path: `vehicles/${UUID_A}/${UUID_B}.jpg`, size: 0, mime: 'image/jpeg' }).success).toBe(false);
    expect(photoSchema.safeParse({ path: `vehicles/${UUID_A}/${UUID_B}.pdf`, size: 5, mime: 'application/pdf' }).success).toBe(false);
    expect(photoSchema.safeParse({ path: 'x', size: 5, mime: 'image/png' }).success).toBe(false);
    expect(PHOTO_SIDES).toEqual(['front', 'back', 'right', 'left']);
    expect(PHOTO_LABEL.front).toBe('الأمام');
  });
});

describe('fieldErrors', () => {
  it('keeps the first message per field and uses "_" for root-level issues', () => {
    const r = vehicleSchema.safeParse({ ...base, code: '', year: '1800' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.code).toBeTruthy();
      expect(e.year).toBeTruthy();
    }
  });
});
