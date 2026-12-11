import { z } from 'zod';

const text = (max = 200) => z.string().trim().max(max, `النص طويل جداً (الحد الأقصى ${max} حرفاً)`).transform(v => (v === '' ? null : v));
/** A vehicle code is compared by its characters: Arabic-Indic digits, non-breaking and double spaces must not make
 *  «CD-١٠١» and «CD-101» two different vehicles. */
const codeText = (label: string, min: number, max: number) =>
  z.string().transform(v => v
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\s\u00a0\u200b-\u200f]+/g, ' ').trim())
    .pipe(z.string().min(min, `${label} مطلوب`).max(max, `${label} طويل جداً`));
/** Required text: spaces/tabs are collapsed (line breaks are kept), and the message says what is wrong (missing, too short, too long). */
const reqText = (label: string, min = 2, max = 120) =>
  z.string().transform(v => v.replace(/[^\S\r\n]+/g, ' ').trim())
    .pipe(z.string().min(1, `${label} مطلوب`).min(min, `${label} قصير جداً (${min} أحرف على الأقل)`).max(max, `${label} طويل جداً (الحد الأقصى ${max} حرفاً)`));
/** A date an officer could really mean: not year 0001 or 9999 (those make every alert and report nonsense). */
const sane = (d: string) => d >= '1990-01-01' && d <= '2100-12-31';
const date = z.union([z.literal('').transform(() => null), z.iso.date('تاريخ غير صالح').refine(sane, 'تاريخ غير منطقي، تحقق من السنة')]);
/** Arabic-Indic / Persian digits → ASCII; drops spaces and thousands separators. */
export const toAsciiDigits = (v: string) =>
  v.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6f0)).replace(/[\s,\u066C]/g, '');
const int = (min: number, max: number, label: string) =>
  z.preprocess(v => (typeof v === 'string' ? toAsciiDigits(v.trim()) : v), z.union([
    z.literal('').transform(() => null),
    z.string().regex(/^\d+$/, `${label}: رقم صحيح`).transform(Number).refine(n => n >= min && n <= max, `${label}: خارج المدى`),
  ]));

export const refSchemas = {
  vehicle_types: z.object({ name: reqText('اسم النوع', 2, 80), description: text(300) }),
  stations: z.object({ name: reqText('اسم الوحدة', 2, 80), governorate: text(80), phone: text(30) }),
  workshops: z.object({ name: reqText('اسم الورشة', 2, 120), phone: reqText('رقم الهاتف', 6, 30), address: reqText('العنوان', 3, 200), notes: text(500) }),
};

export const vehicleSchema = z.object({
  code: codeText('رقم المركبة', 2, 32),
  plate: text(32), vin: text(40), make: text(60), model: text(60), fuel: text(30),
  year: int(1970, 2100, 'سنة الصنع'),
  mileage_km: int(0, 5_000_000, 'العداد'),
  equipment: text(500), notes: text(1000),
  type_id: z.uuid('اختر نوع المركبة'),
  station_id: z.uuid('اختر المركز'),
  status: z.enum(['ready', 'out_of_service']).default('ready'),
  insurance_expiry: date, license_expiry: date, next_service_date: date,
});

export const sendSchema = z.object({
  vehicle_id: z.uuid('اختر المركبة'),
  kind: z.enum(['periodic', 'corrective', 'emergency']),
  priority: z.enum(['normal', 'high', 'urgent']),
  description: reqText('وصف العطل أو العمل', 3, 1000),
  workshop_id: z.union([z.literal('').transform(() => null), z.literal('new'), z.uuid()]).default(null),
  expected_date: date,
  running: z.enum(['yes', 'no']).default('no'),
  letter_id: z.union([z.literal('').transform(() => null), z.uuid()]).default(null),
});

export const finishSchema = z.object({ order_id: z.uuid(), next_service: date });

/** Flattens a zod error into { field: first message }. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
}

const fileMeta = z.object({
  path: z.string().min(10).max(200),
  name: z.string().trim().min(1).max(200),
  size: z.number().int().min(0).max(10 * 1024 * 1024),
  mime: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
});
export const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_FILES = 10;

// ───────── Vehicle photos: four views, one photo each, all optional ─────────
export const PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_SIDES = ['front', 'back', 'right', 'left'] as const;
export type PhotoSide = (typeof PHOTO_SIDES)[number];
export const PHOTO_LABEL: Record<PhotoSide, string> = { front: 'الأمام', back: 'الخلف', right: 'اليمين', left: 'اليسار' };
export const photoSchema = z.object({ path: z.string().min(10).max(200), size: z.number().int().min(1).max(MAX_FILE), mime: z.enum(PHOTO_MIME) });
export type PhotoMeta = z.infer<typeof photoSchema>;

/** Hidden `files` input: JSON list produced by the uploader, paths must live under the letter's folder. */
export function parseFiles(json: string | undefined, letterId: string) {
  if (!json) return [];
  let data: unknown;
  try { data = JSON.parse(json); } catch { return null; }
  const r = z.array(fileMeta).max(MAX_FILES).safeParse(data);
  if (!r.success || r.data.some(f => !f.path.startsWith(`${letterId}/`) || f.path.includes('..'))) return null;
  return r.data;
}

export const letterSchema = z.object({
  kind: z.enum(['out', 'in', 'reply']).default('out'),
  vehicle_id: z.uuid('اختر المركبة'),
  number: text(60),
  subject: reqText('موضوع الكتاب', 3, 200),
  recipient: text(120),
  letter_date: z.iso.date('تاريخ الكتاب مطلوب').refine(sane, 'تاريخ غير منطقي، تحقق من السنة'),
  notes: text(1000),
  reply_to: z.preprocess(v => (v === '' || v == null ? null : v), z.uuid().nullable()),
}).refine(d => d.kind !== 'reply' || !!d.reply_to, { path: ['reply_to'], message: 'اختر الكتاب الصادر الذي يرد عليه هذا الكتاب' });

/** A workshop registered from the maintenance form: phone and address are mandatory. */
export const newWorkshopSchema = z.object({
  ws_name: reqText('اسم الورشة', 2, 120),
  ws_phone: z.string().trim().min(1, 'رقم الهاتف مطلوب')
    .transform(v => v.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6f0)).replace(/\s+/g, ' ')).pipe(z.string().regex(/^[+\d][\d\s-]{5,29}$/, 'رقم هاتف غير صالح')),
  ws_address: reqText('عنوان الورشة', 3, 200),
});
