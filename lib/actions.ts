'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { getMe, roleOf, withUser } from '@/lib/auth';
import { attempt, type Tx } from '@/lib/db';
import { objectSize, removeObjects } from '@/lib/files';
import { fileSig } from '@/lib/queries';
import { SESSION_COOKIE, cookieOptions, createSession, destroySession, verifyPassword } from '@/lib/session';
import { ALLOWED_MIME, MAX_FILE, MAX_FILES, fieldErrors, finishSchema, letterSchema, parseFiles, newWorkshopSchema, refSchemas, sendSchema, vehicleSchema } from '@/lib/schemas';
import type { FormState } from '@/lib/types';

const REF_PATH = { vehicle_types: '/types', stations: '/stations', workshops: '/workshops' } as const;
type RefTable = keyof typeof REF_PATH;

function raw(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  fd.forEach((v, k) => { if (typeof v === 'string' && !k.startsWith('$ACTION')) out[k] = v; });
  return out;
}

/** Maps Postgres errors to messages a station officer can act on. */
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
  const email = String(fd.get('email') ?? '').trim().slice(0, 200);
  const password = String(fd.get('password') ?? '').slice(0, 200);
  if (!email || !password) return { error: 'أدخل البريد وكلمة المرور', values: { email } };
  const claims = await verifyPassword(email, password);
  if (!claims) {
    await new Promise(r => setTimeout(r, 400)); // slows down password guessing
    return { error: 'بيانات الدخول غير صحيحة', values: { email } };
  }
  if (!roleOf(claims.app_metadata)) return { error: 'هذا الحساب غير مفعّل. تواصل مع مدير النظام.', values: { email } };
  const token = await createSession(claims.sub, (await headers()).get('user-agent'));
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions());
  redirect('/');
}

export async function signOut() {
  const jar = await cookies();
  await destroySession(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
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
  if (id && !UUID_RE.test(id)) return { error: 'طلب غير صالح', values };
  const payload = parsed.data as Record<string, unknown>; // validated by the table's own schema above
  const { error } = await withUser(tx => attempt(tx, tx => id
    ? tx`update ${tx(t)} set ${tx(payload)} where id = ${id}`
    : tx`insert into ${tx(t)} ${tx(payload)}`));
  if (error) return { error: dbMessage(error), values };
  revalidatePath(REF_PATH[t]);
  return { done: true };
}

export async function deleteRef(table: string, fd: FormData): Promise<void> {
  if (!(table in REF_PATH)) return;
  if ((await getMe())?.role !== 'admin') return;
  const t = table as RefTable;
  const id = String(fd.get('id') ?? '');
  if (!UUID_RE.test(id)) redirect(REF_PATH[t]);
  const { error } = await withUser(tx => attempt(tx, tx => tx`delete from ${tx(t)} where id = ${id}`));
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
  const id = values.id;
  if (id && !UUID_RE.test(id)) return { error: 'طلب غير صالح', values };
  const res = await withUser(async tx => {
    if (id) {
      const [current] = await tx<{ status: string }[]>`select status from vehicles where id = ${id}`;
      // Status is owned by the maintenance workflow while a vehicle is in the workshop.
      // Outside maintenance the running flag follows the status (ready = running, out of service = stopped).
      const patch = current?.status === 'maintenance'
        ? { ...parsed.data, status: 'maintenance' as const }
        : { ...parsed.data, is_running: parsed.data.status === 'ready' };
      const r = await attempt(tx, tx => tx`update vehicles set ${tx(patch)} where id = ${id}`);
      return r.error ? { error: r.error } : { id };
    }
    const r = await attempt(tx, tx => tx<{ id: string }[]>`insert into vehicles ${tx({ ...parsed.data, is_running: parsed.data.status === 'ready' })} returning id`);
    return r.error ? { error: r.error } : { id: r.data[0].id };
  });
  if ('error' in res) return { error: dbMessage(res.error!), values };
  revalidatePath('/', 'layout');
  redirect(`/vehicles/${res.id}`);
}

export async function deleteVehicle(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!UUID_RE.test(id)) redirect('/vehicles');
  const files = await withUser(async tx => {
    const paths = await tx<{ path: string }[]>`select f.path from letter_files f join letters l on l.id = f.letter_id where l.vehicle_id = ${id}`;
    const r = await attempt(tx, tx => tx`delete from vehicles where id = ${id}`);
    return r.error ? { error: r.error } : { paths: paths.map(p => p.path) };
  });
  if ('error' in files) redirect(`/vehicles/${id}?error=${encodeURIComponent(dbMessage(files.error!))}`);
  await removeObjects(files.paths);
  revalidatePath('/', 'layout');
  redirect('/vehicles');
}

const MAINT_ADMIN = 'إرسال المركبات للصيانة وإدارة أوامرها من صلاحية مدير النظام';
const isAdmin = async () => (await getMe())?.role === 'admin';

/** Workshop for an order: '' none, a directory id, or 'new' (registered here; phone and address required). */
async function resolveWorkshop(tx: Tx, sel: string | null, values: Record<string, string>): Promise<{ ws: { id: string; name: string } | null } | { fail: FormState }> {
  if (!sel) return { ws: null };
  if (sel === 'new') {
    const w = newWorkshopSchema.safeParse(values);
    if (!w.success) return { fail: { fieldErrors: fieldErrors(w.error), values } };
    const r = await attempt(tx, tx => tx<{ id: string; name: string }[]>`insert into workshops (name, phone, address) values (${w.data.ws_name}, ${w.data.ws_phone}, ${w.data.ws_address}) returning id, name`);
    if (r.error) return { fail: r.error.code === '23505' ? { fieldErrors: { ws_name: 'ورشة بهذا الاسم مسجّلة؛ اخترها من القائمة' }, values } : { error: dbMessage(r.error), values } };
    return { ws: r.data[0] };
  }
  const [ws] = await tx<{ id: string; name: string }[]>`select id, name from workshops where id = ${sel}`;
  return ws ? { ws } : { fail: { fieldErrors: { workshop_id: 'الورشة غير موجودة' }, values } };
}

/** Assign, change or clear the workshop of an existing work order. */
export async function setOrderWorkshop(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if (!(await isAdmin())) return { error: MAINT_ADMIN, values };
  const id = values.id ?? '';
  const sel = values.workshop_id ?? '';
  if (!UUID_RE.test(id) || !(sel === '' || sel === 'new' || UUID_RE.test(sel))) return { error: 'طلب غير صالح', values };
  const out = await withUser(async (tx): Promise<FormState | null> => {
    const w = await resolveWorkshop(tx, sel || null, values);
    if ('fail' in w) return w.fail;
    const r = await attempt(tx, tx => tx`update maintenance_orders set workshop_id = ${w.ws?.id ?? null}, workshop = ${w.ws?.name ?? null} where id = ${id}`);
    return r.error ? { error: dbMessage(r.error), values } : null;
  });
  if (out) return out;
  revalidatePath('/', 'layout');
  return { done: true };
}

const backTo = (fd: FormData) => {
  const back = String(fd.get('back') ?? '/maintenance');
  return back.startsWith('/') && !back.startsWith('//') ? back : '/maintenance';
};

/** Deletes a work order entered by mistake; its workshop stays in the directory. */
export async function cancelMaintenance(fd: FormData): Promise<void> {
  if (!(await isAdmin())) redirect(`/maintenance?error=${encodeURIComponent(MAINT_ADMIN)}`);
  const order = String(fd.get('order_id') ?? '');
  const { error } = UUID_RE.test(order)
    ? await withUser(tx => attempt(tx, tx => tx`select cancel_maintenance(${order}::uuid)`))
    : { error: { code: 'P0002', message: '' } };
  revalidatePath('/', 'layout');
  const to = backTo(fd);
  if (error) redirect(`${to}?error=${encodeURIComponent(dbMessage(error))}`);
  redirect(to);
}

export async function startMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if (!(await isAdmin())) return { error: MAINT_ADMIN, values };
  const parsed = sendSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  const out = await withUser(async (tx): Promise<FormState | null> => {
    const [v] = await tx<{ status: string }[]>`select status from vehicles where id = ${d.vehicle_id}`;
    if (v?.status === 'maintenance') return { error: 'هذه المركبة في الصيانة بالفعل', values };
    const w = await resolveWorkshop(tx, d.workshop_id, values);
    if ('fail' in w) return w.fail;
    const ws = w.ws;
    const r = await attempt(tx, tx => tx<{ id: string }[]>`select start_maintenance(
      ${d.vehicle_id}::uuid, ${d.kind}::maintenance_kind, ${d.priority}::maintenance_priority, ${d.description}::text,
      ${ws?.name ?? null}::text, ${d.expected_date}::date, ${d.running === 'yes'}::boolean, ${d.letter_id}::uuid) as id`);
    if (r.error) return { error: dbMessage(r.error), values };
    if (ws) await tx`update maintenance_orders set workshop_id = ${ws.id} where id = ${r.data[0].id}`;
    return null;
  });
  if (out) return out;
  revalidatePath('/', 'layout');
  redirect('/maintenance');
}

type Rpc = (tx: Tx) => Promise<unknown>;
async function run(call: Rpc) {
  if (!(await isAdmin())) redirect(`/maintenance?error=${encodeURIComponent(MAINT_ADMIN)}`);
  const { error } = await withUser(tx => attempt(tx, tx => call(tx)));
  revalidatePath('/', 'layout');
  if (error) redirect(`/maintenance?error=${encodeURIComponent(dbMessage(error))}`);
  redirect('/maintenance');
}

const orderId = (fd: FormData) => {
  const id = String(fd.get('order_id') ?? '');
  if (!UUID_RE.test(id)) redirect('/maintenance');
  return id;
};

export async function setStage(fd: FormData): Promise<void> {
  const stage = Number(fd.get('stage'));
  const id = orderId(fd);
  if (!Number.isInteger(stage) || stage < 1 || stage > 5) redirect('/maintenance');
  await run(tx => tx`select set_maintenance_stage(${id}::uuid, ${stage}::smallint)`);
}

export async function finishMaintenance(fd: FormData): Promise<void> {
  const parsed = finishSchema.safeParse(raw(fd));
  if (!parsed.success) redirect(`/maintenance?error=${encodeURIComponent('تاريخ الصيانة القادمة غير صالح')}`);
  await run(tx => tx`select finish_maintenance(${parsed.data.order_id}::uuid, ${parsed.data.next_service}::date)`);
}

export async function reopenMaintenance(fd: FormData): Promise<void> {
  const id = orderId(fd);
  await run(tx => tx`select reopen_maintenance(${id}::uuid)`);
}

export async function setRunning(fd: FormData): Promise<void> {
  const id = orderId(fd);
  await run(tx => tx`select set_maintenance_running(${id}::uuid, ${fd.get('running') === 'yes'}::boolean)`);
}

// ───────── Letters ─────────

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Issues short-lived upload tokens; the browser then PUTs each file to /api/files/<path>. */
export async function signUploads(letterId: string, files: { name: string; type: string; size: number }[]):
  Promise<{ items: { path: string; token: string }[] } | { error: string }> {
  if (!UUID_RE.test(letterId) || files.length === 0 || files.length > MAX_FILES) return { error: 'طلب غير صالح' };
  for (const f of files) {
    if (!(ALLOWED_MIME as readonly string[]).includes(f.type)) return { error: `«${f.name}»: النوع غير مدعوم (PDF أو صورة فقط)` };
    if (f.size > MAX_FILE) return { error: `«${f.name}»: الحجم أكبر من 10 ميغابايت` };
  }
  // Letters and their files are managed by the system admin only (migration 0012).
  if (!(await isAdmin())) return { error: 'هذا الإجراء لمدير النظام فقط' };
  const exp = Math.floor(Date.now() / 1000) + 900;
  const items = files.map(f => {
    const path = `${letterId}/${crypto.randomUUID()}.${EXT[f.type]}`;
    return { path, token: `${exp}.${fileSig('put', path, exp)}` };
  });
  return { items };
}

/** Links uploaded files to a letter, trusting only what is on disk for the size. */
async function insertFiles(tx: Tx, letterId: string, files: NonNullable<ReturnType<typeof parseFiles>>) {
  if (files.length === 0) return null;
  const rows: { letter_id: string; kind: string; path: string; name: string; size: number; mime: string }[] = [];
  for (const f of files) {
    const size = await objectSize(f.path);
    if (size === null) return { code: 'P0002', message: 'missing_file' };
    rows.push({ letter_id: letterId, kind: 'letter', path: f.path, name: f.name, size, mime: f.mime });
  }
  const r = await attempt(tx, tx => tx`insert into letter_files ${tx(rows)}`);
  return r.error;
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
  const { kind, ...d } = parsed.data;
  const direction = kind === 'out' ? 'out' as const : 'in' as const;
  const out = await withUser(async (tx): Promise<FormState | null> => {
    const [existing] = await tx<{ id: string; direction: string; vehicle_id: string }[]>`select id, direction, vehicle_id from letters where id = ${id}`;
    // A reply inherits the vehicle of the outgoing letter it answers.
    const replyTo = kind === 'reply' ? d.reply_to : null;
    let vehicleId = d.vehicle_id;
    if (replyTo) {
      const [parent] = await tx<{ id: string; vehicle_id: string; direction: string }[]>`select id, vehicle_id, direction from letters where id = ${replyTo}`;
      if (!parent || parent.direction !== 'out' || parent.id === id) return { fieldErrors: { reply_to: 'الكتاب الصادر المختار غير صالح' }, values };
      vehicleId = parent.vehicle_id;
    }
    if (existing?.direction === 'out' && direction === 'in') {
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from letters where reply_to = ${id}`;
      if (n) return { error: 'لا يمكن تحويل كتاب صادر له ردود إلى وارد؛ احذف الردود أو انقلها أولاً', values };
    }
    // Incoming letters are «received»; an outgoing one is pending until a reply is linked (the database keeps that in sync).
    const state = direction === 'in' ? { status: 'received' as const } : existing?.direction === 'in' ? { status: 'pending' as const } : {};
    const payload = { ...d, direction, vehicle_id: vehicleId, reply_to: replyTo, ...state };
    const r = await attempt(tx, tx => existing
      ? tx`update letters set ${tx(payload)} where id = ${id}`
      : tx`insert into letters ${tx({ id, ...payload })}`);
    if (r.error) return { error: dbMessage(r.error), values };
    if (existing && direction === 'out' && existing.vehicle_id !== vehicleId) await tx`update letters set vehicle_id = ${vehicleId} where reply_to = ${id}`;
    return null;
  });
  if (out) return out;
  const fileErr = await withUser(tx => insertFiles(tx, id, files));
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
  const err = await withUser(tx => insertFiles(tx, id, files));
  if (err) return { error: 'تعذّر ربط الملفات، أعد المحاولة' };
  revalidatePath(`/letters/${id}`);
  return { done: true };
}

export async function deleteLetterFile(fd: FormData): Promise<void> {
  const fileId = String(fd.get('file_id') ?? '');
  const letterId = String(fd.get('letter_id') ?? '');
  if (!UUID_RE.test(fileId) || !UUID_RE.test(letterId)) redirect('/letters');
  const gone = await withUser(tx => tx<{ path: string }[]>`delete from letter_files where id = ${fileId} and letter_id = ${letterId} returning path`);
  await removeObjects(gone.map(f => f.path));
  revalidatePath(`/letters/${letterId}`);
  redirect(`/letters/${letterId}`);
}

export async function deleteLetter(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!UUID_RE.test(id)) redirect('/letters');
  const res = await withUser(async tx => {
    const files = await tx<{ path: string }[]>`select path from letter_files where letter_id = ${id}`;
    const r = await attempt(tx, tx => tx`delete from letters where id = ${id}`);
    return r.error ? { error: r.error } : { paths: files.map(f => f.path) };
  });
  if ('error' in res) redirect(`/letters/${id}?error=${encodeURIComponent(dbMessage(res.error!))}`);
  await removeObjects(res.paths);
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
  await withUser(tx => tx`
    insert into maintenance_stage_notes (order_id, stage, note)
    select id, stage, ${note} from maintenance_orders where id = ${id} and finished_at is null`);
  revalidatePath('/', 'layout');
}

export async function deleteStageNote(fd: FormData): Promise<void> {
  if (!(await isAdmin())) return;
  const id = String(fd.get('note_id') ?? '');
  if (!UUID_RE.test(id)) return;
  await withUser(tx => tx`delete from maintenance_stage_notes where id = ${id}`);
  revalidatePath('/', 'layout');
}
