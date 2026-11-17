'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMe, roleOf } from '@/lib/auth';
import { ALLOWED_MIME, MAX_FILE, MAX_FILES, fieldErrors, finishSchema, letterSchema, parseFiles, newWorkshopSchema, refSchemas, sendSchema, vehicleSchema } from '@/lib/schemas';
import type { FormState } from '@/lib/types';

const REF_PATH = { vehicle_types: '/types', stations: '/stations', workshops: '/workshops' } as const;
type RefTable = keyof typeof REF_PATH;

function raw(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  fd.forEach((v, k) => { if (typeof v === 'string' && !k.startsWith('$ACTION')) out[k] = v; });
  return out;
}

/** Maps Postgres/PostgREST errors to messages a station officer can act on. */
function dbMessage(error: { code?: string; message: string }): string {
  switch (error.code) {
    case '23505':
      return error.message.includes('one_open_order') || error.message.includes('already_in_maintenance')
        ? 'هذه المركبة لديها أمر صيانة مفتوح بالفعل'
        : 'الاسم أو الرقم مستخدم من قبل';
    case '23503': return 'لا يمكن الحذف: السجل مرتبط بمركبات';
    case 'P0002': return 'السجل غير موجود أو تغيّرت حالته، حدّث الصفحة وأعد المحاولة';
    case '42501': return error.message.includes('maintenance_admin_only') ? 'حالة الصيانة تُدار من مدير النظام' : 'لا تملك صلاحية على هذا السجل';
    default: return 'تعذّر حفظ التغييرات، أعد المحاولة';
  }
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!email || !password) return { error: 'أدخل البريد وكلمة المرور', values: { email } };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: 'بيانات الدخول غير صحيحة', values: { email } };
  if (!roleOf(data.user?.app_metadata)) {
    await supabase.auth.signOut();
    return { error: 'هذا الحساب غير مفعّل. تواصل مع مدير النظام.', values: { email } };
  }
  redirect('/');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export async function saveRef(table: string, _: FormState, fd: FormData): Promise<FormState> {
  if (!(table in REF_PATH)) return { error: 'طلب غير صالح' };
  if ((await getMe())?.role !== 'admin') return { error: 'هذا الإجراء لمدير النظام فقط' };
  const t = table as RefTable;
  const values = raw(fd);
  const parsed = refSchemas[t].safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const id = values.id;
  const supabase = await createClient();
  const payload: Record<string, unknown> = parsed.data; // validated by the table's own schema above
  const { error } = id
    ? await supabase.from(t).update(payload as never).eq('id', id)
    : await supabase.from(t).insert(payload as never);
  if (error) return { error: dbMessage(error), values };
  revalidatePath(REF_PATH[t]);
  return { done: true };
}

export async function deleteRef(table: string, fd: FormData): Promise<void> {
  if (!(table in REF_PATH)) return;
  if ((await getMe())?.role !== 'admin') return;
  const t = table as RefTable;
  const id = String(fd.get('id') ?? '');
  const supabase = await createClient();
  const { error } = await supabase.from(t).delete().eq('id', id);
  if (error) redirect(`${REF_PATH[t]}?error=${encodeURIComponent(dbMessage(error))}`);
  revalidatePath(REF_PATH[t]);
  redirect(REF_PATH[t]);
}

export async function saveVehicle(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const me = await getMe();
  if (!me) return { error: 'انتهت الجلسة، سجّل الدخول من جديد', values };
  // A unit manager can only register vehicles in their own unit (RLS enforces the same).
  if (me.role === 'unit_manager') values.station_id = me.stationId!;
  const parsed = vehicleSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const id = values.id;
  let savedId = id;
  if (id) {
    const { data: current } = await supabase.from('vehicles').select('status').eq('id', id).single();
    // Status is owned by the maintenance workflow while a vehicle is in the workshop.
    // Outside maintenance the running flag follows the status (ready = running, out of service = stopped).
    const patch = current?.status === 'maintenance'
      ? { ...parsed.data, status: 'maintenance' as const }
      : { ...parsed.data, is_running: parsed.data.status === 'ready' };
    const { error } = await supabase.from('vehicles').update(patch).eq('id', id);
    if (error) return { error: dbMessage(error), values };
  } else {
    const { data, error } = await supabase.from('vehicles').insert({ ...parsed.data, is_running: parsed.data.status === 'ready' }).select('id').single();
    if (error) return { error: dbMessage(error), values };
    savedId = data.id;
  }
  revalidatePath('/', 'layout');
  redirect(`/vehicles/${savedId}`);
}

export async function deleteVehicle(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  const supabase = await createClient();
  const { error } = await supabase.from('vehicles').delete().eq('id', id);
  if (error) redirect(`/vehicles/${id}?error=${encodeURIComponent(dbMessage(error))}`);
  revalidatePath('/', 'layout');
  redirect('/vehicles');
}

const MAINT_ADMIN = 'إرسال المركبات للصيانة وإدارة أوامرها من صلاحية مدير النظام';
const isAdmin = async () => (await getMe())?.role === 'admin';

type Sb = Awaited<ReturnType<typeof createClient>>;
/** Workshop for an order: '' none, a directory id, or 'new' (registered here; phone and address required). */
async function resolveWorkshop(supabase: Sb, sel: string | null, values: Record<string, string>): Promise<{ ws: { id: string; name: string } | null } | { fail: FormState }> {
  if (!sel) return { ws: null };
  if (sel === 'new') {
    const w = newWorkshopSchema.safeParse(values);
    if (!w.success) return { fail: { fieldErrors: fieldErrors(w.error), values } };
    const { data, error } = await supabase.from('workshops').insert({ name: w.data.ws_name, phone: w.data.ws_phone, address: w.data.ws_address }).select('id, name').single();
    if (error) return { fail: error.code === '23505' ? { fieldErrors: { ws_name: 'ورشة بهذا الاسم مسجّلة؛ اخترها من القائمة' }, values } : { error: dbMessage(error), values } };
    return { ws: data };
  }
  const { data } = await supabase.from('workshops').select('id, name').eq('id', sel).maybeSingle();
  return data ? { ws: data } : { fail: { fieldErrors: { workshop_id: 'الورشة غير موجودة' }, values } };
}

/** Assign, change or clear the workshop of an existing work order. */
export async function setOrderWorkshop(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if (!(await isAdmin())) return { error: MAINT_ADMIN, values };
  const id = values.id ?? '';
  const sel = values.workshop_id ?? '';
  if (!UUID_RE.test(id) || !(sel === '' || sel === 'new' || UUID_RE.test(sel))) return { error: 'طلب غير صالح', values };
  const supabase = await createClient();
  const w = await resolveWorkshop(supabase, sel || null, values);
  if ('fail' in w) return w.fail;
  const { error } = await supabase.from('maintenance_orders').update({ workshop_id: w.ws?.id ?? null, workshop: w.ws?.name ?? null }).eq('id', id);
  if (error) return { error: dbMessage(error), values };
  revalidatePath('/', 'layout');
  return { done: true };
}

/** Deletes a work order entered by mistake; its workshop stays in the directory. */
export async function cancelMaintenance(fd: FormData): Promise<void> {
  if (!(await isAdmin())) redirect(`/maintenance?error=${encodeURIComponent(MAINT_ADMIN)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc('cancel_maintenance', { p_order: String(fd.get('order_id') ?? '') });
  revalidatePath('/', 'layout');
  const back = String(fd.get('back') ?? '/maintenance');
  const to = back.startsWith('/') && !back.startsWith('//') ? back : '/maintenance';
  if (error) redirect(`${to}?error=${encodeURIComponent(dbMessage(error))}`);
  redirect(to);
}

export async function startMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if (!(await isAdmin())) return { error: MAINT_ADMIN, values };
  const parsed = sendSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  const supabase = await createClient();
  const { data: v } = await supabase.from('vehicles').select('status').eq('id', d.vehicle_id).single();
  if (v?.status === 'maintenance') return { error: 'هذه المركبة في الصيانة بالفعل', values };
  const w = await resolveWorkshop(supabase, d.workshop_id, values);
  if ('fail' in w) return w.fail;
  const ws = w.ws;
  const { data: orderId, error } = await supabase.rpc('start_maintenance', {
    p_vehicle: d.vehicle_id, p_kind: d.kind, p_priority: d.priority,
    p_description: d.description, p_workshop: ws?.name ?? null, p_expected: d.expected_date,
    p_running: d.running === 'yes', p_letter: d.letter_id,
  });
  if (error) return { error: dbMessage(error), values };
  if (ws) await supabase.from('maintenance_orders').update({ workshop_id: ws.id }).eq('id', orderId as string);
  revalidatePath('/', 'layout');
  redirect('/maintenance');
}

async function run(rpc: 'set_maintenance_stage' | 'finish_maintenance' | 'reopen_maintenance' | 'set_maintenance_running', args: Record<string, unknown>) {
  if (!(await isAdmin())) redirect(`/maintenance?error=${encodeURIComponent(MAINT_ADMIN)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc(rpc, args as never);
  revalidatePath('/', 'layout');
  if (error) redirect(`/maintenance?error=${encodeURIComponent(dbMessage(error))}`);
  redirect('/maintenance');
}

export async function setStage(fd: FormData): Promise<void> {
  const stage = Number(fd.get('stage'));
  const id = String(fd.get('order_id') ?? '');
  if (!Number.isInteger(stage) || stage < 1 || stage > 5) redirect('/maintenance');
  await run('set_maintenance_stage', { p_order: id, p_stage: stage });
}

export async function finishMaintenance(fd: FormData): Promise<void> {
  const parsed = finishSchema.safeParse(raw(fd));
  if (!parsed.success) redirect(`/maintenance?error=${encodeURIComponent('تاريخ الصيانة القادمة غير صالح')}`);
  await run('finish_maintenance', { p_order: parsed.data.order_id, p_next_service: parsed.data.next_service });
}

export async function reopenMaintenance(fd: FormData): Promise<void> {
  await run('reopen_maintenance', { p_order: String(fd.get('order_id') ?? '') });
}

export async function setRunning(fd: FormData): Promise<void> {
  await run('set_maintenance_running', { p_order: String(fd.get('order_id') ?? ''), p_running: fd.get('running') === 'yes' });
}

// ───────── Letters ─────────

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Issues one-time signed upload tokens so the browser uploads straight to Storage (Vercel caps request bodies at 4.5 MB). */
export async function signUploads(letterId: string, files: { name: string; type: string; size: number }[]):
  Promise<{ items: { path: string; token: string }[] } | { error: string }> {
  if (!UUID_RE.test(letterId) || files.length === 0 || files.length > MAX_FILES) return { error: 'طلب غير صالح' };
  for (const f of files) {
    if (!(ALLOWED_MIME as readonly string[]).includes(f.type)) return { error: `«${f.name}»: النوع غير مدعوم (PDF أو صورة فقط)` };
    if (f.size > MAX_FILE) return { error: `«${f.name}»: الحجم أكبر من 10 ميغابايت` };
  }
  const supabase = await createClient();
  const items: { path: string; token: string }[] = [];
  for (const f of files) {
    const path = `${letterId}/${crypto.randomUUID()}.${EXT[f.type]}`;
    const { data, error } = await supabase.storage.from('letters').createSignedUploadUrl(path);
    if (error || !data) return { error: 'تعذّر تجهيز رفع الملف، أعد المحاولة' };
    items.push({ path, token: data.token });
  }
  return { items };
}

async function insertFiles(letterId: string, files: NonNullable<ReturnType<typeof parseFiles>>) {
  if (files.length === 0) return null;
  const supabase = await createClient();
  const { error } = await supabase.from('letter_files').insert(files.map(f => ({ letter_id: letterId, kind: 'letter' as const, ...f })));
  return error;
}

const BUSY = 'انتظر حتى يكتمل رفع الملفات ثم أعد المحاولة';

export async function saveLetter(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const id = values.id ?? '';
  if (!UUID_RE.test(id)) return { error: 'طلب غير صالح', values };
  if (values.uploading === '1') return { error: BUSY, values };
  const parsed = letterSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const files = parseFiles(values.files, id);
  if (files === null) return { error: 'تعذّر قراءة الملفات المرفوعة، أعد رفعها', values };
  const supabase = await createClient();
  const { kind, ...d } = parsed.data;
  const direction = kind === 'out' ? 'out' as const : 'in' as const;
  const { data: existing } = await supabase.from('letters').select('id, direction, vehicle_id').eq('id', id).maybeSingle();
  // A reply inherits the vehicle of the outgoing letter it answers.
  const replyTo = kind === 'reply' ? d.reply_to : null;
  let vehicleId = d.vehicle_id;
  if (replyTo) {
    const { data: parent } = await supabase.from('letters').select('id, vehicle_id, direction').eq('id', replyTo).maybeSingle();
    if (!parent || parent.direction !== 'out' || parent.id === id) return { fieldErrors: { reply_to: 'الكتاب الصادر المختار غير صالح' }, values };
    vehicleId = parent.vehicle_id;
  }
  if (existing?.direction === 'out' && direction === 'in') {
    const { count } = await supabase.from('letters').select('id', { count: 'exact', head: true }).eq('reply_to', id);
    if (count) return { error: 'لا يمكن تحويل كتاب صادر له ردود إلى وارد؛ احذف الردود أو انقلها أولاً', values };
  }
  // Incoming letters are «received»; an outgoing one is pending until a reply is linked (the database keeps that in sync).
  const state = direction === 'in' ? { status: 'received' as const } : existing?.direction === 'in' ? { status: 'pending' as const } : {};
  const payload = { ...d, direction, vehicle_id: vehicleId, reply_to: replyTo, ...state };
  const { error } = existing
    ? await supabase.from('letters').update(payload).eq('id', id)
    : await supabase.from('letters').insert({ id, ...payload });
  if (error) return { error: dbMessage(error), values };
  if (existing && direction === 'out' && existing.vehicle_id !== vehicleId) await supabase.from('letters').update({ vehicle_id: vehicleId }).eq('reply_to', id);
  const fileErr = await insertFiles(id, files);
  if (fileErr) return { error: 'حُفظ الكتاب لكن تعذّر ربط الملفات، أضفها من صفحة الكتاب', values };
  revalidatePath('/', 'layout');
  redirect(`/letters/${id}`);
}

export async function addLetterFiles(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const id = values.id ?? '';
  if (!UUID_RE.test(id)) return { error: 'طلب غير صالح' };
  if (values.uploading === '1') return { error: BUSY };
  const files = parseFiles(values.files, id);
  if (files === null || files.length === 0) return { error: files === null ? 'تعذّر قراءة الملفات المرفوعة، أعد رفعها' : 'اختر ملفاً أولاً' };
  const err = await insertFiles(id, files);
  if (err) return { error: 'تعذّر ربط الملفات، أعد المحاولة' };
  revalidatePath(`/letters/${id}`);
  return { done: true };
}

export async function deleteLetterFile(fd: FormData): Promise<void> {
  const fileId = String(fd.get('file_id') ?? '');
  const letterId = String(fd.get('letter_id') ?? '');
  const supabase = await createClient();
  const { data: f } = await supabase.from('letter_files').select('path').eq('id', fileId).eq('letter_id', letterId).maybeSingle();
  if (f) {
    await supabase.storage.from('letters').remove([f.path]);
    await supabase.from('letter_files').delete().eq('id', fileId);
  }
  revalidatePath(`/letters/${letterId}`);
  redirect(`/letters/${letterId}`);
}

export async function deleteLetter(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  const supabase = await createClient();
  const { data: files } = await supabase.from('letter_files').select('path').eq('letter_id', id);
  const { error } = await supabase.from('letters').delete().eq('id', id);
  if (error) redirect(`/letters/${id}?error=${encodeURIComponent(dbMessage(error))}`);
  if (files?.length) await supabase.storage.from('letters').remove(files.map(f => f.path));
  revalidatePath('/', 'layout');
  redirect('/letters');
}

// ───────── Stage notes ─────────

/** Adds a note to the order's current stage (notes stay with the stage they were written in). */
export async function addStageNote(fd: FormData): Promise<void> {
  if (!(await isAdmin())) return;
  const id = String(fd.get('order_id') ?? '');
  const note = String(fd.get('note') ?? '').trim().slice(0, 1000);
  if (!UUID_RE.test(id) || !note) return;
  const supabase = await createClient();
  const { data: o } = await supabase.from('maintenance_orders').select('stage').eq('id', id).is('finished_at', null).maybeSingle();
  if (!o) return;
  await supabase.from('maintenance_stage_notes').insert({ order_id: id, stage: o.stage, note });
  revalidatePath('/', 'layout');
}

export async function deleteStageNote(fd: FormData): Promise<void> {
  if (!(await isAdmin())) return;
  const id = String(fd.get('note_id') ?? '');
  if (!UUID_RE.test(id)) return;
  const supabase = await createClient();
  await supabase.from('maintenance_stage_notes').delete().eq('id', id);
  revalidatePath('/', 'layout');
}
