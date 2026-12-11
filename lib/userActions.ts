'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { getMe, withUser } from '@/lib/auth';
import { fieldErrors } from '@/lib/schemas';
import { attempt } from '@/lib/db';
import { clientIp, loginFailed, loginSucceeded, loginWait } from '@/lib/ratelimit';
import { SESSION_COOKIE, tokenHash } from '@/lib/session';
import type { FormState } from '@/lib/types';

const raw = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$ACTION'))) as Record<string, string>;

const schema = z.object({
  full_name: z.string().trim().min(2, 'الاسم مطلوب').max(80),
  role: z.enum(['admin', 'unit_manager']),
  station_id: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
}).refine(d => d.role === 'admin' || z.uuid().safeParse(d.station_id).success, { path: ['station_id'], message: 'اختر الوحدة' });

// Errors raised by the account functions (migrations 0009 and 0018).
const MAIN_ONLY = 'كلمات المرور وإنشاء الحسابات من صلاحية المدير الرئيسي فقط';
const RPC_ERR: Record<string, [string, string?]> = {
  email_taken: ['هذا البريد مسجّل مسبقاً', 'email'], bad_email: ['بريد إلكتروني غير صالح', 'email'],
  weak_password: ['8 أحرف على الأقل', 'password'], bad_station: ['اختر الوحدة', 'station_id'],
  self_demote: ['لا يمكنك إزالة صلاحية مدير النظام عن حسابك'], self_delete: ['لا يمكنك حذف حسابك'],
  forbidden: ['هذا الإجراء لمدير النظام فقط'], not_found: ['الحساب غير موجود'],
  main_only: [MAIN_ONLY], main_protected: ['لا يمكن حذف المدير الرئيسي أو إزالة صلاحيته. انقل الصلاحية إلى مدير آخر أولاً'],
  use_self_service: ['غيّر كلمة مرورك من صفحة «تغيير كلمة المرور»'],
  wrong_password: ['كلمة المرور الحالية غير صحيحة', 'current'], same_password: ['يجب أن تختلف كلمة المرور الجديدة عن الحالية', 'password'],
  not_admin: ['يمكن نقل الصلاحية إلى مدير نظام فقط'], self_transfer: ['أنت المدير الرئيسي بالفعل'],
};
const rpcError = (msg: string, values: Record<string, string>): FormState => {
  const key = Object.keys(RPC_ERR).find(k => msg.includes(k));
  const [text, field] = (key && RPC_ERR[key]) || ['تعذّر حفظ الحساب، أعد المحاولة'];
  return field ? { fieldErrors: { [field]: text }, values } : { error: text, values };
};

export async function saveUser(_: FormState, fd: FormData): Promise<FormState> {
  const input = raw(fd);
  const values: Record<string, string> = { ...input, password: '' }; // what is echoed back to the page: never a password
  const me = await getMe();
  if (me?.role !== 'admin') return { error: RPC_ERR.forbidden[0], values };
  const id = values.id || null;
  if (id && !z.uuid().safeParse(id).success) return { error: 'طلب غير صالح', values };
  // Creating an account or setting a password is the Main Administrator's alone (the database enforces the same).
  if ((!id || input.password) && !me.isMain) return { error: MAIN_ONLY, values };
  const p = schema.safeParse(input);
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
  const key = error && Object.keys(RPC_ERR).find(k => error.message.includes(k));
  if (error) redirect(`/users?error=${encodeURIComponent(key ? RPC_ERR[key][0] : 'تعذّر حذف الحساب')}`);
  revalidatePath('/users');
  redirect('/users');
}

/** The Main Administrator changes their own password: the current one is required, and their other sessions end. */
export async function changeOwnPassword(_: FormState, fd: FormData): Promise<FormState> {
  const me = await getMe();
  if (!me?.isMain) return { error: MAIN_ONLY };
  const current = String(fd.get('current') ?? '').slice(0, 200);
  const next = String(fd.get('password') ?? '').slice(0, 200);
  const confirm = String(fd.get('confirm') ?? '').slice(0, 200);
  if (!current) return { fieldErrors: { current: 'أدخل كلمة المرور الحالية' } };
  if (next.length < 8) return { fieldErrors: { password: '8 أحرف على الأقل' } };
  if (next !== confirm) return { fieldErrors: { confirm: 'التأكيد لا يطابق كلمة المرور الجديدة' } };
  // Guessing the current password through this form is throttled exactly like signing in.
  const ip = clientIp(await headers());
  const wait = loginWait(me.email, ip);
  if (wait > 0) return { error: `محاولات كثيرة. حاول بعد ${Math.ceil(wait / 60)} دقيقة` };
  loginFailed(me.email, ip);
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const { error } = await withUser(tx => attempt(tx, tx => tx`select main_change_own_password(${current}::text, ${next}::text, ${tokenHash(token)}::text)`));
  if (error) return rpcError(error.message, {});
  loginSucceeded(me.email, ip);
  return { done: true };
}

/** Hands the Main Administrator role to another administrator (for example when the post changes hands). */
export async function transferMain(fd: FormData): Promise<void> {
  const id = String(fd.get('id') ?? '');
  if (!z.uuid().safeParse(id).success) redirect('/users');
  const { error } = await withUser(tx => attempt(tx, tx => tx`select admin_transfer_main(${id}::uuid)`));
  const key = error && Object.keys(RPC_ERR).find(k => error.message.includes(k));
  revalidatePath('/', 'layout');
  if (error) redirect(`/users?error=${encodeURIComponent(key ? RPC_ERR[key][0] : 'تعذّر نقل الصلاحية')}`);
  redirect('/users');
}
