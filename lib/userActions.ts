'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMe, withUser } from '@/lib/auth';
import { fieldErrors } from '@/lib/schemas';
import { attempt } from '@/lib/db';
import type { FormState } from '@/lib/types';

const raw = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$ACTION'))) as Record<string, string>;

const schema = z.object({
  full_name: z.string().trim().min(2, 'الاسم مطلوب').max(80),
  role: z.enum(['admin', 'unit_manager']),
  station_id: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
}).refine(d => d.role === 'admin' || z.uuid().safeParse(d.station_id).success, { path: ['station_id'], message: 'اختر الوحدة' });

// Errors raised by admin_save_user / admin_delete_user (see migration 0009).
const RPC_ERR: Record<string, [string, string?]> = {
  email_taken: ['هذا البريد مسجّل مسبقاً', 'email'], bad_email: ['بريد إلكتروني غير صالح', 'email'],
  weak_password: ['8 أحرف على الأقل', 'password'], bad_station: ['اختر الوحدة', 'station_id'],
  self_demote: ['لا يمكنك إزالة صلاحية مدير النظام عن حسابك'], self_delete: ['لا يمكنك حذف حسابك'],
  forbidden: ['هذا الإجراء لمدير النظام فقط'], not_found: ['الحساب غير موجود'],
};
const rpcError = (msg: string, values: Record<string, string>): FormState => {
  const [text, field] = RPC_ERR[msg] ?? ['تعذّر حفظ الحساب، أعد المحاولة'];
  return field ? { fieldErrors: { [field]: text }, values } : { error: text, values };
};

export async function saveUser(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  if ((await getMe())?.role !== 'admin') return { error: RPC_ERR.forbidden[0], values };
  const id = values.id || null;
  if (id && !z.uuid().safeParse(id).success) return { error: 'طلب غير صالح', values };
  const p = schema.safeParse(values);
  if (!p.success) return { fieldErrors: fieldErrors(p.error), values };
  if (!id && !p.data.email?.trim()) return { fieldErrors: { email: 'البريد مطلوب' }, values };
  const station = p.data.role === 'unit_manager' ? p.data.station_id ?? null : null;
  const { error } = await withUser(tx => attempt(tx, tx => tx`select admin_save_user(${id}::uuid, ${p.data.email?.trim() || null}::text,
    ${p.data.password || null}::text, ${p.data.full_name}::text, ${p.data.role}::text, ${station}::uuid)`));
  if (error) return rpcError(error.message, values);
  revalidatePath('/users');
  redirect('/users');
}

export async function deleteUser(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!z.uuid().safeParse(id).success) redirect('/users');
  const { error } = await withUser(tx => attempt(tx, tx => tx`select admin_delete_user(${id}::uuid)`));
  if (error) redirect(`/users?error=${encodeURIComponent((RPC_ERR[error.message] ?? ['تعذّر حذف الحساب'])[0])}`);
  revalidatePath('/users');
  redirect('/users');
}
