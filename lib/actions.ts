'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { fieldErrors, finishSchema, refSchemas, sendSchema, vehicleSchema } from '@/lib/schemas';
import type { FormState } from '@/lib/types';

const REF_PATH = { vehicle_types: '/types', stations: '/stations' } as const;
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
    default: return 'تعذّر حفظ التغييرات، أعد المحاولة';
  }
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!email || !password) return { error: 'أدخل البريد وكلمة المرور', values: { email } };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: 'بيانات الدخول غير صحيحة', values: { email } };
  redirect('/');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export async function saveRef(table: string, _: FormState, fd: FormData): Promise<FormState> {
  if (!(table in REF_PATH)) return { error: 'طلب غير صالح' };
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
  redirect(REF_PATH[t]);
}

export async function deleteRef(table: string, fd: FormData): Promise<void> {
  if (!(table in REF_PATH)) return;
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
  const parsed = vehicleSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const id = values.id;
  let savedId = id;
  if (id) {
    const { data: current } = await supabase.from('vehicles').select('status').eq('id', id).single();
    // Status is owned by the maintenance workflow while a vehicle is in the workshop.
    const patch = current?.status === 'maintenance' ? { ...parsed.data, status: 'maintenance' as const } : parsed.data;
    const { error } = await supabase.from('vehicles').update(patch).eq('id', id);
    if (error) return { error: dbMessage(error), values };
  } else {
    const { data, error } = await supabase.from('vehicles').insert(parsed.data).select('id').single();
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

export async function startMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const parsed = sendSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  const supabase = await createClient();
  const { data: v } = await supabase.from('vehicles').select('status').eq('id', d.vehicle_id).single();
  if (v?.status === 'maintenance') return { error: 'هذه المركبة في الصيانة بالفعل', values };
  const { error } = await supabase.rpc('start_maintenance', {
    p_vehicle: d.vehicle_id, p_kind: d.kind, p_priority: d.priority,
    p_description: d.description, p_workshop: d.workshop, p_expected: d.expected_date,
  });
  if (error) return { error: dbMessage(error), values };
  revalidatePath('/', 'layout');
  redirect('/maintenance');
}

async function run(rpc: 'set_maintenance_stage' | 'finish_maintenance' | 'reopen_maintenance', args: Record<string, unknown>) {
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
