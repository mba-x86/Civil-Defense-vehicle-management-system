// Pure helpers for showing the audit trail (no database access: used by pages and tested on their own).

export const ENTITY_LABEL: Record<string, string> = {
  vehicles: 'المركبات', vehicle_types: 'أنواع المركبات', stations: 'الوحدات', workshops: 'الورشات',
  maintenance_orders: 'أوامر الصيانة', maintenance_stage_notes: 'ملاحظات مراحل الصيانة',
  letters: 'الكتب', letter_files: 'ملفات الكتب', vehicle_photos: 'صور المركبات', user: 'المستخدمون', session: 'الدخول',
};

export const ACTION_LABEL: Record<string, { label: string; badge: string }> = {
  insert: { label: 'إضافة', badge: 'b-ok' }, update: { label: 'تعديل', badge: 'b-info' }, delete: { label: 'حذف', badge: 'b-bad' },
  archive: { label: 'أرشفة', badge: 'b-warn' }, unarchive: { label: 'إلغاء أرشفة', badge: 'b-warn' },
  login: { label: 'دخول', badge: 'b-neu' }, login_failed: { label: 'محاولة دخول فاشلة', badge: 'b-bad' },
};

const FIELD_LABEL: Record<string, string> = {
  code: 'رقم المركبة', plate: 'اللوحة', vin: 'الشاصي', make: 'الشركة', model: 'الطراز', year: 'سنة الصنع', fuel: 'الوقود',
  mileage_km: 'العداد', equipment: 'التجهيزات', notes: 'ملاحظات', type_id: 'النوع', station_id: 'الوحدة', status: 'الحالة', is_running: 'عاملة',
  insurance_expiry: 'انتهاء التأمين', license_expiry: 'انتهاء الترخيص', next_service_date: 'الصيانة القادمة', maint_running: 'عاملة أثناء الصيانة',
  archived_at: 'تاريخ الأرشفة', archive_reason: 'سبب الأرشفة', archived_by: 'أرشفها',
  name: 'الاسم', description: 'الوصف', governorate: 'المحافظة', phone: 'الهاتف', address: 'العنوان',
  kind: 'النوع', priority: 'الأولوية', workshop: 'الورشة', workshop_id: 'الورشة', expected_date: 'الموعد المتوقع', stage: 'المرحلة',
  started_at: 'تاريخ البلاغ', finished_at: 'تاريخ الإنجاز', running: 'عاملة', letter_id: 'الكتاب', note: 'الملاحظة',
  number: 'الرقم', subject: 'الموضوع', recipient: 'الجهة', letter_date: 'تاريخ الكتاب', direction: 'الاتجاه', reply_to: 'رد على',
  reply_date: 'تاريخ الرد', reply_number: 'رقم الرد', reply_note: 'ملاحظة الرد', size: 'الحجم', mime: 'النوع', path: 'الملف',
  email: 'البريد', full_name: 'الاسم', role: 'الصلاحية', main: 'المدير الرئيسي', password: 'كلمة المرور',
};
const VALUE_LABEL: Record<string, string> = {
  ready: 'جاهزة', maintenance: 'في الصيانة', out_of_service: 'خارج الخدمة', admin: 'مدير النظام', unit_manager: 'مدير وحدة',
  periodic: 'دورية', corrective: 'إصلاح عطل', emergency: 'طارئة', normal: 'عادية', high: 'مرتفعة', urgent: 'عاجلة',
  out: 'صادر', in: 'وارد', pending: 'بانتظار الرد', replied: 'تم الرد', received: 'مستلم',
};

/** Fields never worth showing as a change (ids and housekeeping). */
const HIDDEN = new Set(['id', 'created_at', 'updated_at', 'vehicle_id', 'order_id', 'letter_id_ref']);

export const fieldLabel = (k: string): string => FIELD_LABEL[k] ?? k;

/** One value for people: booleans in Arabic, known codes translated, dates as dd/mm/yyyy, long text shortened, null as «—». */
export function fmtValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  if (VALUE_LABEL[s]) return VALUE_LABEL[s];
  const d = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (d) return `${d[3]}/${d[2]}/${d[1]}`;
  return s.length > 140 ? `${s.slice(0, 140)}…` : s;
}

export type FieldChange = { field: string; label: string; from: string | null; to: string | null };

/** The readable list of what an entry changed: for updates «from → to» per field; for inserts/deletes the row's main fields. */
/** jsonb arrives as an object; a value stored as JSON text (older rows) is parsed; anything else is treated as «no data». */
const asObject = (v: unknown): Record<string, unknown> | null => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
};

export function describeChanges(action: string, oldRaw: unknown, newRaw: unknown): FieldChange[] {
  const oldData = asObject(oldRaw), newData = asObject(newRaw);
  const keys = [...new Set([...Object.keys(oldData ?? {}), ...Object.keys(newData ?? {})])].filter(k => !HIDDEN.has(k));
  const out: FieldChange[] = [];
  for (const k of keys) {
    const from = oldData && k in oldData ? fmtValue(oldData[k]) : null;
    const to = newData && k in newData ? fmtValue(newData[k]) : null;
    if (action === 'insert' && to === '—') continue;       // empty fields of a new row are noise
    if (action === 'delete' && from === '—') continue;
    out.push({ field: k, label: fieldLabel(k), from, to });
  }
  return out;
}

export type AuditRow = {
  id: number; at: string; actor_email: string; actor_name: string | null; actor_role: string | null;
  action: string; entity: string; entity_id: string | null; label: string | null; vehicle_id: string | null; vehicle_code?: string | null;
  old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null;
};

/** «who»: the name when known, otherwise the email; the system itself for changes made by server tools. */
export const actorName = (r: Pick<AuditRow, 'actor_email' | 'actor_name'>): string =>
  r.actor_email === 'system' ? 'النظام' : r.actor_name || r.actor_email;
