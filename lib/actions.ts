'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { getMe, roleOf, withUser } from '@/lib/auth';
import { attempt, db, type Tx } from '@/lib/db';
import { objectSize, removeObjects } from '@/lib/files';
import { fileSig } from '@/lib/queries';
import { clientIp, loginFailed, loginSucceeded, loginWait, withLoginSlot } from '@/lib/ratelimit';
import { SESSION_COOKIE, cookieOptions, createSession, destroySession, verifyPassword } from '@/lib/session';
import { ALLOWED_MIME, MAX_FILE, MAX_FILES, PHOTO_MIME, PHOTO_SIDES, fieldErrors, finishSchema, letterSchema, parseFiles, newWorkshopSchema, photoSchema, refSchemas, sendSchema, vehicleSchema, type PhotoMeta, type PhotoSide } from '@/lib/schemas';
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
  // Rules enforced by database triggers (migration 0016) get their own wording.
  if (error.message.includes('vehicle_in_maintenance')) return 'لا يمكن أرشفة أو حذف مركبة لها أمر صيانة مفتوح؛ أنهِ الأمر أو ألغِه أولاً';
  if (error.message.includes('vehicle_has_history')) return 'لا يمكن حذف مركبة لها كتب أو سجل صيانة؛ أرشفها بدلاً من ذلك أو تواصل مع مدير النظام';
  if (error.message.includes('vehicle_archived')) return 'هذه المركبة مؤرشفة، فلا يمكن تعديلها أو إضافة سجلات لها. ألغِ الأرشفة أولاً إذا لزم الأمر';
  if (error.message.includes('reason_required')) return 'اكتب سبب الأرشفة (3 أحرف على الأقل)';
  if (error.message.includes('already_archived')) return 'هذه المركبة مؤرشفة بالفعل';
  if (error.message.includes('maintenance_state_mismatch')) return 'حالة المركبة تتعارض مع أمر الصيانة المفتوح؛ حدّث الصفحة وأعد المحاولة';
  if (error.message.includes('letter_linked_to_order')) return 'لا يمكن نقل كتاب مرتبط بأمر صيانة إلى مركبة أخرى';
  if (error.message.includes('letter_has_replies')) return 'لا يمكن تحويل كتاب صادر له ردود إلى وارد؛ احذف الردود أو انقلها أولاً';
  // Migrations 0022-0023.
  if (error.message.includes('station_has_managers')) return 'لا يمكن حذف الوحدة: لها حسابات مدراء وحدة. انقلهم إلى وحدة أخرى أو احذف حساباتهم من «المستخدمون» أولاً';
  if (error.message.includes('order_has_history')) return 'لا يمكن حذف أمر صيانة أُنجز سابقاً: هو جزء من سجل المركبة. أنهِه بدلاً من حذفه';
  if (error.message.includes('not_latest_order')) return 'يمكن إعادة فتح آخر أمر صيانة للمركبة فقط؛ للمركبة أمر أحدث';
  if (error.message.includes('letter_mismatch')) return 'الكتاب المختار لا يخص هذه المركبة';
  switch (error.code) {
    case '23505':
      return error.message.includes('one_open_order') || error.message.includes('already_in_maintenance')
        ? 'هذه المركبة لديها أمر صيانة مفتوح بالفعل'
        : error.message.includes('one_order_per_letter') ? 'هذا الكتاب مرتبط بأمر صيانة آخر'
        : 'الاسم أو الرقم مستخدم من قبل';
    // «insert or update … violates foreign key»: what was chosen no longer exists; otherwise a delete of something still in use.
    case '23503': return error.message.startsWith('insert or update') ? 'أحد الخيارات المحددة (الوحدة أو النوع) لم يعد موجوداً؛ حدّث الصفحة وأعد المحاولة' : 'لا يمكن الحذف: السجل مرتبط بمركبات';
    case 'P0002': return 'السجل غير موجود أو تغيّرت حالته، حدّث الصفحة وأعد المحاولة';
    case '42501': return error.message.includes('maintenance_admin_only') ? 'حالة الصيانة تُدار من مدير النظام' : 'لا تملك صلاحية على هذا السجل';
    default: return 'تعذّر حفظ التغييرات، أعد المحاولة';
  }
}

/** Sign-ins go into the audit trail (failed attempts only for real accounts). A failure to record never blocks the sign-in itself. */
async function recordLogin(action: 'login' | 'login_failed', email: string, userId: string | null, ip: string, ua: string | null) {
  try {
    const sql = db();
    await sql`select audit_event(${action}::text, ${email}::text, ${userId}::uuid, ${sql.json({ ip, agent: ua?.slice(0, 160) ?? null })})`;
  } catch (e) { console.error('[audit] could not record sign-in', (e as Error).message); }
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim().slice(0, 200);
  const password = String(fd.get('password') ?? '').slice(0, 200);
  if (!email || !password) return { error: 'أدخل البريد وكلمة المرور', values: { email } };
  const h = await headers();
  const ip = clientIp(h);
  const wait = loginWait(email, ip);
  if (wait > 0) return { error: `محاولات دخول كثيرة. حاول بعد ${Math.ceil(wait / 60)} دقيقة`, values: { email } };
  loginFailed(email, ip); // counted first (a parallel burst cannot slip through); a success gives it back below
  const claims = await withLoginSlot(() => verifyPassword(email, password));
  if (!claims) {
    await recordLogin('login_failed', email, null, ip, h.get('user-agent'));
    await new Promise(r => setTimeout(r, 400)); // slows down password guessing
    return { error: 'بيانات الدخول غير صحيحة', values: { email } };
  }
  loginSucceeded(email, ip);
  if (!roleOf(claims.app_metadata)) return { error: 'هذا الحساب غير مفعّل. تواصل مع مدير النظام.', values: { email } };
  await recordLogin('login', email, claims.sub, ip, h.get('user-agent'));
  const remember = fd.get('remember') === 'on';
  const token = await createSession(claims.sub, h.get('user-agent'), remember);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(remember));
  redirect('/');
}

export async function signOut() {
  const jar = await cookies();
  await destroySession(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect('/login');
}

export async function saveRef(table: string, _: FormState, fd: FormData): Promise<FormState> {
  if (!Object.hasOwn(REF_PATH, table)) return { error: 'طلب غير صالح' };
  if ((await getMe())?.role !== 'admin') return { error: 'هذا الإجراء لمدير النظام فقط' };
  const t = table as RefTable;
  const values = raw(fd);
  const parsed = refSchemas[t].safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const id = values.id;
  if (id && !UUID_RE.test(id)) return { error: 'طلب غير صالح', values };
  const payload = parsed.data as Record<string, unknown>; // validated by the table's own schema above
  const { error } = await withUser(async tx => {
    const r = await attempt(tx, tx => id
      ? tx`update ${tx(t)} set ${tx(payload)} where id = ${id}`
      : tx`insert into ${tx(t)} ${tx(payload)}`);
    // A renamed workshop shows its new name on current orders; orders of archived vehicles are frozen and keep the old one (0021).
    if (!r.error && id && t === 'workshops') await tx`update maintenance_orders o set workshop = ${String((payload as { name?: string }).name ?? '')}
      where o.workshop_id = ${id} and not exists (select 1 from vehicles v where v.id = o.vehicle_id and v.archived_at is not null)`;
    return r;
  });
  if (error) return { error: dbMessage(error), values };
  revalidatePath(REF_PATH[t]);
  return { done: true };
}

export async function deleteRef(table: string, fd: FormData): Promise<void> {
  if (!Object.hasOwn(REF_PATH, table)) return;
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
      const [current] = await tx<{ status: string }[]>`select status from vehicles where id = ${id} for update`;
      // Status is owned by the maintenance workflow while a vehicle is in the workshop.
      // Outside maintenance the running flag follows the status (ready = running, out of service = stopped).
      const patch = current?.status === 'maintenance'
        ? { ...parsed.data, status: 'maintenance' as const }
        : { ...parsed.data, is_running: parsed.data.status === 'ready' };
      // Only if nobody changed the vehicle since the form was opened (version = its updated_at), so one admin's save never
      // silently overwrites another's.
      const version = values.version || null;
      const r = await attempt(tx, tx => version
        ? tx`update vehicles set ${tx(patch)} where id = ${id} and updated_at = ${version}::timestamptz`
        : tx`update vehicles set ${tx(patch)} where id = ${id}`);
      if (r.error) return { error: r.error };
      return version && r.data.count === 0 ? { conflict: true as const } : { id };
    }
    const r = await attempt(tx, tx => tx<{ id: string }[]>`insert into vehicles ${tx({ ...parsed.data, is_running: parsed.data.status === 'ready' })} returning id`);
    return r.error ? { error: r.error } : { id: r.data[0].id };
  });
  if ('conflict' in res) return { error: 'تم تعديل هذه المركبة من مستخدم آخر أو تغيّرت حالتها أثناء فتح النموذج. حدّث الصفحة وأعد إدخال تعديلاتك.', values };
  if ('error' in res) return { error: dbMessage(res.error!), values };
  revalidatePath('/', 'layout');
  redirect(`/vehicles/${res.id}`);
}

// ───────── Vehicle photos: four views (front, back, right, left), one photo each, optional ─────────

/** Upload token for one vehicle photo (any signed-in role; saving it still goes through the vehicle's RLS). */
export async function signPhotoUpload(vehicleId: string, file: { type: string; size: number }):
  Promise<{ path: string; token: string } | { error: string }> {
  if (!UUID_RE.test(vehicleId)) return { error: 'طلب غير صالح' };
  if (!(PHOTO_MIME as readonly string[]).includes(file.type)) return { error: 'النوع غير مدعوم (JPG أو PNG أو WebP)' };
  if (file.size > MAX_FILE) return { error: 'الصورة أكبر من 10 ميغابايت' };
  if (!(await getMe())) return { error: 'انتهت الجلسة، سجّل الدخول من جديد' };
  const [seen] = await withUser(tx => tx`select 1 from vehicles where id = ${vehicleId}`);
  if (!seen) return { error: 'المركبة غير موجودة أو لا تملك صلاحية عليها' };
  const exp = Math.floor(Date.now() / 1000) + 900;
  const path = `vehicles/${vehicleId}/${crypto.randomUUID()}.${EXT[file.type]}`;
  return { path, token: `${exp}.${fileSig('put', path, exp)}` };
}

/** Saves the photo of one view. A view holds one photo: a new one replaces the old (whose file is removed once saved). */
export async function addPhoto(vehicleId: string, side: PhotoSide, photo: PhotoMeta): Promise<{ id: string } | { error: string }> {
  const parsed = photoSchema.safeParse(photo);
  if (!UUID_RE.test(vehicleId) || !(PHOTO_SIDES as readonly string[]).includes(side) || !parsed.success || !parsed.data.path.startsWith(`vehicles/${vehicleId}/`)) return { error: 'طلب غير صالح' };
  const size = await objectSize(parsed.data.path);
  if (size === null) return { error: 'تعذّر العثور على الصورة المرفوعة، أعد رفعها' };
  let referenced = false;
  let replaced: string | null = null;
  const res = await withUser(async tx => {
    // A path that already belongs to a photo is never deleted by a failed attempt to add it again.
    const [already] = await tx`select 1 from vehicle_photos where path = ${parsed.data.path}`;
    if (already) { referenced = true; return { error: 'هذه الصورة مضافة مسبقاً' }; }
    // FOR UPDATE: two uploads for the same view at once must not both succeed.
    const [v] = await tx<{ id: string }[]>`select id from vehicles where id = ${vehicleId} for update`;
    if (!v) return { error: 'المركبة غير موجودة أو لا تملك صلاحية عليها' };
    const old = await tx<{ path: string }[]>`delete from vehicle_photos where vehicle_id = ${vehicleId} and side = ${side} returning path`;
    const r = await attempt(tx, tx => tx<{ id: string }[]>`insert into vehicle_photos (vehicle_id, side, path, size, mime) values (${vehicleId}, ${side}, ${parsed.data.path}, ${size}, ${parsed.data.mime}) returning id`);
    if (r.error) throw new Error('rollback');   // keeps the old photo when the new one cannot be saved
    replaced = old[0]?.path ?? null;
    return { id: r.data[0].id };
  }).catch((e: Error) => (e.message === 'rollback' ? { error: 'تعذّر حفظ الصورة، أعد المحاولة' } : Promise.reject(e)));
  if ('error' in res) { if (!referenced) await removeObjects([parsed.data.path]); return res; }
  if (replaced) await removeObjects([replaced]);
  revalidatePath(`/vehicles/${vehicleId}`);
  return res;
}

export async function deletePhoto(vehicleId: string, photoId: string): Promise<{ error?: string }> {
  if (!UUID_RE.test(vehicleId) || !UUID_RE.test(photoId)) return { error: 'طلب غير صالح' };
  const gone = await withUser(tx => tx<{ path: string }[]>`delete from vehicle_photos where id = ${photoId} and vehicle_id = ${vehicleId} returning path`);
  if (gone.length === 0) return { error: 'الصورة غير موجودة أو لا تملك صلاحية عليها' };
  await removeObjects(gone.map(g => g.path));
  revalidatePath(`/vehicles/${vehicleId}`);
  return {};
}

/** Archiving (reversible) removes one from the operational fleet and freezes it, with its whole history kept and readable. */
export async function archiveVehicle(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 500);
  if (!UUID_RE.test(id)) redirect('/vehicles');
  const { error } = await withUser(tx => attempt(tx, tx => tx`select archive_vehicle(${id}::uuid, ${reason}::text)`));
  revalidatePath('/', 'layout');
  if (error) redirect(`/vehicles/${id}?error=${encodeURIComponent(dbMessage(error))}`);
  redirect(`/vehicles/${id}`);
}

export async function unarchiveVehicle(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!UUID_RE.test(id)) redirect('/vehicles');
  const { error } = await withUser(tx => attempt(tx, tx => tx`select unarchive_vehicle(${id}::uuid)`));
  revalidatePath('/', 'layout');
  if (error) redirect(`/vehicles/${id}?error=${encodeURIComponent(dbMessage(error))}`);
  redirect(`/vehicles/${id}`);
}

/** Permanent deletion (archiving is the reversible alternative). Files are removed after the database has committed;
 *  the deleted rows stay readable in the audit trail. */
export async function deleteVehicle(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!UUID_RE.test(id)) redirect('/vehicles');
  const res = await withUser(async tx => {
    const paths = await tx<{ path: string }[]>`
      select f.path from letter_files f join letters l on l.id = f.letter_id where l.vehicle_id = ${id}
      union all select path from vehicle_photos where vehicle_id = ${id}`;
    const r = await attempt(tx, tx => tx`delete from vehicles where id = ${id}`);
    if (r.error) return { error: r.error };
    return r.data.count === 0 ? { error: { code: '42501', message: '' } } : { paths: paths.map(p => p.path) };
  });
  if ('error' in res) redirect(`/vehicles/${id}?error=${encodeURIComponent(dbMessage(res.error!))}`);
  await removeObjects(res.paths);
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

/** Link a letter of the same vehicle to a work order after it was opened (e.g. the approval that arrived later), change it, or unlink it.
 *  The database checks that the letter belongs to the order's vehicle (0023) and is not linked to another order. */
export async function setOrderLetter(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if (!(await isAdmin())) return { error: MAINT_ADMIN, values };
  const id = values.id ?? '';
  const letter = values.letter_id ?? '';
  if (!UUID_RE.test(id) || !(letter === '' || UUID_RE.test(letter))) return { error: 'طلب غير صالح', values };
  const res = await withUser(tx => attempt(tx, tx => tx`update maintenance_orders set letter_id = ${letter || null} where id = ${id}`));
  if (res.error) return { fieldErrors: { letter_id: dbMessage(res.error) }, values };
  if (res.data!.count === 0) return { error: 'أمر الصيانة لم يعد موجوداً؛ حدّث الصفحة', values };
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
  const res = await withUser(tx => attempt(tx, tx => tx<{ path: string }[]>`delete from letter_files where id = ${fileId} and letter_id = ${letterId} returning path`));
  if (res.error || res.data.length === 0) {
    redirect(`/letters/${letterId}?error=${encodeURIComponent(res.error ? dbMessage(res.error) : 'الملف غير موجود أو حُذف من قبل')}`);
  }
  await removeObjects(res.data.map(f => f.path));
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
// A refused note is reported on the maintenance page (it used to vanish silently).
const noteFail = (msg: string): never => redirect(`/maintenance?error=${encodeURIComponent(msg)}`);

export async function addStageNote(fd: FormData): Promise<void> {
  if (!(await isAdmin())) noteFail(MAINT_ADMIN);
  const id = String(fd.get('order_id') ?? '');
  const note = String(fd.get('note') ?? '').trim().slice(0, 1000);
  if (!UUID_RE.test(id)) noteFail('طلب غير صالح');
  if (!note) noteFail('اكتب نص الملاحظة');
  const res = await withUser(tx => attempt(tx, tx => tx`
    insert into maintenance_stage_notes (order_id, stage, note)
    select id, stage, ${note} from maintenance_orders where id = ${id} and finished_at is null`));
  if (res.error) noteFail(dbMessage(res.error));
  if (res.data!.count === 0) noteFail('أمر الصيانة أُنجز أو حُذف؛ لم تُضف الملاحظة');
  revalidatePath('/', 'layout');
}

export async function deleteStageNote(fd: FormData): Promise<void> {
  if (!(await isAdmin())) noteFail(MAINT_ADMIN);
  const id = String(fd.get('note_id') ?? '');
  if (!UUID_RE.test(id)) noteFail('طلب غير صالح');
  const res = await withUser(tx => attempt(tx, tx => tx`delete from maintenance_stage_notes where id = ${id}`));
  if (res.error) noteFail(dbMessage(res.error));
  if (res.data!.count === 0) noteFail('الملاحظة غير موجودة أو حُذفت من قبل');
  revalidatePath('/', 'layout');
}
